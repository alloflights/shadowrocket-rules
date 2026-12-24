/*
 * 抖音全量去广告与左下角挂件去除（Shadowrocket 专攻版）
 *
 * 覆盖经真实日志验证的推荐 / 核心 / 平台 / 搜索 / 同城接口主机，显式绕开评论 (api*-social-* / /comment/)、
 * 直播 (webcast*)、长连接 (frontier/bytelink) 与风控签名 (mssdk/abtest)。
 * - 过滤推荐流 / 关注流 / 同城流 / 搜索流中的信息流广告、品牌保量 (GD Ad)、TopView、开屏、DOU+ 推广、
 *   商业直播卡片、搜索商业卡与顶层预加载广告池；
 * - 删除正常视频上的购物小黄车 / 视频同款 / 应用下载 / 小游戏 / 小程序 / 商业贴纸等挂件字段；
 * - 支持多级响应结构（aweme_list / data.aweme_list / data / cards / item_list / aweme_detail / 搜索嵌套）；
 * - 大整数 ID 占位还原（防止 JSON.parse 精度丢失）；非 JSON、Protobuf 或异常结构原样放行；
 * - 本机诊断报告页：Safari 打开 https://aggr26-normal-s19.amemv.com/__sr_anchor__/report（?reset=1 清空），
 *   只记录命中主机、路径模板、响应类型、拦截原因与可疑字段名，不记录任何 ID、链接、参数或 Cookie。
 */
