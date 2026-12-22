/*
 * 抖音推荐流左下角挂件去除（Shadowrocket 测试版）
 *
 * 只处理 aggr*-normal-*.amemv.com 推荐聚合接口，不碰评论所在的 api*-normal-* 主机。
 * - 删除视频上的购物 / 视频同款 / 应用下载 / 小游戏 / 小程序挂件字段；
 * - 删除明确标记为广告的推荐条目；
 * - 非 JSON、解析失败、结构未知时原样放行；
 * - 大整数 ID 原样保留（避免 JSON.parse 精度丢失导致重复或跳转错误）；
 * - 只在本机记录计数和字段名，不记录链接、ID、查询参数、Cookie。
 * 报告：Safari 打开 https://aggr26-normal-s19.amemv.com/__sr_anchor__/report（?reset=1 清空）。
 */
(function () {
  var KEY = 'sr_douyin_anchor_v1';
  var STRIP = ['anchor_info', 'anchors', 'anchor_list', 'anchor_infos', 'simple_promotions', 'promotions',
    'promotion_info', 'product_info', 'product_infos', 'products', 'goods_info', 'micro_app_info',
    'entertainment_product_info', 'game_info', 'mini_app_info', 'shop_info'];
  var WATCH = /anchor|promotion|commerce|product|goods|game|micro_?app|mini_?app|shop|ecom|cart/i;

  function finish(v) { try { $done(v || {}); } catch (e) {} }
  function now() { return Date.now(); }
  function load() {
    try { var s = JSON.parse($persistentStore.read(KEY) || 'null'); if (s && s.v === 1) return s; } catch (e) {}
    return { v: 1, started: now(), responses: 0, json: 0, items: 0, stripped: 0, ads: 0, errors: 0, types: {}, paths: {}, keys: {}, notified: 0 };
  }
  function save(s) { try { $persistentStore.write(JSON.stringify(s), KEY); } catch (e) {} }
  function bump(map, k, cap) {
    if (map[k] == null) { var n = 0; for (var x in map) n++; if (n >= cap) return; map[k] = 0; }
    map[k]++;
  }
  function pathOf(url) {
    var m = String(url || '').match(/^https?:\/\/[^\/?#]+([^?#]*)/i);
    return m ? m[1].replace(/\/\d{5,}(?=\/|$)/g, '/:id') : '';
  }
  function header(h, name) {
    if (!h) return '';
    for (var k in h) if (k.toLowerCase() === name) return String(h[k]);
    return '';
  }
  function esc(t) { return String(t).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }
  function on(v) { return v === true || v === 1 || v === '1' || v === 'true'; }

  // ---------------------------------------------------------------- 报告页
  if (typeof $response === 'undefined') {
    var url = String(($request && $request.url) || '');
    if (!/\/__sr_anchor__\//.test(url)) return finish({});
    if (/[?&]reset=1/.test(url)) { try { $persistentStore.write('', KEY); } catch (e) {} }
    var st = load();
    var html = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
      '<title>抖音挂件测试</title><pre style="white-space:pre-wrap;font:14px/1.5 -apple-system,monospace">' +
      esc(JSON.stringify(st, null, 2)) + '</pre>';
    return finish({ response: { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: html } });
  }

  // ---------------------------------------------------------------- 响应处理
  var s = load();
  try {
    s.responses++;
    var type = header($response.headers, 'content-type').split(';')[0].trim().toLowerCase() || 'none';
    bump(s.types, type, 12);
    var raw = $response.body;
    if (typeof raw !== 'string' || !/^\s*[{\[]/.test(raw)) { save(s); return finish({}); }

    // 大整数保护：把超出安全整数的数字换成占位字符串，序列化后再还原为原始数字
    var prefix = '__SR_DY_NUM_';
    while (raw.indexOf(prefix) !== -1) prefix += 'X';
    var exact = [];
    var prepared = raw.replace(/"(?:[^"\\]+|\\[\s\S])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, function (t) {
      if (t.charAt(0) === '"' || !/^-?\d{16,}$/.test(t)) return t;
      if (Math.abs(Number(t)) <= 9007199254740991) return t;
      return '"' + prefix + (exact.push(t) - 1) + '__"';
    });
    var body = JSON.parse(prepared);
    if (!body || typeof body !== 'object') { save(s); return finish({}); }
    s.json++;

    var list = null;
    if (Array.isArray(body.aweme_list)) list = body.aweme_list;
    else if (body.data && Array.isArray(body.data.aweme_list)) list = body.data.aweme_list;
    else if (Array.isArray(body.data)) list = body.data;
    if (!list) { save(s); return finish({}); }
    bump(s.paths, pathOf($request && $request.url), 20);

    var changed = false;
    var kept = [];
    for (var i = 0; i < list.length; i++) {
      var wrap = list[i];
      var item = wrap && wrap.aweme_info && typeof wrap.aweme_info === 'object' ? wrap.aweme_info : wrap;
      if (!item || typeof item !== 'object' || (!item.aweme_id && item.video == null)) { kept.push(wrap); continue; }
      s.items++;
      if (on(item.is_ads) || on(item.is_ad) || item.raw_ad_data) { s.ads++; changed = true; continue; }
      for (var k in item) if (WATCH.test(k)) bump(s.keys, k, 60);
      var hit = false;
      for (var j = 0; j < STRIP.length; j++) {
        if (item[STRIP[j]] != null) { delete item[STRIP[j]]; hit = true; }
      }
      if (hit) { s.stripped++; changed = true; }
      kept.push(wrap);
    }
    if (!changed) { save(s); return finish({}); }
    list.length = 0;
    for (var m = 0; m < kept.length; m++) list.push(kept[m]);

    var out = JSON.stringify(body);
    if (exact.length) {
      var re = new RegExp('"' + prefix + '(\\d+)__"', 'g');
      out = out.replace(re, function (_, n) { return exact[Number(n)]; });
    }
    if (!s.notified) {
      s.notified = now();
      try { $notification.post('抖音挂件测试', '已生效', '推荐流里的挂件正在被移除；评论如打不开请关闭本模块。'); } catch (e) {}
    }
    save(s);
    return finish({ body: out });
  } catch (e) {
    s.errors++;
    save(s);
    return finish({});
  }
})();
