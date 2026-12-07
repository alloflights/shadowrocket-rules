/**
 * 百度贴吧 (Tieba) JSON 深度无感净化脚本（Shadowrocket 专用）
 *
 * 针对登录态与稳定性重点修复：
 * 1. c/s/sync 仅删除确认的广告 / 弹窗 / 悬浮 / 直播引导键，保留会话、风控与长连接状态：
 *    - 不删除 recent_client_info / scheme_whitelist / push_strategy_new / activity_switch / video_report_config；
 *    - 不整块删除 cloud_control_data_info（仅置空 common_config.external_abtest_switch）；
 *    - 不篡改 lcs_strategy.conn_conf；
 *    - screen_fill_data_result 仅关闭小熊/PLJ开屏广告开关；
 * 2. c/f/frs/*, c/f/pb/page, c/f/excellent/personalized 仅外科手术式剥离 banner_list 中的 goods_info 与广告字段，不整块抹除正常结构；
 * 3. 引入 modified 脏标记：未发生任何修改时直接 $done({}) 原样放行，零额外序列化开销；
 * 4. 100% 静默无感运行：零 $notification.post 弹窗，完整 try/catch 与空响应保护。
 */
(function tiebaJsonSR() {
    var SYNC_DELETE_KEYS = [
        "advertisement_config", "floating_icon", "home_screen_ad", "ad_config", "ad_adsense",
        "ad_sdk_priority", "ad_stlog_switch", "ad_origin_config_switch", "ad_num_competition_frs",
        "ad_num_competition_personalize", "h5_pop_ups", "h5_pop_ups_config", "live_activity_guide",
        "is_need_remind_live_rooms", "live_new_user_guide_day", "yy_live_tab", "yy_live_config",
        "duxiaoman_url", "namoaixud_url", "windowStrategyList", "bottom_bubble_config",
        "user_growth_task_list", "videoup_guide_pop", "low_version_pop_config",
        "first_time_motivate", "search_guide", "homepage_guide", "needNewUserLead",
        "video_activity", "user_activity", "next_start"
    ];
    var WL_DELETE_KEYS = [
        "pb_banner_funad_cache_strategy", "pb_comment_asyncafd_cache_strategy", "download_edge_float",
        "download_pause_retain_dialog_conf", "download_mobile_dialog_conf",
        "download_fake_progress_config_a", "download_fake_progress_config_b"
    ];
    var WL_SET = {
        "home_ad_num": 0, "frs_ad_num": 0, "pb_comment_ad_num": 0, "index_bear_density": 0, "frs_bear_density": 0,
        "index_bear_first_floor_max": 999999999, "index_bear_first_floor_min": 999999999
    };
    var BLOCK_SDK_SWITCHES = {
        "platform_csj_init": true,
        "platform_ks_init": true,
        "platform_gdt_init": true,
        "platform_baidu_bqt_init": true,
        "platform_jy_init": true,
        "platform_ubix_init": true,
        "platform_hw_init": true,
        "ad_baichuan_open": true
    };

    var request = (typeof $request !== "undefined" && $request) ? $request : null;
    var url = (request && request.url) ? String(request.url) : "";
    var hasResponse = typeof $response !== "undefined" && $response;
    if (!hasResponse || typeof $response.body !== "string" || !$response.body) {
        return $done({});
    }

    var modified = false;

    function removeGoodsInfo(app) {
        if (!Array.isArray(app)) return;
        for (var i = 0; i < app.length; i++) {
            if (app[i] && Array.isArray(app[i].goods_info) && app[i].goods_info.length > 0) {
                app[i].goods_info = [];
                modified = true;
            }
        }
    }

    function cleanBannerList(bannerList) {
        if (!bannerList || typeof bannerList !== "object") return;
        if (Array.isArray(bannerList.app)) {
            removeGoodsInfo(bannerList.app);
        }
        if (bannerList.pb_banner_ad && typeof bannerList.pb_banner_ad === "object") {
            if (Array.isArray(bannerList.pb_banner_ad.goods_info) && bannerList.pb_banner_ad.goods_info.length > 0) {
                bannerList.pb_banner_ad.goods_info = [];
                modified = true;
            }
            if (bannerList.pb_banner_ad.live_ad) {
                bannerList.pb_banner_ad.live_ad = null;
                modified = true;
            }
        }
    }

    function removeLiveAndAds(threadList) {
        if (!Array.isArray(threadList)) return threadList;
        var out = [];
        for (var i = 0; i < threadList.length; i++) {
            var item = threadList[i];
            if (!item || typeof item !== "object") {
                modified = true;
                continue;
            }
            if (item.ala_info || item.ad_info || item.is_ad === 1 || item.is_ad === true ||
                item.business_info || item.game_card || item.smart_app || item.app_code || item.works_info) {
                modified = true;
                continue;
            }
            out.push(item);
        }
        return out;
    }

    try {
        var body = JSON.parse($response.body);
        if (!body || typeof body !== "object") {
            return $done({});
        }

        if (url.indexOf("c/f/ad/getSplashAd") !== -1) {
            if (body.error_code !== 2230209 || body.data !== null) {
                body.error_code = 2230209;
                body.data = null;
                modified = true;
            }
        } else if (url.indexOf("tiebaads/commonbatch") !== -1) {
            if (body.res && Array.isArray(body.res.ad) && body.res.ad.length > 0) {
                body.res.ad = [];
                modified = true;
            }
        } else if (url.indexOf("c/f/pb/picpage") !== -1) {
            if (Array.isArray(body.recom_live_list) && body.recom_live_list.length > 0) {
                body.recom_live_list = [];
                modified = true;
            }
        } else if (url.indexOf("c/s/sync") !== -1) {
            for (var k = 0; k < SYNC_DELETE_KEYS.length; k++) {
                if (Object.prototype.hasOwnProperty.call(body, SYNC_DELETE_KEYS[k])) {
                    delete body[SYNC_DELETE_KEYS[k]];
                    modified = true;
                }
            }
            if (body.cloud_control_data_info && body.cloud_control_data_info.common_config &&
                body.cloud_control_data_info.common_config.external_abtest_switch) {
                body.cloud_control_data_info.common_config.external_abtest_switch = null;
                modified = true;
            }
            if (body.screen_fill_data_result && typeof body.screen_fill_data_result === "object") {
                if (body.screen_fill_data_result.screen_fill_advertisement_bear_switch === "1") {
                    body.screen_fill_data_result.screen_fill_advertisement_bear_switch = "0";
                    modified = true;
                }
                if (body.screen_fill_data_result.screen_fill_advertisement_plj_cpc_switch === "1") {
                    body.screen_fill_data_result.screen_fill_advertisement_plj_cpc_switch = "0";
                    modified = true;
                }
            }
            var wl = body.wl_config;
            if (wl && typeof wl === "object") {
                for (var w = 0; w < WL_DELETE_KEYS.length; w++) {
                    if (Object.prototype.hasOwnProperty.call(wl, WL_DELETE_KEYS[w])) {
                        delete wl[WL_DELETE_KEYS[w]];
                        modified = true;
                    }
                }
                for (var key in WL_SET) {
                    if (Object.prototype.hasOwnProperty.call(wl, key) && wl[key] !== WL_SET[key]) {
                        wl[key] = WL_SET[key];
                        modified = true;
                    }
                }
            }
            if (body.config && Array.isArray(body.config.switch)) {
                for (var i = 0; i < body.config.switch.length; i++) {
                    var item = body.config.switch[i];
                    if (item && BLOCK_SDK_SWITCHES[item.name] && item.type !== "0") {
                        item.type = "0";
                        modified = true;
                    }
                }
            }
        } else if (url.indexOf("c/f/frs/page") !== -1) {
            if (Array.isArray(body.live_fuse_forum) && body.live_fuse_forum.length > 0) {
                body.live_fuse_forum = [];
                modified = true;
            }
            if (body.activityhead && typeof body.activityhead === "object" && Object.keys(body.activityhead).length > 0 &&
                (body.activityhead.is_ad || body.activityhead.activity_url || body.activityhead.head_imgs)) {
                body.activityhead = {};
                modified = true;
            }
            body.thread_list = removeLiveAndAds(body.thread_list);
            if (body.forum && typeof body.forum === "object") {
                cleanBannerList(body.forum.banner_list);
                if (body.forum.game_banner) { body.forum.game_banner = null; modified = true; }
                if (body.forum.header_ad) { body.forum.header_ad = null; modified = true; }
            }
            cleanBannerList(body.banner_list);
            if (body.head_banner) { body.head_banner = null; modified = true; }
        } else if (url.indexOf("c/f/frs/threadlist") !== -1) {
            body.thread_list = removeLiveAndAds(body.thread_list);
            cleanBannerList(body.banner_list);
            if (body.activityhead && typeof body.activityhead === "object" && Object.keys(body.activityhead).length > 0 &&
                (body.activityhead.is_ad || body.activityhead.activity_url || body.activityhead.head_imgs)) {
                body.activityhead = {};
                modified = true;
            }
        } else if (url.indexOf("c/f/pb/page") !== -1) {
            if (body.recom_ala_info && body.recom_ala_info.live_id) {
                body.recom_ala_info = null;
                modified = true;
            }
            if (Array.isArray(body.post_list)) {
                for (var p = 0; p < body.post_list.length; p++) {
                    var post = body.post_list[p];
                    if (post && typeof post === "object") {
                        if (post.outer_item) { post.outer_item = null; modified = true; }
                        if (post.novelRecomCard) { post.novelRecomCard = null; modified = true; }
                        if (post.game_card) { post.game_card = null; modified = true; }
                        if (post.business_card) { post.business_card = null; modified = true; }
                    }
                }
            }
            cleanBannerList(body.banner_list);
            if (body.head_banner) { body.head_banner = null; modified = true; }
        } else if (url.indexOf("c/f/excellent/personalized") !== -1) {
            cleanBannerList(body.banner_list);
            if (body.head_banner) { body.head_banner = null; modified = true; }
            body.thread_list = removeLiveAndAds(body.thread_list);
            if (body.live_answer) {
                body.live_answer = null;
                modified = true;
            }
        } else if (url.indexOf("c/f/frs/generalTabList") !== -1) {
            removeGoodsInfo(body.app_list);
        }

        if (!modified) {
            return $done({});
        }
        return $done({ body: JSON.stringify(body) });
    } catch (e) {
        return $done({});
    }
})();
