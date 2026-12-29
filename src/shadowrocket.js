'use strict';
// Client-specific fixes. Never feed these overrides into the Loon builder.
const r = String.raw;
const MEDIA_SUFFIXES = ['qpic.cn', 'qlogo.cn', 'wx.qq.com', 'wxapp.tc.qq.com', 'vweixinf.tc.qq.com', 'vweixinthumb.tc.qq.com', 'up-hl.3g.qq.com', 'yun-hl.3g.qq.com', 'wx.gtimg.com', 'wxs.qq.com'];
const DNS_HOSTS = ['dns.weixin.qq.com', 'dns.weixin.qq.com.cn', 'aedns.weixin.qq.com'];
const NANKAI_DOMAINS = [
  'nankai.edu.cn', 'nankai.cn', 'nankai.org', 'nankai.org.cn', 'nankai.com', 'nankai.com.cn',
  'nku.edu.cn', 'nku.cn', 'nkuaa.org', 'nkuf.org.cn',
];
// 南开大学 CERNET 公网段（八里台 / 津南 / 泰达校园网网关、校内 DNS 与计算/业务服务器）
const NANKAI_CIDRS = ['202.113.16.0/20', '202.113.224.0/19', '222.30.32.0/19'];
// 南开高频校园生态：飞书（移动门户/南开微应用/一卡通）、飞连 VPN、国内学术库与高校教学平台
const NANKAI_ECOSYSTEM_DOMAINS = [
  'feishucdn.com', 'feishupkg.com', 'feishu.net', 'larkoffice.com', 'bytednsdoc.com',
  'feilian.cn', 'seal.bytedance.com',
  'cnki.net', 'cnki.com.cn', 'wanfangdata.com.cn', 'cqvip.com',
  'chaoxing.com', 'xuexi365.com', 'duxiu.com', 'blyun.com', 'sslibrary.com', 'erya100.com',
  'yuketang.cn', 'xuetangx.com', 'ncpssd.org', 'ncpssd.cn', 'nstl.gov.cn',
];
const nankaiPatterns = () => NANKAI_DOMAINS.flatMap(d => [d, `*.${d}`]);
const guardRules = () => ['# QQ / 微信原生解析与共用媒体保护；不放行整个 qq.com / weixin.qq.com', ...DNS_HOSTS.map(h => `DOMAIN,${h},DIRECT`), ...MEDIA_SUFFIXES.map(h => `DOMAIN-SUFFIX,${h},DIRECT`)];
const realIP = () => [...DNS_HOSTS, ...MEDIA_SUFFIXES.flatMap(h => [h, `*.${h}`]), 'edu.cn', '*.edu.cn', ...nankaiPatterns()];
const ALI = r`^https?:\/\/(?:acs\.m\.taobao\.com|guide-acs\.m\.taobao\.com|(?:g-)?acs\.m\.goofish\.com|h5api\.m\.(?:taobao|goofish)\.com)\/(?:gw|h5)\/`;
const SPLASH = ALI + r`mtop\.taobao\.(?:idlecommerce\.splash|idle\.local\.splash|idle\.home\.welcome)(?:[./?]|$)`;
const TAO = `(?:${ALI}${r`mtop\.taobao\.wireless\.home\.splash\.awesome\.get(?:[/?]|$)`}|${r`^https:\/\/guide-acs\.m\.taobao\.com\/gw\/mtop\.taobao\.cloudvideo\.video\.query(?:[/?]|$)`})`;
const ALI_HOSTS = ['acs.m.taobao.com', 'guide-acs.m.taobao.com', 'acs.m.goofish.com', 'g-acs.m.goofish.com', 'h5api.m.taobao.com', 'h5api.m.goofish.com'];
// Xiaohongshu SR-only refresh (ref fmz200 2026-10): rnote.com backup API hosts,
// rec/so hosts, search hint/trending, generic note guide and user banner,
// ad-only CDN hosts. Comment-video download and detailfeed/preload stay untouched.
const XHS_ADS = ['ads-img-qc.xhscdn.com', 'ads-img-al.xhscdn.com', 'ads-video-al.xhscdn.com', 'ads-video-qc.xhscdn.com', 't-ads.xiaohongshu.com'];
const XHS_MITM = ['rec.xiaohongshu.com', 'so.xiaohongshu.com', 'edith.rnote.com', 'www.rnote.com', 'ci.rnote.com', 'so.rnote.com', 'rec.rnote.com'];
function xhsSR(u) {
  const H = r`(xiaohongshu|rnote)\.com`;
  u.rules = [...(u.rules || []), ...XHS_ADS.map(h => `DOMAIN,${h},REJECT`)];
  u.rewrites = [
    r`^https?:\/\/ci\.` + H + r`\/system_config\/watermark - reject-img`,
    r`^https?:\/\/edith\.` + H + r`\/api\/sns\/v1\/surprisebox\/(get_style|open|submit_action) - reject-dict`,
    r`^https?:\/\/edith\.` + H + r`\/api\/sns\/v\d+\/note\/guide\? - reject-dict`,
    r`^https?:\/\/edith\.` + H + r`\/api\/sns\/v\d+\/guide\/user_banner - reject-dict`,
    r`^https?:\/\/www\.` + H + r`\/api\/marketing\/box\/trigger\? - reject-dict`,
    r`^https?:\/\/www\.` + H + r`\/api\/sns\/(v\d+\/ads\/resource|v\d+\/hey\/\w+\/hey_gallery) - reject-dict`,
  ];
  u.scripts = u.scripts.map(s => ({ ...s, pattern: r`^https?:\/\/(edith|rec|www|so)\.` + H + r`\/api\/sns\/v\d+\/(note\/comment\/(list|sub_comments)|note\/(imagefeed|feed|videofeed|redtube|widgets|live_photo\/save|video\/save|detail)|interaction\/comment\/video\/download|homefeed|system_service\/(splash_config|config)|search\/(banner_list|hot_list|hint|trending|notes)|followfeed)` }));
  u.mitm = [...new Set([...(u.mitm || []), ...XHS_MITM])];
  return u;
}
function adapt(u) {
  u = { ...u, rules: Array.isArray(u.shadowrocketRules) ? u.shadowrocketRules : u.rules };
  if (u.id === 'zhihu') {
    // Block Zhihu HTTPDNS / direct-IP dispatch and MQTT push so splash ad requests
    // cannot bypass MITM on api.zhihu.com (ref fmz200 2026-11).
    u.rules = [...(u.rules || []),
      'DOMAIN,appcloud.zhihu.com,REJECT',
      'DOMAIN,appcloud2.in.zhihu.com,REJECT',
      'DOMAIN,mqtt.zhihu.com,REJECT',
      'DOMAIN,zxid-m.mobileservice.cn,REJECT',
      'IP-CIDR,103.41.167.237/32,REJECT,no-resolve',
      'IP-CIDR6,2402:4e00:1200:ed00:0:9089:6dac:96b6/128,REJECT,no-resolve',
    ];
    // Known ad-only answer/article bottom endpoints; do not blanket-block commercial_api.
    u.rewrites = [...(u.rewrites || []),
      // Known launch and promotion-popup endpoints, narrowly scoped to exact paths.
      // Popup endpoints can also carry other notices; no feed or account APIs blocked.
      r`^https?:\/\/api\.zhihu\.com\/commercial_api\/real_time_launch(?:_v\d+)?\/?(?:[?#]|$) - reject-dict`,
      r`^https?:\/\/api\.zhihu\.com\/commercial_api\/launch(?:_v\d+)?\/?(?:[?#]|$) - reject-dict`,
      r`^https?:\/\/api\.zhihu\.com\/ab\/api\/v1\/products\/zhihu\/platforms\/ios\/config - reject`,
      r`^https?:\/\/zhstatic\.zhihu\.com\/brand-ad - reject`,
      r`^https?:\/\/api\.zhihu\.com\/(?:root\/window|market\/popovers_v2|content-distribution-core\/bubble\/common\/settings)\/?(?:[?#]|$) - reject-dict`,
      r`^https?:\/\/api\.zhihu\.com\/commercial_api\/(?:answer|article)\/\d+\/bottom-v2\/?(?:[?#]|$) - reject-dict`,
      r`^https?:\/\/api\.zhihu\.com\/distribute\/rhea\/qa_ad_card\/h5\/recommendation\/?(?:[?#]|$) - reject-dict`,
    ];
    u.mitm = [...new Set([...(u.mitm || []).filter(h => h !== 'appcloud2.in.zhihu.com'), 'zhstatic.zhihu.com'])];
    u.scripts = u.scripts.map(s => ({ ...s, script: 'zhihu-sr.js', pattern: s.pattern
      .replace('|search\\/tabs', '|search\\/tabs|search\\/top_search\\/tabs\\/hot\\/items(?:[/?#]|$)')
      .replace('topstory\\/hot-lists', '(?:v4\\/)?topstory\\/hot-lists')
      .replace('|answers\\/\\d+', '|answers\\/(?:v2\\/)?\\d+')
      .replace('|articles\\/\\d+', '|articles\\/(?:v2\\/)?\\d+') }));
  }
  if (u.id === 'coolapk') {
    // SR-only: documented legacy /v6/dataList ad cards; keep Loon's script unchanged.
    u.scripts = u.scripts.map(s => ({ ...s, script: 'coolapk-sr.js', pattern: s.name === 'coolapk_feed'
      ? s.pattern.replace('v6\\/(main\\/', 'v6\\/(dataList(?:[/?#]|$)|main\\/') : s.pattern }));
  }
  if (u.id === 'xiaohongshu') {
    u.scripts = u.scripts.map(s => ({ ...s, script: 'xiaohongshu-sr.js', pattern: s.pattern.replace('(note\\/', '(note\\/comment\\/(list|sub_comments)|note\\/') }));
    u.desc += ' 小火箭额外处理评论与子评论的图片保存标记；不伪造无水印原图。';
    u = xhsSR(u);
  }
  if (u.id === 'taobao' || u.id === 'goofish') {
    u.desc = u.desc.replace(/首次启用后请删除重装[^。]+。?/, '') + ' 小火箭兼容多网关开屏响应，保留 MTop 信封；若仍出现离线缓存广告，可先清理应用内广告缓存。';
    u.rewrites = (u.rewrites || []).filter(line => !/idlecommerce\\.splash|idle\\.local\\.splash|idle\\.home\\.welcome/.test(line));
    u.mitm = [...new Set([...(u.mitm || []), ...ALI_HOSTS])];
    if (u.id === 'goofish') u.scripts = u.scripts.map(s => ({ ...s, script: 'goofish-sr.js', pattern: ALI + s.pattern.slice(s.pattern.indexOf('mtop')) }));
    const pattern = u.id === 'taobao' ? `(?:${TAO}|^https:\\/\\/poplayer\\.template\\.alibaba\\.com\\/[^/?]+\\.json(?:[?]|$))` : SPLASH;
    if (u.id === 'taobao') u.bodyRewrites = []; // No jq + script double-processing of the same response.
    u.scripts = [...(u.scripts || []),
      { name: `${u.id}_splash_cache`, type: 'request', pattern, script: 'ali-splash-sr.js' },
      { name: `${u.id}_splash_clean`, type: 'response', pattern, script: 'ali-splash-sr.js', maxSize: 2097152 }];
  }
  return u;
}
// Remove obsolete SR rejections now explicitly protected above (plus ByteDance mssdk/abtest
// which break Metasec signing & comment loading when blocked across all datacenters).
// Keep the shared ad source byte-identical for Loon.
const obsolete = new Set([
  'DOMAIN,dns.weixin.qq.com,REJECT',
  'DOMAIN,dns.weixin.qq.com.cn,REJECT',
  'DOMAIN,aedns.weixin.qq.com,REJECT',
  'DOMAIN-SUFFIX,wxsnsdy.wxs.qq.com,REJECT',
  'DOMAIN-SUFFIX,wxsnsdythumb.wxs.qq.com,REJECT',
  'DOMAIN-SUFFIX,abtest3-misc-lf.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,abtest-ch.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,mssdk3-normal-lf.zijieapi.com,REJECT',
]);
// Douyin / ByteDance ad, lead-form and telemetry hosts. Never touch feed,
// comment, video, image, live, Metasec (mssdk/sdfp), abtest or config hosts (feed cannot be MITM'd on 38.x).
// v3.3.8: user asked to kill everything killable at the network layer.
const DOUYIN_ADS = [
  'DOMAIN-SUFFIX,pangolin-sdk-toutiao.com,REJECT',
  'DOMAIN-SUFFIX,pangolin-sdk-toutiao-b.com,REJECT',
  'DOMAIN-SUFFIX,pangolin-sdk-toutiao1.com,REJECT',
  'DOMAIN-SUFFIX,pglstatp-toutiao.com,REJECT',
  'DOMAIN-SUFFIX,pangle-ads.com,REJECT',
  'DOMAIN-SUFFIX,byte-ads.com,REJECT',
  'DOMAIN-SUFFIX,oceanengine.com,REJECT',
  'DOMAIN-SUFFIX,ad.toutiao.com,REJECT',
  'DOMAIN-SUFFIX,ad.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,analytics.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,log.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,applog.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,toblog.ctobsnssdk.com,REJECT',
  'DOMAIN-SUFFIX,mon.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,apm.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,log0-misc-lf.amemv.com,REJECT',
  'DOMAIN-SUFFIX,mon0-misc-lf.amemv.com,REJECT',
  'DOMAIN-SUFFIX,logbk.amemv.com,REJECT',
  'DOMAIN-SUFFIX,ecombdapi.com,REJECT',
  'DOMAIN-SUFFIX,ecombdpage.com,REJECT',
  'DOMAIN-SUFFIX,ecombdimg.com,REJECT',
  'DOMAIN-SUFFIX,ecombdstatic.com,REJECT',
  'DOMAIN,ecomuser.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,render.ecombdpage.com,REJECT',
  'DOMAIN-SUFFIX,jinritemai.com,REJECT',
  'DOMAIN-SUFFIX,ec.snssdk.com,REJECT',
  'DOMAIN,pitaya.bytedance.com,REJECT',
  'DOMAIN-SUFFIX,polaris5-normal-zb.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,polaris.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,neptune-api.volces.com,REJECT',
  'DOMAIN-SUFFIX,wmzfylgdsz.com,REJECT',
  // --- v3.3.13 新增：穿山甲 (Pangle/CSJ) 与字节商业化归因补充 ---
  'DOMAIN-SUFFIX,csjplatform.com,REJECT',
  'DOMAIN-SUFFIX,pangolin.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,pangolin-dsp-toutiao.com,REJECT',
  'DOMAIN-SUFFIX,pglstatp-snssdk.com,REJECT',
  'DOMAIN-SUFFIX,ctobsnssdk.com,REJECT',
  // --- v3.3.13 新增：巨量引擎多机房 (hl/lf/lq/zb) 广告变体与投放追踪 ---
  'DOMAIN-SUFFIX,ads3-normal-hl.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,ads3-normal-lf.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,ads3-normal-lq.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,ads3-normal-zb.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,ads5-normal-hl.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,ads5-normal-lf.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,ads5-normal-lq.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,ads5-normal-zb.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,ad.amemv.com,REJECT',
  'DOMAIN-SUFFIX,ads.amemv.com,REJECT',
  'DOMAIN-SUFFIX,ad.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,ads.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,dsp.toutiao.com,REJECT',
  'DOMAIN-SUFFIX,dm.toutiao.com,REJECT',
  'DOMAIN-SUFFIX,track.toutiao.com,REJECT',
  'DOMAIN-SUFFIX,sm.toutiao.com,REJECT',
  'DOMAIN-SUFFIX,zlink.ugsdk.cn,REJECT',
  'DOMAIN-SUFFIX,activity-ag.awemeughun.com,REJECT',
  // --- v3.3.13 新增：字节商业化统计与扩展日志（放行 sdfp/mssdk/abtest 避免评论接口卡顿） ---
  'DOMAIN-SUFFIX,bds.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,extlog.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,log-hl.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,log-lf.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,log-lq.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,log-zb.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,mon-hl.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,mon-lf.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,mon-lq.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,mon-zb.snssdk.com,REJECT',
  // 抖音广告/归因补充：参考 douyin-lite 与 v2fly/domain-list-community；会影响字节系其他应用。
  'DOMAIN-SUFFIX,pangle.cn,REJECT',
  'DOMAIN-SUFFIX,pangle.io,REJECT',
  'DOMAIN-SUFFIX,oceanengine.cn,REJECT',
  'DOMAIN-SUFFIX,adshare.toutiao.com,REJECT',
  'DOMAIN-SUFFIX,shoppingads.cn,REJECT',
  'DOMAIN-SUFFIX,panplayable-toutiao.com,REJECT',
  'DOMAIN-SUFFIX,panplayable-toutiao-b.com,REJECT',
  'DOMAIN-SUFFIX,mcs.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,volceapplog.com,REJECT',
  'DOMAIN-SUFFIX,byteadverts.com,REJECT',
  'DOMAIN-SUFFIX,dig.bdurl.net,REJECT',
  'DOMAIN-SUFFIX,pangolin-dsp-toutiao-b.com,REJECT',
  'DOMAIN-SUFFIX,pangolin-hl.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,pangolin-lf.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,pangolin-lq.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,pglstatp-sdk-toutiao.com,REJECT',
  'DOMAIN-SUFFIX,pglstatp-snssdk-toutiao.com,REJECT',
  'DOMAIN-SUFFIX,pglstatp-toutiao-b.com,REJECT',
  'DOMAIN-SUFFIX,log.zijieapi.com,REJECT',
  'DOMAIN-KEYWORD,pangolin,REJECT',
  'DOMAIN-KEYWORD,pglstatp,REJECT',
  'DOMAIN-KEYWORD,panplayable-toutiao,REJECT',
  // 保留原有规则（附件要求）
  'DOMAIN-SUFFIX,temai.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,pangle-b.io,REJECT',
  'DOMAIN,lf-leads-fe-scm.bytecdn.com,REJECT',
  'DOMAIN,log0-misc-lf.amemv.com,REJECT',
  'DOMAIN,log0-misc-hl.amemv.com,REJECT',
  'DOMAIN,mon0-misc-lf.amemv.com,REJECT',
  'DOMAIN,logbk.amemv.com,REJECT',
  'DOMAIN,log-hl.snssdk.com,REJECT',
  'DOMAIN,xlog.snssdk.com,REJECT',
  'DOMAIN,mon.zijieapi.com,REJECT',
  'DOMAIN,os-mon.zijieapi.com,REJECT',
  'DOMAIN,mcs.zijieapi.com,REJECT',
  'DOMAIN,apmplus.volces.com,REJECT',
  'DOMAIN,gator.volces.com,REJECT',
  // 小游戏 / 小程序推广与字节游戏分发（全部采用 O(1) 后缀匹配，避免过多 KEYWORD 拖慢全局匹配）
  'DOMAIN-SUFFIX,bytemaimg.com,REJECT',
  'DOMAIN-SUFFIX,bytemastatic.com,REJECT',
  'DOMAIN-SUFFIX,minigame.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,microgame.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,microapp.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,microapp.bytedance.com,REJECT',
  'DOMAIN-SUFFIX,microapp.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,developer.toutiao.com,REJECT',
  'DOMAIN-SUFFIX,game.open-douyin.com,REJECT',
  'DOMAIN-SUFFIX,bytegame.com,REJECT',
  'DOMAIN-SUFFIX,bytedgame.com,REJECT',
  'DOMAIN-SUFFIX,nvsgames.cn,REJECT',
  'DOMAIN-SUFFIX,nvsgames.com,REJECT',
  'DOMAIN-KEYWORD,ads3-normal,REJECT',
  'DOMAIN-KEYWORD,ads5-normal,REJECT',
  'DOMAIN-KEYWORD,polaris3-normal,REJECT',
  'DOMAIN-KEYWORD,polaris5-normal,REJECT',
  'DOMAIN-KEYWORD,minigame3-normal,REJECT',
  'DOMAIN-KEYWORD,minigame5-normal,REJECT',
  'DOMAIN-KEYWORD,log0-misc,REJECT',
  'DOMAIN-KEYWORD,log3-misc,REJECT',
  'DOMAIN-KEYWORD,mon0-misc,REJECT',
  'DOMAIN-KEYWORD,mon3-misc,REJECT',
  'DOMAIN-KEYWORD,-ad-sign.byteimg.com,REJECT',
];
// Pinduoduo: user decision on Shadowrocket — no rewrite / jq / MITM / reject / explicit
// routing at all (it loaded slowly and had little ads). Domains fall through to the
// China_Domain set / GEOIP and stay DIRECT. Loon keeps its baseline plugin.
const SR_DROPPED = new Set(['pdd']);
const PDD = /(?:^|[.,(])(?:pinduoduo\.com|pinduoduo\.net|pddpic\.com|pddugc\.com|yangkeduo\.com)(?:[,)]|$)|com\.xunmeng\.pinduoduo/i;
// 超级课程表旧版广告接口及直连 IP：参考 fmz200 / jinlvei 的公开规则。
// 仅处理广告路径，不封整个业务域名或 IP；实际版本是否命中需在设备上确认。
const SUPER_SCHEDULE = {
  id: 'super-schedule-sr',
  name: '超级课程表广告接口',
  moduleFile: false,
  rules: [],
  rewrites: [
    r`^https?:\/\/ad\.myfriday\.cn\/d\/json\/1\.1(?:[/?]|$) - reject-dict`,
    r`^https?:\/\/182\.92\.244\.70\/d\/json(?:[/?]|$) - reject-dict`,
  ],
  scripts: [],
  mitm: ['ad.myfriday.cn', '182.92.244.70'],
};
const srUnits = apps => [...apps.filter(u => !SR_DROPPED.has(u.id)).map(adapt), SUPER_SCHEDULE];
const filterAdRules = lines => [...lines.filter(line => !obsolete.has(line.trim()) && !PDD.test(line)), ...DOUYIN_ADS];
// Notion goes through the proxy on Shadowrocket (user decision); Loon keeps its baseline.
const NOTION = ['notion.so', 'notion.site', 'notion.com', 'notion-static.com', 'notionusercontent.com'];
const NOTION_EXTRA = ['DOMAIN-SUFFIX,notion.new,PROXY', 'DOMAIN-SUFFIX,makenotion.com,PROXY',
  'DOMAIN,prod-files-secure.s3.us-west-2.amazonaws.com,PROXY', 'DOMAIN,http-inputs-notion.splunkcloud.com,PROXY'];
