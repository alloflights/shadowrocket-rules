/**
 * 哔哩哔哩 (Bilibili) JSON 深度无感净化脚本（Shadowrocket 专用）
 *
 * 相比基础版增强：
 * 1. 兼容 app.bilibili.com 与 app.biliapi.net 双网关；
 * 2. 开屏 (x/v2/splash/*)：抹平 show、归零 duration、推迟时间戳，同时清理 brand_list / preload / splash_list；
 * 3. 首页推荐流与竖屏故事流 (x/v2/feed/index, x/v2/feed/index/story)：过滤明确广告卡与推广横幅；
 * 4. 搜索广场 (x/v2/search/square)：仅剔除明确带 is_ad / ad_info 的广告条目，保留正常搜索推荐；
 * 5. 脏标记早退：未产生任何修改时直接 $done({}) 原样放行。
 */
(function bilibiliJsonSR() {
    var request = (typeof $request !== "undefined" && $request) ? $request : null;
    var url = (request && request.url) ? String(request.url) : "";
    var hasResponse = typeof $response !== "undefined" && $response;

    if (!hasResponse || typeof $response.body !== "string" || !$response.body) {
        return $done({});
    }

    var modified = false;

    function fixPos(arr) {
        for (var i = 0; i < arr.length; i++) {
            if (arr[i] && typeof arr[i] === "object" && arr[i].pos !== i + 1) {
                arr[i].pos = i + 1;
                modified = true;
            }
        }
    }

    function isFeedAd(item) {
        if (!item || typeof item !== "object") return true;
        var cardType = String(item.card_type || "");
        var cardGoto = String(item.card_goto || "");
        if (item.ad_info || item.ad_type || item.is_ad === true || item.is_ad === 1) return true;
        if (cardGoto.indexOf("ad_") === 0 || cardType.indexOf("cm_") === 0) return true;
        if (cardType === "small_cover_v10" && cardGoto === "game") return true;
        return false;
    }

    try {
        var body = JSON.parse($response.body);
        if (!body || typeof body !== "object" || !body.data || typeof body.data !== "object") {
            return $done({});
        }

        // 1. 开屏广告净化 (x/v2/splash/*)
        if (url.indexOf("x/v2/splash") !== -1) {
            if (Object.prototype.hasOwnProperty.call(body.data, "show")) {
                delete body.data.show;
                modified = true;
            }
            var extraArrays = ["brand_list", "preload", "splash_list"];
            for (var e = 0; e < extraArrays.length; e++) {
                var ak = extraArrays[e];
                if (Array.isArray(body.data[ak]) && body.data[ak].length > 0) {
                    body.data[ak] = [];
                    modified = true;
                }
            }
            if (Array.isArray(body.data.list)) {
                for (var s = 0; s < body.data.list.length; s++) {
                    var splashItem = body.data.list[s];
                    if (splashItem && typeof splashItem === "object") {
                        if (splashItem.duration !== 0 || splashItem.begin_time !== 2240150400 || splashItem.end_time !== 2240150400) {
                            splashItem.duration = 0;
                            splashItem.begin_time = 2240150400;
                            splashItem.end_time = 2240150400;
                            modified = true;
                        }
                    }
                }
            }
        }
        // 2. 顶栏与底栏 Tab 净化 (resource/show/tab/v2)
        else if (url.indexOf("resource/show/tab/v2") !== -1) {
            if (Array.isArray(body.data.top)) {
                var nextTop = body.data.top.filter(function (item) {
                    return item && item.name !== "游戏中心" && item.tab_id !== "游戏中心Top";
                });
                if (nextTop.length !== body.data.top.length) {
                    body.data.top = nextTop;
                    modified = true;
                }
                fixPos(body.data.top);
            }
            if (Array.isArray(body.data.bottom)) {
                var nextBottom = body.data.bottom.filter(function (item) {
                    if (!item) return false;
                    if (item.name === "发布" || item.name === "会员购" || item.tab_id === "会员购Bottom") {
                        return false;
                    }
                    return true;
                });
                if (nextBottom.length !== body.data.bottom.length) {
                    body.data.bottom = nextBottom;
                    modified = true;
                }
                fixPos(body.data.bottom);
            }
        }
        // 3. 首页推荐流 & 故事流净化 (x/v2/feed/index, x/v2/feed/index/story)
        else if (url.indexOf("x/v2/feed/index") !== -1) {
            if (Array.isArray(body.data.items)) {
                var outItems = [];
                for (var i = 0; i < body.data.items.length; i++) {
                    var item = body.data.items[i];
                    if (isFeedAd(item)) {
                        modified = true;
                        continue;
                    }
                    if (String(item.card_type || "").indexOf("banner") !== -1 && item.card_goto === "banner" && Array.isArray(item.banner_item)) {
                        var nextBanners = item.banner_item.filter(function (b) {
                            return b && b.type !== "ad" && !b.is_ad;
                        });
                        if (nextBanners.length !== item.banner_item.length) {
                            item.banner_item = nextBanners;
                            modified = true;
                        }
                        if (item.banner_item.length === 0) {
                            modified = true;
                            continue;
                        }
                    }
                    outItems.push(item);
                }
                if (modified) body.data.items = outItems;
            }
        }
        // 4. 搜索广场 (x/v2/search/square)：仅清除明确广告条目
        else if (url.indexOf("x/v2/search/square") !== -1) {
            if (Array.isArray(body.data)) {
                var outSquare = [];
                for (var q = 0; q < body.data.length; q++) {
                    var sec = body.data[q];
                    if (!sec || typeof sec !== "object") {
                        outSquare.push(sec);
                        continue;
                    }
                    if (sec.is_ad === true || sec.is_ad === 1 || sec.ad_info) {
                        modified = true;
                        continue;
                    }
                    if (sec.data && Array.isArray(sec.data.list)) {
                        var nextList = sec.data.list.filter(function (row) {
                            return !(row && typeof row === "object" && (row.is_ad === true || row.is_ad === 1 || row.ad_info));
                        });
                        if (nextList.length !== sec.data.list.length) {
                            sec.data.list = nextList;
                            modified = true;
                        }
                    }
                    outSquare.push(sec);
                }
                if (modified) body.data = outSquare;
            }
        }

        if (!modified) return $done({});
        return $done({ body: JSON.stringify(body) });
    } catch (e) {
        return $done({});
    }
})();
