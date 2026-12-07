'use strict';
// Client-specific fixes. Never feed these overrides into the Loon builder.
const V2FLY = require('./sr-data/v2fly-routing.json');
const r = String.raw;

const MEDIA_SUFFIXES = ['qpic.cn', 'qlogo.cn', 'wx.qq.com', 'wxapp.tc.qq.com', 'vweixinf.tc.qq.com', 'vweixinthumb.tc.qq.com', 'up-hl.3g.qq.com', 'yun-hl.3g.qq.com', 'wx.gtimg.com', 'wxs.qq.com'];
const DNS_HOSTS = ['dns.weixin.qq.com', 'dns.weixin.qq.com.cn', 'aedns.weixin.qq.com'];

// 百度通行证与贴吧风控保护：防止误拦触发贴吧循环掉登录 / 网络不给力
const BAIDU_AUTH_HOSTS = [
  'passport.baidu.com',
  'wappass.baidu.com',
  'passport.bdimg.com',
  'ppui-static-wap.cdn.bcebos.com',
  'sofire.baidu.com',
  'miao.baidu.com',
  'entry.baidu.com',
  'fxgate.baidu.com',
  'dlswbr.baidu.com',
];

// 酷安冷启动依赖与字节 TNC 配置服务：避免 SDK 握手失败引发重试风暴与启动卡死
const COOLAPK_STARTUP_HOSTS = [
  'baichuan-sdk.alicdn.com',
  'nbsdk-baichuan.alicdn.com',
  'baichuan-sdk.taobao.com',
  'mazu.m.qq.com',
  'tmfmazu.m.qq.com',
  'ios.bugly.qq.com',
  'tnc0-aliec2.zijieapi.com',
  'tnc0-alisc1.zijieapi.com',
  'tnc0-bjlgy.zijieapi.com',
  'tnc3-aliec2.zijieapi.com',
  'tnc3-alisc1.zijieapi.com',
  'tnc3-alisc2.zijieapi.com',
  'tnc3-bjlgy.zijieapi.com',
  'tnc3-aliec1.toutiaoapi.com',
  'tnc3-aliec2.toutiaoapi.com',
  'tnc3-alisc1.toutiaoapi.com',
  'tnc3-bjlgy.toutiaoapi.com',
  'tnc3-aliec2.snssdk.com',
  'tnc3-alisc1.snssdk.com',
  'tnc3-bjlgy.snssdk.com',
  'tnc3-aliec2.bytedance.com',
  'tnc3-alisc1.bytedance.com',
  'tnc3-bjlgy.bytedance.com',
];

const GUARDED_DIRECT_SET = new Set([...BAIDU_AUTH_HOSTS, ...COOLAPK_STARTUP_HOSTS]);

const guardRules = () => [
  '# QQ / 微信原生解析与共用媒体保护；不放行整个 qq.com / weixin.qq.com',
  ...DNS_HOSTS.map((h) => `DOMAIN,${h},DIRECT`),
  ...MEDIA_SUFFIXES.map((h) => `DOMAIN-SUFFIX,${h},DIRECT`),
  '# 百度通行证 / 贴吧风控保护（避免误拦导致循环掉登录）',
  ...BAIDU_AUTH_HOSTS.map((h) => `DOMAIN,${h},DIRECT`),
  '# 酷安冷启动 SDK 与字节 TNC 调度保护（避免启动阶段重试风暴卡顿）',
  ...COOLAPK_STARTUP_HOSTS.map((h) => `DOMAIN,${h},DIRECT`),
];
const realIP = () => [...DNS_HOSTS, ...MEDIA_SUFFIXES.flatMap((h) => [h, `*.${h}`])];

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
  u.rules = [...(u.rules || []), ...XHS_ADS.map((h) => `DOMAIN,${h},REJECT`)];
  u.rewrites = [
    r`^https?:\/\/ci\.` + H + r`\/system_config\/watermark - reject-img`,
    r`^https?:\/\/edith\.` + H + r`\/api\/sns\/v1\/surprisebox\/(get_style|open|submit_action) - reject-dict`,
    r`^https?:\/\/edith\.` + H + r`\/api\/sns\/v\d+\/note\/guide\? - reject-dict`,
    r`^https?:\/\/edith\.` + H + r`\/api\/sns\/v\d+\/guide\/user_banner - reject-dict`,
    r`^https?:\/\/www\.` + H + r`\/api\/marketing\/box\/trigger\? - reject-dict`,
    r`^https?:\/\/www\.` + H + r`\/api\/sns\/(v\d+\/ads\/resource|v\d+\/hey\/\w+\/hey_gallery) - reject-dict`,
  ];
  u.scripts = u.scripts.map((s) => ({ ...s, pattern: r`^https?:\/\/(edith|rec|www|so)\.` + H + r`\/api\/sns\/v\d+\/(note\/comment\/(list|sub_comments)|note\/(imagefeed|feed|videofeed|redtube|widgets|live_photo\/save|video\/save|detail)|interaction\/comment\/video\/download|homefeed|system_service\/(splash_config|config)|search\/(banner_list|hot_list|hint|trending|notes)|followfeed)` }));
  u.mitm = [...new Set([...(u.mitm || []), ...XHS_MITM])];
  return u;
}