function notionProxy(lines) {
  const out = [];
  for (const line of lines) {
    const t = line.trim();
    if (/^#\s*Notion /.test(t)) { out.push('# Notion 走代理'); continue; }
    const m = t.match(/^DOMAIN-SUFFIX,([^,]+),DIRECT$/);
    if (m && NOTION.includes(m[1])) {
      out.push(`DOMAIN-SUFFIX,${m[1]},PROXY`);
      if (m[1] === NOTION[NOTION.length - 1]) out.push(...NOTION_EXTRA);
      continue;
    }
    out.push(line);
  }
  return out;
}
// 国际版 B 站（Bstation）：接口、静态资源与 Akamai 视频 CDN 原先分散在「哔哩哔哩」、Global(PROXY) 与兜底，
// 某个代理节点超时就会加载失败。小火箭统一交给「哔哩国际」组：默认直连（用户决策），可选 fallback 自动换节点。
const BILI_INTL = ['DOMAIN-SUFFIX,bilibili.tv', 'DOMAIN-SUFFIX,biliintl.com', 'DOMAIN-SUFFIX,biliintl.co', 'DOMAIN-SUFFIX,bstarstatic.com',
  'DOMAIN,p-bstarstatic.akamaized.net', 'DOMAIN,upos-bstar-mirrorakam.akamaized.net', 'DOMAIN,upos-bstar1-mirrorakam.akamaized.net'].map(x => `${x},哔哩国际`);
function biliIntl(lines) {
  const out = [];
  for (const line of lines) {
    const t = line.trim();
    if (/^#\s*哔哩哔哩（含国际版/.test(t)) { out.push('# 哔哩哔哩国际版：全部域名统一走「哔哩国际」（默认直连，可选自动切换节点）', ...BILI_INTL, '# 哔哩哔哩'); continue; }
    if (/^DOMAIN-SUFFIX,(bilibili\.tv|biliintl\.com),哔哩哔哩$/.test(t)) continue;
    out.push(line);
  }
  return out;
}
// -------------------- v3.3.18：SR 专用分流完善（Loon 基线不动） --------------------
// 参考来源：
//   - v2fly/domain-list-community (18comic / missav / pornhub / ehentai / picacg / jable / javdb / javbus / openai / anthropic / google-deepmind / xai / cursor / dlsite / kemono / coomer)
//   - hect0x7/JMComic-Crawler-Python v2.7.16 (APK 2.1.15 内置 API / 图床 / 域名发现地址)
//   - blackmatrix7/ios_rule_script (Pixiv / EHGallery / Picacg / Discord / Twitch / Riot / Docker / Vercel / Cloudflare)
//   - Repcz/Tool (AI.list / Porn.list / Reddit.list) & zijinan/Loon-rule (MissAV.list)
//   - MetaCubeX/meta-rules-dat classical (18comic / missav / pornhub，合计 < 2 KiB；raw 地址避免 jsDelivr 150 MB 仓库上限报错)
const METACUBEX_BASE = 'https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/geo/geosite/classical';

const AI_GEMINI_EXTRA = [
  'DOMAIN-SUFFIX,gemini.google,Gemini',
  'DOMAIN-SUFFIX,gemini.gstatic.com,Gemini',
  'DOMAIN-SUFFIX,ai.studio,Gemini',
  'DOMAIN-SUFFIX,notebook.google,Gemini',
  'DOMAIN-SUFFIX,notebook.google.com,Gemini',
  'DOMAIN-SUFFIX,jules.google,Gemini',
  'DOMAIN-SUFFIX,jules.google.com,Gemini',
  'DOMAIN-SUFFIX,labs.google,Gemini',
  'DOMAIN-SUFFIX,labs.google.com,Gemini',
  'DOMAIN,cloudaicompanion.googleapis.com,Gemini',
  'DOMAIN,cloudcode-pa.googleapis.com,Gemini',
  'DOMAIN,daily-cloudcode-pa.googleapis.com,Gemini',
  'DOMAIN,daily-cloudcode-pa.sandbox.googleapis.com,Gemini',
  'DOMAIN,aicode.googleapis.com,Gemini',
  'DOMAIN,aida.googleapis.com,Gemini',
  'DOMAIN,aisandbox-pa.googleapis.com,Gemini',
  'DOMAIN,alkalicore-pa.clients6.google.com,Gemini',
  'DOMAIN,robinfrontend-pa.googleapis.com,Gemini',
  'DOMAIN,notebooklm-pa.googleapis.com,Gemini',
  'DOMAIN,notebooklm.googleapis.com,Gemini',
  'DOMAIN-SUFFIX,antigravity.google,Gemini',
  'DOMAIN-SUFFIX,antigravity.google.com,Gemini',
  'DOMAIN-SUFFIX,antigravity.goog,Gemini',
  'DOMAIN-SUFFIX,antigravity-unleash.goog,Gemini',
  'DOMAIN,antigravity.googleapis.com,Gemini',
  'DOMAIN,antigravity-pa.googleapis.com,Gemini',
  'DOMAIN,businessaicode.googleapis.com,Gemini',
  'DOMAIN,aiplatform.googleapis.com,Gemini',
  'DOMAIN-SUFFIX,g.ai,Gemini',
];
const AI_OPENAI_EXTRA = [
  'DOMAIN-SUFFIX,ai.com,OpenAI',
  'DOMAIN-SUFFIX,chatgpt.site,OpenAI',
  'DOMAIN-SUFFIX,oaistatsig.com,OpenAI',
  'DOMAIN-SUFFIX,openai.org,OpenAI',
  'DOMAIN-SUFFIX,crixet.com,OpenAI',
  'DOMAIN,openaiapi-site.azureedge.net,OpenAI',
  'DOMAIN,openaicom.imgix.net,OpenAI',
  'DOMAIN-SUFFIX,chatgpt.livekit.cloud,OpenAI',
  'DOMAIN-SUFFIX,host.livekit.cloud,OpenAI',
  'DOMAIN-SUFFIX,turn.livekit.cloud,OpenAI',
];
const AI_CLAUDE_EXTRA = [
  // 修复 20-ai.list 中 claude.usercontent.com 漏匹配 bridge.claudeusercontent.com 等子域的问题
  'DOMAIN-SUFFIX,claudeusercontent.com,Claude',
  'DOMAIN-SUFFIX,claude.com,Claude',
  'DOMAIN-SUFFIX,clau.de,Claude',
  'DOMAIN-SUFFIX,claude.site,Claude',
  'DOMAIN-SUFFIX,claude.app,Claude',
  'DOMAIN-SUFFIX,claude.dev,Claude',
  'DOMAIN-SUFFIX,claude.new,Claude',
  'DOMAIN-SUFFIX,claudemcpclient.com,Claude',
  'DOMAIN-SUFFIX,claudemcpcontent.com,Claude',
  'DOMAIN-SUFFIX,ant.dev,Claude',
];
const AI_XAI_EXTRA = [
  'DOMAIN-SUFFIX,grokbot.com,AI',
  'DOMAIN-SUFFIX,grokipedia.com,AI',
];
const AI_TOOLS_EXTRA = [
  'DOMAIN-SUFFIX,cursor-cdn.com,AI',
  'DOMAIN-SUFFIX,cursorvm.com,AI',
  'DOMAIN-SUFFIX,windsurf.com,AI',
  'DOMAIN-SUFFIX,zed.dev,AI',
  'DOMAIN-SUFFIX,opencode.ai,AI',
  'DOMAIN-SUFFIX,dify.ai,AI',
  'DOMAIN-SUFFIX,openart.ai,AI',
  'DOMAIN-SUFFIX,clipdrop.co,AI',
  'DOMAIN,api.jetbrains.ai,AI',
  'DOMAIN,gateway.ai.cloudflare.com,AI',
];

// Z-Library (zlib) 官方主域、历史/轮换镜像、单点登录与下载 CDN（参考 v2fly/domain-list-community 与 r/zlibrary）
const ZLIBRARY_DOMAINS = [
  'z-lib.sk', 'z-lib.gd', 'z-lib.fm', 'z-lib.gl', 'z-lib.gs', 'z-lib.id', 'z-lib.io', 'z-lib.is',
  'z-lib.do', 'z-lib.li', 'z-lib.fo', 'z-lib.by', 'z-lib.org', 'z-lib.cc', 'z-lib.cx', 'z-lib.mx',
  'z-lib.rs', 'z-lib.club',
  'z-library.sk', 'z-library.se', 'z-library.rs', 'z-library.do', 'z-library.ec', 'z-library.co',
  'z-library.cc', 'z-library.org', 'z-library.gs', 'z-library.id', 'z-library.bz',
  'zlib.pub', 'zlib.by', 'zlib.ee', 'zlib.re', 'zlib.se', 'zlib.li', 'zlib.rs', 'zlib.is',
  'zlib.to', 'zlib.cc', 'zlib.org', 'zlib.io', 'zlib.life', 'zlibcdn.com', 'zlibcdn2.com',
  'singlelogin.re', 'singlelogin.se', 'singlelogin.rs', 'singlelogin.me', 'singlelogin.app', 'singlelogin.site',
  '1lib.sk', '1lib.domains', '1lib.cloud', '1lib.cz', '1lib.education', '1lib.eu', '1lib.limited',
  '1lib.pl', '1lib.to', '1lib.tw', '1lib.us', '2lib.org', '3lib.net',
  'art1lib.com', 'de1lib.org', 'hk1lib.org', 'ma1lib.org', 'sg1lib.org',
  'go-to-library.sk', 'go-to-zlibrary.se', 'z-access.sk', 'articles.sk', 'dln1.ncdn.ec',
  'libsolutions.app', 'libsolutions.domains', 'libsolutions.net',
  'b-ok.cc', 'b-ok.org', 'b-ok.global', 'b-ok.asia', 'b-ok.africa',
  'book4you.org', 'bookfi.net', 'booksc.eu', 'booksc.me', 'booksc.org', 'booksc.xyz',
  'bookshome.info', 'bookshome.net', 'bookshome.world',
];

const ACADEMIC_EXTRA = [
  'DOMAIN-SUFFIX,biomedcentral.com,PROXY',
  'DOMAIN-SUFFIX,europepmc.org,PROXY',
  'DOMAIN-SUFFIX,biostars.org,PROXY',
  'DOMAIN-SUFFIX,bioinformatics.org,PROXY',
  'DOMAIN-SUFFIX,protocols.io,PROXY',
  'DOMAIN-SUFFIX,figshare.com,PROXY',
  'DOMAIN-SUFFIX,datadryad.org,PROXY',
  'DOMAIN-SUFFIX,openalex.org,PROXY',
  'DOMAIN-SUFFIX,crossref.org,PROXY',
  'DOMAIN-SUFFIX,doi.org,PROXY',
  'DOMAIN-SUFFIX,scilit.net,PROXY',
  'DOMAIN-SUFFIX,annas-archive.org,PROXY',
  'DOMAIN-SUFFIX,annas-archive.se,PROXY',
  'DOMAIN-SUFFIX,annas-archive.li,PROXY',
  '# Z-Library (zlib) 全域名、镜像与下载 CDN 走代理',
  ...ZLIBRARY_DOMAINS.map((d) => `DOMAIN-SUFFIX,${d},PROXY`),
  `RULE-SET,${METACUBEX_BASE}/z-library.list,PROXY`,
];

const PIXIV_EXTRA = ['pixiv.co.jp', 'pixiv.org', 'pixiv.me', 'pixiv.cat'].map((d) => `DOMAIN-SUFFIX,${d},PROXY`);
const TWITCH_EXTRA = ['twitchcdn.net', 'twitchsvc.net', 'ext-twitch.tv', 'live-video.net'].map((d) => `DOMAIN-SUFFIX,${d},PROXY`);
const REDDIT_EXTRA = ['reddituploads.com', 'redditmail.com', 'reddit.app.link', 'redditstatus.com'].map((d) => `DOMAIN-SUFFIX,${d},PROXY`);
const DISCORD_EXTRA = ['discordcdn.com', 'dis.gd', 'discord.co', 'discord.design', 'discord.dev', 'discordstatus.com', 'discord-activities.com', 'discordactivities.com', 'discordsays.com'].map((d) => `DOMAIN-SUFFIX,${d},PROXY`);
const RIOT_EXTRA = ['playvalorant.com', 'pvp.net', 'rgpub.io', 'riotcdn.net', 'lolesports.com', 'riot.com', 'riot.net', 'riot-games.com'].map((d) => `DOMAIN-SUFFIX,${d},游戏平台`);

const DEV_CLOUD_EXTRA = [
  'github.io', 'gitlab.io', 'ghcr.io', 'gcr.io', 'quay.io', 'dockerhub.com',
  'pages.dev', 'r2.dev', 'trycloudflare.com', 'cloudflarestorage.com', 'cloudflareinsights.com', 'cloudflare.net',
  'nextjs.org', 'turborepo.org', 'vercel-dns.com', 'vusercontent.net',
  'pnpm.io', 'yarnpkg.com', 'bun.sh', 'nodejs.org', 'jsr.io', 'docs.rs', 'pkg.go.dev', 'astral.sh',
  'kaggle.com', 'wandb.ai', 'ngrok.com', 'ngrok-free.app', 'ts.net', 'zerotier.com',
  'neon.tech', 'upstash.com', 'planetscale.com', 'turso.tech', 'convex.dev', 'prisma.io',
  'resend.com', 'clerk.com', 'sentry.io',
  'jetbrains.com', 'jetbrains.net', 'jetbrains.org', 'jetbrains.dev', 'kotlinlang.org',
].map((d) => `DOMAIN-SUFFIX,${d},PROXY`);

// 禁漫天堂 (JMComic / 18Comic) 全量域名：网页镜像 + App API + 图床 CDN + 动态域名发现接口
const JMCOMIC_DOMAINS = [
  // 网页端与永久跳转/发布页
  '18comic-god.cc', '18comic-god.club', '18comic-god.xyz',
  '18comic.cc', '18comic.company', '18comic.ink', '18comic.org', '18comic.vip',
  'jm-comic2.cc', 'jm18c-bbm.cc', 'jm18c-bbm.net', 'jm18c-uoi.net',
  'jm365.work', 'jm365.xyz', 'jmcomicgo.org',
  'jmcomic-fb.vip', 'jmcomic-zzz.one', 'jmcomic-zzz.org',
  'jmcomic.group', 'jmcomic.ltd', 'jmcomic.me', 'jmcomic.mobi', 'jmcomic.moe', 'jmcomic.rocks',
  'jmcomic1.city', 'jmcomic1.me', 'jmcomic1.mobi', 'jmcomic1.rocks', 'jmcomic2.moe',
  // App API、图片 CDN 与节点（不含品牌关键词，必须显式覆盖）
  'asjmapihost.cc', 'cdnblackmyth.club', 'cdnmhws.cc', 'cdnmhwscc.vip', 'cdnuc.vip',
  'cdnutc.club', 'cdnutc.cc', 'cdnutc.me', 'cdngwc.net', 'cdngwc.club', 'cdngwc.cc',
  'cdnbtd.cc', 'cdnhjk.net', 'cdnxxx-proxy.co', 'cdnxxx-proxy.xyz',
  'jmdanjonproxy.vip', 'jmdanjonproxy.xyz',
  'jmapibranch1.cc', 'jmapibranch2.cc', 'jmapibranch3.cc',
  'jmapinode.biz', 'jmapinode.vip', 'jmapinode.xyz',
  'jmapinode1.top', 'jmapinode2.top', 'jmapinode3.top',
  'jmapinodeudzn.net', 'jmapinodeudzn.xyz',
  'jmapiproxy1.cc', 'jmapiproxy1.monster', 'jmapiproxy2.cc', 'jmapiproxy3.cc', 'jmapiproxy4.cc', 'jmapiproxyxxx.vip',
];
const JMCOMIC_DISCOVERY_HOSTS = [
  'rup4a04-c01.tos-ap-southeast-1.bytepluses.com',
  'rup4a04-c02.tos-cn-hongkong.bytepluses.com',
  'rup4a04-c03.tos-cn-beijing.bytepluses.com.cn',
];
// MissAV 主站、镜像、视频/封面 CDN 与推荐接口（排除广告/跳转域）
const MISSAV_DOMAINS = [
  'missav.ai', 'missav.com', 'missav.live', 'missav.uno', 'missav.vip', 'missav.ws', 'missav123.com',
  'surrit.com', 'fourhoi.com', 'recombee.com',
];
// Pornhub 主站、地区镜像、Premium 与静态/视频 CDN（排除广告网络 trafficjunky）
const PORNHUB_DOMAINS = [
  'pornhub.com', 'pornhub.org', 'pornhub.net', 'pornhubpremium.com',
  'pornhub-deutsch.net', 'pornhubdeutsch.net', 'pornhubapparel.com',
  'porngub.com', 'phncdn.com', 'phprcdn.com', 'gaytube.com',
];
// 同生态精简补全（漫画/同人/里番/主流成人视频，全 O(1) 后缀匹配，不引入 190KB category-porn）
const ADULT_ACG_COMPANIONS = [
  // E-Hentai / ExHentai
  'e-hentai.org', 'exhentai.org', 'ehgt.org', 'ehwiki.org', 'ehtracker.org', 'hath.network', 'hentaiathome.net', 'hentaiverse.org',
  // PicACG (哔咔)
  'picacomic.com', 'picacomic.xyz', 'picacgp.com', 'picacgy.com', 'picacn.xyz',
  'bikaa.xyz', 'bikac.xyz', 'bikaios.xyz', 'manhuabika.com', 'wikawika.xyz', 'diwodiwo.xyz',
  // 同人 / 本子 / 里番 / 画师赞助
  'nhentai.net', 'nhentai.com', 'wnacg.com', 'wnacg.org', 'hitomi.la',
  'hanime.tv', 'hanime1.me', 'hanime1.com', 'hanimeone.me',
  'kemono.su', 'kemono.cr', 'kemono.party', 'coomer.su', 'coomer.st', 'coomer.party',
  'dlsite.com', 'dlsite.jp', 'dlsite.com.tw', 'dlsitestudio.com', 'dlaf.jp', 'chobit.cc', 'ci-en.jp', 'ci-en.net',
  // MissAV / Pornhub 同生态视频与索引
  'jable.tv', 'cdnlab.live', 'mushroomtrack.com',
  'javdb.com', 'jav.app', 'jdbimgs.com', 'jdbstatic.com',
  'javbus.com', 'javbus.co', 'javbus22.com', 'javcdn.cc', 'netflav.com',
  'xvideos.com', 'xvideos-cdn.com', 'xnxx.com', 'xnxx-cdn.com',
  'xhamster.com', 'xhcdn.com', 'spankbang.com', 'sb-cd.com',
  'redtube.com', 'rdtcdn.com', 'youporn.com', 'ypncdn.com',
  'chaturbate.com', 't66y.com',
];

const ADULT_PROXY_RULES = [
  '# 禁漫天堂 (JMComic / 18Comic) 全域名走代理',
  ...JMCOMIC_DOMAINS.map((d) => `DOMAIN-SUFFIX,${d},PROXY`),
  ...JMCOMIC_DISCOVERY_HOSTS.map((h) => `DOMAIN,${h},PROXY`),
  `RULE-SET,${METACUBEX_BASE}/18comic.list,PROXY`,
  '# MissAV 全域名与视频 CDN / 推荐接口走代理（排除广告与跳转域）',
  ...MISSAV_DOMAINS.map((d) => `DOMAIN-SUFFIX,${d},PROXY`),
  'DOMAIN,client-rapi-missav.recombee.com,PROXY',
  `RULE-SET,${METACUBEX_BASE}/missav.list,PROXY`,
  '# Pornhub 全域名与媒体 CDN 走代理（排除广告网络 trafficjunky）',
  ...PORNHUB_DOMAINS.map((d) => `DOMAIN-SUFFIX,${d},PROXY`),
  `RULE-SET,${METACUBEX_BASE}/pornhub.list,PROXY`,
  '# ACG / 漫画 / 同生态站点精简补全（O(1) 后缀匹配，不引入巨量规则集）',
  ...ADULT_ACG_COMPANIONS.map((d) => `DOMAIN-SUFFIX,${d},PROXY`),
  'IP-CIDR,178.175.128.0/21,PROXY,no-resolve',
];

// 轮换镜像兜底关键词：主配置中放在 90-domestic 之后、Lan/China_Domain/GEOIP 之前，
// 确保所有高频国内流量先在 O(1) 后缀表中命中，零额外关键词扫描开销。
const ADULT_MIRROR_KEYWORDS = [
  '# 禁漫 / MissAV / Pornhub / Z-Library 轮换镜像兜底关键词（置于国内核心规则之后，不影响国内请求性能）',
  'DOMAIN-KEYWORD,18comic,PROXY',
  'DOMAIN-KEYWORD,jmcomic,PROXY',
  'DOMAIN-KEYWORD,jm-comic,PROXY',
  'DOMAIN-KEYWORD,jmapiproxy,PROXY',
  'DOMAIN-KEYWORD,jmapinode,PROXY',
  'DOMAIN-KEYWORD,missav,PROXY',
  'DOMAIN-KEYWORD,pornhub,PROXY',
  'DOMAIN-KEYWORD,z-lib,PROXY',
  'DOMAIN-KEYWORD,zlibrary,PROXY',
  'DOMAIN-KEYWORD,singlelogin,PROXY',
  'DOMAIN-KEYWORD,zlibcdn,PROXY',
  'DOMAIN-KEYWORD,zlib,PROXY',
];

function applyAiExtras(lines) {
  const out = [];
  for (const line of lines) {
    const t = line.trim();
    if (t === 'DOMAIN,oauthaccountmanager.googleapis.com,Gemini') { out.push(line, ...AI_GEMINI_EXTRA); continue; }
    if (t === 'DOMAIN,platform.openai.com,OpenAI') { out.push(line, ...AI_OPENAI_EXTRA); continue; }
    if (t === 'DOMAIN-SUFFIX,claude.usercontent.com,Claude') { out.push(line, ...AI_CLAUDE_EXTRA); continue; }
    if (t === 'DOMAIN,api.x.ai,AI') { out.push(line, ...AI_XAI_EXTRA); continue; }
    if (t === 'DOMAIN-SUFFIX,codeium.com,AI') { out.push(line, ...AI_TOOLS_EXTRA); continue; }
    out.push(line);
  }
  return out;
}

const GOOGLE_TLD_EXTRA = [
  // Google 自有品牌顶级域（如 *.google / *.goog）：未单列的新服务不再落入漏网之鱼（默认 DIRECT）
  'DOMAIN-SUFFIX,google,谷歌服务',
  'DOMAIN-SUFFIX,goog,谷歌服务',
];

// 校园网 IP 认证类国际期刊、出版商与文献检索库：
// 在南开校园网内走「学术文献」（默认 DIRECT）以保留图书馆机构 IP 免费下载 PDF 权限；校外可一键切 PROXY。
const ACADEMIC_JOURNAL_DOMAINS = new Set([
  'nature.com', 'springernature.com', 'science.org', 'aaas.org', 'cell.com', 'thelancet.com',
  'pnas.org', 'nejm.org', 'sciencedirect.com', 'elsevier.com', 'springer.com', 'springerlink.com',
  'wiley.com', 'tandfonline.com', 'oup.com', 'academic.oup.com', 'cambridge.org', 'frontiersin.org',
  'mdpi.com', 'plos.org', 'acs.org', 'rsc.org', 'ieee.org', 'acm.org', 'iop.org', 'aip.org', 'aps.org',
  'annualreviews.org', 'bmj.com', 'jamanetwork.com', 'webofscience.com', 'clarivate.com', 'scopus.com',
  'biomedcentral.com', 'doi.org', 'crossref.org',
]);
const ACADEMIC_JOURNAL_EXTRA = [
  'sagepub.com', 'jstor.org', 'proquest.com', 'ebscohost.com', 'ebsco.com', 'emerald.com',
  'karger.com', 'degruyter.com', 'spiedigitallibrary.org', 'optica.org', 'osapublishing.org',
  'siam.org', 'ams.org', 'worldscientific.com', 'royalsocietypublishing.org', 'embopress.org',
  'cshlp.org', 'biologists.com', 'jbc.org', 'ahajournals.org', 'asm.org', 'microbiologyresearch.org',
  'rsc-cdn.org', 'wiley-vch.de', 'els-cdn.com',
];

function applyAcademicGroup(lines) {
  const out = [];
  let extraInserted = false;
  for (const line of lines) {
    const t = line.trim();
    const m = t.match(/^DOMAIN-SUFFIX,([^,]+),PROXY$/);
    if (m && ACADEMIC_JOURNAL_DOMAINS.has(m[1])) {
      out.push(`DOMAIN-SUFFIX,${m[1]},学术文献`);
      if (!extraInserted && m[1] === 'jamanetwork.com') {
        out.push('# 南开图书馆常见订阅出版商与文献 CDN（默认直连走校园网 IP 认证，校外可一键切代理）', ...ACADEMIC_JOURNAL_EXTRA.map((d) => `DOMAIN-SUFFIX,${d},学术文献`));
        extraInserted = true;
      }
      continue;
    }
    out.push(line);
  }
  return out;
}

// 抖音核心接口 / 评论区头像 / 表情图床 / UI 资源显式直连（不依赖远程 DouYin.list，避免穿透到关键词/GEOIP 拖慢评论加载）
const DOUYIN_CORE_DIRECT = [
  'amemv.com', 'douyinpic.com', 'douyinvod.com', 'douyinstatic.com', 'idouyinvod.com',
  'byteimg.com', 'bytegecko.com', 'byteeffecttos.com', 'bytecdn.cn', 'zjcdn.com',
].map((d) => `DOMAIN-SUFFIX,${d},DIRECT`);

function applyOverseasExtras(lines, { includeKeywords = false } = {}) {
  const out = [];
  for (const line of lines) {
    const t = line.trim();
    if (t === 'DOMAIN-SUFFIX,anticheatexpert.com,DIRECT') {
      out.push(
        line,
        '# 南开大学校园网相关域名、CERNET 公网段与高频校园生态直连',
        ...NANKAI_DOMAINS.map((d) => `DOMAIN-SUFFIX,${d},DIRECT`),
        ...NANKAI_CIDRS.map((c) => `IP-CIDR,${c},DIRECT,no-resolve`),
        ...NANKAI_ECOSYSTEM_DOMAINS.map((d) => `DOMAIN-SUFFIX,${d},DIRECT`),
      );
      continue;
    }
    if (t === 'DOMAIN-SUFFIX,douyin.com,DIRECT') { out.push(line, ...DOUYIN_CORE_DIRECT); continue; }
    if (t === 'DOMAIN-SUFFIX,sci-hub.ru,PROXY') { out.push(line, ...ACADEMIC_EXTRA); continue; }
    if (t === 'DOMAIN-SUFFIX,fanbox.cc,PROXY') { out.push(line, ...PIXIV_EXTRA); continue; }
    if (t === 'DOMAIN-SUFFIX,jtvnw.net,PROXY') { out.push(line, ...TWITCH_EXTRA); continue; }
    if (t === 'DOMAIN-SUFFIX,redditmedia.com,PROXY') { out.push(line, ...REDDIT_EXTRA); continue; }
    if (t === 'DOMAIN-SUFFIX,discord.media,PROXY') { out.push(line, ...DISCORD_EXTRA); continue; }
    if (t === 'DOMAIN-SUFFIX,valorantesports.com,游戏平台') { out.push(line, ...RIOT_EXTRA); continue; }
    if (t === 'DOMAIN-SUFFIX,monday.com,PROXY') { out.push(line, ...DEV_CLOUD_EXTRA); continue; }
    if (t === 'DOMAIN-SUFFIX,withgoogle.com,谷歌服务') { out.push(line, ...GOOGLE_TLD_EXTRA); continue; }
    if (t === 'DOMAIN-SUFFIX,coingecko.com,PROXY') { out.push(line, '', ...ADULT_PROXY_RULES); continue; }
    out.push(line);
  }
  if (includeKeywords) out.push('', ...ADULT_MIRROR_KEYWORDS);
  return out;
}

function applyMirrorKeywords(lines) {
  const out = [];
  let inserted = false;
  for (const line of lines) {
    if (!inserted && line.trim().includes('/Lan/Lan.list,DIRECT')) {
      out.push(...ADULT_MIRROR_KEYWORDS, '');
      inserted = true;
    }
    out.push(line);
  }
  if (!inserted) out.push('', ...ADULT_MIRROR_KEYWORDS);
  return out;
}

// jsDelivr currently returns 403 for this single list; SR uses the verified
// upstream raw endpoint. Leave Loon's shared list and emitted files unchanged.
function routing(lines) {
  const expanded = applyMirrorKeywords(applyAcademicGroup(applyOverseasExtras(applyAiExtras(biliIntl(notionProxy(lines))))));
  return [...guardRules(), ...expanded.filter(line => !(/^DOMAIN-SUFFIX,[^,]+,DIRECT$/.test(line.trim()) && PDD.test(line)) && !/^#.*拼多多/.test(line.trim())).map(line => line.replace('https://cdn.jsdelivr.net/gh/blackmatrix7/ios_rule_script@master/rule/Shadowrocket/DouYin/DouYin.list', 'https://raw.githubusercontent.com/blackmatrix7/ios_rule_script/master/rule/Shadowrocket/DouYin/DouYin.list').replace('# 兜底：境外未知流量走代理（懒人版可在「漏网之鱼」组一键切回 DIRECT）', '# 兜底：未命中规则的流量默认直连（懒人版可在「漏网之鱼」组切换）'))];
}
module.exports = {
  routing, biliIntl, BILI_INTL, filterAdRules, srUnits, SR_DROPPED, PDD, notionProxy,
  DOUYIN_ADS, NOTION, NOTION_EXTRA, adapt, guardRules, realIP, MEDIA_SUFFIXES, DNS_HOSTS,
  NANKAI_DOMAINS, NANKAI_CIDRS, NANKAI_ECOSYSTEM_DOMAINS, nankaiPatterns, ZLIBRARY_DOMAINS,
  ACADEMIC_JOURNAL_DOMAINS, ACADEMIC_JOURNAL_EXTRA, applyAcademicGroup,
  applyAiExtras, applyOverseasExtras, applyMirrorKeywords,
  JMCOMIC_DOMAINS, JMCOMIC_DISCOVERY_HOSTS, MISSAV_DOMAINS, PORNHUB_DOMAINS,
  ADULT_ACG_COMPANIONS, ADULT_MIRROR_KEYWORDS,
};
