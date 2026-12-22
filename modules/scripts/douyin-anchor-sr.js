/*
 * 抖音推荐流去广告与左下角挂件去除（Shadowrocket 测试版）
 *
 * 只处理 aggr*-normal-*.amemv.com 推荐聚合接口，不碰评论所在的 api*-normal-* 主机。
 * - 过滤推荐流信息流广告 / 品牌广告（is_ads / raw_ad_data / aweme_raw_ad / ad_aweme_source /
 *   gd_ad / async_ad_info / link_ad_data / ad_link_type / ad_source_type / splash_info /
 *   aweme_type=34 / 官方“广告”标签及顶层 ad_candidates / preload_ads 等）；
 * - 删除视频上的购物 / 视频同款 / 应用下载 / 小游戏 / 小程序挂件字段；
 * - 非 JSON、解析失败、结构未知时原样放行；
 * - 大整数 ID 原样保留（避免 JSON.parse 精度丢失导致重复或跳转错误）；
 * - 只在本机记录计数和字段名，不记录链接、ID、查询参数、Cookie。
 * 报告：Safari 打开 https://aggr26-normal-s19.amemv.com/__sr_anchor__/report（?reset=1 清空）。
 */
(function () {
  var KEY = 'sr_douyin_anchor_v1';
  var STRIP = ['anchor_info', 'anchors', 'anchor_list', 'anchor_infos', 'simple_promotions', 'promotions',
    'promotion_info', 'product_info', 'product_infos', 'product_info_list', 'products', 'goods_info',
    'micro_app_info', 'entertainment_product_info', 'game_info', 'mini_app_info', 'shop_info',
    'yellow_cart', 'coupon_info', 'ecommerce_info'];
  var AD_FLAGS = ['is_ads', 'is_ad', 'isAd', 'is_gd_ad', 'is_topview', 'is_splash_ad', 'is_douplus_ad'];
  var AD_NUMS = ['ad_aweme_source', 'ad_link_type', 'ad_source_type', 'ad_type'];
  var AD_OBJS = ['raw_ad_data', 'aweme_raw_ad', 'raw_ad_data_v2', 'ad_info', 'ad_data', 'ad_tag', 'ad_label',
    'gd_ad', 'async_ad_info', 'link_ad_data', 'commercial_video_info', 'brand_ad_info', 'feed_ad_info',
    'douplus_ad_info', 'ad_order_id', 'splash_info'];
  var AD_LISTS = ['ad_candidates', 'ad_candidate_list', 'preload_ads', 'topview_ads', 'splash_ads', 'feed_ads', 'commercial_ads'];
  var WATCH = /(?:^|_)(?:ad|ads|gd_ad|topview|splash|douplus|brand_ad|sponsor|cta)(?:$|_)|anchor|promotion|commerce|product|goods|game|micro_?app|mini_?app|shop|ecom|cart/i;

  function finish(v) { try { $done(v || {}); } catch (e) {} }
  function now() { return Date.now(); }
  function load() {
    try {
      var s = JSON.parse($persistentStore.read(KEY) || 'null');
      if (s && s.v === 1) {
        if (!s.adReasons) s.adReasons = {};
        return s;
      }
    } catch (e) {}
    return { v: 1, started: now(), responses: 0, json: 0, items: 0, stripped: 0, ads: 0, errors: 0, types: {}, paths: {}, keys: {}, adReasons: {}, notified: 0 };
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
  function posNum(v) {
    if (typeof v === 'number') return v > 0;
    if (typeof v === 'string' && /^\d+$/.test(v.trim())) return Number(v) > 0;
    return false;
  }
  function hasPayload(v) {
    if (v == null || v === false || v === 0) return false;
    if (typeof v === 'string') {
      var t = v.trim();
      return t !== '' && t !== '0' && t !== 'false' && t !== 'null' && t !== '{}' && t !== '[]';
    }
    if (typeof v === 'number') return v > 0;
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === 'object') {
      for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) return true;
      return false;
    }
    return true;
  }
  function hasAdLabel(arr) {
    if (!Array.isArray(arr)) return false;
    for (var i = 0; i < arr.length; i++) {
      var x = arr[i];
      if (!x) continue;
      var txt = typeof x === 'string' ? x : (x.text || x.label_name || x.title || '');
      if (txt === '广告' || txt === '商业推广' || txt === '品牌广告') return true;
    }
    return false;
  }
  function detectAd(obj) {
    if (!obj || typeof obj !== 'object') return '';
    var i;
    for (i = 0; i < AD_FLAGS.length; i++) if (on(obj[AD_FLAGS[i]])) return AD_FLAGS[i];
    for (i = 0; i < AD_NUMS.length; i++) if (posNum(obj[AD_NUMS[i]])) return AD_NUMS[i];
    for (i = 0; i < AD_OBJS.length; i++) if (hasPayload(obj[AD_OBJS[i]])) return AD_OBJS[i];
    if (Number(obj.aweme_type) === 34) return 'aweme_type=34';
    if (obj.cell_room && typeof obj.cell_room === 'object') {
      if (on(obj.cell_room.is_ads) || on(obj.cell_room.is_ad) || hasPayload(obj.cell_room.raw_ad_data) || hasPayload(obj.cell_room.ad_info)) {
        return 'cell_room_ad';
      }
    }
    if (Array.isArray(obj.card_entries)) {
      for (i = 0; i < obj.card_entries.length; i++) {
        var c = obj.card_entries[i];
        if (c && (on(c.is_ad) || on(c.is_ads) || hasPayload(c.ad_info) || hasPayload(c.raw_ad_data))) return 'card_entries_ad';
      }
    }
    if (hasAdLabel(obj.label_top_text)) return 'label_top_text';
    if (hasAdLabel(obj.commerce_top_labels)) return 'commerce_top_labels';
    return '';
  }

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
  function stripAdLists(obj) {
    if (!obj || typeof obj !== 'object') return false;
    var hit = false;
    for (var i = 0; i < AD_LISTS.length; i++) {
      var k = AD_LISTS[i];
      if (Array.isArray(obj[k]) && obj[k].length > 0) {
        s.ads += obj[k].length;
        bump(s.adReasons, 'list:' + k, 30);
        obj[k] = [];
        hit = true;
      }
    }
    return hit;
  }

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

    var changed = false;
    if (stripAdLists(body)) changed = true;
    if (body.data && typeof body.data === 'object' && !Array.isArray(body.data) && stripAdLists(body.data)) changed = true;

    var list = null;
    if (Array.isArray(body.aweme_list)) list = body.aweme_list;
    else if (body.data && Array.isArray(body.data.aweme_list)) list = body.data.aweme_list;
    else if (Array.isArray(body.data)) list = body.data;
    if (list || changed) bump(s.paths, pathOf($request && $request.url), 20);

    if (list) {
      var kept = [];
      for (var i = 0; i < list.length; i++) {
        var wrap = list[i];
        var item = wrap && wrap.aweme_info && typeof wrap.aweme_info === 'object' ? wrap.aweme_info : wrap;
        if (!item || typeof item !== 'object' || (!item.aweme_id && item.video == null)) { kept.push(wrap); continue; }
        s.items++;
        var reason = (wrap !== item ? detectAd(wrap) : '') || detectAd(item);
        if (reason) {
          s.ads++;
          bump(s.adReasons, reason, 30);
          changed = true;
          continue;
        }
        for (var k in item) if (WATCH.test(k)) bump(s.keys, k, 60);
        var hit = false;
        for (var j = 0; j < STRIP.length; j++) {
          if (item[STRIP[j]] != null) { delete item[STRIP[j]]; hit = true; }
        }
        if (hit) { s.stripped++; changed = true; }
        kept.push(wrap);
      }
      if (changed) {
        list.length = 0;
        for (var m = 0; m < kept.length; m++) list.push(kept[m]);
      }
    }
    if (!changed) { save(s); return finish({}); }

    var out = JSON.stringify(body);
    if (exact.length) {
      var re = new RegExp('"' + prefix + '(\\d+)__"', 'g');
      out = out.replace(re, function (_, n) { return exact[Number(n)]; });
    }
    if (!s.notified) {
      s.notified = now();
      try { $notification.post('抖音推荐净化测试', '已生效', '推荐流广告与左下角挂件正在被移除；评论如打不开请关闭本模块。'); } catch (e) {}
    }
    save(s);
    return finish({ body: out });
  } catch (e) {
    s.errors++;
    save(s);
    return finish({});
  }
})();