const TBC = r`^https?:\/\/tiebac\.baidu\.com\/`;
const CTB_HTTP = r`^http:\/\/c\.tieba\.baidu\.com\/`;

function adapt(u) {
  u = { ...u, rules: Array.isArray(u.shadowrocketRules) ? u.shadowrocketRules : u.rules };
  if (u.id === 'zhihu') {
    // Known ad-only answer/article bottom endpoints; do not blanket-block commercial_api.
    u.rewrites = [...(u.rewrites || []),
      r`^https?:\/\/api\.zhihu\.com\/commercial_api\/real_time_launch_v2\/?(?:[?#]|$) - reject-dict`,
      r`^https?:\/\/api\.zhihu\.com\/(?:root\/window|market\/popovers_v2|content-distribution-core\/bubble\/common\/settings)\/?(?:[?#]|$) - reject-dict`,
      r`^https?:\/\/api\.zhihu\.com\/commercial_api\/(?:answer|article)\/\d+\/bottom-v2\/?(?:[?#]|$) - reject-dict`,
      r`^https?:\/\/api\.zhihu\.com\/distribute\/rhea\/qa_ad_card\/h5\/recommendation\/?(?:[?#]|$) - reject-dict`,
    ];
    u.scripts = u.scripts.map((s) => ({ ...s, script: 'zhihu-sr.js', pattern: s.pattern
      .replace('|search\\/tabs', '|search\\/tabs|search\\/top_search\\/tabs\\/hot\\/items(?:[/?#]|$)')
      .replace('topstory\\/hot-lists', '(?:v4\\/)?topstory\\/hot-lists')
      .replace('|answers\\/\\d+', '|answers\\/(?:v2\\/)?\\d+')
      .replace('|articles\\/\\d+', '|articles\\/(?:v2\\/)?\\d+') }));
  }
  if (u.id === 'tieba') {
    u.desc = '去除贴吧开屏、首页推荐伪装广告贴、吧内商业贴、详情页直播推荐与插楼广告（JSON + Protobuf），精简我的页面与侧边栏。仅解密 tiebac.baidu.com 并保护百度通行证与风控域；请保持开启 HTTPS 解密并关闭“通过 HTTP/2 进行中间人攻击”，避免掉登录。';
    u.rules = [
      'DOMAIN,180.76.76.200,REJECT',
      'IP-CIDR,180.76.76.200/32,REJECT,no-resolve',
      ...BAIDU_AUTH_HOSTS.map((h) => `DOMAIN,${h},DIRECT`),
    ];
    u.rewrites = [
      TBC + r`c\/f\/forum\/getInterestClassList$ - reject-dict`,
      TBC + r`c\/f\/search\/discover$ - reject-dict`,
      TBC + r`c\/f\/forum\/getForumAlbum$ - reject-dict`,
      TBC + r`c\/f\/forum\/getAdInfo - reject-dict`,
      TBC + r`c\/s\/splashSchedule - reject-dict`,
      CTB_HTTP + r`c\/f\/forum\/(hotforum|getForumAlbum|getAdInfo) - reject-dict`,
      CTB_HTTP + r`c\/s\/splashSchedule - reject-dict`,
    ];
    u.bodyRewrites = [
      {
        pattern: TBC + r`c\/u\/user\/profile$`,
        jq: [
          'del(.bubble_info, .duxiaoman_entry, .uc_card, .finance_tab, .vip_banner, .ala_live_info, .recom_naws_list, .duxiaoman, .namoaixud_entry)',
          'del(.user.consume_info)',
          'if (.user.shake_ad_switch | type) == "object" and (.user.shake_ad_switch | has("is_show")) then .user.shake_ad_switch.is_show = 0 else . end',
          '.custom_grid |= map(select(.title != "游戏大厅" and .title != "预约管理" and .title != "领话费" and .title != "短故事"))',
          '.zone_info |= map(if (.common_func.common_func_noraml | type) == "array" then .common_func.common_func_noraml |= map(select(.name != "创建智能体")) else . end)',
          '.zone_info |= map(select(.type != "commerce" and .type != "banner" and .type != "game"))',
        ],
      },
      { pattern: TBC + r`c\/f\/frs\/frsBottom`, jq: 'del(.card_activity, .sidebar_card, .business_promot)' },
      { pattern: TBC + r`c\/f\/sidebar\/home$`, jq: 'del(.game_center, .task_list, .vip_banner)' },
    ];
    u.scripts = [
      {
        name: 'tieba_json',
        type: 'response',
        pattern: r`^http(s:\/\/tiebac|:\/\/c\.tieba)\.baidu\.com\/(c\/(s\/sync|f\/(ad\/getSplashAd|frs\/(page|threadlist|generalTabList)|pb\/(pic)?page|excellent\/personalized))(?:\?(?!(?:[^#]*&)?cmd=)|$)|tiebaads\/commonbatch\?)`,
        script: 'tieba-json-sr.js',
        maxSize: 2097152,
      },
      {
        name: 'tieba_proto',
        type: 'response',
        pattern: r`^http(s:\/\/tiebac|:\/\/c\.tieba)\.baidu\.com\/c\/(b\/ad\/adBid|f\/(frs\/(page|threadlist|generalTabList)|ad\/getFeedAd|pb\/page|excellent\/personalized))\?(?:.*&)?cmd=`,
        script: 'tieba-proto-sr.js',
        maxSize: 3145728,
        binary: true,
      },
    ];
    u.mitm = ['tiebac.baidu.com'];
  }
  if (u.id === 'safari-clean') {
    // 绝不解密 tieba.baidu.com（百度贴吧登录/WebView/Cookie 域）
    u.desc = '解除知乎、CSDN、微博移动网页的“打开 App 查看”遮罩并自动展开全文。';
    u.scripts = u.scripts.map((s) => ({
      ...s,
      pattern: r`^https?:\/\/(m\.zhihu\.com\/(question\/\d+|p\/\d+)|blog\.csdn\.net\/\w+\/article\/details\/\d+|m\.weibo\.cn\/detail\/\d+)`,
    }));
    u.mitm = (u.mitm || []).filter((h) => h !== 'tieba.baidu.com');
  }
  if (u.id === 'coolapk') {
    u.desc = '彻底去除酷安冷启动开屏、热启动开屏、首页/发现页/搜索/详情/评论区赞助与横幅广告（含冷启动 SDK 保护，防止卡死）。';
    u.rules = [
      'DOMAIN,ad.api.coolapk.com,REJECT',
      ...COOLAPK_STARTUP_HOSTS.map((h) => `DOMAIN,${h},DIRECT`),
    ];
    u.scripts = u.scripts.map((s) => ({
      ...s,
      script: 'coolapk-sr.js',
      pattern: s.name === 'coolapk_feed'
        ? r`^https?:\/\/api\d*\.coolapk\.com\/v6\/(dataList(?:[/?#]|$)|main\/(indexV\d+|dataList)|page\/dataList|feed\/(detail|replyList|index|dataList)|search\?(?!.*type=hotSearch)|topic\/newTagDetail)`
        : s.pattern,
    }));
  }
  if (u.id === 'direct-link') {
    u.desc = '自动跳过知乎、CSDN、掘金、简书、微博、贴吧、QQ、少数派、Gitee、语雀、酷安的外链安全确认页。';
    u.scripts = u.scripts.map((s) => ({
      ...s,
      script: 'direct-link-sr.js',
      pattern: r`^https?:\/\/(link\.(zhihu\.com|csdn\.net|juejin\.cn)|www\.jianshu\.com\/go-wild|weibo\.cn\/sinaurl|jump2?\.bdimg\.com\/safecheck|c\.pc\.qq\.com\/middlem|sspai\.com\/link|gitee\.com\/link|www\.yuque\.com\/r\/goto|www\.coolapk\.com\/link)`,
    }));
    u.mitm = [...new Set([...(u.mitm || []), 'www.coolapk.com'])];
  }
  if (u.id === 'bilibili') {
    u.rules = [...(u.rules || []), 'DOMAIN,cm.bilibili.com,REJECT', 'DOMAIN,data.bilibili.com,REJECT'];
    u.scripts = u.scripts.map((s) => (s.name === 'bili_json'
      ? {
          ...s,
          script: 'bilibili-json-sr.js',
          maxSize: 2097152,
          pattern: r`^https:\/\/app\.bili(?:bili\.com|api\.net)\/x\/(v2\/(splash\/(list|show|brand\/list|event\/list2)|feed\/index(?:\?|\/story)|search\/square)|resource\/show\/tab\/v2)`,
        }
      : s));
    u.mitm = [...new Set([...(u.mitm || []), 'app.biliapi.net'])];
  }
  if (u.id === 'xiaohongshu') {
    u.scripts = u.scripts.map((s) => ({ ...s, script: 'xiaohongshu-sr.js', pattern: s.pattern.replace('(note\\/', '(note\\/comment\\/(list|sub_comments)|note\\/') }));
    u.desc += ' 小火箭额外处理评论与子评论的图片保存标记；不伪造无水印原图。';
    u = xhsSR(u);
  }
  if (u.id === 'taobao' || u.id === 'goofish') {
    u.desc = u.desc.replace(/首次启用后请删除重装[^。]+。?/, '') + ' 小火箭兼容多网关开屏响应，保留 MTop 信封；若仍出现离线缓存广告，可先清理应用内广告缓存。';
    u.rewrites = (u.rewrites || []).filter((line) => !/idlecommerce\\.splash|idle\\.local\\.splash|idle\\.home\\.welcome/.test(line));
    u.mitm = [...new Set([...(u.mitm || []), ...ALI_HOSTS])];
    if (u.id === 'goofish') u.scripts = u.scripts.map((s) => ({ ...s, script: 'goofish-sr.js', pattern: ALI + s.pattern.slice(s.pattern.indexOf('mtop')) }));
    const pattern = u.id === 'taobao' ? `(?:${TAO}|^https:\\/\\/poplayer\\.template\\.alibaba\\.com\\/[^/?]+\\.json(?:[?]|$))` : SPLASH;
    if (u.id === 'taobao') u.bodyRewrites = []; // No jq + script double-processing of the same response.
    u.scripts = [...(u.scripts || []),
      { name: `${u.id}_splash_cache`, type: 'request', pattern, script: 'ali-splash-sr.js' },
      { name: `${u.id}_splash_clean`, type: 'response', pattern, script: 'ali-splash-sr.js', maxSize: 2097152 }];
  }
  return u;
}