(function () {
  var KEY = 'sr_douyin_anchor_v1';
  var STRIP = [
    'anchor_info', 'anchors', 'anchor_list', 'anchor_infos', 'anchor',
    'simple_promotions', 'promotions', 'promotion_info', 'promotion_other_info',
    'product_info', 'product_infos', 'product_info_list', 'products', 'goods_info',
    'micro_app_info', 'mini_app_info', 'entertainment_product_info',
    'game_info', 'game_tag_info', 'open_platform_info',
    'shop_info', 'yellow_cart', 'coupon_info', 'ecommerce_info',
    'commerce_info', 'commerce_data', 'commerce_config_data', 'commerce_sticker_info',
    'download_bar_info', 'ad_link_info'
  ];
  var AD_FLAGS = [
    'is_ads', 'is_ad', 'isAd', 'is_gd_ad', 'is_topview',
    'is_splash_ad', 'is_douplus_ad', 'is_commercial', 'is_ad_item'
  ];
  var AD_NUMS = [
    'ad_aweme_source', 'ad_link_type', 'ad_source_type',
    'ad_type', 'ad_candidate_type', 'ad_charge_type', 'ad_id'
  ];
  var AD_OBJS = [
    'raw_ad_data', 'aweme_raw_ad', 'raw_ad_data_v2',
    'ad_info', 'ad_data', 'ad_tag', 'ad_label',
    'gd_ad', 'async_ad_info', 'link_ad_data', 'ad_link_info',
    'commercial_video_info', 'commercial_info', 'brand_ad_info',
    'feed_ad_info', 'douplus_ad_info', 'promoted_ad_info',
    'ad_order_id', 'splash_info', 'ad_schedule', 'ad_style'
  ];
  var AD_LISTS = [
    'ad_candidates', 'ad_candidate_list', 'preload_ads',
    'topview_ads', 'splash_ads', 'feed_ads', 'commercial_ads',
    'ad_list', 'splash_list', 'real_time_splash_ads'
  ];
  var AD_LABELS = {
    '广告': true, '商业推广': true, '品牌广告': true,
    '推广': true, '赞助': true, '直播广告': true, '商品推广': true
  };
  var WATCH = /(?:^|_)(?:ad|ads|gd_ad|topview|splash|douplus|brand_ad|sponsor|cta|commercial)(?:$|_)|anchor|promotion|commerce|product|goods|game|micro_?app|mini_?app|shop|ecom|cart/i;

  function finish(v) { try { $done(v || {}); } catch (e) {} }
  function now() { return Date.now(); }
  function load() {
    try {
      var s = JSON.parse($persistentStore.read(KEY) || 'null');
      if (s && s.v === 1) {
        if (!s.adReasons) s.adReasons = {};
        if (!s.hosts) s.hosts = {};
        return s;
      }
    } catch (e) {}
    return { v: 1, started: now(), responses: 0, json: 0, items: 0, stripped: 0, ads: 0, errors: 0, hosts: {}, types: {}, paths: {}, keys: {}, adReasons: {}, notified: 0 };
  }
  function save(s) { try { $persistentStore.write(JSON.stringify(s), KEY); } catch (e) {} }
  function bump(map, k, cap) {
    if (!k) return;
    if (map[k] == null) { var n = 0; for (var x in map) n++; if (n >= cap) return; map[k] = 0; }
    map[k]++;
  }
  function hostOf(url) {
    var m = String(url || '').match(/^https?:\/\/([^\/:?#]+)/i);
    return m ? m[1].toLowerCase() : '';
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
      var txt = typeof x === 'string' ? x : (x.text || x.label_name || x.title || x.name || '');
      if (AD_LABELS[String(txt).trim()]) return true;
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
    if (obj.card_type === 'ad' || obj.card_type === 'commercial') return 'card_type=' + obj.card_type;
    if (obj.live_window_show === true || obj.promoted_other_live === true) return 'promoted_live';
    if (obj.cell_room && typeof obj.cell_room === 'object') {
      if (on(obj.cell_room.is_ads) || on(obj.cell_room.is_ad) || hasPayload(obj.cell_room.raw_ad_data) || hasPayload(obj.cell_room.ad_info)) {
        return 'cell_room_ad';
      }
    }
    if (obj.aladdin_info && typeof obj.aladdin_info === 'object') {
      if (on(obj.aladdin_info.is_ad) || on(obj.aladdin_info.is_ads) || hasPayload(obj.aladdin_info.raw_ad_data) || hasPayload(obj.aladdin_info.ad_info)) {
        return 'aladdin_ad';
      }
    }
    if (Array.isArray(obj.card_entries)) {
      for (i = 0; i < obj.card_entries.length; i++) {
        var c = obj.card_entries[i];
        if (c && (on(c.is_ad) || on(c.is_ads) || hasPayload(c.ad_info) || hasPayload(c.raw_ad_data) || posNum(c.ad_id))) return 'card_entries_ad';
      }
    }
    if (hasAdLabel(obj.label_top_text)) return 'label_top_text';
    if (hasAdLabel(obj.commerce_top_labels)) return 'commerce_top_labels';
    if (hasAdLabel(obj.video_labels)) return 'video_labels';
    if (hasAdLabel(obj.ad_tag_list)) return 'ad_tag_list';
    return '';
  }

  function stripItem(item, s) {
    if (!item || typeof item !== 'object') return false;
    var hit = false;
    for (var k in item) if (WATCH.test(k)) bump(s.keys, k, 80);
    for (var j = 0; j < STRIP.length; j++) {
      if (item[STRIP[j]] != null) { delete item[STRIP[j]]; hit = true; }
    }
    if (Array.isArray(item.interaction_stickers) && item.interaction_stickers.length > 0) {
      var keptStickers = [];
      for (var t = 0; t < item.interaction_stickers.length; t++) {
        var st = item.interaction_stickers[t];
        if (st && (hasPayload(st.ad_info) || hasPayload(st.raw_ad_data) || hasPayload(st.commerce_info) || hasPayload(st.product_info) || hasPayload(st.shop_info))) {
          hit = true;
          continue;
        }
        keptStickers.push(st);
      }
      if (keptStickers.length !== item.interaction_stickers.length) {
        item.interaction_stickers = keptStickers;
      }
    }
    return hit;
  }

  // ---------------------------------------------------------------- 报告页
  if (typeof $response === 'undefined') {
    var reqUrl = String(($request && $request.url) || '');
    if (!/\/__sr_anchor__\//.test(reqUrl)) return finish({});
    if (/[?&]reset=1/.test(reqUrl)) { try { $persistentStore.write('', KEY); } catch (e) {} }
    var st = load();
    var html = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
      '<title>抖音专攻去广告报告</title><pre style="white-space:pre-wrap;font:14px/1.5 -apple-system,monospace">' +
      esc(JSON.stringify(st, null, 2)) + '</pre>';
    return finish({ response: { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: html } });
  }

  // ---------------------------------------------------------------- 响应处理
  var s = load();
  var url = String(($request && $request.url) || '');
  function stripAdLists(obj) {
    if (!obj || typeof obj !== 'object') return false;
    var hit = false;
    for (var i = 0; i < AD_LISTS.length; i++) {
      var k = AD_LISTS[i];
      if (Array.isArray(obj[k]) && obj[k].length > 0) {
        s.ads += obj[k].length;
        bump(s.adReasons, 'list:' + k, 40);
        obj[k] = [];
        hit = true;
      }
    }
    return hit;
  }

  function processList(list) {
    if (!Array.isArray(list) || list.length === 0) return false;
    var listChanged = false;
    var kept = [];
    for (var i = 0; i < list.length; i++) {
      var wrap = list[i];
      if (!wrap || typeof wrap !== 'object') { kept.push(wrap); continue; }
      var item = wrap.aweme_info && typeof wrap.aweme_info === 'object' ? wrap.aweme_info : wrap;
      var looksLikeFeedItem = !!(item.aweme_id || item.video != null || item.cell_room != null || wrap.aweme_info || wrap.card_type != null || wrap.doc_type != null);
      if (!looksLikeFeedItem) {
        // 仍然检查纯广告外层卡片
        var outerReason = detectAd(wrap);
        if (outerReason) {
          s.ads++;
          bump(s.adReasons, outerReason, 40);
          listChanged = true;
          continue;
        }
        kept.push(wrap);
        continue;
      }
      s.items++;
      var reason = (wrap !== item ? detectAd(wrap) : '') || detectAd(item);
      if (reason) {
        s.ads++;
        bump(s.adReasons, reason, 40);
        listChanged = true;
        continue;
      }
      if (stripItem(item, s)) {
        s.stripped++;
        listChanged = true;
      }
      if (wrap !== item && stripItem(wrap, s)) {
        s.stripped++;
        listChanged = true;
      }
      // 搜索卡片内部嵌套视频列表
      if (Array.isArray(wrap.aweme_list) && processList(wrap.aweme_list)) listChanged = true;
      if (Array.isArray(wrap.item_list) && processList(wrap.item_list)) listChanged = true;
      kept.push(wrap);
    }
    if (listChanged) {
      list.length = 0;
      for (var m = 0; m < kept.length; m++) list.push(kept[m]);
    }
    return listChanged;
  }

  try {
    s.responses++;
    bump(s.hosts, hostOf(url), 30);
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

    // 兜底 /api/ad/ 开屏列表清空
    if (/\/api\/ad\//.test(url) && body.data && typeof body.data === 'object') {
      if (Array.isArray(body.data.list) && body.data.list.length > 0) {
        s.ads += body.data.list.length;
        bump(s.adReasons, 'api_ad_list', 40);
        body.data.list = [];
        changed = true;
      }
      if (Array.isArray(body.data.splash) && body.data.splash.length > 0) {
        s.ads += body.data.splash.length;
        bump(s.adReasons, 'api_ad_splash', 40);
        body.data.splash = [];
        changed = true;
      }
    }

    var lists = [];
    if (Array.isArray(body.aweme_list)) lists.push(body.aweme_list);
    if (body.data && Array.isArray(body.data.aweme_list)) lists.push(body.data.aweme_list);
    if (Array.isArray(body.data)) lists.push(body.data);
    if (body.data && Array.isArray(body.data.data)) lists.push(body.data.data);
    if (Array.isArray(body.cards)) lists.push(body.cards);
    if (body.data && Array.isArray(body.data.cards)) lists.push(body.data.cards);
    if (Array.isArray(body.item_list)) lists.push(body.item_list);
    if (body.data && Array.isArray(body.data.item_list)) lists.push(body.data.item_list);

    var hadList = lists.length > 0;
    for (var li = 0; li < lists.length; li++) {
      if (processList(lists[li])) changed = true;
    }

    // 单视频详情接口 (aweme_detail)
    if (body.aweme_detail && typeof body.aweme_detail === 'object') {
      s.items++;
      if (stripItem(body.aweme_detail, s)) {
        s.stripped++;
        changed = true;
      }
      hadList = true;
    }

    if (hadList || changed) bump(s.paths, pathOf(url), 30);
    if (!changed) { save(s); return finish({}); }

    var out = JSON.stringify(body);
    if (exact.length) {
      var re = new RegExp('"' + prefix + '(\\d+)__"', 'g');
      out = out.replace(re, function (_, n) { return exact[Number(n)]; });
    }
    if (!s.notified) {
      s.notified = now();
      try { $notification.post('抖音专攻去广告', '已生效', '推荐/搜索/同城广告与左下角挂件正在被移除；如异常请关闭本模块。'); } catch (e) {}
    }
    save(s);
    return finish({ body: out });
  } catch (e) {
    s.errors++;
    save(s);
    return finish({});
  }
})();
