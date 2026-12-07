'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { strict: strictAssert } = require('assert');

module.exports = function ({ test, assert, ROOT, read, body, sectionOf, routeOf }) {
  function listAllFiles(dir, prefix = '') {
    const out = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === '.git' || ent.name === 'node_modules') continue;
      const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
      if (ent.isDirectory()) out.push(...listAllFiles(path.join(dir, ent.name), rel));
      else out.push(rel);
    }
    return out;
  }

  const allRepoFiles = listAllFiles(ROOT);

  function runScript(relPath, env) {
    const code = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
    let doneCount = 0;
    let doneArg = null;
    const ctx = vm.createContext({
      console,
      JSON,
      Object,
      Array,
      String,
      Number,
      Boolean,
      Math,
      Date,
      RegExp,
      Error,
      TypeError,
      RangeError,
      Map,
      Set,
      Symbol,
      Uint8Array,
      Int32Array,
      ArrayBuffer,
      DataView,
      TextEncoder,
      TextDecoder,
      encodeURIComponent,
      decodeURIComponent,
      parseInt,
      isNaN,
      ...env,
      $done(res) {
        doneCount += 1;
        if (doneCount === 1) doneArg = res;
      },
    });
    ctx.globalThis = ctx;
    vm.runInContext(code, ctx, { filename: relPath });
    strictAssert.strictEqual(doneCount, 1, `${relPath} should call $done exactly once (got ${doneCount})`);
    return doneArg;
  }

  function assertEmptyDone(res, msg) {
    strictAssert.strictEqual(typeof res, 'object', msg);
    assert(res !== null, msg);
    strictAssert.strictEqual(Object.keys(res).length, 0, `${msg} (expected empty $done({}), got keys: ${Object.keys(res).join(',')})`);
  }

  function parseScriptEntries(text) {
    return body(sectionOf(text, 'Script')).map((line) => {
      const m = line.match(/^([^=\s]+)\s*=\s*(.+)$/);
      if (!m) return null;
      const kv = {};
      m[2].split(',').forEach((seg) => {
        const idx = seg.indexOf('=');
        if (idx > 0) kv[seg.slice(0, idx).trim()] = seg.slice(idx + 1).trim();
      });
      return { name: m[1], ...kv };
    }).filter(Boolean);
  }

  // Minimal protobuf wire codec for Tieba binary verification
  function writeVarint(v) {
    const out = [];
    let n = v >>> 0;
    while (n > 127) {
      out.push((n & 127) | 128);
      n >>>= 7;
    }
    out.push(n);
    return out;
  }

  function pbVarint(fieldNo, value) {
    return Uint8Array.from([...writeVarint((fieldNo << 3) | 0), ...writeVarint(value)]);
  }

  function pbBytes(fieldNo, payload) {
    return Uint8Array.from([
      ...writeVarint((fieldNo << 3) | 2),
      ...writeVarint(payload.length),
      ...payload,
    ]);
  }

  function pbStr(fieldNo, str) {
    return pbBytes(fieldNo, Buffer.from(str, 'utf8'));
  }

  function pbConcat(...chunks) {
    const total = chunks.reduce((n, c) => n + c.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  }

  function pbReadFields(buf) {
    const fields = [];
    let pos = 0;
    function readVarint() {
      let val = 0;
      let shift = 0;
      while (pos < buf.length) {
        const b = buf[pos++];
        val |= (b & 127) << shift;
        if ((b & 128) === 0) return val >>> 0;
        shift += 7;
      }
      throw new Error('Truncated varint');
    }
    while (pos < buf.length) {
      const tag = readVarint();
      const fieldNo = tag >>> 3;
      const wireType = tag & 7;
      if (wireType === 0) {
        fields.push({ fieldNo, wireType, value: readVarint() });
      } else if (wireType === 2) {
        const len = readVarint();
        const bytes = buf.subarray(pos, pos + len);
        pos += len;
        fields.push({ fieldNo, wireType, bytes });
      } else {
        throw new Error(`Unexpected wireType ${wireType}`);
      }
    }
    return fields;
  }

  // =========================================================================
  // 1. Tieba SR: auth/risk protection, regex isolation, MITM & scripts
  // =========================================================================
  test('Tieba SR: auth & risk-control DIRECT before AWAvenue while Baidu ads remain REJECT', () => {
    const authRiskHosts = [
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
    const adHosts = [
      'mobads.baidu.com',
      'pos.baidu.com',
      'cpro.baidu.com',
      'afd.baidu.com',
      'eclick.baidu.com',
    ];

    for (const rel of ['Shadowrocket_LazyGroup_Merged.conf', 'Shadowrocket_AllInOne_Ultimate.conf']) {
      const rules = body(sectionOf(read(rel), 'Rule'));
      const chinaIdx = rules.findIndex((r) => r.includes('China_Domain.list'));
      assert(chinaIdx >= 0, `${rel} missing China_Domain.list`);
      for (const h of authRiskHosts) {
        const idx = rules.findIndex((r) => r.startsWith(`DOMAIN,${h},DIRECT`));
        assert(idx >= 0 && idx < chinaIdx, `${rel} should route ${h} DIRECT before China_Domain.list`);
        strictAssert.strictEqual(routeOf(rules, h).policy, 'DIRECT', `${rel} routeOf(${h})`);
      }
    }

    for (const rel of ['modules/adblock-ultimate.sgmodule', 'modules/adblock.sgmodule']) {
      const rules = body(sectionOf(read(rel), 'Rule'));
      const awaIdx = rules.findIndex((r) => r.includes('AWAvenue-Ads-Rule'));
      assert(awaIdx >= 0, `${rel} missing AWAvenue`);
      for (const h of authRiskHosts) {
        const idx = rules.findIndex((r) => r.startsWith(`DOMAIN,${h},DIRECT`));
        assert(idx >= 0 && idx < awaIdx, `${rel} should protect ${h} DIRECT before AWAvenue`);
        strictAssert.strictEqual(routeOf(rules, h).policy, 'DIRECT', `${rel} routeOf(${h})`);
      }
      for (const h of adHosts) {
        strictAssert.strictEqual(routeOf(rules, h).policy, 'REJECT', `${rel} should still REJECT ${h}`);
      }
    }

    const tiebaRules = body(sectionOf(read('modules/tieba.sgmodule'), 'Rule'));
    for (const h of authRiskHosts) {
      strictAssert.strictEqual(routeOf(tiebaRules, h).policy, 'DIRECT', `modules/tieba.sgmodule routeOf(${h})`);
    }
  });

  test('Tieba SR: tieba_json vs tieba_proto regex mutual exclusion', () => {
    const jsonUrls = [
      'https://tiebac.baidu.com/c/s/sync',
      'https://tiebac.baidu.com/c/f/frs/page?from=feed',
      'https://tiebac.baidu.com/c/f/frs/page?mycmd=1',
      'http://c.tieba.baidu.com/c/f/pb/page?kz=123',
      'https://tiebac.baidu.com/c/f/ad/getSplashAd?v=1',
      'https://tiebac.baidu.com/tiebaads/commonbatch?x=1',
      'https://tiebac.baidu.com/c/f/pb/picpage?kz=1',
      'https://tiebac.baidu.com/c/f/excellent/personalized',
    ];
    const protoUrls = [
      'https://tiebac.baidu.com/c/f/frs/page?cmd=301001&format=proto',
      'https://tiebac.baidu.com/c/f/frs/page?from=feed&cmd=301001',
      'https://tiebac.baidu.com/c/f/pb/page?cmd=302001',
      'https://tiebac.baidu.com/c/f/pb/page?cmd=309751',
      'https://tiebac.baidu.com/c/f/ad/getFeedAd?cmd=309731',
      'https://tiebac.baidu.com/c/b/ad/adBid?cmd=309732',
      'http://c.tieba.baidu.com/c/f/frs/threadlist?cmd=301002',
    ];

    for (const rel of ['modules/tieba.sgmodule', 'modules/adblock-ultimate.sgmodule']) {
      const scripts = parseScriptEntries(read(rel));
      const jsonScript = scripts.find((s) => s.name === 'tieba_json');
      const protoScript = scripts.find((s) => s.name === 'tieba_proto');
      assert(jsonScript && protoScript, `${rel} missing tieba scripts`);
      const jsonRe = new RegExp(jsonScript.pattern);
      const protoRe = new RegExp(protoScript.pattern);

      for (const u of jsonUrls) {
        assert(jsonRe.test(u), `${rel} tieba_json should match ${u}`);
        assert(!protoRe.test(u), `${rel} tieba_proto must NOT match JSON url ${u}`);
      }
      for (const u of protoUrls) {
        assert(protoRe.test(u), `${rel} tieba_proto should match ${u}`);
        assert(!jsonRe.test(u), `${rel} tieba_json must NOT match proto url ${u}`);
      }
    }
  });

  test('Tieba SR: MITM tiebac.baidu.com only and no c/s/log rewrite', () => {
    const srConfsAndMods = allRepoFiles.filter(
      (f) => f.endsWith('.sgmodule') || /^Shadowrocket_.*\.conf$/.test(f),
    );
    for (const rel of ['modules/tieba.sgmodule', 'modules/adblock-ultimate.sgmodule', ...srConfsAndMods]) {
      const text = read(rel);
      const mitm = sectionOf(text, 'MITM');
      assert(!/(?:^|[,\s])tieba\.baidu\.com(?:[,\s]|$)/i.test(mitm), `${rel} MITM must NOT include tieba.baidu.com`);
      assert(!/(?:^|[,\s])c\.tieba\.baidu\.com(?:[,\s]|$)/i.test(mitm), `${rel} MITM must NOT include c.tieba.baidu.com`);
      assert(!/c\/s\/log/i.test(sectionOf(text, 'URL Rewrite')), `${rel} must NOT block c/s/log`);
    }
    for (const rel of ['modules/tieba.sgmodule', 'modules/adblock-ultimate.sgmodule']) {
      const mitm = sectionOf(read(rel), 'MITM');
      assert(/\btiebac\.baidu\.com\b/i.test(mitm), `${rel} MITM must include tiebac.baidu.com`);
    }
  });

  test('Tieba SR: tieba-json-sr.js preserves auth/session fields and surgically cleans ads', () => {
    const syncPayload = {
      recent_client_info: { session: 'keep-me' },
      scheme_whitelist: ['tb://ok'],
      push_strategy_new: { on: 1 },
      activity_switch: { ok: 1 },
      video_report_config: { v: 1 },
      lcs_strategy: { conn_conf: { host: 'lcs.baidu.com', port: 443 } },
      cloud_control_data_info: {
        common_config: { external_abtest_switch: { a: 1 }, keep_flag: 'yes' },
      },
      screen_fill_data_result: {
        screen_fill_advertisement_bear_switch: '1',
        screen_fill_advertisement_plj_cpc_switch: '1',
      },
      advertisement_config: { bad: 1 },
      floating_icon: { bad: 1 },
      h5_pop_ups: { bad: 1 },
      wl_config: {
        home_ad_num: 3,
        pb_banner_funad_cache_strategy: { drop: 1 },
      },
      config: {
        switch: [
          { name: 'platform_csj_init', type: '1' },
          { name: 'user_keep_switch', type: '1' },
        ],
      },
    };
    const syncRes = runScript('modules/scripts/tieba-json-sr.js', {
      $request: { url: 'https://tiebac.baidu.com/c/s/sync' },
      $response: { body: JSON.stringify(syncPayload) },
    });
    assert(syncRes.body, 'c/s/sync should return modified body');
    const outSync = JSON.parse(syncRes.body);
    strictAssert.deepStrictEqual(outSync.recent_client_info, syncPayload.recent_client_info);
    strictAssert.deepStrictEqual(outSync.scheme_whitelist, syncPayload.scheme_whitelist);
    strictAssert.deepStrictEqual(outSync.push_strategy_new, syncPayload.push_strategy_new);
    strictAssert.deepStrictEqual(outSync.activity_switch, syncPayload.activity_switch);
    strictAssert.deepStrictEqual(outSync.video_report_config, syncPayload.video_report_config);
    strictAssert.deepStrictEqual(outSync.lcs_strategy.conn_conf, syncPayload.lcs_strategy.conn_conf);
    strictAssert.strictEqual(outSync.cloud_control_data_info.common_config.keep_flag, 'yes');
    strictAssert.strictEqual(outSync.cloud_control_data_info.common_config.external_abtest_switch, null);
    strictAssert.strictEqual(outSync.advertisement_config, undefined);
    strictAssert.strictEqual(outSync.floating_icon, undefined);
    strictAssert.strictEqual(outSync.h5_pop_ups, undefined);
    strictAssert.strictEqual(outSync.screen_fill_data_result.screen_fill_advertisement_bear_switch, '0');
    strictAssert.strictEqual(outSync.screen_fill_data_result.screen_fill_advertisement_plj_cpc_switch, '0');
    strictAssert.strictEqual(outSync.wl_config.home_ad_num, 0);
    strictAssert.strictEqual(outSync.wl_config.pb_banner_funad_cache_strategy, undefined);
    strictAssert.strictEqual(outSync.config.switch[0].type, '0');
    strictAssert.strictEqual(outSync.config.switch[1].type, '1');

    const pbPayload = {
      recom_ala_info: { live_id: 99 },
      banner_list: {
        app: [{ app_name: 'useful-bar', goods_info: [{ id: 1 }] }],
        pb_banner_ad: { goods_info: [{ id: 2 }], live_ad: { id: 3 } },
      },
      post_list: [
        { id: 1, outer_item: { ad: 1 }, novelRecomCard: { ad: 1 }, game_card: { ad: 1 }, business_card: { ad: 1 } },
      ],
    };
    const pbRes = runScript('modules/scripts/tieba-json-sr.js', {
      $request: { url: 'https://tiebac.baidu.com/c/f/pb/page' },
      $response: { body: JSON.stringify(pbPayload) },
    });
    const outPb = JSON.parse(pbRes.body);
    strictAssert.strictEqual(outPb.recom_ala_info, null);
    strictAssert.strictEqual(outPb.banner_list.app.length, 1);
    strictAssert.strictEqual(outPb.banner_list.app[0].app_name, 'useful-bar');
    strictAssert.deepStrictEqual(outPb.banner_list.app[0].goods_info, []);
    strictAssert.deepStrictEqual(outPb.banner_list.pb_banner_ad.goods_info, []);
    strictAssert.strictEqual(outPb.banner_list.pb_banner_ad.live_ad, null);
    strictAssert.strictEqual(outPb.post_list[0].outer_item, null);
    strictAssert.strictEqual(outPb.post_list[0].novelRecomCard, null);
    strictAssert.strictEqual(outPb.post_list[0].game_card, null);
    strictAssert.strictEqual(outPb.post_list[0].business_card, null);

    const cleanPb = { banner_list: { app: [{ app_name: 'clean', goods_info: [] }] }, post_list: [{ id: 2 }] };
    const untouched = runScript('modules/scripts/tieba-json-sr.js', {
      $request: { url: 'https://tiebac.baidu.com/c/f/pb/page' },
      $response: { body: JSON.stringify(cleanPb) },
    });
    assertEmptyDone(untouched, 'unmodified JSON should $done({})');
  });

  test('Tieba SR: tieba-proto-sr.js binary wire cleanup (302001, 309751, unknown preservation, passthrough)', () => {
    // 1) cmd=302001 PbPageResIdl
    const appMsg = pbConcat(
      pbStr(99, 'keep-app-meta'),
      pbBytes(30, pbVarint(1, 888)), // goods_info
    );
    const pbBannerAdMsg = pbConcat(
      pbStr(97, 'keep-pb-banner-shell'),
      pbBytes(30, pbVarint(1, 999)), // goods_info
      pbBytes(38, pbBytes(1, pbVarint(1, 666))), // live_ad -> recom_ala_info -> live_id
    );
    const bannerListMsg = pbConcat(
      pbBytes(1, appMsg), // repeated App
      pbBytes(5, pbBannerAdMsg), // pb_banner_ad
    );
    const postMsg = pbConcat(
      pbStr(98, 'post-text'),
      pbBytes(54, pbVarint(1, 777)), // outer_item
      pbBytes(67, pbStr(1, 'novel-icon')), // novelRecomCard
    );
    const pbPageData = pbConcat(
      pbBytes(6, postMsg),
      pbBytes(12, bannerListMsg),
      pbBytes(55, pbVarint(1, 555)), // recom_ala_info
      pbVarint(99, 42), // unknown field inside data
    );
    const pbPageRes = pbBytes(2, pbPageData);
    const origHeaders = {
      'Content-Length': '999',
      'Content-Encoding': 'gzip',
      'Transfer-Encoding': 'chunked',
      'Connection': 'keep-alive',
      'ETag': '"v1"',
      'Digest': 'sha-256=abc',
      'Content-MD5': 'abc',
      'Cache-Control': 'no-cache',
    };
    const headersSnapshot = { ...origHeaders };

    const out302001 = runScript('modules/scripts/tieba-proto-sr.js', {
      $request: { url: 'https://tiebac.baidu.com/c/f/pb/page?cmd=302001' },
      $response: { body: pbPageRes, status: 200, headers: origHeaders },
    });
    strictAssert.deepStrictEqual(origHeaders, headersSnapshot, 'must not mutate input $response.headers');
    assert(out302001.body instanceof Uint8Array, 'cmd=302001 should return modified Uint8Array');
    strictAssert.strictEqual(out302001.headers['Cache-Control'], 'no-cache');
    for (const h of ['Content-Length', 'Content-Encoding', 'Transfer-Encoding', 'Connection', 'ETag', 'Digest', 'Content-MD5']) {
      strictAssert.strictEqual(out302001.headers[h], undefined, `stale header ${h} must be stripped`);
    }

    const topFields = pbReadFields(out302001.body);
    const dataField = topFields.find((f) => f.fieldNo === 2);
    assert(dataField, 'decoded response missing field 2 (data)');
    const dataFields = pbReadFields(dataField.bytes);
    assert(dataFields.some((f) => f.fieldNo === 99 && f.value === 42), 'unknown field on data must be preserved');
    assert(!dataFields.some((f) => f.fieldNo === 55), 'recom_ala_info (55) must be stripped');
    const outBanner = dataFields.find((f) => f.fieldNo === 12);
    assert(outBanner, 'banner_list (12) structure should remain with app');
    const bannerSub = pbReadFields(outBanner.bytes);
    const outPbBannerAd = bannerSub.find((f) => f.fieldNo === 5);
    assert(outPbBannerAd, 'pb_banner_ad (5) container must remain');
    const pbBannerAdSub = pbReadFields(outPbBannerAd.bytes);
    assert(!pbBannerAdSub.some((f) => f.fieldNo === 30), 'pb_banner_ad.goods_info (30) must be stripped');
    assert(!pbBannerAdSub.some((f) => f.fieldNo === 38), 'pb_banner_ad.live_ad (38) must be stripped');
    assert(pbBannerAdSub.some((f) => f.fieldNo === 97), 'pb_banner_ad unknown field (97) must remain');
    const outApp = bannerSub.find((f) => f.fieldNo === 1);
    assert(outApp, 'app entry should remain in banner_list');
    const appSub = pbReadFields(outApp.bytes);
    assert(!appSub.some((f) => f.fieldNo === 30), 'goods_info (30) must be stripped from banner app');
    assert(appSub.some((f) => f.fieldNo === 99), 'app unknown meta field must remain');

    const outPost = dataFields.find((f) => f.fieldNo === 6);
    assert(outPost, 'post (6) must remain');
    const postSub = pbReadFields(outPost.bytes);
    assert(!postSub.some((f) => f.fieldNo === 54), 'outer_item (54) must be stripped');
    assert(!postSub.some((f) => f.fieldNo === 67), 'novelRecomCard (67) must be stripped');
    assert(postSub.some((f) => f.fieldNo === 98), 'post normal content must remain');

    // 2) cmd=309751 PbListResIdl
    const pbListPayload = pbBytes(
      2,
      pbBytes(
        6,
        pbConcat(pbStr(88, 'first-floor-body'), pbBytes(67, pbStr(1, 'novel-ad'))),
      ),
    );
    const out309751 = runScript('modules/scripts/tieba-proto-sr.js', {
      $request: { url: 'https://tiebac.baidu.com/c/f/pb/page?cmd=309751' },
      $response: { body: pbListPayload, status: 200, headers: { 'Content-Length': '50' } },
    });
    assert(out309751.body instanceof Uint8Array, 'cmd=309751 should return modified body');
    const listData = pbReadFields(pbReadFields(out309751.body).find((f) => f.fieldNo === 2).bytes);
    const firstFloor = pbReadFields(listData.find((f) => f.fieldNo === 6).bytes);
    assert(!firstFloor.some((f) => f.fieldNo === 67), 'cmd=309751 novelRecomCard (67) must be stripped');
    assert(firstFloor.some((f) => f.fieldNo === 88), 'cmd=309751 normal field (88) must be preserved');

    // 3) Untouched passthrough
    const cleanProto = pbBytes(2, pbConcat(pbBytes(6, pbStr(98, 'clean-post')), pbVarint(99, 7)));
    const untouchedProto = runScript('modules/scripts/tieba-proto-sr.js', {
      $request: { url: 'https://tiebac.baidu.com/c/f/pb/page?cmd=302001' },
      $response: { body: cleanProto, status: 200, headers: {} },
    });
    assertEmptyDone(untouchedProto, 'unmodified protobuf should $done({})');

    // 4) Corrupted bytes passthrough
    const badProto = runScript('modules/scripts/tieba-proto-sr.js', {
      $request: { url: 'https://tiebac.baidu.com/c/f/pb/page?cmd=302001' },
      $response: { body: new Uint8Array([0xff, 0xff, 0x12, 0x7f]), status: 200, headers: {} },
    });
    assertEmptyDone(badProto, 'corrupted protobuf should safely $done({})');
  });

  // =========================================================================
  // 2. Coolapk SR: startup SDKs + ByteDance TNC, coolapk-sr.js & direct-link
  // =========================================================================
  test('Coolapk SR: startup SDKs and ByteDance TNC are DIRECT before AWAvenue while ads stay REJECT', () => {
    const coolapkSafeHosts = [
      'baichuan-sdk.alicdn.com',
      'nbsdk-baichuan.alicdn.com',
      'baichuan-sdk.taobao.com',
      'mazu.m.qq.com',
      'tmfmazu.m.qq.com',
      'ios.bugly.qq.com',
      'tnc0-aliec2.zijieapi.com',
      'tnc3-alisc1.toutiaoapi.com',
      'tnc3-aliec2.snssdk.com',
      'tnc3-aliec2.bytedance.com',
    ];
    const coolapkAdHosts = ['ad.api.coolapk.com', 'gdt.qq.com', 'pangolin-sdk-toutiao.com'];

    for (const rel of ['modules/adblock-ultimate.sgmodule', 'modules/adblock.sgmodule']) {
      const rules = body(sectionOf(read(rel), 'Rule'));
      const awaIdx = rules.findIndex((r) => r.includes('AWAvenue-Ads-Rule'));
      assert(awaIdx >= 0, `${rel} missing AWAvenue`);
      for (const h of coolapkSafeHosts) {
        const idx = rules.findIndex((r) => r.startsWith(`DOMAIN,${h},DIRECT`));
        assert(idx >= 0 && idx < awaIdx, `${rel} should protect ${h} before AWAvenue`);
        strictAssert.strictEqual(routeOf(rules, h).policy, 'DIRECT', `${rel} routeOf(${h})`);
      }
      for (const h of coolapkAdHosts) {
        strictAssert.strictEqual(routeOf(rules, h).policy, 'REJECT', `${rel} must REJECT ${h}`);
      }
    }

    const coolapkRules = body(sectionOf(read('modules/coolapk.sgmodule'), 'Rule'));
    for (const h of coolapkSafeHosts) {
      strictAssert.strictEqual(routeOf(coolapkRules, h).policy, 'DIRECT', `coolapk.sgmodule routeOf(${h})`);
    }
    strictAssert.strictEqual(routeOf(coolapkRules, 'ad.api.coolapk.com').policy, 'REJECT');
  });

  test('Coolapk SR: coolapk-sr.js handles init req/resp, feeds, detail, search, topic & untouched passthrough', () => {
    // Request hook on /v6/main/init
    const reqHeaders = {
      'If-None-Match': '"abc"',
      'If-Modified-Since': 'Wed, 01 Jan 2025 00:00:00 GMT',
      'X-App-Token': 'keep',
    };
    const reqSnap = { ...reqHeaders };
    const initReqRes = runScript('modules/scripts/coolapk-sr.js', {
      $request: { url: 'https://api.coolapk.com/v6/main/init', headers: reqHeaders },
    });
    strictAssert.deepStrictEqual(reqHeaders, reqSnap, 'must not mutate original $request.headers');
    strictAssert.strictEqual(initReqRes.headers['If-None-Match'], undefined);
    strictAssert.strictEqual(initReqRes.headers['If-Modified-Since'], undefined);
    strictAssert.strictEqual(initReqRes.headers['Cache-Control'], 'no-cache');
    strictAssert.strictEqual(initReqRes.headers['X-App-Token'], 'keep');

    // Response hook on /v6/main/init (fixture + 944/945/20131-酷品 + ETag check)
    const initFixture = JSON.parse(read('tests/fixtures/coolapk_init.json'));
    initFixture.data.push({ entityId: 944, entityTemplate: 'configCard' });
    initFixture.data.push({ entityId: 945, entityTemplate: 'configCard' });
    const entry20131 = initFixture.data.find((x) => String(x.entityId) === '20131');
    assert(entry20131 && Array.isArray(entry20131.entities), 'coolapk_init.json missing 20131');
    entry20131.entities.push({ entityType: 'page', entityId: '9999', title: '酷品' });

    const initRespHeaders = { ETag: '"init-1"', 'Last-Modified': 'Mon, 01 Jan 2024', 'X-Keep': '1' };
    const initRes = runScript('modules/scripts/coolapk-sr.js', {
      $request: { url: 'https://api.coolapk.com/v6/main/init' },
      $response: { body: JSON.stringify(initFixture), headers: initRespHeaders },
    });
    strictAssert.strictEqual(initRes.headers.ETag, undefined);
    strictAssert.strictEqual(initRes.headers['Last-Modified'], undefined);
    strictAssert.strictEqual(initRes.headers['Cache-Control'], 'no-store');
    strictAssert.strictEqual(initRes.headers['X-Keep'], '1');

    const initOut = JSON.parse(initRes.body);
    const ids = initOut.data.map((x) => String(x.entityId));
    assert(!ids.includes('944') && !ids.includes('945') && !ids.includes('12345'), 'must remove 944, 945, and 12345 (imageCard)');
    assert(ids.includes('6390') && ids.includes('20131'), 'must preserve 6390 and 20131 tabs');
    assert(!initOut.data.some((x) => x.entityTemplate === 'imageCard'), 'must remove imageCard');
    const out20131 = initOut.data.find((x) => String(x.entityId) === '20131');
    strictAssert.deepStrictEqual(out20131.entities.map((e) => e.title), ['酷图']);

    const card6390 = initOut.data.find((x) => String(x.entityId) === '6390');
    assert(card6390, '6390 config card must remain');
    for (const splashMap of [card6390.extraDataArr, JSON.parse(card6390.extraData)]) {
      strictAssert.strictEqual(splashMap['SplashAd.Type'], '');
      strictAssert.strictEqual(splashMap['SplashAd.timeout'], '0');
      strictAssert.strictEqual(splashMap['SplashAd.Timeout'], '0');
      strictAssert.strictEqual(splashMap['SplashAd.Expires'], 9999999999);
      strictAssert.strictEqual(splashMap['SplashAd.onResume'], '0');
      strictAssert.strictEqual(splashMap.selectedHomeTab, 'V9_HOME_TAB_HEADLINE');
    }

    // Optional extra SplashAd keys patched when already present
    const initWithOptionalSplash = {
      data: [
        {
          entityId: 6390,
          extraDataArr: {
            'SplashAd.leaveTime': 1,
            'SplashAd.enable': '1',
            'SplashAd.show': '1',
            'SplashAd.coldStart': '1',
            'SplashAd.hotStart': '1',
          },
        },
      ],
    };
    const optOut = JSON.parse(
      runScript('modules/scripts/coolapk-sr.js', {
        $request: { url: 'https://api2.coolapk.com/v6/main/init' },
        $response: { body: JSON.stringify(initWithOptionalSplash), headers: {} },
      }).body,
    );
    const ed = optOut.data[0].extraDataArr;
    strictAssert.strictEqual(ed['SplashAd.Type'], '');
    strictAssert.strictEqual(ed['SplashAd.timeout'], '0');
    strictAssert.strictEqual(ed['SplashAd.Timeout'], '0');
    strictAssert.strictEqual(ed['SplashAd.Expires'], 9999999999);
    strictAssert.strictEqual(ed['SplashAd.onResume'], '0');
    strictAssert.strictEqual(ed['SplashAd.leaveTime'], 9999999999);
    strictAssert.strictEqual(ed['SplashAd.enable'], '0');
    strictAssert.strictEqual(ed['SplashAd.show'], '0');
    strictAssert.strictEqual(ed['SplashAd.coldStart'], '0');
    strictAssert.strictEqual(ed['SplashAd.hotStart'], '0');

    // /v6/page/dataList: imageScaleCard & sponsorCard removed, feed kept
    const pagePayload = {
      data: [
        { entityId: 100, entityTemplate: 'imageScaleCard', url: 'https://ad.example' },
        { entityId: 101, entityTemplate: 'sponsorCard' },
        { entityId: 102, entityTemplate: 'feed', title: 'real-post' },
      ],
    };
    const pageOut = JSON.parse(
      runScript('modules/scripts/coolapk-sr.js', {
        $request: { url: 'https://api.coolapk.com/v6/page/dataList?url=V9_HOME_TAB_FOLLOW' },
        $response: { body: JSON.stringify(pagePayload) },
      }).body,
    );
    strictAssert.deepStrictEqual(pageOut.data.map((x) => x.entityId), [102]);

    // /v6/feed/detail: relationRows + nested replyRows + hotReplyRows + topReplyRows
    const detailPayload = {
      data: {
        id: 1,
        relationRows: [
          { entityId: 2, entityTemplate: 'sponsorCard' },
          { entityId: 3, title: 'related-app' },
        ],
        topReplyRows: [
          { id: 10, entityTemplate: 'sponsorCard' },
          {
            id: 11,
            replyRows: [
              { id: 12, entityTemplate: 'sponsorCard' },
              { id: 13, message: 'real subreply' },
            ],
          },
        ],
        hotReplyRows: [
          { id: 20, is_ad: 1 },
          { id: 21, message: 'real hot reply' },
        ],
      },
    };
    const detailOut = JSON.parse(
      runScript('modules/scripts/coolapk-sr.js', {
        $request: { url: 'https://api.coolapk.com/v6/feed/detail?id=1' },
        $response: { body: JSON.stringify(detailPayload) },
      }).body,
    );
    strictAssert.deepStrictEqual(detailOut.data.relationRows.map((x) => x.entityId), [3]);
    strictAssert.deepStrictEqual(detailOut.data.topReplyRows.map((x) => x.id), [11]);
    strictAssert.deepStrictEqual(detailOut.data.topReplyRows[0].replyRows.map((x) => x.id), [13]);
    strictAssert.deepStrictEqual(detailOut.data.hotReplyRows.map((x) => x.id), [21]);

    // /v6/feed/dataList, /v6/search?type=all, /v6/topic/newTagDetail
    for (const u of [
      'https://api.coolapk.com/v6/feed/dataList?id=1',
      'https://api.coolapk.com/v6/search?type=all&searchValue=test',
      'https://api.coolapk.com/v6/topic/newTagDetail?tag=ai',
    ]) {
      const fixtureCopy = JSON.parse(read('tests/fixtures/coolapk_index.json'));
      const res = runScript('modules/scripts/coolapk-sr.js', {
        $request: { url: u },
        $response: { body: JSON.stringify(fixtureCopy) },
      });
      const out = JSON.parse(res.body);
      assert(out.data.length > 0 && out.data.length < fixtureCopy.data.length, `${u} should strip ads`);
    }

    // Unmodified payload -> $done({})
    const cleanFeed = { data: [{ entityId: 9001, entityTemplate: 'feed', title: 'normal' }] };
    const cleanRes = runScript('modules/scripts/coolapk-sr.js', {
      $request: { url: 'https://api.coolapk.com/v6/main/indexV8' },
      $response: { body: JSON.stringify(cleanFeed) },
    });
    assertEmptyDone(cleanRes, 'unmodified Coolapk feed should $done({})');
  });

  test('Coolapk SR: direct-link-sr.js rewrites www.coolapk.com/link and blocks XSS/CRLF/credentials', () => {
    const ok = runScript('modules/scripts/direct-link-sr.js', {
      $request: { url: 'https://www.coolapk.com/link?url=https%3A%2F%2Fexample.com%2Fabc%3Fx%3D1', headers: {} },
    });
    strictAssert.strictEqual(ok.response.status, 302);
    strictAssert.strictEqual(ok.response.headers.Location, 'https://example.com/abc?x=1');
    strictAssert.strictEqual(ok.response.headers['Cache-Control'], 'no-cache, no-store, must-revalidate');

    const badUrls = [
      'https://www.coolapk.com/link?url=javascript%3Aalert(1)',
      'https://www.coolapk.com/link?url=https%3A%2F%2Fexample.com%2F%0d%0aSet-Cookie%3Aa%3D1',
      'https://www.coolapk.com/link?url=https%3A%2F%2Fuser%3Apass%40example.com%2F',
      'https://www.coolapk.com/link?url=https%3A%2F%2Fevil..example.com%2F',
    ];
    for (const u of badUrls) {
      const blocked = runScript('modules/scripts/direct-link-sr.js', {
        $request: { url: u, headers: {} },
      });
      assertEmptyDone(blocked, `direct-link-sr must reject unsafe URL: ${u}`);
    }
  });

  // =========================================================================
  // 3. Bilibili SR: biliapi.net coverage & bilibili-json-sr.js
  // =========================================================================
  test('Bilibili SR: regex covers both app.bilibili.com and app.biliapi.net; bilibili-json-sr strips ads cleanly', () => {
    for (const rel of ['modules/bilibili.sgmodule', 'modules/adblock-ultimate.sgmodule']) {
      const bili = parseScriptEntries(read(rel)).find((s) => s.name === 'bili_json');
      assert(bili, `${rel} missing bili_json`);
      const re = new RegExp(bili.pattern);
      assert(re.test('https://app.bilibili.com/x/v2/splash/list'));
      assert(re.test('https://app.biliapi.net/x/v2/splash/brand/list'));
      assert(re.test('https://app.biliapi.net/x/v2/feed/index/story?x=1'));
      assert(re.test('https://app.biliapi.net/x/v2/search/square'));
    }

    const splashOut = JSON.parse(
      runScript('modules/scripts/bilibili-json-sr.js', {
        $request: { url: 'https://app.biliapi.net/x/v2/splash/list' },
        $response: {
          body: JSON.stringify({
            data: {
              show: [{ id: 1 }],
              brand_list: [{ id: 2 }],
              preload: [{ id: 3 }],
              splash_list: [{ id: 4 }],
              list: [{ id: 5, duration: 5, begin_time: 100, end_time: 200 }],
            },
          }),
        },
      }).body,
    );
    strictAssert.strictEqual(splashOut.data.show, undefined);
    strictAssert.deepStrictEqual(splashOut.data.brand_list, []);
    strictAssert.deepStrictEqual(splashOut.data.preload, []);
    strictAssert.deepStrictEqual(splashOut.data.splash_list, []);
    strictAssert.strictEqual(splashOut.data.list[0].duration, 0);
    strictAssert.strictEqual(splashOut.data.list[0].begin_time, 2240150400);
    strictAssert.strictEqual(splashOut.data.list[0].end_time, 2240150400);

    const feedOut = JSON.parse(
      runScript('modules/scripts/bilibili-json-sr.js', {
        $request: { url: 'https://app.biliapi.net/x/v2/feed/index/story' },
        $response: {
          body: JSON.stringify({
            data: {
              items: [
                { param: '1', card_goto: 'av', card_type: 'large_cover_v1' },
                { param: '2', ad_info: { creative_id: 9 } },
                { param: '3', card_goto: 'ad_web_s', card_type: 'cm_v2' },
                {
                  param: '4',
                  card_goto: 'banner',
                  card_type: 'banner_v8',
                  banner_item: [{ id: 1, type: 'ad' }, { id: 2, is_ad: true }],
                },
              ],
            },
          }),
        },
      }).body,
    );
    strictAssert.deepStrictEqual(feedOut.data.items.map((x) => x.param), ['1']);

    const squareOut = JSON.parse(
      runScript('modules/scripts/bilibili-json-sr.js', {
        $request: { url: 'https://app.bilibili.com/x/v2/search/square' },
        $response: {
          body: JSON.stringify({
            data: [
              { type: 'trending', data: { list: [{ keyword: 'normal' }, { keyword: 'ad', is_ad: 1 }] } },
              { type: 'promo', ad_info: { id: 1 } },
            ],
          }),
        },
      }).body,
    );
    strictAssert.strictEqual(squareOut.data.length, 1);
    strictAssert.deepStrictEqual(squareOut.data[0].data.list.map((x) => x.keyword), ['normal']);

    const untouched = runScript('modules/scripts/bilibili-json-sr.js', {
      $request: { url: 'https://app.bilibili.com/x/v2/feed/index?idx=0' },
      $response: { body: JSON.stringify({ data: { items: [{ param: '10', card_goto: 'av', card_type: 'large_cover_v1' }] } }) },
    });
    assertEmptyDone(untouched, 'unmodified bilibili feed should $done({})');
  });

  // =========================================================================
  // 4. AdBlock O(1) speed, 0 shadowed REJECTs & malformed response safety
  // =========================================================================
  test('AdBlock SR: 0 shadowed REJECTs and O(1) -> IP -> QUIC -> linear rule ordering', () => {
    for (const rel of ['modules/adblock-ultimate.sgmodule', 'modules/adblock.sgmodule']) {
      const rules = body(sectionOf(read(rel), 'Rule'));
      const seenRejectSuffixes = new Set();
      const seenRejectDomains = new Set();

      for (const r of rules) {
        const parts = r.split(',');
        if (parts[2] !== 'REJECT') continue;
        if (parts[0] === 'DOMAIN') {
          const dom = parts[1].toLowerCase();
          assert(!seenRejectDomains.has(dom), `${rel} duplicate DOMAIN REJECT: ${dom}`);
          const labels = dom.split('.');
          for (let i = 0; i < labels.length; i++) {
            const suf = labels.slice(i).join('.');
            assert(!seenRejectSuffixes.has(suf), `${rel} ${r} is shadowed by DOMAIN-SUFFIX,${suf},REJECT`);
          }
          seenRejectDomains.add(dom);
        } else if (parts[0] === 'DOMAIN-SUFFIX') {
          const suf = parts[1].toLowerCase();
          const labels = suf.split('.');
          for (let i = 0; i < labels.length; i++) {
            const anc = labels.slice(i).join('.');
            assert(!seenRejectSuffixes.has(anc), `${rel} ${r} is shadowed by DOMAIN-SUFFIX,${anc},REJECT`);
          }
          seenRejectSuffixes.add(suf);
        }
      }

      const awaIdx = rules.findIndex((r) => r.includes('AWAvenue-Ads-Rule'));
      const rejectDomains = rules.map((r, i) => ({ r, i })).filter(({ r }) => /^DOMAIN(-SUFFIX)?,.*,REJECT$/.test(r));
      const ipCidrs = rules.map((r, i) => ({ r, i })).filter(({ r }) => /^IP-CIDR6?,.*,REJECT/.test(r));
      const quicRules = rules.map((r, i) => ({ r, i })).filter(({ r }) => r.startsWith('AND,((PROTOCOL,UDP),(DST-PORT,443),'));
      const linearRules = rules.map((r, i) => ({ r, i })).filter(({ r }) => /^(URL-REGEX|USER-AGENT),/.test(r));

      assert(rejectDomains.length > 0 && ipCidrs.length > 0 && linearRules.length > 0, `${rel} missing rule buckets`);
      const lastRejectDomainIdx = rejectDomains[rejectDomains.length - 1].i;
      const firstIpIdx = ipCidrs[0].i;
      const lastIpIdx = ipCidrs[ipCidrs.length - 1].i;
      const firstLinearIdx = linearRules[0].i;

      assert(firstIpIdx > lastRejectDomainIdx, `${rel} IP-CIDR must follow O(1) DOMAIN/DOMAIN-SUFFIX REJECTs`);
      assert(firstLinearIdx > lastIpIdx, `${rel} URL-REGEX/USER-AGENT must follow IP-CIDR REJECTs`);
      if (quicRules.length > 0) {
        const firstQuicIdx = quicRules[0].i;
        const lastQuicIdx = quicRules[quicRules.length - 1].i;
        assert(firstQuicIdx > awaIdx, `${rel} QUIC AND rules must appear after AWAvenue`);
        assert(firstQuicIdx > lastRejectDomainIdx, `${rel} QUIC AND rules must appear after O(1) domain REJECTs`);
        assert(firstLinearIdx > lastQuicIdx, `${rel} URL-REGEX/USER-AGENT must appear after QUIC AND rules`);
      }
    }
  });

  test('Scripts SR: malformed/empty/HTML/null responses fail closed via $done({})', () => {
    const scriptsAndUrls = [
      ['modules/scripts/tieba-json-sr.js', 'https://tiebac.baidu.com/c/s/sync'],
      ['modules/scripts/bilibili-json-sr.js', 'https://app.bilibili.com/x/v2/feed/index'],
      ['modules/scripts/coolapk-sr.js', 'https://api.coolapk.com/v6/main/init'],
    ];
    for (const [script, url] of scriptsAndUrls) {
      for (const badBody of ['', '<html>502 Bad Gateway</html>', 'null', '123', '{}']) {
        const out = runScript(script, {
          $request: { url },
          $response: { body: badBody, headers: {} },
        });
        assertEmptyDone(out, `${script} on bad body ${JSON.stringify(badBody)} should $done({})`);
      }
    }
  });

  // =========================================================================
  // 5. Routing upgrade (v2fly 2026 + DOMAIN-SETs + srHost) & Loon isolation
  // =========================================================================
  test('Routing SR: 2026 AI domains, GlobalScholar/Discord & high-speed DOMAIN-SET ordering', () => {
    const lazyText = read('Shadowrocket_LazyGroup_Merged.conf');
    const lazyRules = body(sectionOf(lazyText, 'Rule'));
    const aioRules = body(sectionOf(read('Shadowrocket_AllInOne_Ultimate.conf'), 'Rule'));

    const aiExpectations = [
      ['claude.com', 'Claude'],
      ['claudeusercontent.com', 'Claude'],
      ['clau.de', 'Claude'],
      ['jules.google.com', 'Gemini'],
      ['antigravity.google', 'Gemini'],
      ['ai.studio', 'Gemini'],
      ['chatgpt.livekit.cloud', 'OpenAI'],
      ['chatgpt.site', 'OpenAI'],
      ['windsurf.com', 'AI'],
      ['dify.ai', 'AI'],
      ['opencode.ai', 'AI'],
      ['qwen.ai', 'DIRECT'],
      ['yuanbao.tencent.com', 'DIRECT'],
      ['klingai.com', 'DIRECT'],
    ];
    for (const [host, policy] of aiExpectations) {
      strictAssert.strictEqual(routeOf(lazyRules, host).policy, policy, `LazyGroup ${host} -> ${policy}`);
    }

    // Verify no .ir academic domains crept in from category-scholar-ir
    const v2fly = JSON.parse(read('src/sr-data/v2fly-routing.json'));
    assert(!v2fly.Academic.some((r) => /\.ir$/i.test(r.split(',')[1] || '')), 'v2fly Academic must exclude .ir');

    // DOMAIN-SET & RULE-SET ordering in both SR confs
    for (const [name, rules] of [['LazyGroup', lazyRules], ['AllInOne', aioRules]]) {
      const scholarIdx = rules.findIndex((r) => r.includes('GlobalScholar/GlobalScholar.list'));
      const discordIdx = rules.findIndex((r) => r.includes('Discord/Discord.list'));
      const chinaIdx = rules.findIndex((r) => r.includes('China_Domain.list'));
      const gfwIdx = rules.findIndex((r) => r.includes('Loyalsoldier/surge-rules@release/gfw.txt'));
      const proxyDomIdx = rules.findIndex((r) => r.includes('Proxy/Proxy_Domain.list'));
      const mediaDomIdx = rules.findIndex((r) => r.includes('GlobalMedia/GlobalMedia_Domain.list'));
      const geoipIdx = rules.findIndex((r) => r === 'GEOIP,CN,DIRECT');

      assert(scholarIdx >= 0, `${name} missing GlobalScholar.list`);
      assert(discordIdx >= 0, `${name} missing Discord.list`);
      assert(chinaIdx >= 0, `${name} missing China_Domain.list`);
      assert(gfwIdx > chinaIdx && gfwIdx < geoipIdx, `${name} gfw.txt must be between China_Domain.list and GEOIP,CN,DIRECT`);
      assert(proxyDomIdx > chinaIdx && proxyDomIdx < geoipIdx, `${name} Proxy_Domain.list must be between China_Domain.list and GEOIP,CN,DIRECT`);
      assert(mediaDomIdx > chinaIdx && mediaDomIdx < geoipIdx, `${name} GlobalMedia_Domain.list must be between China_Domain.list and GEOIP,CN,DIRECT`);
    }

    // Verify srHost additions in both SR confs
    const expectedSrHosts = ['tiebac.baidu.com = server:system', 'api.coolapk.com = server:system', '*.xhscdn.com = server:system'];
    for (const rel of ['Shadowrocket_LazyGroup_Merged.conf', 'Shadowrocket_AllInOne_Ultimate.conf']) {
      const hostSec = sectionOf(read(rel), 'Host');
      for (const h of expectedSrHosts) {
        assert(hostSec.includes(h), `${rel} [Host] missing "${h}"`);
      }
    }
  });

  test('Loon isolation: Loon config & plugins stay untouched at v3.3.1', () => {
    const loonFiles = ['Loon_LazyGroup.conf', ...allRepoFiles.filter((f) => f.startsWith('loon/'))];
    for (const rel of loonFiles) {
      const text = read(rel);
      assert(!/-sr\.js\b/.test(text), `${rel} must NOT reference Shadowrocket -sr.js scripts`);
      assert(!/gfw\.txt/.test(text), `${rel} must NOT include SR gfw.txt`);
      assert(!/Proxy_Domain\.list/.test(text), `${rel} must NOT include SR Proxy_Domain.list`);
      assert(!/tiebac\.baidu\.com\s*=\s*server:system/.test(text), `${rel} must NOT include srHost entries`);
    }
  });
};