// Remove obsolete SR rejections now explicitly protected or harmful (Tieba risk-control / Coolapk cold-start SDKs).
// Keep the shared ad source byte-identical for Loon.
const obsolete = new Set([
  'DOMAIN,dns.weixin.qq.com,REJECT',
  'DOMAIN,dns.weixin.qq.com.cn,REJECT',
  'DOMAIN,aedns.weixin.qq.com,REJECT',
  'DOMAIN-SUFFIX,wxsnsdy.wxs.qq.com,REJECT',
  'DOMAIN-SUFFIX,wxsnsdythumb.wxs.qq.com,REJECT',
  'DOMAIN,sofire.baidu.com,REJECT',
  'DOMAIN,miao.baidu.com,REJECT',
  'DOMAIN,dlswbr.baidu.com,REJECT',
  'DOMAIN-SUFFIX,baichuan-sdk.alicdn.com,REJECT',
  'DOMAIN,baichuan-sdk.alicdn.com,REJECT',
  'DOMAIN-SUFFIX,nbsdk-baichuan.alicdn.com,REJECT',
  'DOMAIN,nbsdk-baichuan.alicdn.com,REJECT',
  'DOMAIN,ios.bugly.qq.com,REJECT',
]);

// Douyin / ByteDance ad, lead-form and telemetry hosts. Never touch feed,
// comment, video, image, live or config hosts (feed cannot be MITM'd on 38.x).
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
  'DOMAIN-SUFFIX,log0-misc-1f.amemv.com,REJECT',
  'DOMAIN-SUFFIX,mon0-misc-1f.amemv.com,REJECT',
  'DOMAIN-SUFFIX,logbk.amemv.com,REJECT',
  'DOMAIN-SUFFIX,ecombdapi.com,REJECT',
  'DOMAIN-SUFFIX,ecombdpage.com,REJECT',
  'DOMAIN-SUFFIX,ecombdimg.com,REJECT',
  'DOMAIN-SUFFIX,ecombdstatic.com,REJECT',
  'DOMAIN,ecomuser.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,render.ecombdpage.com,REJECT',
  'DOMAIN,pitaya.bytedance.com,REJECT',
  'DOMAIN-SUFFIX,polaris5-normal-zb.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,polaris.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,abtest3-misc-1f.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,mssdk3-normal-1f.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,neptune-api.volces.com,REJECT',
  'DOMAIN-SUFFIX,wmzfylgdsz.com,REJECT',
  'DOMAIN-SUFFIX,csjplatform.com,REJECT',
  'DOMAIN-SUFFIX,pangolin.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,pangolin-dsp-toutiao.com,REJECT',
  'DOMAIN-SUFFIX,pglstatp-snssdk.com,REJECT',
  'DOMAIN-SUFFIX,ctobsnssdk.com,REJECT',
  'DOMAIN-SUFFIX,ads3-normal-hl.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,ads3-normal-lf.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,ads3-normal-lq.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,ads3-normal-zb.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,ads5-normal-hl.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,ads5-normal-lf.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,ads5-normal-lq.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,ads5-normal-zb.zijieapi.com,REJECT',
  'DOMAIN-SUFFIX,dsp.toutiao.com,REJECT',
  'DOMAIN-SUFFIX,dm.toutiao.com,REJECT',
  'DOMAIN-SUFFIX,track.toutiao.com,REJECT',
  'DOMAIN-SUFFIX,sm.toutiao.com,REJECT',
  'DOMAIN-SUFFIX,bds.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,extlog.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,sdfp.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,log-hl.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,log-lf.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,log-lq.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,mon-hl.snssdk.com,REJECT',
  'DOMAIN-SUFFIX,mon-lf.snssdk.com,REJECT',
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
  'DOMAIN-KEYWORD,ads3-normal,REJECT',
  'DOMAIN-KEYWORD,ads5-normal,REJECT',
  'DOMAIN-KEYWORD,polaris3-normal,REJECT',
  'DOMAIN-KEYWORD,polaris5-normal,REJECT',
  'DOMAIN-KEYWORD,log0-misc,REJECT',
  'DOMAIN-KEYWORD,log3-misc,REJECT',
  'DOMAIN-KEYWORD,mon0-misc,REJECT',
  'DOMAIN-KEYWORD,mon3-misc,REJECT',
  'DOMAIN-KEYWORD,-developer.bytemaimg.com,REJECT',
];

