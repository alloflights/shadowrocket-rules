#!/usr/bin/env node
/**
 * 从 MIT 许可的 v2fly/domain-list-community 抓取并筛选 Shadowrocket 专用补充分流数据，
 * 生成确定性的 src/sr-data/v2fly-routing.json（CI 与构建完全离线可复现）。
 *
 * 用法：node scripts/sync-v2fly.js
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'src', 'sr-data', 'v2fly-routing.json');
const BASE = 'https://raw.githubusercontent.com/v2fly/domain-list-community/master/data';

const apple = require(path.join(ROOT, 'src', 'apple.js'));

const PDD_RE = /pinduoduo|pddpic|pddugc|yangkeduo|xunmeng/i;

function readRuleDomains(rel, policyFilter) {
  const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const out = [];
  for (const raw of txt.split(/\r?\n/)) {
    const l = raw.trim();
    if (!l || l.startsWith('#')) continue;
    const [type, val, pol] = l.split(',');
    if ((type === 'DOMAIN' || type === 'DOMAIN-SUFFIX') && (!policyFilter || policyFilter(pol))) {
      out.push(val.toLowerCase());
    }
  }
  return out;
}

// 受保护或明确直连的后缀集合：严禁进入任何海外代理组
const PROTECTED_DIRECT_SUFFIXES = new Set([
  ...apple.DIRECT_SUFFIXES,
  ...apple.DIRECT_HOSTS,
  ...apple.DEVELOPER_HOSTS,
  ...readRuleDomains('src/rules/05-critical.list'),
  ...readRuleDomains('src/rules/81-mail.list'),
  ...readRuleDomains('src/rules/40-overseas-apps.list', (p) => p === 'DIRECT'),
  ...readRuleDomains('src/rules/20-ai.list', (p) => p === 'DIRECT'),
  // 额外用户决策直连项与易误抓项
  'kimi.ai', 'moonshot.ai', 'minimax.io', 'volces.com',
  'bilibili.tv', 'biliintl.com', 'biliintl.co', 'bstarstatic.com',
]);

function matchesSuffixSet(domain, suffixSet) {
  const d = domain.toLowerCase();
  if (suffixSet.has(d)) return true;
  let idx = d.indexOf('.');
  while (idx !== -1) {
    if (suffixSet.has(d.slice(idx + 1))) return true;
    idx = d.indexOf('.', idx + 1);
  }
  return false;
}

const fileCache = new Map();
function fetchList(name) {
  if (fileCache.has(name)) return fileCache.get(name);
  const url = `${BASE}/${name}`;
  const p = fetch(url, { signal: AbortSignal.timeout(20000) }).then(async (res) => {
    if (!res.ok) throw new Error(`抓取失败 ${url}: HTTP ${res.status}`);
    return res.text();
  });
  fileCache.set(name, p);
  return p;
}

async function resolveCategory(name, opts = {}, stack = new Set()) {
  if (stack.has(name) || stack.size > 12) return [];
  const skipIncludes = opts.skipIncludes || new Set();
  if (skipIncludes.has(name)) return [];
  stack.add(name);

  const excludeTags = opts.excludeTags || new Set(['ads', 'telemetry']);
  const requireTag = opts.requireTag || null;
  const raw = await fetchList(name);
  const items = [];
  const includeTargets = [];

  for (const rawLine of raw.split(/\r?\n/)) {
    const noComment = rawLine.replace(/#.*$/, '').trim();
    if (!noComment) continue;

    if (noComment.startsWith('include:')) {
      const target = noComment.slice('include:'.length).trim().split(/\s+/)[0];
      if (!skipIncludes.has(target)) includeTargets.push(target);
      continue;
    }

    const parts = noComment.split(/\s+/);
    let token = parts[0];
    const tags = new Set(parts.slice(1).filter((p) => p.startsWith('@')).map((p) => p.slice(1)));

    let excluded = false;
    for (const t of tags) {
      if (excludeTags.has(t)) { excluded = true; break; }
    }
    if (excluded) continue;
    if (requireTag && !tags.has(requireTag)) continue;

    if (token.startsWith('regexp:') || token.startsWith('keyword:')) continue;
    let type = 'DOMAIN-SUFFIX';
    if (token.startsWith('full:')) {
      type = 'DOMAIN';
      token = token.slice(5);
    } else if (token.startsWith('domain:')) {
      type = 'DOMAIN-SUFFIX';
      token = token.slice(7);
    }
    const domain = token.toLowerCase().replace(/^\.+/, '');
    if (!domain || !domain.includes('.') || /[^a-z0-9.-]/.test(domain) || PDD_RE.test(domain)) continue;
    items.push({ type, domain, tags: [...tags] });
  }
  if (includeTargets.length) {
    const nested = await Promise.all(
      includeTargets.map((t) => resolveCategory(t, opts, new Set(stack)))
    );
    for (const arr of nested) items.push(...arr);
  }
  return items;
}

function dedupeEntries(entries, filterFn) {
  const byDomain = new Map();
  for (const e of entries) {
    if (filterFn && !filterFn(e)) continue;
    const prev = byDomain.get(e.domain);
    // 若同时存在 DOMAIN-SUFFIX 与 DOMAIN，保留范围更广的 DOMAIN-SUFFIX
    if (!prev || (prev.type === 'DOMAIN' && e.type === 'DOMAIN-SUFFIX')) {
      byDomain.set(e.domain, { type: e.type, domain: e.domain });
    }
  }
  const suffixes = new Set([...byDomain.values()].filter((x) => x.type === 'DOMAIN-SUFFIX').map((x) => x.domain));
  const out = [];
  for (const e of byDomain.values()) {
    // 剔除被更宽父域 DOMAIN-SUFFIX 覆盖的子域规则
    let covered = false;
    let idx = e.domain.indexOf('.');
    while (idx !== -1) {
      if (suffixes.has(e.domain.slice(idx + 1))) { covered = true; break; }
      idx = e.domain.indexOf('.', idx + 1);
    }
    if (covered) continue;
    out.push(`${e.type},${e.domain}`);
  }
  return out.sort();
}

const isSafeProxyDomain = (d) => !matchesSuffixSet(d, PROTECTED_DIRECT_SUFFIXES) && !d.endsWith('.cn');

async function main() {
  // 1. OpenAI / Claude / Gemini / MetaAI
  const [openaiRaw, claudeRaw, geminiRaw, metaaiRaw] = await Promise.all([
    resolveCategory('openai', { excludeTags: new Set(['ads', 'telemetry', 'cn']) }),
    resolveCategory('anthropic', { excludeTags: new Set(['ads', 'telemetry', 'cn']) }),
    resolveCategory('google-deepmind', { excludeTags: new Set(['ads', 'telemetry', 'cn']) }),
    resolveCategory('meta-ai', { excludeTags: new Set(['ads', 'telemetry', 'cn']) }),
  ]);
  const openai = dedupeEntries(openaiRaw, (e) => isSafeProxyDomain(e.domain));
  const claude = dedupeEntries(claudeRaw, (e) => isSafeProxyDomain(e.domain));
  const gemini = dedupeEntries(geminiRaw, (e) => isSafeProxyDomain(e.domain));
  const metaai = dedupeEntries(metaaiRaw, (e) => isSafeProxyDomain(e.domain));

  // 2. 通用 AI 生态 (Cursor / Windsurf / xAI / Perplexity / Copilot / ByteDance overseas AI / curated category-ai-!cn)
  const AI_CURATED_ALLOW = new Set([
    'dify.ai', 'opencode.ai', 'kiro.dev', 'qoder.com', 'deepwiki.com', 'deepwiki.org',
    'context7.com', 'coderabbit.ai', 'diabrowser.com', 'diabrowser.engineering',
    'arena.ai', 'artificialanalysis.ai', 'ollama.com', 'lmstudio.ai', 'langchain.com',
    'openclaw.ai', 'clawhub.ai', 'novelai.net', 'openart.ai', 'clipdrop.co',
    'jasper.ai', 'duck.ai', 'gateway.ai.cloudflare.com', 'sider.ai', 'crewai.com',
    'anythingllm.com', 'cerebras.ai', 'comfy.org',
  ]);
  const aiCats = await Promise.all([
    resolveCategory('cursor', { excludeTags: new Set(['ads', 'telemetry', 'cn']) }),
    resolveCategory('windsurf', { excludeTags: new Set(['ads', 'telemetry', 'cn']) }),
    resolveCategory('xai', { excludeTags: new Set(['ads', 'telemetry', 'cn']) }),
    resolveCategory('perplexity', { excludeTags: new Set(['ads', 'telemetry', 'cn']) }),
    resolveCategory('github-copilot', { excludeTags: new Set(['ads', 'telemetry', 'cn']) }),
    resolveCategory('bytedance-ai-!cn', { excludeTags: new Set(['ads', 'telemetry', 'cn']), requireTag: '!cn' }),
    resolveCategory('cerebras', { excludeTags: new Set(['ads', 'telemetry', 'cn']) }),
    resolveCategory('comfy', { excludeTags: new Set(['ads', 'telemetry', 'cn']) }),
    resolveCategory('jetbrains-ai', { excludeTags: new Set(['ads', 'telemetry', 'cn']) }),
    resolveCategory('manus', { excludeTags: new Set(['ads', 'telemetry', 'cn']) }),
    resolveCategory('youmind', { excludeTags: new Set(['ads', 'telemetry', 'cn']) }),
    resolveCategory('category-ai-!cn', {
      excludeTags: new Set(['ads', 'telemetry', 'cn']),
      skipIncludes: new Set([
        'anthropic', 'bytedance-ai-!cn', 'cerebras', 'comfy', 'cursor', 'elevenlabs',
        'github-copilot', 'google-deepmind', 'groq', 'huggingface', 'jetbrains-ai',
        'manus', 'meta-ai', 'openai', 'perplexity', 'poe', 'windsurf', 'xai', 'youmind',
      ]),
    }).then((arr) => arr.filter((e) => AI_CURATED_ALLOW.has(e.domain))),
  ]);
  const ai = dedupeEntries(aiCats.flat(), (e) => isSafeProxyDomain(e.domain));

  // 3. 国内 AI (DIRECT)
  const directAiRaw = await resolveCategory('category-ai-cn', {
    excludeTags: new Set(['ads', 'telemetry', '!cn']),
  });
  const directAi = dedupeEntries(directAiRaw, (e) => !PDD_RE.test(e.domain));

  // 4. 学术科研 (PROXY, 排除 google-scholar、category-scholar-ir 及 Google 域名避免与 谷歌服务/Gemini 冲突)
  const academicRaw = await resolveCategory('category-scholar-!cn', {
    excludeTags: new Set(['ads', 'telemetry', 'cn']),
    skipIncludes: new Set(['google-scholar', 'category-scholar-ir']),
  });
  // 70-intl-tld.list 中已显式代理的国际后缀，避免重复或冲突
  const INTL_TLDS = new Set(['gov', 'edu', 'ac.uk', 'org.uk', 'gov.uk', 'mil', 'ac.jp', 'go.jp', 'edu.au', 'gov.au']);
  const academic = dedupeEntries(
    academicRaw,
    (e) => isSafeProxyDomain(e.domain)
      && !/(?:^|\.)(?:google|googleapis|googleusercontent|gstatic)\./.test(e.domain)
      && !matchesSuffixSet(e.domain, INTL_TLDS)
  );

  // 5. 研发与云服务 (PROXY)：从 v2fly/category-dev 核心开发生态及 cloudflare/mdn 精选
  const DEV_CURATED = [
    'ghcr.io', 'gcr.io', 'quay.io', 'pkg.dev', 'yarnpkg.com', 'pnpm.io', 'bun.sh',
    'biomejs.dev', 'vitejs.dev', 'nextjs.org', 'tailwindcss.com', 'svelte.dev',
    'vuejs.org', 'reactjs.org', 'typescript-lang.org', 'typescriptlang.org',
    'developer.mozilla.org', 'mdn.mozilla.net', 'jetbrains.com', 'sentry.io',
    'datadoghq.com', 'grafana.com', 'stripe.dev', 'twilio.com', 'resend.com',
    'neon.tech', 'turso.tech', 'upstash.com', 'planetscale.com', 'convex.dev',
    'clerk.com', 'auth0.com', 'firebase.google.com', 'pages.dev', 'r2.dev',
    'r2.cloudflarestorage.com', 'npmjs.org', 'gradle.org', 'apache.org',
    'mozilla.org', 'rustup.rs', 'docs.rs', 'pkg.go.dev', 'pypi.python.org',
    'homebrew.sh', 'gitlab.io', 'github.io', 'github.dev', 'githubusercontent.com',
    'raw.github.com', 'gist.github.com', 'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
  ];
  const devIncludes = ['github', 'gitlab', 'docker', 'kubernetes', 'hashicorp', 'jetbrains', 'sentry', 'grafanalabs', 'firebase', 'python', 'rust', 'golang', 'homebrew', 'npmjs', 'stackexchange', 'mdn'];
  const devUpstream = (await Promise.all(
    devIncludes.map((cat) => resolveCategory(cat, {
      excludeTags: new Set(['ads', 'telemetry', 'cn']),
      skipIncludes: new Set(['apple-dev', 'microsoft-dev', 'github-copilot', 'jetbrains-ai']),
    }))
  )).flat();
  const cfUpstream = await resolveCategory('cloudflare', {
    excludeTags: new Set(['ads', 'telemetry', 'cn']),
    skipIncludes: new Set(['cloudflare-cn']),
  });
  const devMerged = [
    ...devUpstream.filter((e) => !/aliyuncs\.com$/.test(e.domain)),
    ...cfUpstream,
    ...DEV_CURATED.map((d) => ({ type: /^(?:developer\.mozilla\.org|firebase\.google\.com|pypi\.python\.org|pkg\.go\.dev|raw\.github\.com|gist\.github\.com|objects\.githubusercontent\.com|release-assets\.githubusercontent\.com)$/.test(d) ? 'DOMAIN' : 'DOMAIN-SUFFIX', domain: d })),
  ];
  const devCloud = dedupeEntries(
    devMerged,
    (e) => isSafeProxyDomain(e.domain)
      && !matchesSuffixSet(e.domain, INTL_TLDS)
      && e.domain !== 'arkoselabs.com'
      && !e.domain.endsWith('.arkoselabs.com')
  );

  // 6. 高频国内生态补充 (DIRECT)：校验 v2fly 核心国内列表连通并严格排除 PDD 与海外规则域
  const DOMESTIC_CURATED = [
    'sf-express.com', 'zto.com', 'yto.net.cn', 'sto.cn', 'yundaex.com',
    'wps.cn', 'wps.com', 'kdocs.cn', 'feishu.net', 'jianguoyun.com', 'yuque.com',
    'lanzoui.com', 'lanzoux.com', 'lanzouy.com', 'lanzoub.com',
    'alipan.com', 'aliyundrive.com', '115.com', '115cdn.com', 'quark.cn',
    'mihoyo.com', 'miyoushe.com', 'hypergryph.com', 'kurogames.com', 'papegames.com',
    'taptap.cn', 'taptap.com', 'xueqiu.com', 'eastmoney.com', '10jqka.com.cn',
    'luckincoffee.com', 'lkcoffee.com', 'chagee.com',
    'sspai.com', 'csdn.net', 'juejin.cn', 'jianshu.com', 'gitee.com', 'oschina.net', 'cnblogs.com',
    'douban.com', 'doubanio.com', 'kuaishou.com', 'yximgs.com', 'kwimgs.com', 'kwaicdn.com',
    'mgtv.com', 'hunantv.com', 'hitv.com', 'acfun.cn', 'ixigua.com',
    'toutiaoapi.com', 'douyinpic.com', 'douyinvod.com', 'byteimg.com', 'bytednsdoc.com',
    'bytegecko.com', 'qishui.com', 'amemv.com', 'biliimg.com', 'mafengwo.cn',
    'xiaohongshu.net', 'rnote.com', 'coolapk.net', 'weread.qq.com', 'qcloudcdn.com',
    'cos.ap-guangzhou.myqcloud.com', 'meeting.tencent.com', 'docs.qq.com',
    'weixin.com', 'wechat.com', 'qqmail.com',
  ];
  await Promise.all(['alibaba', 'baidu', 'bilibili', 'bytedance', 'tencent', 'kuaishou'].map((c) => fetchList(c)));
  const domesticExtra = dedupeEntries(
    DOMESTIC_CURATED.map((d) => ({ type: d.startsWith('cos.') || d.startsWith('weread.') || d.startsWith('meeting.') || d.startsWith('docs.') ? 'DOMAIN' : 'DOMAIN-SUFFIX', domain: d })),
    (e) => !PDD_RE.test(e.domain)
  );

  const payload = {
    _meta: {
      source: 'https://github.com/v2fly/domain-list-community',
      license: 'MIT',
      generatedAt: new Date().toISOString().slice(0, 10),
    },
    OpenAI: openai,
    Claude: claude,
    Gemini: gemini,
    MetaAI: metaai,
    AI: ai,
    DirectAI: directAi,
    Academic: academic,
    DevCloud: devCloud,
    DomesticExtra: domesticExtra,
  };

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(payload, null, 2) + '\n');
  for (const [k, v] of Object.entries(payload)) {
    if (Array.isArray(v)) console.log(`${k}: ${v.length} rules`);
  }
  console.log(`Wrote ${path.relative(ROOT, OUT)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
