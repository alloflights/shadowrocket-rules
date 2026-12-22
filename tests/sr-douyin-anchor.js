'use strict';
// 抖音左下角挂件测试模块（合成用例，不是真机验证）。
const vm = require('vm');
module.exports = function ({ test, assert, read, body, sectionOf }) {
  const MOD = read('modules/douyin-anchor.sgmodule');
  const FEED = 'https://aggr26-normal-s19.amemv.com/aweme/v2/feed/?count=6&device_id=1';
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

  test('抖音挂件模块：只解密推荐聚合主机，不解密评论所在的 api*-normal 主机', () => {
    const hosts = body(sectionOf(MOD, 'MITM')).join(',').replace(/^hostname\s*=\s*%APPEND%\s*/, '').split(',').map((h) => h.trim());
    assert(hosts.length === 1 && hosts[0] === 'aggr*-normal-*.amemv.com', `解密范围过宽：${hosts}`);
    const rules = body(sectionOf(MOD, 'Rule'));
    assert(!rules.some((l) => /DOMAIN-SUFFIX,amemv\.com/.test(l)), '不能对整个 amemv.com 禁用 QUIC');
    const re = new RegExp(body(sectionOf(MOD, 'Script'))[0].match(/pattern=(.*?),script-path=/)[1]);
    assert(re.test(FEED), '未匹配推荐接口');
    for (const u of ['https://api5-normal-zb.amemv.com/aweme/v2/comment/list/', 'https://api5-social-m-hl.amemv.com/aweme/v1/comment/list/', 'https://aggr26-normal-s19.amemv.com/__sr_anchor__/report'])
      assert(!re.test(u), `误匹配：${u}`);
  });

  test('抖音挂件脚本：删除购物 / 游戏 / 小程序挂件与广告条目，保留正文与大整数', () => {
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
    assert(stats.stripped === 2 && stats.ads === 1 && !JSON.stringify(stats).includes('device_id'), '统计不正确或记录了查询参数');
  });

  test('抖音挂件脚本：过滤品牌/GD/异步/标签广告与顶层广告候选，不误删零值正常视频', () => {
    const payload = {
      status_code: 0,
      ad_candidates: [{ aweme_id: 'ad_cand_1' }],
      preload_ads: [{ aweme_id: 'preload_1' }],
      aweme_list: [
        // 正常视频（含常见零值/空壳广告占位字段与普通文案中的“广告”字样）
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
        // 品牌保量广告（GD Ad / 查看详情类）
        { aweme_id: '7400000000000000011', video: {}, gd_ad: { ad_id: 1, button_text: '查看详情' } },
        // ad_aweme_source > 0
        { aweme_id: '7400000000000000012', video: {}, ad_aweme_source: 1 },
        // async_ad_info / link_ad_data
        { aweme_id: '7400000000000000013', video: {}, async_ad_info: { creative_id: 2 } },
        { aweme_id: '7400000000000000014', video: {}, link_ad_data: { web_title: '查看详情' } },
        // 官方“广告”标签
        { aweme_id: '7400000000000000015', video: {}, label_top_text: [{ text: '广告' }] },
        // aweme_type=34 商业广告卡片
        { aweme_id: '7400000000000000016', video: {}, aweme_type: 34 },
      ],
    };
    const { out, store } = run(FEED, JSON.stringify(payload));
    assert(out.body, '未改写');
    const j = JSON.parse(out.body);
    assert(j.ad_candidates.length === 0 && j.preload_ads.length === 0, '顶层广告候选未清空');
    assert(j.aweme_list.length === 1 && j.aweme_list[0].aweme_id === '7400000000000000010', `广告漏删或误删正常视频：${j.aweme_list.map((x) => x.aweme_id)}`);
    const stats = JSON.parse(store.sr_douyin_anchor_v1);
    assert(stats.ads === 8 && stats.adReasons.gd_ad === 1 && stats.adReasons['list:ad_candidates'] === 1, '广告命中统计不正确');
  });

  test('抖音挂件脚本：无挂件、非 JSON、损坏数据原样放行', () => {
    for (const [b, t] of [['{"aweme_list":[{"aweme_id":"1","video":{}}]}'], ['\x08\x01binary', 'application/x-protobuf'], ['{"aweme_list":[', undefined], ['{"comments":[]}']]) {
      const { out } = run(FEED, b, { type: t });
      assert(!out || out.body === undefined, `不应改写：${b.slice(0, 20)}`);
    }
  });

  test('抖音挂件脚本：报告页返回本地统计', () => {
    const { out } = run('https://aggr26-normal-s19.amemv.com/__sr_anchor__/report', undefined, { request: true });
    assert(out.response && out.response.status === 200 && /抖音挂件测试/.test(out.response.body), '报告页无效');
  });
};