// Shadowrocket 2025/2026 补充高置信广告联盟与端侧广告接口
const EXTRA_AD_RULES = [
  'DOMAIN-SUFFIX,tagtic.cn,REJECT',
  'DOMAIN,adsfs.heytapimage.com,REJECT',
  'DOMAIN,popup3.jd.com,REJECT',
  'DOMAIN,adashx.m.taobao.com,REJECT',
  'DOMAIN,cm.bilibili.com,REJECT',
  'DOMAIN,data.bilibili.com,REJECT',
  'DOMAIN,ad.weibo.com,REJECT',
  'DOMAIN-SUFFIX,adbkwai.com,REJECT',
  'DOMAIN-SUFFIX,datads.cn,REJECT',
  'DOMAIN-SUFFIX,criteo.com,REJECT',
  'DOMAIN-SUFFIX,taboola.com,REJECT',
  'DOMAIN-SUFFIX,outbrain.com,REJECT',
  'DOMAIN-SUFFIX,moatads.com,REJECT',
  'DOMAIN-SUFFIX,pubmatic.com,REJECT',
  'DOMAIN-SUFFIX,rubiconproject.com,REJECT',
];

// Pinduoduo: user decision on Shadowrocket — no rewrite / jq / MITM / reject / explicit routing at all.
const SR_DROPPED = new Set(['pdd']);
const PDD = /(?:^|[.,(])(?:pinduoduo\.com|pinduoduo\.net|pddpic\.com|pddugc\.com|yangkeduo\.com)(?:[,)]|$)|com\.xunmeng\.pinduoduo/i;

