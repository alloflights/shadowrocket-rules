'use strict';
// Synthetic regression cases, not captured user traffic. No network/user data.
module.exports = function ({ test, assert, ROOT, files, read, body, sectionOf }) {
  const vm = require('vm');
  const sr = require('../src/shadowrocket');
  const base = require('../scripts/build').loadApps();
  const units = sr.srUnits(base);
  function invoke(file, url, value, options = {}) {
    let calls = 0, output;
    const context = {
      $request: { url, method: 'GET', headers: options.headers || {} },
      $done(v) { calls++; output = v; },
      $persistentStore: { read() { return null; }, write() { return true; } },
      console: { log() {} },
    };
    if (!options.request) context.$response = { body: typeof value === 'string' ? value : JSON.stringify(value), status: options.status || 200, headers: options.headers || {} };
    vm.runInNewContext(read(`modules/scripts/${file}`), context, { timeout: 1500 });
    assert(calls === 1, `${file}: done ${calls}`);
    return output;
  }
  const parse = (file, url, value, opt) => JSON.parse(invoke(file, url, value, opt).body);
  const script = (id, name) => units.find(u => u.id === id).scripts.find(s => !name || s.name === name);
  const matches = (s, url) => new RegExp(s.pattern).test(url);
  function localRoute(text, host) {
    for (const rule of body(sectionOf(text, 'Rule'))) {
      const [type, domain, policy] = rule.split(',');
      if (type === 'DOMAIN' && host === domain || type === 'DOMAIN-SUFFIX' && (host === domain || host.endsWith('.' + domain))) return policy;
      if (type === 'DOMAIN-KEYWORD' && host.includes(domain)) return policy;
      if (/^(RULE-SET|DOMAIN-SET)$/.test(type) && policy === 'REJECT') return 'REMOTE-REJECT-BEFORE-GUARD';
    }
  }
  for (const rel of ['Shadowrocket_LazyGroup_Merged.conf', 'Shadowrocket_AllInOne_Ultimate.conf', 'modules/adblock-ultimate.sgmodule', 'modules/adblock.sgmodule', 'modules/awavenue.sgmodule', 'modules/wechat.sgmodule']) {
    test(`${rel}: 微信 DNS / QQ 微信媒体在广告表之前直连`, () => {
      for (const h of [...sr.DNS_HOSTS, ...sr.MEDIA_SUFFIXES, 'wxsnsdy.wxs.qq.com', 'wxsnsdythumb.wxs.qq.com', 'a.qpic.cn']) assert(localRoute(files[rel] || read(rel), h) === 'DIRECT', h);
    });
  }
  test('抖音规则源 403 修复仅应用于 SR，Loon 原始链接不变', () => {
    assert(files['Shadowrocket_AllInOne_Ultimate.conf'].includes('https://raw.githubusercontent.com/blackmatrix7/ios_rule_script/master/rule/Shadowrocket/DouYin/DouYin.list'), 'SR 未切换');
    assert(read('src/rules/90-domestic.list').includes('cdn.jsdelivr.net/gh/blackmatrix7/ios_rule_script@master/rule/Shadowrocket/DouYin/'), '共享源被改动');
  });
  test('原生媒体使用真实 IP；不以旁路整个 QQ/微信或关闭广告来加速', () => {
    const conf = files['Shadowrocket_AllInOne_Ultimate.conf'];
    const real = conf.split('\n').find(l => l.startsWith('always-real-ip = '));
    for (const h of sr.realIP()) assert(real.includes(h), `real-ip ${h}`);
    assert(!/^skip-proxy = .*\*\.(?:qq\.com|weixin\.qq\.com)/m.test(conf), '宽泛旁路');
    const full = files['modules/adblock-ultimate.sgmodule'];
    for (const marker of ['DOMAIN-SUFFIX,gdt.qq.com,REJECT', 'DOMAIN,ad.weixin.qq.com,REJECT', 'mp.weixin.qq.com']) assert(full.includes(marker), `丢失拦截/公众号 ${marker}`);
    assert(!/DOMAIN-SUFFIX,(?:qq\.com|weixin\.qq\.com),DIRECT/.test(body(sectionOf(full, 'Rule')).slice(0, 100).join('\n')), '整站放行');
    assert(/stun-response-ip = 127.0.0.1/.test(conf), '无关隐私设置被改动');
  });
  test('广告模块仍保留 AWA、AMDC 和明确广告接口', () => {
    const full = files['modules/adblock-ultimate.sgmodule'];
    for (const marker of ['AWAvenue-Ads-Rule', 'amdc.m.taobao.com,REJECT', 'mtop\\.taobao\\.idle\\.popup\\.window', 'mtop\\.fliggy\\.crm\\.screen']) assert(full.includes(marker), marker);
  });
  test('Loon 全部产物只引用原共享脚本，不引用 SR 覆盖层', () => {
    for (const [rel, text] of Object.entries(files).filter(([p]) => p.startsWith('loon/') || p.startsWith('Loon_'))) assert(!/(?:zhihu|xiaohongshu|goofish|ali-splash)-sr\.js/.test(text), rel);
    for (const id of ['zhihu', 'xiaohongshu', 'goofish']) assert(base.find(u => u.id === id).scripts.every(s => !s.script.includes('-sr')), `源对象被改动 ${id}`);
  });

  const zh = 'https://api.zhihu.com/';
  for (const endpoint of ['topstory/hot-lists/total?limit=50', 'v4/topstory/hot-lists/total', 'topstory/recommend', 'feed-root/sections/query/v2', 'moments/recommend']) {
    test(`知乎 ${endpoint}: 普通热榜/追踪槽位保留，明确广告仍去除`, () => {
      const normal = { id: '42', type: 'hot_list_feed', ad_info: {}, ad_list: [], conversion_tracks: [], click_tracks: ['metric'], show_tracks: [], view_tracks: [], is_ad: 'false', extra: '{"is_ad":"false","pos_id":"a","slot_id":12}', brief: '{"is_ad":false}', target: { id: '7', type: 'question', title: '如何看待广告？', url: zh + 'questions/7' }, common_card: { content: { text: '广告', url: 'https://www.jd.com/' } } };
      const input = { data: [normal, { type: 'feed_advert' }, { extra: '{"is_ad":true}' }, { target: { type: 'sdk_ad' } }, { common_card: { footline: { text: '广告' } } }], paging: { next: 'next', is_end: false } };
      assert(matches(script('zhihu'), zh + endpoint), '接口未接入');
      const out = parse('zhihu-sr.js', zh + endpoint, input);
      assert(out.data.length === 1 && out.data[0].id === '42', '正常卡丢失或广告漏出');
      assert(out.data[0].target.url === normal.target.url && out.paging.next === 'next', '导航/分页丢失');
    });
  }
  test('知乎热搜结果接入过滤：广告去除，正常热搜与分页保留', () => {
    const path = 'search/top_search/tabs/hot/items';
    const endpoint = zh + path + '?limit=20';
    assert(matches(script('zhihu'), endpoint), '热搜结果接口未接入');
    assert(!matches(script('zhihu'), zh + path + '-extra'), '误匹配相似路径');
    const input = { data: [{ id: 'hot-1', type: 'question', title: '正常热搜' }, { type: 'feed_advert' }, { is_ad: true }], paging: { next: 'next', is_end: false } };
    const out = parse('zhihu-sr.js', endpoint, input);
    assert(out.data.length === 1 && out.data[0].id === 'hot-1', '热搜广告或正常内容处理错误');
    assert(out.paging.next === 'next' && out.paging.is_end === false, '热搜分页丢失');
    for (const module of ['modules/zhihu.sgmodule', 'modules/adblock-ultimate.sgmodule']) {
      const lines = body(sectionOf(files[module], 'Script'));
      assert(lines.some(l => { const m = l.match(/pattern=(\S+),script-path=/); return m && new RegExp(m[1]).test(endpoint); }), `${module} 未生成热搜脚本匹配`);
    }
  });
  test('知乎回答流 next-data：清理嵌套列表中的明确广告，保留正常回答与分页', () => {
    const endpoint = zh + 'next-data?answer_id=42';
    const input = { data: { data: [{ id: 'answer-7', type: 'answer', content: '正文' }, { type: 'feed_advert' }, { is_ad: true }], paging: { next: 'next' }, extra: { trace: 'keep' } }, status: 'ok' };
    assert(matches(script('zhihu'), endpoint), 'next-data 接口未接入');
    const out = parse('zhihu-sr.js', endpoint, input);
    assert(out.data.data.length === 1 && out.data.data[0].id === 'answer-7', '嵌套广告未清除或正常回答丢失');
    assert(out.data.paging.next === 'next' && out.data.extra.trace === 'keep' && out.status === 'ok', '分页或其它字段丢失');
  });
  test('知乎实时开屏：清理已知 launch.ads 但保留正常字段', () => {
    const endpoint = zh + 'commercial_api/real_time_launch_v2';
    assert(matches(script('zhihu'), endpoint), '实时开屏接口未接入');
    const input = { launch: JSON.stringify({ ads: [{ id: 'ad' }], version: 'keep' }), status: 'ok' };
    const out = parse('zhihu-sr.js', endpoint, input);
    const launch = JSON.parse(out.launch);
    assert(launch.ads.length === 0 && launch.version === 'keep' && out.status === 'ok', '开屏响应处理异常');
  });
  test('知乎回答详情保留问题及正常附件，仅清理商品/MCN 广告', () => {
    const value = { id: 42, question: { id: 7, title: '问题', url: zh + 'questions/7' }, attachment: { type: 'question', id: 7 }, link_cards: [{ type: 'question', url: zh + 'questions/7' }, { type: 'mcn_link_card' }], mcn_link_cards: [{}], content: '<p>正文</p><a class="MCNLinkCard">广告</a>' };
    for (const data of [value, { data: value }]) {
      let out = parse('zhihu-sr.js', zh + 'v4/answers/42', data); out = out.data || out;
      assert(out.question.id === 7 && out.attachment.id === 7 && out.link_cards.length === 1, '问题详情入口丢失');
      assert(!out.mcn_link_cards && !out.content.includes('MCNLinkCard') && out.content.includes('正文'), '商品卡/正文异常');
    }
  });
  test('知乎推荐列表保留正常问题及分页，而非清空所有推荐', () => {
    for (const path of ['answers/42/recommendations', 'articles/42/recommendation']) {
      const out = parse('zhihu-sr.js', zh + path, { data: [{ type: 'question', id: 7 }, { type: 'market_card' }], paging: { next: 'n' } });
      assert(out.data.length === 1 && out.data[0].id === 7 && out.paging.next === 'n', path);
    }
  });
  test('知乎回答/文章底部：仅拒绝已知商业接口，不拦正文和其它商业接口', () => {
    const unit = units.find(u => u.id === 'zhihu');
    const rules = unit.rewrites.map(x => { const m = x.match(/^(\S+)\s+-\s+(\S+)$/); return { re: new RegExp(m[1]), action: m[2] }; });
    const rejects = url => rules.some(x => x.action === 'reject-dict' && x.re.test(url));
    for (const path of ['commercial_api/answer/42/bottom-v2?x=1', 'commercial_api/article/42/bottom-v2', 'distribute/rhea/qa_ad_card/h5/recommendation?answer_id=42']) assert(rejects(zh + path), `未拦 ${path}`);
    for (const path of ['commercial_api/answer/42/bottom-v2-extra', 'commercial_api/answer/42/other', 'commercial_api/new_business', 'v4/answers/42', 'answers/42/recommendations', 'distribute/rhea/qa_ad_card/h5/recommendation-extra']) assert(!rejects(zh + path), `误拦 ${path}`);
    for (const module of ['modules/zhihu.sgmodule', 'modules/adblock-ultimate.sgmodule']) {
      const lines = body(sectionOf(files[module], 'URL Rewrite'));
      for (const path of ['commercial_api/answer/42/bottom-v2?x=1', 'distribute/rhea/qa_ad_card/h5/recommendation?x=1']) assert(lines.some(l => { const m = l.match(/^(\S+)\s+-\s+reject-dict$/); return m && new RegExp(m[1]).test(zh + path); }), `${module} 未生成 ${path}`);
    }
    assert(!base.find(u => u.id === 'zhihu').rewrites.some(x => /qa_ad_card|bottom-v2/.test(x)), 'Loon 共享源被改动');
  });
  test('知乎开屏及活动弹窗：仅拦截明确接口，不影响相邻接口', () => {
    const unit = units.find(u => u.id === 'zhihu');
    const patterns = unit.rewrites.map(x => { const m = x.match(/^(\S+)\s+-\s+(\S+)$/); return { re: new RegExp(m[1]), action: m[2] }; });
    const rejects = url => patterns.some(x => x.action === 'reject-dict' && x.re.test(url));
    const paths = ['commercial_api/real_time_launch_v2', 'root/window', 'market/popovers_v2', 'content-distribution-core/bubble/common/settings'];
    for (const path of paths) {
      for (const suffix of ['', '?test=1', '/?test=1']) assert(rejects(zh + path + suffix), `未拦截 ${path}${suffix}`);
      assert(!rejects(zh + path + '-extra'), `相邻接口误拦 ${path}`);
    }
    for (const path of ['root/tab', 'market/profile', 'commercial_api/new_business', 'topstory/recommend']) assert(!rejects(zh + path), `正常接口误拦 ${path}`);
    for (const module of ['modules/zhihu.sgmodule', 'modules/adblock-ultimate.sgmodule']) {
      const lines = body(sectionOf(files[module], 'URL Rewrite'));
      for (const path of paths) assert(lines.some(l => { const m = l.match(/^(\S+)\s+-\s+reject-dict$/); return m && new RegExp(m[1]).test(zh + path + '?a=1'); }), `${module} 未生成 ${path}`);
    }
    assert(!base.find(u => u.id === 'zhihu').rewrites.some(x => /real_time_launch_v2|root\\\/window|popovers_v2|bubble/.test(x)), 'Loon 共享规则被改动');
  });
  test('知乎开屏加固：屏蔽 HTTPDNS/直连 IP 并关闭 /v3/config 内置 LocalDNS', () => {
    for (const module of ['modules/zhihu.sgmodule', 'modules/adblock-ultimate.sgmodule']) {
      const rules = body(sectionOf(files[module], 'Rule'));
      for (const r of [
        'DOMAIN,appcloud.zhihu.com,REJECT',
        'DOMAIN,appcloud2.in.zhihu.com,REJECT',
        'DOMAIN,mqtt.zhihu.com,REJECT',
        'IP-CIDR,103.41.167.237/32,REJECT,no-resolve',
        'IP-CIDR6,2402:4e00:1200:ed00:0:9089:6dac:96b6/128,REJECT,no-resolve',
      ]) assert(rules.includes(r), `${module} 缺少 ${r}`);
    }
    const cfgOut = parse('zhihu-sr.js', 'https://appcloud2.zhihu.com/v3/config', {
      config: { zhcnh_thread_sync: { isOpenLocalDNS: '1', LocalDNSSetHostWhiteList: ['api.zhihu.com'], ZHBackUpIP_Switch_Open: '1' } },
    });
    assert(cfgOut.config.zhcnh_thread_sync.isOpenLocalDNS === '0', '未关闭 isOpenLocalDNS');
    assert(cfgOut.config.zhcnh_thread_sync.LocalDNSSetHostWhiteList.length === 0, '未清空 LocalDNSSetHostWhiteList');
    assert(cfgOut.config.zhcnh_thread_sync.ZHBackUpIP_Switch_Open === '0', '未关闭 ZHBackUpIP_Switch_Open');
  });
  test('知乎新版回答/文章详情：接入现有脚本，保留正文及问题导航', () => {
    for (const path of ['answers/v2/42?foo=1', 'articles/v2/42']) {
      assert(matches(script('zhihu'), zh + path), `未接入 ${path}`);
      const out = parse('zhihu-sr.js', zh + path, { data: { id: 42, content: '<p>正文</p><a class="ADLinkCard">广告</a>', question: { id: 7 }, link_cards: [{ type: 'question', id: 7 }, { type: 'mcn_link_card' }] } });
      assert(out.data.question.id === 7 && out.data.content.includes('正文') && !out.data.content.includes('ADLinkCard') && out.data.link_cards.length === 1, path);
    }
  });
  test('知乎：查询参数不改变接口分支，未知 commercial_api 不清空', () => {
    const input = { data: [{ type: 'question', id: 7 }], marker: 1 };
    assert(parse('zhihu-sr.js', zh + 'topstory/hot-lists/total?redirect=/answers/1/recommendations', input).data[0].id === 7, 'query 分支污染');
    assert(parse('zhihu-sr.js', zh + 'commercial_api/new_business', input).marker === 1, '未知接口被清空');
    const out = parse('zhihu-sr.js', zh + 'topstory/recommend', { data: [{ extra: '{"is_ad":"1"}' }, { brief: '{"type":"sdk_ad"}' }, { target: { url: 'https://s.click.taobao.com/id' } }, { type: 'answer', id: 7 }] });
    assert(out.data.length === 1 && out.data[0].id === 7, '广告识别失效');
  });
  test('知乎：64 位雪花 ID 与翻页游标原样保留，避免问题详情打不开与刷到重复', () => {
    const qid = '1958234918234918234', aid = '1958234918234918235', cursor = '1958234918234918239';
    const rawFeed = `{"data":[{"id":${aid},"offset":${cursor},"type":"feed","ad_info":{"is_ad":false,"ad_id":0},"target":{"id":${aid},"type":"answer","title":"__ZH_NUM_0__","question":{"id":${qid},"type":"question"}}},{"type":"feed_advert","id":1958234918234918299}],"query_info":{"cursor":${cursor},"is_ad":false},"paging":{"next":"https://api.zhihu.com/topstory/recommend?after_id=${cursor}","is_end":false}}`;
    for (const ep of ['topstory/recommend', 'feed-root/sections/query/v2', 'questions/1958234918234918234/feeds']) {
      const out = invoke('zhihu-sr.js', zh + ep, rawFeed).body;
      assert(out.includes(`"id":${qid}`) && out.includes(`"id":${aid}`) && out.includes(`"offset":${cursor}`), `${ep} 大整数精度丢失`);
      assert(out.includes('"title":"__ZH_NUM_0__"'), `${ep} 占位符冲突`);
      assert(!out.includes('feed_advert') && out.includes(`"cursor":${cursor}`), `${ep} 广告未删或 query_info 丢失`);
    }
    const rawRender = `{"data":{"data":[{"id":${aid},"type":"answer","question":{"id":${qid}}},{"type":"feed_advert"}],"paging":{"next":"n","cursor":${cursor}}}}`;
    const renderOut = invoke('zhihu-sr.js', zh + 'next-render?question_id=' + qid, rawRender).body;
    assert(renderOut.includes(`"id":${qid}`) && renderOut.includes(`"cursor":${cursor}`) && !renderOut.includes('feed_advert'), 'next-render 嵌套过滤或大整数异常');
    const cleanRaw = `{"data":[{"id":${aid},"question":{"id":${qid}}}]}`;
    assert(invoke('zhihu-sr.js', zh + 'topstory/recommend', cleanRaw).body === cleanRaw, '无修改响应未原样返回');
    const activeAd = parse('zhihu-sr.js', zh + 'topstory/recommend', { data: [{ id: 1, ad_info: { ad_id: '123' } }, { id: 2, ad_info: { is_ad: false, ad_id: 0 } }] });
    assert(activeAd.data.length === 1 && activeAd.data[0].id === 2, '空占位 ad_info 误杀或真广告漏删');
  });

  test('酷安 SR：补充通用列表接口，仅过滤明确广告并保留分页', () => {
    const url = 'https://api.coolapk.com/v6/dataList?page=2';
    assert(matches(script('coolapk', 'coolapk_feed'), url), '通用列表接口未接入');
    assert(!matches(script('coolapk', 'coolapk_feed'), 'https://api.coolapk.com/v6/dataListExtra'), '误匹配相似路径');
    const out = parse('coolapk-sr.js', url, { data: [{ entityType: 'feed', id: 'normal', message: '正常动态' }, { entityType: 'card', entityTemplate: 'sponsorCard' }], paging: { next: 'next' } });
    assert(out.data.length === 1 && out.data[0].id === 'normal' && out.paging.next === 'next', '过滤或分页异常');
    for (const rel of ['modules/coolapk.sgmodule', 'modules/adblock-ultimate.sgmodule']) {
      const lines = body(sectionOf(files[rel], 'Script'));
      assert(lines.some(l => { const m = l.match(/pattern=(\S+),script-path=(\S+),requires-body=/); return m && m[2].endsWith('/coolapk-sr.js') && new RegExp(m[1]).test(url); }), `${rel} 未生成 SR 列表脚本`);
    }
  });
  test('酷安 SR：init 去除已知开屏位 945，保留首页和其他配置', () => {
    const url = 'https://api.coolapk.com/v6/main/init';
    const out = parse('coolapk-sr.js', url, { data: [{ entityId: 945, entityTemplate: 'splashCard' }, { entityId: 6390, entityTemplate: 'configCard', extraDataArr: { 'SplashAd.Type': 'coolapk' }, entities: [{ entityId: 412 }] }, { entityId: 20131, entityTemplate: 'configCard' }] });
    assert(!out.data.some(x => String(x.entityId) === '945'), '开屏位未移除');
    assert(out.data.some(x => String(x.entityId) === '6390' && x.entities[0].entityId === 412 && x.extraDataArr['SplashAd.Type'] === ''), '首页配置损坏');
    assert(out.data.some(x => String(x.entityId) === '20131'), '发现页配置损坏');
    assert(base.find(u => u.id === 'coolapk').scripts.every(s => s.script === 'coolapk.js'), 'Loon 共享来源被修改');
    for (const [rel, text] of Object.entries(files).filter(([p]) => p.startsWith('loon/') || p.startsWith('Loon_'))) assert(!text.includes('coolapk-sr.js'), `Loon 产物意外改变：${rel}`);
    const request = invoke('coolapk-sr.js', url, '', { request: true, headers: { 'If-None-Match': 'stale', 'User-Agent': 'test' } });
    assert(request.headers && !request.headers['If-None-Match'] && request.headers['User-Agent'] === 'test', '开屏缓存请求处理异常');
    const invalid = invoke('coolapk-sr.js', url, '<html>');
    assert(invalid.body === undefined, '非 JSON 未原样放行');
  });

  const xhs = 'https://edith.xiaohongshu.com/api/sns/';
  for (const endpoint of ['v5/note/comment/list?note_id=n', 'v3/note/comment/sub_comments?note_id=n']) {
    test(`小红书 ${endpoint}: 评论/子评论原生保存标记及签名不损坏`, () => {
      assert(matches(script('xiaohongshu'), xhs + endpoint), '评论没接入');
      const signed = 'https://sns-webpic-qc.xhscdn.com/a?imageView2/2/w/1080&sign=a%2Bb%3D';
      const comment = { id: 'c', red_id: 'original-user', comment_type: 3, media_source_type: 1, pictures: [{ url: signed, media_save_config: { disable_save: true, disable_watermark: false } }], sub_comments: [{ id: 'c2', pictures: [{ url: signed }] }] };
      const out = parse('xiaohongshu-sr.js', xhs + endpoint, { code: 0, data: { comments: [comment], cursor: 'c' } });
      const c = out.data.comments[0];
      assert(c.comment_type === 2 && c.media_source_type === 0 && c.red_id === 'original-user', '评论兼容/作者被损坏');
      for (const p of [c.pictures[0], c.sub_comments[0].pictures[0]]) assert(p.media_save_config.disable_watermark && !p.media_save_config.disable_save && p.url === signed, '保存标记/签名错误');
      assert(out.data.cursor === 'c', '翻页丢失');
    });
  }
  test('小红书：评论升级后首页广告过滤继续生效，普通笔记不丢失', () => {
    const out = parse('xiaohongshu-sr.js', xhs + 'v6/homefeed', { data: [{ id: 'normal', model_type: 'note', card_icon: 'text' }, { ads_info: { id: 1 } }, { model_type: 'live_v2' }] });
    assert(out.data.length === 1 && out.data[0].id === 'normal', '首页去广告回退');
  });
  test('小红书：超深评论原样放行，不溢出/卡死', () => {
    const v = {}; let p = v; for (let i = 0; i < 60; i++) { p.next = {}; p = p.next; }
    assert(!invoke('xiaohongshu-sr.js', xhs + 'v5/note/comment/list?', v).body, '超限应不改写');
  });

  const apis = ['mtop.taobao.wireless.home.splash.awesome.get', 'mtop.taobao.idlecommerce.splash', 'mtop.taobao.idle.local.splash', 'mtop.taobao.idle.home.welcome'];
  for (const api of apis) for (const host of ['guide-acs.m.taobao.com/gw', 'acs.m.goofish.com/gw', 'h5api.m.goofish.com/h5', 'h5api.m.taobao.com/h5']) {
    test(`开屏 ${api} @ ${host}: 保留成功信封，抑制素材和缓存`, () => {
      const url = `https://${host}/${api}/1.0/`;
      const id = api.includes('wireless') ? 'taobao' : 'goofish';
      assert(matches(script(id, id + '_splash_clean'), url), '响应 hook 缺失');
      assert(matches(script(id, id + '_splash_cache'), url), '请求 hook 缺失');
      const input = { api, v: '1.0', ret: ['SUCCESS::调用成功'], data: { bizData: { 'taobao-splash': { data: [{ imgUrl: 'https://ad.test/a', videoUrl: 'v', waitTime: '4', hotStart: 'true', coldStart: true, times: 3 }] } }, ads: [{ id: 1 }], nextToken: 'keep' } };
      const out = parse('ali-splash-sr.js', url, input);
      const item = out.data.bizData['taobao-splash'].data[0];
      assert(out.ret[0] === input.ret[0] && out.api === api && out.v === '1.0' && out.data.nextToken === 'keep', '破坏 MTop 信封');
      assert(item.imgUrl === '' && item.videoUrl === '' && item.waitTime === '0' && item.times === 0 && item.hotStart === 'false' && item.coldStart === false && !out.data.ads.length, '开屏仍启用');
      const req = invoke('ali-splash-sr.js', url, undefined, { request: true, headers: { 'If-None-Match': 'tag', 'if-modified-since': 'date', Cookie: 'keep' } });
      assert(req.headers.Cookie === 'keep' && req.headers['Cache-Control'] === 'no-store' && !req.headers['If-None-Match'] && !req.headers['if-modified-since'], '条件缓存/认证头损坏');
      const res = invoke('ali-splash-sr.js', url, input, { headers: { ETag: 'tag', 'content-length': '80', 'content-encoding': 'gzip', 'Set-Cookie': 'keep' } });
      assert(res.headers['Cache-Control'] === 'no-store' && res.headers['Set-Cookie'] === 'keep' && !res.headers.ETag && !res.headers['content-length'] && !res.headers['content-encoding'], '响应缓存/编码头错误');
    });
  }
  test('开屏：兼容字符串 data / 内嵌 data，不改未知业务结构', () => {
    const url = 'https://acs.m.taobao.com/gw/' + apis[0] + '/1.0/';
    const input = { ret: ['SUCCESS::ok'], data: JSON.stringify({ data: JSON.stringify([{ imgUrl: 'ad', enable: true }]) }) };
    const out = parse('ali-splash-sr.js', url, input);
    assert(typeof out.data === 'string' && JSON.parse(JSON.parse(out.data).data)[0].imgUrl === '', '字符串兼容');
    assert(!invoke('ali-splash-sr.js', url, { data: { unknown: { greeting: 'ok' } } }).body, '未知字段被清空');
  });
  test('淘宝：原 jq 的可选开屏禁用默认值保持生效', () => {
    const url = 'https://guide-acs.m.taobao.com/gw/' + apis[0] + '/1.0/';
    const out = parse('ali-splash-sr.js', url, { data: { containers: { splash_home_base: { base: { sections: [{ bizData: { 'taobao-splash': { data: [{ imgUrl: 'ad' }] } } }] } } } } });
    const ad = out.data.containers.splash_home_base.base.sections[0].bizData['taobao-splash'].data[0];
    for (const k of ['hotStart', 'coldStart', 'haveVoice', 'hideTBLogo', 'enable4G']) assert(ad[k] === 'false', k);
    assert(ad.times === '0' && ad.waitTime === '0' && ad.startTime === '3818332800000' && ad.imgUrl === '', '默认禁用字段缺失');
  });
  test('开屏：错误、304、交易和普通商品视频原样放行', () => {
    const url = 'https://acs.m.goofish.com/gw/' + apis[1] + '/1.0/';
    for (const val of [{ ret: ['FAIL_SYS::retry'], data: { imgUrl: 'keep' } }, { code: 500, data: { imgUrl: 'keep' } }, { success: false, data: { imgUrl: 'keep' } }]) assert(!invoke('ali-splash-sr.js', url, val).body, '改了失败响应');
    assert(!invoke('ali-splash-sr.js', url, { data: { imgUrl: 'ad' } }, { status: 304 }).body, '改了 304');
    for (const api of ['mtop.taobao.order.query', 'mtop.taobao.idle.message.list', 'mtop.taobao.cloudvideo.video.query']) {
      const normal = 'https://acs.m.taobao.com/gw/' + api + '/1.0/';
      assert(!units.flatMap(u => u.scripts).filter(s => s.script === 'ali-splash-sr.js').some(s => matches(s, normal)), `误挂接 ${api}`);
      assert(!invoke('ali-splash-sr.js', normal, { data: { imgUrl: 'normal' } }).body, `误修改 ${api}`);
    }
  });
  test('淘宝：PopLayer 与 guide 开屏视频净化不回退', () => {
    const url = 'https://poplayer.template.alibaba.com/ad-v2.json';
    assert(matches(script('taobao', 'taobao_splash_clean'), url), 'PopLayer hook');
    const out = parse('ali-splash-sr.js', url, { enable: true, res: { images: ['a'], videos: ['v'] }, mainRes: { images: ['b'] }, metadata: 'keep' });
    assert(!out.enable && !out.res.images.length && !out.res.videos.length && !out.mainRes.images.length && out.metadata === 'keep', 'PopLayer 失效');
    const v = parse('ali-splash-sr.js', 'https://guide-acs.m.taobao.com/gw/mtop.taobao.cloudvideo.video.query/1.0/', { data: { duration: '5', resources: ['ad'], caches: ['ad'] } });
    assert(v.data.duration === '0' && !v.data.resources.length && !v.data.caches.length, '开屏视频失效');
    assert(!units.find(u => u.id === 'taobao').bodyRewrites.length, '不应 jq + script 重复处理');
  });
  test('闲鱼：保留非开屏拦截，开屏不再返回空 reject-dict', () => {
    const u = units.find(u => u.id === 'goofish');
    assert(!u.rewrites.some(l => /idlecommerce\\.splash|idle\\.local\\.splash|idle\\.home\\.welcome/.test(l)), '开屏仍被提前 reject');
    assert(u.rewrites.some(l => l.includes('popup')) && u.bodyRewrites.length === 4, '其它去广告丢失');
  });
  test('闲鱼：备用网关字符串信息流仍过滤广告且不改信封类型', () => {
    const url = 'https://h5api.m.goofish.com/h5/mtop.taobao.idle.local.home/1.0/';
    assert(matches(script('goofish', 'goofish_clean'), url), '备用网关未接入');
    const val = { api: 'api', ret: ['SUCCESS::ok'], data: JSON.stringify({ sections: [{ id: 'ok', data: { bizType: 'normal' } }, { data: { bizType: 'AD' } }] }) };
    const out = parse('goofish-sr.js', url, val);
    assert(typeof out.data === 'string' && JSON.parse(out.data).sections.length === 1 && out.ret[0] === val.ret[0], '漏广告/信封破坏');
    val.ret = ['FAIL_SYS::retry']; assert(!invoke('goofish-sr.js', url, val).body, '改了错误响应');
  });
  for (const [file, url] of [['zhihu-sr.js', zh + 'topstory/hot-lists/total'], ['xiaohongshu-sr.js', xhs + 'v5/note/comment/list?'], ['goofish-sr.js', 'https://acs.m.goofish.com/gw/mtop.taobao.idle.local.home/1.0/'], ['ali-splash-sr.js', 'https://acs.m.taobao.com/gw/' + apis[0] + '/1.0/']]) {
    test(`${file}: 异常响应原样放行且只完成一次`, () => {
      for (const input of ['', '<html>error</html>', 'null', 'not-json']) assert(!invoke(file, url, input).body, input);
    });
  }
};
