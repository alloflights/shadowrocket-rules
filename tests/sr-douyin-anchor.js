'use strict';
// 抖音专攻去广告与挂件去除模块测试（合成用例，不是真机验证）。
const vm = require('vm');
module.exports = function ({ test, assert, read, body, sectionOf }) {
  const MOD = read('modules/douyin-anchor.sgmodule');
  const FEED = 'https://api-normal-m.amemv.com/aweme/v2/feed/?count=6&device_id=1';
  const AGGR_FEED = 'https://aggr26-normal-s19.amemv.com/aweme/v2/feed/?count=6';
  const SEARCH = 'https://search5-search-hl.amemv.com/aweme/v1/general/search/single/?keyword=test';
  const LIFE = 'https://life5-normal-m-hl.amemv.com/aweme/v1/nearby/feed/?count=6';
  const DETAIL = 'https://api5-normal-hl.amemv.com/aweme/v1/aweme/detail/?aweme_id=7400000000000000001';

  function run(url, responseBody, opts = {}) {
    let out; let calls = 0; const store = {}; const notes = [];
    const ctx = {
      $request: { url, method: 'GET', headers: {} },
      $done(v) { calls++; out = v; },
      $persistentStore: { read(k) { return store[k] || null; }, write(v, k) { store[k] = v; return true; } },
      $notification: { post(...a) { notes.push(a); } },
      console: { log() {} },
    };
    if (!opts.request) ctx.$response = { body: responseBody, status: 200, headers: { 'Content-Type': opts.type || 'application/json; charset=utf-8' } };
    vm.runInNewContext(read('modules/scripts/douyin-anchor-sr.js'), ctx, { timeout: 2000 });
    assert(calls === 1, `$done 调用 ${calls} 次`);
    return { out, store, notes };
  }

  test('抖音专攻模块：覆盖实测推荐/核心/搜索/同城主机，显式绕开评论社交与风控主机', () => {
    const hosts = body(sectionOf(MOD, 'MITM')).join(',').replace(/^hostname\s*=\s*%APPEND%\s*/, '').split(',').map((h) => h.trim());
    for (const expected of ['aggr*-normal-*.amemv.com', 'api-normal-*.amemv.com', 'api*-normal-*.amemv.com', 'api*-core-*.amemv.com', 'search*-search-*.amemv.com', 'life*-normal-*.amemv.com']) {
      assert(hosts.includes(expected), `缺少实测主机：${expected}`);
    }
    for (const forbidden of ['api5-social-m-hl.amemv.com', 'api*-social-*.amemv.com', 'webcast*.amemv.com', '*.amemv.com']) {
      assert(!hosts.includes(forbidden), `不应解密：${forbidden}`);
    }
    const rules = body(sectionOf(MOD, 'Rule'));
    assert(!rules.some((l) => /DOMAIN-SUFFIX,amemv\.com/.test(l)), '不能对整个 amemv.com 禁用 QUIC');
    const re = new RegExp(body(sectionOf(MOD, 'Script'))[0].match(/pattern=(.*?),script-path=/)[1]);
    for (const u of [FEED, AGGR_FEED, SEARCH, LIFE, DETAIL, 'https://api5-core-hl.amemv.com/aweme/v2/feed/', 'https://aweme.snssdk.com/aweme/v1/feed/']) {
      assert(re.test(u), `未匹配目标接口：${u}`);
    }
    for (const u of [
      'https://api5-normal-zb.amemv.com/aweme/v2/comment/list/',
      'https://api-normal-m.amemv.com/aweme/v1/comment/list/',
      'https://api5-social-m-hl.amemv.com/aweme/v1/comment/list/',
      'https://aggr26-normal-s19.amemv.com/__sr_anchor__/report',
    ]) {
      assert(!re.test(u), `误匹配评论或报告接口：${u}`);
    }
  });

  test('抖音专攻脚本：删除购物 / 游戏 / 小程序挂件与广告条目，保留正文与大整数', () => {
    const raw = '{"status_code":0,"cursor":12345678901234567890,"aweme_list":[' +
      '{"aweme_id":"7400000000000000001","group_id":7400000000000000001,"desc":"视频同款本子","video":{"play_addr":{}},"anchor_info":{"type":3,"title":"购物 | 视频同款"},"simple_promotions":"[{}]","statistics":{"digg_count":3731}},' +
      '{"aweme_id":"7400000000000000002","video":{},"is_ads":true,"raw_ad_data":"{}"},' +
      '{"aweme_id":"7400000000000000003","video":{},"anchors":[{"type":"game"}],"micro_app_info":{"app_name":"x"},"ratio":1.12345678901234567}]}';
    const { out, notes, store } = run(FEED, raw);
    assert(out.body, '未改写');
    assert(out.body.includes('"cursor":12345678901234567890') && out.body.includes('"group_id":7400000000000000001'), '大整数精度丢失');
    const j = JSON.parse(out.body.replace(/:(\d{16,})/g, ':"$1"'));
    assert(j.aweme_list.length === 2, '广告条目未删除');
    assert(!('anchor_info' in j.aweme_list[0]) && !('simple_promotions' in j.aweme_list[0]), '购物挂件未删除');
    assert(j.aweme_list[0].desc === '视频同款本子' && j.aweme_list[0].statistics.digg_count === 3731, '正文被破坏');
    assert(!('anchors' in j.aweme_list[1]) && !('micro_app_info' in j.aweme_list[1]), '游戏 / 小程序挂件未删除');
    assert(notes.length === 1, '首次生效应提示一次');
    const stats = JSON.parse(store.sr_douyin_anchor_v1);
    assert(stats.stripped === 2 && stats.ads === 1 && stats.hosts['api-normal-m.amemv.com'] === 1 && !JSON.stringify(stats).includes('device_id'), '统计不正确或记录了查询参数');
  });

  test('抖音专攻脚本：过滤品牌/GD/异步/标签/推广直播广告与顶层广告候选，不误删零值正常视频', () => {
    const payload = {
      status_code: 0,
      ad_candidates: [{ aweme_id: 'ad_cand_1' }],
      preload_ads: [{ aweme_id: 'preload_1' }],
      aweme_list: [
        {
          aweme_id: '7400000000000000010',
          desc: '拆解一条经典的广告创意',
          video: { play_addr: {} },
          is_ads: false,
          ad_aweme_source: 0,
          ad_link_type: 0,
          ad_source_type: 0,
          raw_ad_data: '',
          ad_info: {},
          ad_order_id: '0',
          label_top_text: [{ text: '朋友' }],
        },
        { aweme_id: '7400000000000000011', video: {}, gd_ad: { ad_id: 1, button_text: '查看详情' } },
        { aweme_id: '7400000000000000012', video: {}, ad_aweme_source: 1 },
        { aweme_id: '7400000000000000013', video: {}, async_ad_info: { creative_id: 2 } },
        { aweme_id: '7400000000000000014', video: {}, link_ad_data: { web_title: '查看详情' } },
        { aweme_id: '7400000000000000015', video: {}, label_top_text: [{ text: '广告' }] },
        { aweme_id: '7400000000000000016', video: {}, aweme_type: 34 },
        { aweme_id: '7400000000000000017', cell_room: {}, promoted_other_live: true },
      ],
    };
    const { out, store } = run(FEED, JSON.stringify(payload));
    assert(out.body, '未改写');
    const j = JSON.parse(out.body);
    assert(j.ad_candidates.length === 0 && j.preload_ads.length === 0, '顶层广告候选未清空');
    assert(j.aweme_list.length === 1 && j.aweme_list[0].aweme_id === '7400000000000000010', `广告漏删或误删正常视频：${j.aweme_list.map((x) => x.aweme_id)}`);
    const stats = JSON.parse(store.sr_douyin_anchor_v1);
    assert(stats.ads === 9 && stats.adReasons.gd_ad === 1 && stats.adReasons.promoted_live === 1 && stats.adReasons['list:ad_candidates'] === 1, '广告命中统计不正确');
  });

  test('抖音专攻脚本：支持搜索卡片广告过滤与单视频详情挂件清理', () => {
    const searchPayload = {
      status_code: 0,
      data: [
        { type: 1, aweme_info: { aweme_id: '100', video: {}, anchor_info: { title: '同款' } } },
        { type: 1, card_type: 'ad', aweme_info: { aweme_id: '101', video: {} } },
        { type: 4, aladdin_info: { is_ad: true, title: '品牌专区' } },
      ],
    };
    const r1 = run(SEARCH, JSON.stringify(searchPayload));
    const j1 = JSON.parse(r1.out.body);
    assert(j1.data.length === 1 && !('anchor_info' in j1.data[0].aweme_info), '搜索广告未清理或挂件未剥离');

    const detailPayload = {
      status_code: 0,
      aweme_detail: { aweme_id: '200', video: {}, yellow_cart: { id: 1 }, interaction_stickers: [{ text: '普通贴纸' }, { ad_info: { id: 2 } }] },
    };
    const r2 = run(DETAIL, JSON.stringify(detailPayload));
    const j2 = JSON.parse(r2.out.body);
    assert(!('yellow_cart' in j2.aweme_detail) && j2.aweme_detail.interaction_stickers.length === 1, '详情页挂件或商业贴纸未清理');
  });

  test('抖音专攻脚本：无挂件、非 JSON、损坏数据原样放行', () => {
    for (const [b, t] of [['{"aweme_list":[{"aweme_id":"1","video":{}}]}'], ['\x08\x01binary', 'application/x-protobuf'], ['{"aweme_list":[', undefined], ['{"comments":[]}']]) {
      const { out } = run(FEED, b, { type: t });
      assert(!out || out.body === undefined, `不应改写：${b.slice(0, 20)}`);
    }
  });

  test('抖音专攻脚本：报告页返回本地统计', () => {
    const { out } = run('https://aggr26-normal-s19.amemv.com/__sr_anchor__/report', undefined, { request: true });
    assert(out.response && out.response.status === 200 && /抖音专攻去广告报告/.test(out.response.body), '报告页无效');
  });
};