// 超级课程表旧版广告接口及直连 IP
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

const srUnits = (apps) => [...apps.filter((u) => !SR_DROPPED.has(u.id)).map(adapt), SUPER_SCHEDULE];

function isGuardedReject(line) {
  const p = line.trim().split(',');
  if (!/^DOMAIN(-SUFFIX)?$/.test(p[0]) || !/^REJECT/.test(p[2] || '')) return false;
  return GUARDED_DIRECT_SET.has(p[1].toLowerCase());
}

const filterAdRules = (lines) => [
  ...lines.filter((line) => !obsolete.has(line.trim()) && !PDD.test(line) && !isGuardedReject(line)),
  ...DOUYIN_ADS,
  ...EXTRA_AD_RULES,
];

// 去广告模块高速排序 + 冗余遮蔽清理（Shadowrocket 专用）
function optimizeAdRules({ appleGuards, srGuards, criticalGuards, awavenueRule, adLines, quicLines = [] }) {
  const earlySeen = new Set();
  for (const l of criticalGuards) {
    const t = l.trim();
    if (t && !t.startsWith('#')) earlySeen.add(t);
  }

  const directExceptions = [];
  const domainSuffixByPolicy = new Map(); // policy -> Set(domain)
  const rawDomainLines = [];
  const ipLines = [];
  const keywordLines = [];
  const andLines = [];
  const uaLines = [];
  const regexLines = [];

  for (const raw of adLines) {
    const t = raw.trim();
    if (!t || t.startsWith('#')) continue;
    if (t === awavenueRule) continue;
    if (earlySeen.has(t)) continue;

    const p = t.split(',');
    const type = p[0];
    const pol = p[2] || '';

    if ((type === 'DOMAIN' || type === 'DOMAIN-SUFFIX') && pol === 'DIRECT') {
      directExceptions.push(t);
      continue;
    }
    if (type === 'DOMAIN-SUFFIX' && /^REJECT/.test(pol)) {
      const dom = p[1].toLowerCase();
      if (!domainSuffixByPolicy.has(pol)) domainSuffixByPolicy.set(pol, new Set());
      domainSuffixByPolicy.get(pol).add(dom);
      rawDomainLines.push({ type, domain: dom, policy: pol, line: `${type},${dom},${pol}` });
    } else if (type === 'DOMAIN' && /^REJECT/.test(pol)) {
      const dom = p[1].toLowerCase();
      rawDomainLines.push({ type, domain: dom, policy: pol, line: `${type},${dom},${pol}` });
    } else if (type === 'IP-CIDR' || type === 'IP-CIDR6') {
      ipLines.push(t);
    } else if (type === 'DOMAIN-KEYWORD') {
      keywordLines.push(t);
    } else if (type === 'AND' || type === 'OR' || type === 'NOT') {
      andLines.push(t);
    } else if (type === 'USER-AGENT') {
      uaLines.push(t);
    } else if (type === 'URL-REGEX') {
      regexLines.push(t);
    } else {
      rawDomainLines.push({ type, domain: (p[1] || '').toLowerCase(), policy: pol, line: t });
    }
  }

  // 裁剪被同策略更宽 DOMAIN-SUFFIX 遮蔽的冗余 DOMAIN / DOMAIN-SUFFIX
  const domainLines = [];
  const seenDomainRules = new Set();
  for (const item of rawDomainLines) {
    if (item.type === 'DOMAIN' || item.type === 'DOMAIN-SUFFIX') {
      const sufSet = domainSuffixByPolicy.get(item.policy);
      if (sufSet) {
        if (item.type === 'DOMAIN' && sufSet.has(item.domain)) continue;
        let shadowed = false;
        let idx = item.domain.indexOf('.');
        while (idx !== -1) {
          if (sufSet.has(item.domain.slice(idx + 1))) { shadowed = true; break; }
          idx = item.domain.indexOf('.', idx + 1);
        }
        if (shadowed) continue;
      }
    }
    if (!seenDomainRules.has(item.line)) {
      seenDomainRules.add(item.line);
      domainLines.push(item.line);
    }
  }

  const out = [
    ...appleGuards,
    ...srGuards,
    ...criticalGuards,
    ...(directExceptions.length ? ['# --- 直连例外（先于第三方广告列表） ---', ...directExceptions] : []),
    '# ==================== 去广告 · AWAvenue 秋风广告规则（上游实时更新） ====================',
    awavenueRule,
    '# ==================== 去广告 · O(1) 域名拦截（已裁剪冗余子域） ====================',
    ...domainLines,
    ...(ipLines.length ? ['# ==================== 去广告 · IP-CIDR 阻断 ====================', ...ipLines] : []),
    ...(quicLines.length ? ['# ==================== HTTPS 解密主机 QUIC 回落 TCP ====================', ...quicLines] : []),
    ...(keywordLines.length ? ['# ==================== 去广告 · 关键词规则 ====================', ...keywordLines] : []),
    ...(andLines.length ? ['# ==================== 去广告 · 复合条件规则 ====================', ...andLines] : []),
    ...(uaLines.length ? ['# ==================== 去广告 · User-Agent 规则 ====================', ...uaLines] : []),
    ...(regexLines.length ? ['# ==================== 去广告 · URL 正则规则 ====================', ...regexLines] : []),
  ];
  return out;
}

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

