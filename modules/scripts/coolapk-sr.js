/**
 * 酷安 (Coolapk) 去广告 v4（Shadowrocket 专用）
 *
 * 修复重点：
 * 1. 请求阶段 (/v6/main/init)：移除 If-None-Match / If-Modified-Since 并强制 Cache-Control: no-cache，杜绝 304 复活开屏缓存；
 * 2. 响应阶段 (/v6/main/init)：移除 944 / 945 / imageCard 开屏卡，保留 6390 首页配置并关闭全部 SplashAd.* 参数，
 *    从 20131 发现页配置移除“酷品”推广入口，并清理响应缓存头（设置 Cache-Control: no-store）；
 * 3. 信息流与详情：补齐 imageScaleCard 横幅广告、relationRows 关联推广、嵌套 replyRows 广告回复，
 *    扩展覆盖 /v6/dataList、/v6/feed/dataList、/v6/search、/v6/topic/newTagDetail；
 * 4. 脏标记早退：未修改响应体时直接 $done({}) 原样放行，减少序列化与内存开销。
 */
(function () {
    var url = (typeof $request !== "undefined" && $request && $request.url) ? String($request.url) : "";
    var isResponse = typeof $response !== "undefined" && $response !== null && $response !== undefined;

    // ---------- 请求阶段：init 去缓存校验头并禁用缓存 ----------
    if (!isResponse) {
        try {
            if (/\/v6\/main\/init/i.test(url)) {
                var reqHeaders = ($request && $request.headers) ? $request.headers : {};
                var headers = {};
                var hasCacheControl = false;
                Object.keys(reqHeaders).forEach(function (k) {
                    var lk = k.toLowerCase();
                    if (lk === "if-none-match" || lk === "if-modified-since") {
                        return;
                    }
                    if (lk === "cache-control") {
                        headers[k] = "no-cache";
                        hasCacheControl = true;
                        return;
                    }
                    headers[k] = reqHeaders[k];
                });
                if (!hasCacheControl) headers["Cache-Control"] = "no-cache";
                return $done({ headers: headers });
            }
        } catch (e) {}
        return $done({});
    }

    var status = typeof $response.status === "number" ? $response.status : $response.statusCode;
    if (typeof status === "number" && status >= 300) return $done({});

    var body = $response.body;
    if (!body || typeof body !== "string") return $done({});

    var obj;
    try {
        obj = JSON.parse(body);
    } catch (e) {
        return $done({});
    }
    if (!obj || typeof obj !== "object") return $done({});

    var modified = false;
    var AD_TEMPLATES = /^(?:sponsorCard|sponsorCardV\d+|feedSponsorCard|detailSponsorCard|replySponsorCard|hotSponsorCard|adCard|feedAd|nativeAd|sdkAd|goodsCard|goodsGridCard|goodsListCard|coolowCard)$/i;
    var AD_ENTITY_IDS = { 8639: 1, 29349: 1, 33006: 1, 32557: 1, 13635: 1 };
    var AD_TITLES = /^(?:酷安热搜|精选配件|酷品好物|赞助|广告)$/;
    var AD_FLAGS = ["is_ad", "isAd", "is_feed_ad", "isFeedAd", "ad_id", "adId", "raw_ad_data", "sdk_ad"];

    function truthy(v) {
        return v === true || v === 1 || (typeof v === "string" && v !== "" && v !== "0" && v !== "false");
    }

    function isAdItem(item, isPageDataList) {
        if (!item || typeof item !== "object" || Array.isArray(item)) return false;
        if (item.entityTemplate === "configCard") return false;
        var tpl = String(item.entityTemplate || "");
        if (AD_TEMPLATES.test(tpl)) return true;
        if (tpl === "imageScaleCard" && (isPageDataList || String(item.entityType || "") === "card")) return true;
        if (String(item.entityType || "").toLowerCase() === "ad") return true;
        if (AD_ENTITY_IDS[Number(item.entityId)]) return true;
        var title = String(item.title || "").trim();
        if (AD_TITLES.test(title)) return true;
        if (/值得买|红包/.test(title) && String(item.entityType || "") === "card") return true;
        if (item.tag === "广告" || item.label === "广告" || item.tag === "赞助" || item.label === "赞助") return true;
        for (var i = 0; i < AD_FLAGS.length; i++) {
            if (truthy(item[AD_FLAGS[i]])) return true;
        }
        return false;
    }

    function filterList(list, isPageDataList) {
        if (!Array.isArray(list)) return list;
        var out = [];
        for (var i = 0; i < list.length; i++) {
            var item = list[i];
            if (isAdItem(item, isPageDataList)) {
                modified = true;
                continue;
            }
            if (item && typeof item === "object" && Array.isArray(item.entities) && item.entityTemplate !== "configCard") {
                var before = item.entities.length;
                var nextEnts = item.entities.filter(function (e) { return !isAdItem(e, isPageDataList); });
                if (nextEnts.length !== before) {
                    item.entities = nextEnts;
                    modified = true;
                }
                if (before > 0 && item.entities.length === 0 && String(item.entityType || "") === "card") {
                    modified = true;
                    continue;
                }
            }
            out.push(item);
        }
        return out;
    }

    function patchSplashMap(map, force) {
        if (!map || typeof map !== "object") return false;
        var has = force;
        Object.keys(map).forEach(function (k) {
            if (k.indexOf("SplashAd.") === 0) has = true;
        });
        if (!has) return false;
        var corePatches = {
            "SplashAd.Type": "",
            "SplashAd.timeout": "0",
            "SplashAd.Timeout": "0",
            "SplashAd.Expires": 9999999999,
            "SplashAd.onResume": "0"
        };
        var extraPatches = {
            "SplashAd.leaveTime": 9999999999,
            "SplashAd.enable": "0",
            "SplashAd.show": "0",
            "SplashAd.coldStart": "0",
            "SplashAd.hotStart": "0"
        };
        var changed = false;
        Object.keys(corePatches).forEach(function (k) {
            if (map[k] !== corePatches[k]) {
                map[k] = corePatches[k];
                changed = true;
            }
        });
        Object.keys(extraPatches).forEach(function (k) {
            if (Object.prototype.hasOwnProperty.call(map, k) && map[k] !== extraPatches[k]) {
                map[k] = extraPatches[k];
                changed = true;
            }
        });
        if (changed) modified = true;
        return changed;
    }

    function patchInit(data) {
        if (!Array.isArray(data)) return data;
        var out = [];
        for (var i = 0; i < data.length; i++) {
            var item = data[i];
            if (!item || typeof item !== "object") {
                out.push(item);
                continue;
            }
            var eid = String(item.entityId);
            if (eid === "944" || eid === "945" || item.entityTemplate === "imageCard") {
                modified = true;
                continue;
            }
            var isConfig = eid === "6390";
            if (isConfig && item.extraDataArr && typeof item.extraDataArr === "object" && !Array.isArray(item.extraDataArr)) {
                patchSplashMap(item.extraDataArr, true);
            } else if (item.extraDataArr && typeof item.extraDataArr === "object" && !Array.isArray(item.extraDataArr)) {
                patchSplashMap(item.extraDataArr, false);
            }
            if (typeof item.extraData === "string" && item.extraData.indexOf("{") === 0) {
                try {
                    var extra = JSON.parse(item.extraData);
                    if (patchSplashMap(extra, isConfig)) {
                        item.extraData = JSON.stringify(extra);
                    }
                } catch (e) {}
            }
            // 发现页配置 20131：移除“酷品”推广入口，保留“酷图”等正常标签
            if (eid === "20131" && Array.isArray(item.entities)) {
                var nextDiscover = item.entities.filter(function (ent) {
                    return !(ent && typeof ent === "object" && String(ent.title || "").trim() === "酷品");
                });
                if (nextDiscover.length !== item.entities.length) {
                    item.entities = nextDiscover;
                    modified = true;
                }
            }
            out.push(item);
        }
        return out;
    }

    function clearFields(target, fields) {
        if (!target || typeof target !== "object") return;
        for (var i = 0; i < fields.length; i++) {
            var f = fields[i];
            if (Object.prototype.hasOwnProperty.call(target, f)) {
                var val = target[f];
                if (!Array.isArray(val) || val.length > 0) {
                    target[f] = [];
                    modified = true;
                }
            }
        }
    }

    function filterReplies(list) {
        if (!Array.isArray(list)) return list;
        var out = [];
        for (var i = 0; i < list.length; i++) {
            var r = list[i];
            if (!r || typeof r !== "object" || !r.id || isAdItem(r, false)) {
                modified = true;
                continue;
            }
            if (Array.isArray(r.replyRows)) {
                r.replyRows = filterReplies(r.replyRows);
            }
            out.push(r);
        }
        return out;
    }

    function cleanInitHeaders(rawHeaders) {
        if (!rawHeaders || typeof rawHeaders !== "object") return undefined;
        var drop = { "etag": 1, "last-modified": 1, "content-length": 1, "content-encoding": 1, "transfer-encoding": 1, "cache-control": 1 };
        var out = {};
        Object.keys(rawHeaders).forEach(function (k) {
            if (!drop[k.toLowerCase()]) out[k] = rawHeaders[k];
        });
        out["Cache-Control"] = "no-store";
        return out;
    }

    try {
        var isInit = /\/v6\/main\/init/i.test(url);
        if (isInit) {
            obj.data = patchInit(obj.data);
        } else if (/\/v6\/feed\/detail/i.test(url)) {
            var d = obj.data;
            if (d && typeof d === "object") {
                clearFields(d, ["detailSponsorCard", "hotSponsorCard", "feedSponsorCard", "sponsorCard", "include_goods", "include_goods_ids", "goodsList"]);
                if (Array.isArray(d.relationRows)) {
                    d.relationRows = filterList(d.relationRows, false);
                }
                d.hotReplyRows = filterReplies(d.hotReplyRows);
                d.topReplyRows = filterReplies(d.topReplyRows);
                d.replyRows = filterReplies(d.replyRows);
            }
        } else if (/\/v6\/feed\/replyList/i.test(url)) {
            obj.data = filterReplies(obj.data);
        } else if (/\/v6\/search\?.*type=hotSearch/i.test(url)) {
            if (Array.isArray(obj.data) && obj.data.length > 0) {
                obj.data = [];
                modified = true;
            }
        } else if (Array.isArray(obj.data)) {
            var isPageDataList = /\/v6\/page\/dataList/i.test(url);
            obj.data = filterList(obj.data, isPageDataList);
        }

        if (!modified) return $done({});
        var result = { body: JSON.stringify(obj) };
        if (isInit && $response.headers) {
            result.headers = cleanInitHeaders($response.headers);
        }
        return $done(result);
    } catch (e) {
        return $done({});
    }
})();
