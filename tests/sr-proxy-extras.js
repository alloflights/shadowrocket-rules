'use strict';
// v3.3.18：SR 专用禁漫 / MissAV / Pornhub 与使用习惯分流补全（Loon 基线不动）。
module.exports = function ({ test, assert, files, read, body, sectionOf, routeOf }) {
  const sr = require('../src/shadowrocket');

  for (const rel of ['Shadowrocket_LazyGroup_Merged.conf', 'Shadowrocket_AllInOne_Ultimate.conf']) {
    const rules = body(sectionOf(files[rel] || read(rel), 'Rule'));
    const isLazy = rel.includes('LazyGroup');

    test(`${rel}：禁漫 (JMComic / 18Comic) 网页、API、图床与发现接口全部走代理`, () => {
      for (const host of [
        ...sr.JMCOMIC_DOMAINS,
        ...sr.JMCOMIC_DOMAINS.map((d) => `cdn-msp.${d}`),
        ...sr.JMCOMIC_DISCOVERY_HOSTS,
        // 轮换镜像兜底关键词
        'jmcomic99.vip', '18comic-new.cc', 'jm-comic8.xyz', 'cdn-msp.jmapiproxy9.cc', 'cdn-msp2.jmapinode9.top',
      ]) {
        const hit = routeOf(rules, host);
        assert(hit && hit.policy === 'PROXY', `${host} 未走代理：${hit ? hit.rule : '无显式规则'}`);
      }
      assert(rules.some((l) => l.includes('/meta-rules-dat/meta/geo/geosite/classical/18comic.list,PROXY')), '缺少 MetaCubeX 18comic 规则集');
    });

    test(`${rel}：MissAV 主站、镜像、CDN 与推荐接口走代理，广告/跳转域不加入代理`, () => {
      for (const host of [
        ...sr.MISSAV_DOMAINS,
        'jp.missav.ai', 'www.missav.ws', 'surrit.com', 'fourhoi.com', 'client-rapi-missav.recombee.com',
        'missav789.com', 'missav2027.live',
      ]) {
        const hit = routeOf(rules, host);
        assert(hit && hit.policy === 'PROXY', `${host} 未走代理：${hit ? hit.rule : '无显式规则'}`);
      }
      for (const ad of ['tsyndicate.com', 'bluetrafficstream.com', 'rallytrck.website', 'myavlive.com', 'flushpersist.com', 'preferencenail.com', 'sunnycloudstone.com']) {
        const hit = routeOf(rules, ad);
        assert(!hit, `${ad} 不应显式走代理：${hit && hit.rule}`);
      }
      assert(rules.some((l) => l.includes('/meta-rules-dat/meta/geo/geosite/classical/missav.list,PROXY')), '缺少 MetaCubeX missav 规则集');
    });

    test(`${rel}：Pornhub 主站、地区镜像、Premium 与 CDN 走代理，广告网络不加入代理`, () => {
      for (const host of [
        ...sr.PORNHUB_DOMAINS,
        'cn.pornhub.com', 'cv-h.phncdn.com', 'ei.phncdn.com', 'ss.phprcdn.com', 'pornhub-mirror.net',
      ]) {
        const hit = routeOf(rules, host);
        assert(hit && hit.policy === 'PROXY', `${host} 未走代理：${hit ? hit.rule : '无显式规则'}`);
      }
      assert(!routeOf(rules, 'ads.trafficjunky.net'), 'trafficjunky 广告网络不应显式走代理');
      assert(rules.some((l) => l.includes('/meta-rules-dat/meta/geo/geosite/classical/pornhub.list,PROXY')), '缺少 MetaCubeX pornhub 规则集');
    });

    test(`${rel}：轮换镜像关键词置于国内规则之后，不拖慢高频国内流量`, () => {
      const cnIdx = rules.indexOf('DOMAIN-SUFFIX,cn,DIRECT');
      const qqIdx = rules.indexOf('DOMAIN-SUFFIX,qq.com,DIRECT');
      const lanIdx = rules.findIndex((l) => l.includes('/Lan/Lan.list,DIRECT'));
      const geoIdx = rules.indexOf('GEOIP,CN,DIRECT');
      assert(cnIdx >= 0 && qqIdx >= 0 && lanIdx > cnIdx && geoIdx > lanIdx, '锚点顺序异常');
      for (const kw of sr.ADULT_MIRROR_KEYWORDS.filter((l) => !l.startsWith('#'))) {
        const idx = rules.indexOf(kw);
        assert(idx > qqIdx && idx > cnIdx && idx < lanIdx, `${kw} 位置不合理（应在 qq/cn 之后、Lan/GEOIP 之前）`);
      }
    });

    test(`${rel}：同生态 ACG / 漫画 / 常用站点与习惯补全命中预期策略`, () => {
      const proxyHosts = [
        'e-hentai.org', 'exhentai.org', 'ehgt.org', 'picacomic.com', 'img.diwodiwo.xyz',
        'nhentai.net', 'wnacg.com', 'hitomi.la', 'hanime1.me', 'kemono.su', 'coomer.st', 'www.dlsite.com',
        'jable.tv', 'mushroomtrack.com', 'javdb.com', 'javbus.com', 'www.xvideos.com', 'www.xnxx.com', 'xhamster.com',
        'pixiv.co.jp', 'pixiv.cat', 'cdn.discordapp.com', 'discordcdn.com', 'reddituploads.com', 'static.twitchcdn.net',
        'docs.rs', 'bun.sh', 'pages.dev', 'ghcr.io', 'www.kaggle.com', 'www.jetbrains.com',
        'europepmc.org', 'annas-archive.org',
      ];
      for (const host of proxyHosts) {
        const hit = routeOf(rules, host);
        assert(hit && hit.policy === 'PROXY', `${host}: ${hit ? hit.rule : '无显式规则'}`);
      }
      assert(routeOf(rules, '178.175.128.10').policy === 'PROXY', 'E-Hentai IP-CIDR 未走代理');
      const gameExpected = isLazy ? '游戏平台' : 'PROXY';
      for (const host of ['playvalorant.com', 'riotcdn.net', 'pvp.net']) {
        const hit = routeOf(rules, host);
        assert(hit && hit.policy === gameExpected, `${host}: ${hit ? hit.rule : '无显式规则'}`);
      }
      const aiChecks = [
        ['bridge.claudeusercontent.com', isLazy ? 'Claude' : 'PROXY'],
        ['claude.com', isLazy ? 'Claude' : 'PROXY'],
        ['ai.com', isLazy ? 'OpenAI' : 'PROXY'],
        ['chatgpt.site', isLazy ? 'OpenAI' : 'PROXY'],
        ['gemini.google', isLazy ? 'Gemini' : 'PROXY'],
        ['antigravity.google', isLazy ? 'Gemini' : 'PROXY'],
        ['api.antigravity.google', isLazy ? 'Gemini' : 'PROXY'],
        ['antigravity.google.com', isLazy ? 'Gemini' : 'PROXY'],
        ['ws.antigravity.google.com', isLazy ? 'Gemini' : 'PROXY'],
        ['antigravity.goog', isLazy ? 'Gemini' : 'PROXY'],
        ['antigravity-unleash.goog', isLazy ? 'Gemini' : 'PROXY'],
        ['sub.antigravity-unleash.goog', isLazy ? 'Gemini' : 'PROXY'],
        ['antigravity.googleapis.com', isLazy ? 'Gemini' : 'PROXY'],
        ['antigravity-pa.googleapis.com', isLazy ? 'Gemini' : 'PROXY'],
        ['businessaicode.googleapis.com', isLazy ? 'Gemini' : 'PROXY'],
        ['aiplatform.googleapis.com', isLazy ? 'Gemini' : 'PROXY'],
        ['something.goog', isLazy ? '谷歌服务' : 'PROXY'],
        ['something.google', isLazy ? '谷歌服务' : 'PROXY'],
        ['jules.google.com', isLazy ? 'Gemini' : 'PROXY'],
        ['cloudcode-pa.googleapis.com', isLazy ? 'Gemini' : 'PROXY'],
        ['grokbot.com', isLazy ? 'AI' : 'PROXY'],
        ['windsurf.com', isLazy ? 'AI' : 'PROXY'],
        ['zed.dev', isLazy ? 'AI' : 'PROXY'],
        ['gateway.ai.cloudflare.com', isLazy ? 'AI' : 'PROXY'],
      ];
      for (const [host, exp] of aiChecks) {
        const hit = routeOf(rules, host);
        assert(hit && hit.policy === exp, `${host}: ${hit ? hit.rule : '无显式规则'}，应为 ${exp}`);
      }
    });

    test(`${rel}：Z-Library (zlib) 全域名、轮换镜像与规则集全部走代理`, () => {
      for (const host of [
        ...sr.ZLIBRARY_DOMAINS,
        'zh.z-lib.sk', 'zh.z-library.sk', 'dl.zlibcdn.com',
        'z-lib.new', 'zlibrary-new.se', 'singlelogin.new', 'zlib99.org',
      ]) {
        const hit = routeOf(rules, host);
        assert(hit && hit.policy === 'PROXY', `${host} 未走代理：${hit ? hit.rule : '无显式规则'}`);
      }
      assert(rules.some((l) => l.includes('/meta-rules-dat/meta/geo/geosite/classical/z-library.list,PROXY')), '缺少 MetaCubeX z-library 规则集');
    });

    test(`${rel}：南开大学校园网环境优化（校内域名/IP段/校园生态直连 + 学术文献策略组）`, () => {
      const fullText = files[rel] || read(rel);
      const general = sectionOf(fullText, 'General').join('\n');
      const hosts = sectionOf(fullText, 'Host').join('\n');
      const groups = sectionOf(fullText, 'Proxy Group').join('\n');
      for (const host of [
        ...sr.NANKAI_DOMAINS,
        ...sr.NANKAI_ECOSYSTEM_DOMAINS,
        'www.nankai.edu.cn', 'mail.nankai.edu.cn', 'ehall.nankai.edu.cn',
        'webvpn.nankai.edu.cn', 'iam.nankai.edu.cn', 'lib.nankai.edu.cn',
        'www.nkuaa.org', 'www.nku.cn', 'www.cnki.net', 'passport2.chaoxing.com',
        'sf3-scmcdn2-cn.feishucdn.com', 'nk.larkoffice.com',
      ]) {
        const hit = routeOf(rules, host);
        assert(hit && hit.policy === 'DIRECT', `${host} 未直连：${hit ? hit.rule : '无显式规则'}`);
      }
      for (const ip of ['202.113.18.106', '202.113.225.10', '222.30.45.80']) {
        const hit = routeOf(rules, ip);
        assert(hit && hit.policy === 'DIRECT', `南开校园网 IP ${ip} 未直连：${hit ? hit.rule : '无显式规则'}`);
      }
      for (const cidr of sr.NANKAI_CIDRS) {
        assert(general.includes(cidr), `General 缺少南开网段旁路：${cidr}`);
      }
      assert(/skip-proxy = [^\n]*\*\.nankai\.edu\.cn/.test(general), 'skip-proxy 缺少 *.nankai.edu.cn');
      assert(/always-real-ip = [^\n]*\*\.nankai\.edu\.cn/.test(general), 'always-real-ip 缺少 *.nankai.edu.cn');
      assert(/always-real-ip = [^\n]*\*\.edu\.cn/.test(general), 'always-real-ip 缺少 *.edu.cn');
      assert(hosts.includes('*.edu.cn = server:system'), '[Host] 缺少 *.edu.cn = server:system');
      assert(hosts.includes('*.nankai.edu.cn = server:system'), '[Host] 缺少 *.nankai.edu.cn = server:system');
      assert(general.includes('ipv6 = false'), '应保持 ipv6 = false');

      const acadExp = isLazy ? '学术文献' : 'DIRECT';
      if (isLazy) {
        assert(groups.includes('学术文献 = select,DIRECT,PROXY,'), 'LazyGroup 缺少默认 DIRECT 的学术文献策略组');
      }
      for (const host of [
        'www.nature.com', 'www.sciencedirect.com', 'link.springer.com', 'onlinelibrary.wiley.com',
        'ieeexplore.ieee.org', 'www.webofscience.com', 'doi.org', 'www.biomedcentral.com',
        'journals.sagepub.com', 'www.jstor.org', 'pdf.els-cdn.com',
      ]) {
        const hit = routeOf(rules, host);
        assert(hit && hit.policy === acadExp, `${host}: ${hit ? hit.rule : '无显式规则'}，应为 ${acadExp}`);
      }
      for (const host of ['pubmed.gov', 'arxiv.org', 'www.biorxiv.org', 'sci-hub.se', 'annas-archive.org']) {
        const hit = routeOf(rules, host);
        assert(hit && hit.policy === 'PROXY', `开放学术/预印本/影子库 ${host} 应保持代理：${hit ? hit.rule : '无显式规则'}`);
      }
    });
  }

  test('独立模块 ai-services / overseas-top500 同步新增分流', () => {
    const aiRules = body(sectionOf(files['modules/ai-services.sgmodule'], 'Rule'));
    assert(routeOf(aiRules, 'bridge.claudeusercontent.com').policy === 'PROXY', 'ai-services 缺少 claudeusercontent.com');
    for (const host of [
      'antigravity.google', 'api.antigravity.google', 'antigravity.google.com',
      'antigravity.goog', 'antigravity-unleash.goog',
      'antigravity.googleapis.com', 'antigravity-pa.googleapis.com',
      'businessaicode.googleapis.com', 'aiplatform.googleapis.com',
    ]) {
      assert(routeOf(aiRules, host).policy === 'PROXY', `ai-services 缺少 ${host}`);
    }
    assert(routeOf(aiRules, 'ai.com').policy === 'PROXY', 'ai-services 缺少 ai.com');

    const ovRules = body(sectionOf(files['modules/overseas-top500.sgmodule'], 'Rule'));
    for (const host of [
      '18comic.vip', 'cdn-msp.jmdanjonproxy.vip', 'missav.ai', 'surrit.com', 'pornhub.com', 'phncdn.com', 'missav999.com', 'jmcomic88.vip',
      'z-lib.sk', 'z-library.sk', 'singlelogin.re', 'zlib.pub', 'zlib99.org',
    ]) {
      const hit = routeOf(ovRules, host);
      assert(hit && hit.policy === 'PROXY', `overseas-top500 未代理 ${host}`);
    }
  });

  test('Loon：不受 SR v3.3.18 分流补全影响', () => {
    const loon = Object.entries(files).filter(([k]) => k.startsWith('loon/') || k === 'Loon_LazyGroup.conf').map(([, v]) => v).join('\n');
    for (const token of ['jmdanjonproxy.vip', 'missav.ws', 'phncdn.com', 'antigravity.google', 'meta-rules-dat', 'nankai.edu.cn']) {
      assert(!loon.includes(token), `Loon 不应包含 SR 专用改动：${token}`);
    }
  });
};