// 国际版 B 站（Bstation）统一走「哔哩国际」（默认直连，可选 fallback 自动换节点）。
const BILI_INTL = ['DOMAIN-SUFFIX,bilibili.tv', 'DOMAIN-SUFFIX,biliintl.com', 'DOMAIN-SUFFIX,biliintl.co', 'DOMAIN-SUFFIX,bstarstatic.com',
  'DOMAIN,p-bstarstatic.akamaized.net', 'DOMAIN,upos-bstar-mirrorakam.akamaized.net', 'DOMAIN,upos-bstar1-mirrorakam.akamaized.net'].map((x) => `${x},哔哩国际`);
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

const GFW_DOMAIN_SET = 'DOMAIN-SET,https://cdn.jsdelivr.net/gh/Loyalsoldier/surge-rules@release/gfw.txt,PROXY';
const PROXY_DOMAIN_SET = 'DOMAIN-SET,https://cdn.jsdelivr.net/gh/blackmatrix7/ios_rule_script@master/rule/Shadowrocket/Proxy/Proxy_Domain.list,PROXY';
const GLOBAL_MEDIA_DOMAIN_SET = 'DOMAIN-SET,https://cdn.jsdelivr.net/gh/blackmatrix7/ios_rule_script@master/rule/Shadowrocket/GlobalMedia/GlobalMedia_Domain.list,PROXY';
const GLOBAL_SCHOLAR_RULE_SET = 'RULE-SET,https://cdn.jsdelivr.net/gh/blackmatrix7/ios_rule_script@master/rule/Shadowrocket/GlobalScholar/GlobalScholar.list,PROXY';
const DISCORD_RULE_SET = 'RULE-SET,https://cdn.jsdelivr.net/gh/blackmatrix7/ios_rule_script@master/rule/Shadowrocket/Discord/Discord.list,PROXY';

function injectRouting(lines, { includeDomainSets = true } = {}) {
  const out = [];
  for (const line of lines) {
    const t = line.trim();
    if (t === 'RULE-SET,https://cdn.jsdelivr.net/gh/blackmatrix7/ios_rule_script@master/rule/Shadowrocket/Gemini/Gemini.list,Gemini') {
      out.push(...V2FLY.Gemini.map((x) => `${x},Gemini`), line);
      continue;
    }
    if (t === 'RULE-SET,https://cdn.jsdelivr.net/gh/blackmatrix7/ios_rule_script@master/rule/Shadowrocket/OpenAI/OpenAI.list,OpenAI') {
      out.push(...V2FLY.OpenAI.map((x) => `${x},OpenAI`), line);
      continue;
    }
    if (t === 'RULE-SET,https://cdn.jsdelivr.net/gh/blackmatrix7/ios_rule_script@master/rule/Shadowrocket/Claude/Claude.list,Claude') {
      out.push(...V2FLY.Claude.map((x) => `${x},Claude`), line);
      continue;
    }
    if (t === 'IP-CIDR,57.141.0.0/14,MetaAI,no-resolve') {
      out.push(...V2FLY.MetaAI.map((x) => `${x},MetaAI`), line);
      continue;
    }
    if (t === 'RULE-SET,https://cdn.jsdelivr.net/gh/iab0x00/ProxyRules@main/Rule/AI.txt,AI') {
      out.push(...V2FLY.AI.map((x) => `${x},AI`), line);
      continue;
    }
    if (t === 'DOMAIN,hunyuan.tencent.com,DIRECT') {
      out.push(line, ...V2FLY.DirectAI.map((x) => `${x},DIRECT`));
      continue;
    }
    if (t === 'DOMAIN-SUFFIX,sci-hub.ru,PROXY') {
      out.push(line, ...V2FLY.Academic.map((x) => `${x},PROXY`), GLOBAL_SCHOLAR_RULE_SET);
      continue;
    }
    if (t === 'DOMAIN-SUFFIX,discord.media,PROXY') {
      out.push(line, DISCORD_RULE_SET);
      continue;
    }
    if (t === 'DOMAIN-SUFFIX,monday.com,PROXY') {
      out.push(line, ...V2FLY.DevCloud.map((x) => `${x},PROXY`));
      continue;
    }
    if (t === 'DOMAIN-SUFFIX,volcengine.com,DIRECT') {
      out.push(line, ...V2FLY.DomesticExtra.map((x) => `${x},DIRECT`));
      continue;
    }
    if (includeDomainSets && t === 'RULE-SET,https://cdn.jsdelivr.net/gh/blackmatrix7/ios_rule_script@master/rule/Shadowrocket/Global/Global.list,PROXY') {
      out.push(
        '# 高速 O(1) 海外精确 DOMAIN-SET（位于 China_Domain 之后，避免误拉海外延迟且大幅减少漏网之鱼）',
        GFW_DOMAIN_SET,
        PROXY_DOMAIN_SET,
        GLOBAL_MEDIA_DOMAIN_SET,
        line
      );
      continue;
    }
    out.push(line);
  }
  return out;
}

// 消除重叠/遮蔽/重复的分流规则，保证零冲突与最佳匹配速度
function pruneRoutingConflicts(lines) {
  const seenExact = new Set();
  const seenSuffixes = new Map(); // domain -> policy
  const out = [];
  for (const line of lines) {
    const t = line.trim();
    if (!t || t.startsWith('#')) { out.push(line); continue; }
    if (PDD.test(t)) continue;

    const p = t.split(',');
    const type = p[0];
    if (type === 'DOMAIN' || type === 'DOMAIN-SUFFIX') {
      const dom = p[1].toLowerCase();
      const pol = p[2];
      const exactKey = `${type},${dom}`;
      if (seenExact.has(exactKey)) continue;

      // 若已被更早的 DOMAIN-SUFFIX 覆盖则跳过（避免跨策略遮蔽失败与冗余规则）
      let shadowed = false;
      if (seenSuffixes.has(dom)) {
        shadowed = true;
      } else {
        let idx = dom.indexOf('.');
        while (idx !== -1) {
          if (seenSuffixes.has(dom.slice(idx + 1))) { shadowed = true; break; }
          idx = dom.indexOf('.', idx + 1);
        }
      }
      if (shadowed) continue;

      seenExact.add(exactKey);
      if (type === 'DOMAIN-SUFFIX') seenSuffixes.set(dom, pol);
    }
    out.push(line);
  }
  return out;
}

// jsDelivr currently returns 403 for this single list; SR uses the verified
// upstream raw endpoint. Leave Loon's shared list and emitted files unchanged.
function routing(lines) {
  const expanded = injectRouting(
    biliIntl(notionProxy(lines))
      .filter((line) => !(/^DOMAIN-SUFFIX,[^,]+,DIRECT$/.test(line.trim()) && PDD.test(line)) && !/^#.*拼多多/.test(line.trim()))
      .map((line) => line
        .replace('https://cdn.jsdelivr.net/gh/blackmatrix7/ios_rule_script@master/rule/Shadowrocket/DouYin/DouYin.list', 'https://raw.githubusercontent.com/blackmatrix7/ios_rule_script/master/rule/Shadowrocket/DouYin/DouYin.list')
        .replace('# 兜底：境外未知流量走代理（懒人版可在「漏网之鱼」组一键切回 DIRECT）', '# 兜底：未命中规则的流量默认直连（懒人版可在「漏网之鱼」组切换）')),
    { includeDomainSets: true }
  );
  return pruneRoutingConflicts([...guardRules(), ...expanded]);
}

module.exports = {
  routing,
  injectRouting,
  pruneRoutingConflicts,
  biliIntl,
  BILI_INTL,
  filterAdRules,
  optimizeAdRules,
  srUnits,
  SR_DROPPED,
  PDD,
  notionProxy,
  DOUYIN_ADS,
  EXTRA_AD_RULES,
  NOTION,
  NOTION_EXTRA,
  adapt,
  guardRules,
  realIP,
  MEDIA_SUFFIXES,
  DNS_HOSTS,
  BAIDU_AUTH_HOSTS,
  COOLAPK_STARTUP_HOSTS,
  GFW_DOMAIN_SET,
  PROXY_DOMAIN_SET,
  GLOBAL_MEDIA_DOMAIN_SET,
  GLOBAL_SCHOLAR_RULE_SET,
  DISCORD_RULE_SET,
  V2FLY,
};
