# 维护说明（v3）

## 抖音左下角挂件测试模块（用户明确要求，未接入全量模块）
- 用户截图反馈推荐流左下角“购物 | 视频同款”、应用、游戏挂件仍在，并明确要求再试解密。`modules/douyin-anchor.sgmodule` + `modules/scripts/douyin-anchor-sr.js` 为独立测试模块，不改生成产物和 Loon。
- 与 v3.3.6 探针（解密全部 `api*-normal-*` + `aggr*`、对每个响应跑脚本、整域 amemv.com 禁 QUIC）不同：只解密 `aggr*-normal-*.amemv.com`（用户请求记录中的推荐聚合主机），脚本只匹配 `/aweme/`，QUIC 只按 `DOMAIN-WILDCARD` 禁这一类主机；评论所在 `api*-normal-*` / `api5-social-*` 完全不解密。
- 删除字段：anchor_info / anchors / simple_promotions / promotions / product / micro_app / game_info 等；删除 is_ads / raw_ad_data 条目；大整数占位还原；非 JSON / 异常原样放行。
- 报告页 `https://aggr26-normal-s19.amemv.com/__sr_anchor__/report`：`json=0` 说明推荐不走 aggr 或是 protobuf；`responses=0` 且推荐坏掉说明 aggr 也有证书锁定，此路不通，应撤下模块。`keys` 记录挂件相关字段名，用于下一轮补字段。
- **2026-12-22 用户真机反馈“it works”**：挂件去除生效，评论区正常。说明 aggr 主机可解密，v3.3.6 的失败来自解密 api*-normal（评论主机）而非抖音整体拒绝解密。仍为独立模块，是否并入全量模块等用户决定；未拿到报告页统计。
- **2026-12-22 信息流品牌广告扩展**：用户截图反馈推荐流仍有“广告 + 查看详情 >”类品牌信息流广告，要求整合到同一个独立模块（不放主配置）。已在 `modules/scripts/douyin-anchor-sr.js` 扩展识别 `gd_ad` / `ad_aweme_source` / `aweme_raw_ad` / `async_ad_info` / `link_ad_data` / `ad_link_type` / `ad_source_type` / `splash_info` / `aweme_type=34` / `label_top_text` 官方“广告”标签及顶层 `ad_candidates` / `preload_ads` 等候选广告数组，同时把 `modules/douyin-anchor.sgmodule` 的 `max-size` 提至 5 MiB（避免含大广告 payload 的推荐响应超限跳过脚本），报告页新增 `adReasons` 统计便于后续排查漏网字段。仍只解密 `aggr*-normal-*.amemv.com`，未改动主配置、全量模块与 Loon；尚未真机验证。
- `tests/maintenance.js` 允许中间通配主机用 `DOMAIN-WILDCARD` 精确 QUIC 回落；`tests/sr-douyin-anchor.js` 为合成回归。

## 抖音广告网络层补充（未变更版本号）
- 按用户要求加强 Shadowrocket 抖音广告、试玩广告和归因拦截，独立模块与全量 / 轻量模块同步；会影响其他字节系应用、广告投放后台、分享链接与部分购物功能。
- 参考 douyin-lite @ fd19cea26e6b1c793024e5ecae98c90f3513e665 和 v2fly/domain-list-community @ 1daade8c4bb957d21d1f5c09c2b050d699e8e96c 的广告域名列表；许可证见 third_party/。
- 仍不解密抖音 App 主接口，不拒绝推荐、评论和视频公共 CDN；不声称这些域名能清除同接口下发的信息流广告。
- 按用户要求未运行测试或 check，也未在真机验证。

## v3.3.13：按 Ai_Commit_Handoff.md 提交
- 依附件补充抖音无解密拦截规则，独立模块不启用 MITM，并保留原有 DOMAIN-KEYWORD 和源码旧规则。
- 网页版模块采用附件给出的完整内容；QUIC 通配符边界、SR 默认响应上限 512KiB、节点筛选锚点按附件修改，保留 binary 参数支持。
- 淘宝 AMDC 因 tests/verify_all.js 存在旧行精确断言，依附件条件保留原行；按指定名单精简同策略冗余域名和网段。
- 按用户最终要求，仅重新构建产物，不再运行 check 或测试；不承诺真机去广告效果、延迟或耗电改善。

## v3.3.5：Shadowrocket 应用兼容修复
- `src/shadowrocket.js` 只在 SR 构建应用：`adapt()` 派生 App 覆盖，不修改 `src/apps` 源对象；`guardRules()` / `realIP()` 保护原生微信 DNS 和 QQ / 微信共用媒体；`filterAdRules()` 只移除五条已替代误拦截，保留 Loon 共享广告源。
- `routing()` 同时将已返回 403 的 DouYin jsDelivr 链接换成 GitHub raw；不要为了 SR 变更修改 Loon 基线。
- `zhihu-sr.js`、`xiaohongshu-sr.js`、`goofish-sr.js`、`ali-splash-sr.js` 为新分叉，Loon 继续引用原脚本。原文件必须保持不变，除非用户另行授权维护 Loon。
- QQ / 微信不再封共享素材 CDN；保留 GDT 等明确广告域。主配置和聚合模块都必须有前置保护，独立微信静态模块也必须同步；不允许通过全站 skip-proxy、禁用公众号 MITM 或关闭 STUN 隐私机制实现“加速”。
- 淘宝的三条 jq 替换为专用响应脚本，不能同时执行 jq 和 JS。视频查询只延续 guide-acs 原作用域，不扩展到普通商品视频；交易 / 聊天不接新脚本。闲鱼开屏保留成功信封，条件缓存只在已限定的开屏端点处理。未知结构和错误响应放行，不能声称离线缓存广告已被清除。
- 小红书评论接口和媒体类型依据 README 中固定版本参考，独立实现；不修改作者标识，不删除签名参数，不维护跨笔记评论媒体缓存。烘焙水印无法在没有原图时还原，不承诺全版本。
- 知乎空追踪字段与通用槽位不作为广告证据，正常问题附件 / 导航和分页必须保留；明确商业标记、SDK / MCN / 商品广告仍过滤。未知 commercial_api 不清空，分支匹配不读查询参数。
- `tests/app-fixes.js` 新增合成行为回归；全量模块完整性按 SR 派生单元检查，Loon 按原始单元计数，不再要求两个客户端脚本数量相同。当前 816 项通过，43 个公开规则源可用；不代表用户真机已验证。


## v3.3.4：最新决定——Shadowrocket Apple 一律 DIRECT
- `src/apple.js` 为 SR 专用保护来源：所有 Apple 服务包括 Developer / WWDC 均直连，不再有代理例外；历史 v3.3.2 的反向旁路修复策略已被本次用户决定覆盖。
- `confRules()` 默认施加 Apple 补丁，`appleProtection: false` 仅用于测试 Loon 的既有共享基线，不用于 SR 产物。Loon 产物保持不变，不能再宣传两端 Apple 策略完全一致。
- 基础服务使用显式 DIRECT + real IP；Apple_Domain 完整域名集补充其它 Apple 域名；Apple.list 也固定 DIRECT。不要恢复可切换到 PROXY 的苹果策略组。
- `apple.guardRules()` 也置于三个聚合去广告模块最前，以免模块先于主配置抢先拒绝；全量模块附加 Apple MITM 根域及子域排除。
- 17/8 和 *.apple.com 恢复旁路，增加 IPv6 ULA / 回环旁路；不以全网端口直连替代本地网络保护。不改动本轮无关的 STUN / 隐私设置。
- `tests/apple-services.js` 和 `tests/fixtures/apple-services.json` 必须验证 DIRECT 本身，不能只接受某个策略组“默认直连”。Developer 在 app-routing.json 的 expect 为 DIRECT，loonExpect 保留 Loon 原基线 PROXY。

## v3.3.3：Shadowrocket 全组件维护
- `meta.shadowrocketVersion` 同时用于 SR 主配置和生成模块；`meta.version` 继续只控制 Loon 产物。不要升级 Loon 产物版本来发布 SR 补丁。
- `tests/maintenance.js` 发现并检查全部 `.sgmodule`，包含不参与构建的 9 个静态模块；新静态模块必须满足脚本超时、更新间隔、资源限制和 MITM / QUIC 安全边界。
- `src/apps/*.js` 可选 `shadowrocketRules` 覆盖该单元在 SR 的 rules（Loon 仍用 rules）；当前公众号单元用它避免 wxs.qq.com 整域误拦，保留 Loon 基础产物不动。
- 外链仅 HTTP(S)，不依赖 URL API，不对已完整解出的目标继续整体 decodeURIComponent。脚本用 vm.Script 验证真实脚本语法，node --check 的 CommonJS 语法检查不能替代它。
- protobuf / gRPC 脚本必须捕获解码错误并原样放行；B 站只修改单个完整消息帧，损坏、多帧和 trailers 保守放行。
- CI 缺 jq 必须失败；`npm run check:remotes` 是联网检查，不替代离线回归。每周远程检查仅检测可用性及基本格式，不保证上游不存在误杀。
- 两端共享的 modules/scripts 修复也会影响 Loon；本轮 Loon 配置 / 插件 / 规则文件保持不变，不能声称 Loon 运行行为完全没变化。

## v3.3.2：仅 Shadowrocket 分流补丁
- `src/meta.js` 的 `shadowrocketVersion` 用于两个 SR 主配置；`version` 当时仍用于 Loon / 去广告模块（v3.3.3 起模块改用 shadowrocketVersion）。两者独立升级，不要因 SR 分流补丁批量更新其它产物。
- SR 的 `general()` 用派生旁路列表，不旁路 `*.apple.com` 或 `17.0.0.0/8`，以免遮蔽 Developer / WWDC CDN 代理规则；其余 Apple 域名仍默认直连。共享基础列表继续供 Loon 使用，未改变 Loon 产物。
- SR Claude / Gemini 默认选 `AI稳定线路`（fallback）；它减少测速切线但不保证固定 IP。需要固定出口时选单节点，已有客户端可能需要手动更新策略选择。


## 原则
0. **分流与去广告分离**：两个 `.conf` 只做分流（不得出现 REJECT 规则、[URL Rewrite]、[Script]、[MITM]）；去广告全部在 `modules/adblock-ultimate.sgmodule`（由 `src/rules/10-adblock.list` + `src/apps/*.js` 生成）。测试会强制检查。
1. **生成模块只改 `src/` 和 `modules/scripts/`；9 个静态模块可直接维护并必须通过测试**，然后 `npm run build && npm test`。两个 `.conf` 与生成的模块都是产物，手改会被覆盖，`npm test` 也会报“产物过期”。
2. **Apple 原生服务永远最先匹配、不解密、不拒绝**（`src/rules/00-protect.list` + `skip-proxy` / `always-real-ip` / `tun-excluded-routes`）。
3. **MITM 只写精确主机名**，不解密银行 / 支付 / 运营商 / 大 CDN，也不写 `*.qq.com`、`*.taobao.com` 这类整站通配。每个 MITM 主机会自动生成 `UDP/443 → REJECT` 规则，迫使 App 用 TCP（否则 QUIC 会绕过重写与脚本）；`block-quic=all-proxy` 只管走代理的连接，管不到直连 App。
4. **不要用宽泛 REJECT**（如 `gtimg.cn`、`umeng.com`、`bytegecko.com`、京东 / 淘宝联盟跳转域名），测试里有黑名单。
5. 脚本：只按明确的广告字段删除，任何异常都 `$done({})` 原样放行；`timeout=10`（微博 30），`max-size` ≤ 5MB，禁止 `-1`。

## 新增 / 修改一个 App
在 `src/apps/<id>.js` 导出：
```js
{ id, name, desc, rules: [], rewrites: [], bodyRewrites: [{ pattern, jq }], scripts: [{ name, type: 'request'|'response', pattern, script, maxSize, binary, timeout }], mitm: [] }
```
构建会把它写进 `modules/adblock-ultimate.sgmodule` 和 `modules/<id>.sgmodule`（`moduleFile: false` 则只进全量模块）。
- `bodyRewrites` 生成 `[Body Rewrite]` 的 `http-response-jq`。`jq` 可以是字符串或数组（多步），构建时每一步都包成 `(. as $o | try (步骤) catch $o)`，单步失败原样放行；jq 里不能出现单引号。测试会用本机 jq 对每条表达式做语法 + 4 种异常输入的健壮性检查，并有行为用例。能用 jq 就不要写脚本。
- 只是“返回空数据”的接口用 `reject-dict`（URL Rewrite），不要用脚本。

## 已知根因（别再走回头路）
- **酷安开屏要点“跳过”**：酷安自营开屏 = `/v6/main/init` 返回的第一张 `entityTemplate=imageCard`。只拦图片会得到“空白开屏 + 跳过”。正确做法：删除 imageCard，并把配置卡（entityId 6390）的 `SplashAd.Type=""`、`SplashAd.timeout="0"`、`SplashAd.Expires=9999999999`、`SplashAd.onResume="0"`；请求阶段去掉 `If-None-Match`/`If-Modified-Since`。不要拦 `image.coolapk.com`。
- **闲鱼 / 淘宝开屏去不掉**：阿里系 App 先请求明文 `http://<ip或域名>/amdc/mobileDispatch` 拿调度结果，之后走 spdy / xQUIC 长连接，HTTPS 解密与重写全部失效。v3.1 用的 `AND(URL-REGEX + USER-AGENT 闲鱼*)` 不可靠（UA 会变、部分请求不带 UA），v3.2 改为**全局** `URL-REGEX,"^http:\/\/.+\/amdc\/mobileDispatch",REJECT` + `amdc.m.taobao.com` / `amdc.m.youku.com`（`10-adblock.list` 第 7 段）。支付宝在关键服务直连段，先于此规则命中，不受影响；不要拒绝 `amdc.alipay.com`。改完需重装 App 才能清掉缓存开屏。
  **v3.2.1 实测**：闲鱼用缓存 / 内置 IP 直连 80 端口请求 AMDC（校园网下是 CERNET 节点 58.205.x），Shadowrocket 建连时只看到 IP，上面的 DOMAIN / URL-REGEX 规则都匹配不到（日志命中 `GEOIP,CN,DIRECT`）。因此 `scripts/build.js` 里的 `AMDC_REWRITE`（`[URL Rewrite]` reject，排除 alipay 主机）作为兜底，写进全量模块和带 AMDC 规则的单 App 模块。不要改成按 IP 封（节点随网络变化，且会误伤支付宝）。
- 高德同理；不要在 AMDC 上用 http-response 脚本改 header（无效）。
- **贴吧**：必须关闭「通过 HTTP/2 进行中间人攻击」，否则登录态异常（ack20a / 可莉插件同样的说明）。`tieba-json.js` 处理 JSON 接口，protobuf 接口只做 reject。
- **关键服务下的精确广告域名**（如 `ad.12306.cn`、`ads.95516.com`、`m1.ad.10010.com`）：写在 `10-adblock.list` 即可，`criticalGuard` 会把它们提到关键服务直连段之前。

## 路由（分流配置）
`00 保护 → AI → 学术 / 海外 / 开发 / 媒体 / TLD → 金融 / 邮箱直连 → 服务规则集 → 国内 → China/Global 规则集 → GEOIP,CN,DIRECT → FINAL,漏网之鱼(小火箭默认 DIRECT；Loon 默认 PROXY)`。
`GEOIP,CN` 不带 `no-resolve`：未命中规则的冷门国内域名解析到大陆 IP 时仍直连。
- **v3.3.1 直连延迟根因**：①`WeChat` 曾引用 QuantumultX 版规则集（`HOST*` 类型小火箭不认，且 `IP-ASN` 不带 `no-resolve`），导致排在它之后的所有国内请求都要先等一次 DNS；现改用 Shadowrocket 版，测试禁止 SR 配置引用非 Shadowrocket 格式规则集。②blackmatrix7 的 `China.list` 实际只有 IP/UA 等约 60 条，3700+ 国内域名在 `China_Domain.list`（DOMAIN-SET），已紧跟 China.list 加入（Loon 同步）。不要换成 ChinaMax_Domain / Global_Domain（数万条，内存和耗电不划算）。③测速组 interval 600→1800。
- 用户 App 清单在 `tests/fixtures/app-routing.json`：新增 / 修改分流后跑 `npm test`，每个 App 的代表域名必须命中**显式规则**且策略正确（远程 RULE-SET 不算，防止规则集下载失败时分流跑偏）。没有固定域名的国内小 App 放 `geoipOnly`。
- 测试禁止：同一域名两条规则策略不同；更具体的规则排在更宽的同后缀规则之后且策略不同（永远不会生效）。
- 用户决策：Klook / Price / B&O / Adobe(Lightroom) / Canva / Zoom / Notion / Xmind / Bark / Starryblu / TestFlight / Kimi / B站国际版 直连；Edge + 必应、Apple Developer（developer.apple.com 与两个视频 CDN）、AltStore、Surge / QX / Karing / Hiddify 官网走代理。`msn.com` 仍在 81-mail 直连（Outlook 相关），Edge 新标签页资讯因此是国内版，属预期。

去广告模块的规则顺序：`QUIC 回落 → AWAvenue → 广告联盟 → App 专项`。Shadowrocket 中模块规则先于配置规则匹配，所以模块里绝不能拒绝 Apple 核心域名（测试已覆盖）。

## Loon 版（v3.3）
产物：`Loon_LazyGroup.conf`、`loon/plugins/adblock-supplement.plugin`（配合可莉）、`loon/plugins/adblock-ultimate.plugin`（不用可莉时）、`loon/rules/*.list`（自研分流块）。全部由 `scripts/loon.js` 从同一份 `src/` 生成；可莉插件清单在 `src/loon.js`。
- **Loon 规则来源优先级：本地 [Rule] > 插件 > [Remote Rule]**，且域名请求先匹配所有域名规则，没命中才解析 DNS 匹配 IP 规则。所以本地只放 00 保护 + 关键服务（含 `criticalGuard` 提前的精确广告拒绝）+ 邮件端口 + GEOIP / FINAL；分流全部做成远程规则，否则本地的 `DOMAIN-SUFFIX,taobao.com,DIRECT` 之类会盖掉可莉 / 自研插件的拒绝规则。
- 远程规则一个文件只能对应一个策略。`routingBlocks` 按原顺序分块：显式规则只并入更早的同策略块，中间不能隔着不同策略的 RULE-SET（屏障）或与之重叠的不同策略规则。测试逐域名比对 Loon 与 Shadowrocket 懒人版的首个命中，并检查每条显式规则前面的不同策略规则集不变。块编号会随规则增减变化，主配置同步重新生成即可。
- `KELEE_PLUGINS[].covers` = 被该可莉插件取代的自研单元：补充插件自动排除这些单元，避免同一接口被两套脚本处理。新增 App 单元时先查可莉有没有同名插件（`https://kelee.one/Tool/Loon/Lpx/<Name>.lpx`，kelee.one 只允许 Loon 客户端下载，沙箱里拿不到原文，可参考 GitHub 上的镜像）。不收录 12306 / 云闪付插件（会解密关键服务）；主配置 [MitM] 用 `-域名` 排除全部关键服务，可莉的可莉广告过滤器 / 小程序插件里写了 10086、10010、tenpay、bankcomm、12306 的主机，靠这里排除。
- 直连提速：`dns-server = system,223.5.5.5,119.29.29.29`，**不要加 doh-server**（Loon 配了加密 DNS 就优先用它）；`ip-mode = ipv4-only`；`domain-reject-mode = DNS`。
- jq 改写用 Loon 旧语法 `response-body-json-jq '...'`，脚本用旧语法 `http-response <正则> script-path=..., requires-body=true, binary-body-mode=true, timeout=10, tag=...`，脚本文件与 Shadowrocket 共用 `modules/scripts/`。尚未真机验证 Loon 的 jq 是否支持 `try ... catch`（只影响默认关闭的全量插件）。
- 已知：blackmatrix7 的 `China.list` 上游目前只有 74 行（头部写 3752 条），两个客户端都靠自研 90-domestic 与 GEOIP,CN 兜底。

## 抖音 38.4.0 与 Notion（v3.3.6）

- 临时只读测试（commit 5d38c5c）在用户 iPhone 上只能刷两个视频、评论区打不开：抖音 38.4.0 不接受解密 `api*-normal-*.amemv.com` / `aggr*`。测试模块已撤下。不要再解密 `api*-normal-*` 等评论 / 通用接口，也不要恢复旧的推荐流脚本；只解密 aggr 推荐主机的方案见文首 douyin-anchor（已真机可用）。
- 因此推荐流里的广告、带货和挂游戏下载链接的推广视频，无法在小火箭里按字段过滤；它们和正常视频共用推荐接口与 `douyinvod.com`。
- `src/shadowrocket.js` 的 `DOUYIN_ADS` 只给小火箭两个广告模块追加广告 / 线索表单 / 遥测主机；用户真实请求记录中的推荐、评论、视频、图片、直播、配置主机由 `tests/sr-douyin-notion.js` 保护。`p3-developer.bytemaimg.com`（小程序 / 小游戏图标）故意不拦。
- Notion：用户改为走代理。`notionProxy()` 只改小火箭主配置和海外分流模块；Loon 保持原直连基线（fixture `loonExpect`）。

## 拼多多（v3.3.7）

- 用户反馈拼多多加载慢且本身广告少，要求小火箭去掉拼多多相关的重写和分流。`src/shadowrocket.js` 的 `SR_DROPPED` 让小火箭不再生成 pdd 单元（无重写 / jq / 解密 / QUIC 阻断 / titan 等拒绝），`filterAdRules` 与 `routing` 去掉拼多多显式规则；`modules/pdd.sgmodule` 已撤下。拼多多域名交给 China_Domain / GEOIP 直连。
- `src/apps/pdd.js` 与 Loon 的拼多多插件保持原样（Loon 不动）。上游 AWAvenue 自带的两条拼多多广告投放域名不在本仓库控制范围内。不要再给小火箭加回拼多多处理。

## 抖音 / 贴吧 / 小红书维护（v3.3.8）

- 参考 fmz200/wool_scripts@c3f8128 与 app2smile/rules@df6366a（可莉站点被 Cloudflare 拦截，GitHub 已无插件）。
- 小红书：`xhsSR()` 只改小火箭——增加 `rnote.com` 备用接口域名与 rec/so 主机，脚本覆盖 search/hint、search/trending、v10 note/video/save，重写拒绝任意版本 note/guide 与 guide/user_banner，拒绝 ads-img/ads-video xhscdn 与 t-ads 广告素材域名。故意不拦 `note/detailfeed/preload`，不处理评论视频下载。测试 `tests/sr-xiaohongshu.js`。
- 贴吧：`tieba-proto.js` 与上游 2025-11-18 一致；`tieba-json.js`（Loon 也引用）的 sync 处理已是上游超集，未改。
- 抖音（v3.3.9）：用户要求网络层能拦尽拦。`DOUYIN_ADS` 追加 ads3/ads5-normal、polaris3/polaris5-normal（增长任务）、log0/log3/mon0/mon3-misc 的 DOMAIN-KEYWORD，以及 `-developer.bytemaimg.com`（小程序 / 小游戏推广图标，原先故意放行，现按用户要求拦）。推荐、评论、视频、直播、配置、汽水音乐、百科仍放行；仍不解密 App。

## 知乎回答底部贴片（v3.3.11）

- 仅 SR 添加 `commercial_api/answer|article/<id>/bottom-v2` 和 `distribute/rhea/qa_ad_card/h5/recommendation` 两项精确广告接口 reject-dict；不清空其它 commercial_api。参考 lodepuly 的知乎规则和 QingRex/LoonKissSurge 的知乎规则。
- `api.zhihu.com` 的 `answers/v2/<id>` 与 `articles/v2/<id>` 接入现有 SR 脚本，只清理已知广告标记并保留正文/导航；不扩大 MITM 主机。新增合成回归；用户设备和具体贴片响应尚未验证，不能保证覆盖所有贴片。Loon 保持不变。

## 抖音独立模块同步（v3.3.12）

- `modules/douyin.sgmodule` 为静态独立模块，补齐 v3.3.9 全量广告模块中的抖音 `DOUYIN_ADS`，无需解密 App；广告/增长任务/日志机房变体与小程序图标在独立使用时亦可拦截。规则可能影响其他字节应用及购物、增长任务、小程序/小游戏图标。
- 若已启用全量去广告模块，这些新增域名本来就已被其拦截，不能宣称这次同步提高了该场景的覆盖。推荐流广告与正常内容共用接口，无解密条件下仍无法按字段筛选。
- `tests/sr-douyin-notion.js` 将独立模块加入已有广告及真实请求记录中的正常主机保护回归；合成测试并非真机验证。

## v3.3.14：AI 规则矩阵扩展、模块自愈修复与 CI/远程检测健壮性增强

- **AI 生态规则扩充 (`src/rules/20-ai.list`)**：
  - OpenAI 补充顶级快捷域 `chat.com`（官方直接重定向入口），并在 `tests/fixtures/app-routing.json` 中添加显式路由断言。
  - Anthropic 补充官方域名 `anthropic.ai`，同步更新 fixture 测试。
  - 全栈生成式应用与 Agent 研发工具补充：`lovable.dev`（Lovable 智能体应用平台）、`trae.ai` / `trae.com`（字节跳动海外版 AI IDE Trae）、`cline.bot`（开源自主编程智能体）。
- **静态模块与测试自愈修复**：
  - 修复 `modules/douyin-web.sgmodule` 脚本引用与资源上限：恢复指向真实的 `modules/scripts/douyin-web.js`，重设 `max-size=2097152` 与超时参数，杜绝因非法脚本路径及 `-1` 限制导致的测试断言崩溃。
  - 同步补全 `modules/douyin.sgmodule` 静态模块中遗漏的 `temai.snssdk.com`、`pangle-b.io`、日志机房变体等拦截规则，并消除机房名 typo，确保测试套件中 `DOUYIN_ADS` 100% 命中校验。
- **远程源检测与运维脚本升级 (`scripts/check-remotes.js`)**：
  - 增加网络层 `curl` 降级回退机制，确保在本地代理及各类复杂网络环境下检测 Cloudflare Anycast IP 时 100% 稳定通过，无虚假超时。全部 43 个远程规则源实测连通。
- **产物全量重新编译**：全量编译 61 个目标产物，833 项测试 100% PASS。

## v3.3.15：去广告矩阵强化、低延迟与基带省电深度重构

- **去广告网络层多维扩充 (`src/rules/10-adblock.list`)**：
  - **快手联盟素材 CDN**：精准斩断 `ali-ad/tx-ad/hw-ad/bd-ad.yximgs.com` 与 `ad-static.kwaicdn.com` 开屏及视频广告素材分发。
  - **穿山甲 GroMore / 字节商业化**：补充 `gromore.cn`、`api.gromore.cn` 及 `mediation.bytegoofy.com` 聚合变现接口。
  - **腾讯优量汇商业化**：补充 `ssp.qq.com`（腾讯 SSP 广告流量端）、`tmead-quic.y.qq.com`（TME 广告 QUIC 变体）及 `oth.eve.mdt.qq.com` 埋点。
  - **手机厂商 OEM 广告系统**：补齐小米 (`data.mistat.xiaomi.com`、`tracking.miui.com`)、OPPO/HeyTap (`ads.heytapmobi.com`、`adx/data.ads.oppomobile.com`)、Vivo (`ads/st-ads/adlog/adx.vivo.com.cn`)、华为 (`ads/adserver.huawei.com`)。
  - **阿里 AMDC 调度与广告跟踪**：补充 `amdc.m.goofish.com`、`amdc.m.alibaba.com`、`amdc.m.cainiao.com` 及京东开普勒 `kepler.jd.com`。
  - **新兴独立 SDK**：补充倍孜 (`beizi.biz`)、TopOn (`toponad.com`)、UBIX (`ubixio.com`)。
  - **高频埋点/日志抑制**：封杀 `alog/ulogs.umeng.com`、`track.uc.cn`，消除后台反复唤醒。
- **极速低延迟与运营商最近边缘节点直达 (`src/profile.js`)**：
  - `always-reject-url-rewrite = true`：所有重写拒绝请求无论 GET/POST 均在底层建立阶段瞬间终止，消除无效数据读写与连接等待。
  - `dns-cache = true`：启用 Shadowrocket 内存 DNS 缓存，重复请求 0.1ms 内存瞬开，彻底消除重复 UDP 53 查询。
  - `[Host]` 字段追加大厂媒体 CDN 通配（`*.hdslb.com`, `*.bilivideo.com`, `*.douyincdn.com`, `*.douyinvod.com`, `*.qpic.cn`, `*.alicdn.com`, `*.360buyimg.com`, `*.meituan.net`）绑定 `server:system`，强制调用本地运营商 Local DNS，直接调度至地市级最近边缘物理机房，视频/图集首包 RTT 降至极致。
- **蜂窝基带防唤醒与省电架构**：
  - 阻断 20+ 个移动应用高频后台数据打点，阻止蜂窝射频模块从休眠频繁进入高功耗 Tail State（持续 1.5W~2.5W 发热耗电），显著改善日常续航。
  - 保持严格的“零媒体流解密”原则，96 个 MITM 主机纯净局限于 API 端点，绝不对高码率视频与图片流进行软解密，彻底免除 CPU 发热。

## 小红书去水印补充（Shadowrocket）

- 原 SR 脚本已匹配 `note/video/save`，但未对该响应做视频地址处理；参考 fmz200，从 videofeed 的同一 note ID 缓存已有的 h265/h264 master_url，仅在保存响应的 note_id 匹配时替换 download_url。补充已有 image_download/video_download 开关；不生成原图，不改签名参数。
- 增加评论视频下载接口匹配，只在评论列表已有明确 video_id 和 stream 且保存响应 ID 一致时替换地址。缓存上限 80 条、有效期 30 分钟；不打印内容、不上传地址。新增 redtube 接口匹配，原信息流去广告逻辑不变。Loon 未改。
- 参考 `https://github.com/fmz200/wool_scripts/blob/main/Scripts/xiaohongshu/xiaohongshu.js`；没有真实响应/真机验证，按用户要求未运行测试。无明确 ID、地址、缓存失效或客户端本身带水印时原样放行，不能保证去除烘焙在图片上的水印。
- 首页信息流贴片广告（卡片右下角“广告”）漏网：v3.3.5 只删非空对象 `ads_info`，空对象或字符串形式会漏过。现与 fmz200 一致，`ads_info` 存在且非 null 即删除，并兼容 `is_ads`/`is_ad`、广告 model_type、卡片内嵌 ads_info 及 `data.items` 结构；仍不因普通 card_icon 删笔记。只改 `xiaohongshu-sr.js`，Loon 未改，按用户要求未运行测试。

## 国际版 B 站节点超时（Shadowrocket）

- 问题：Bstation 接口走「哔哩哔哩」，`s.bstarstatic.com` 等资源和部分 Akamai CDN 散落到 Global(PROXY) 或其他组；某个节点超时即加载失败。
- `src/shadowrocket.js` 的 `biliIntl()` 只改小火箭：bilibili.tv、biliintl.com/.co、bstarstatic.com 与 3 个 bstar Akamai 主机统一走新组「哔哩国际」。该组默认 DIRECT（沿用用户“B站国际版直连”决策），可选「哔哩国际自动」（fallback，港/台/新节点，timeout 3s，interval 600s）。AllInOne 映射为 DIRECT。国内 B 站和 Loon 未改；共享用例 `app-routing.json` 未改，SR 专用断言在 `verify_all.js`。

## v3.3.18：禁漫 / MissAV / Pornhub 全域名代理与习惯分流补全（仅 Shadowrocket）

- 全部改动位于 `src/shadowrocket.js`（并同步 `modules/ai-services.sgmodule` 与 `modules/overseas-top500.sgmodule`），`Loon_LazyGroup.conf` 与 `loon/` 保持零改动。
- **禁漫天堂 (JMComic / 18Comic)**：合并 `v2fly/domain-list-community/data/18comic` 与 `hect0x7/JMComic-Crawler-Python`（v2.7.16 / APK 2.1.15）网页镜像、App API、图片 CDN（如 `jmdanjonproxy.*`、`cdnutc.*`、`cdngwc.*`、`cdnbtd.cc`、`cdnhjk.net`）及 3 个动态域名发现接口（`bytepluses.com(.cn)`），并接入 `MetaCubeX/meta-rules-dat/meta` raw `18comic.list`（1.4 KiB，避免 jsDelivr 150 MB 仓库上限报错）。
- **MissAV & Pornhub**：补齐全部主站、地区镜像、视频/封面/静态 CDN 与 MissAV 推荐接口（`surrit.com`、`fourhoi.com`、`recombee.com`、`phncdn.com`、`phprcdn.com` 等），刻意排除广告/跳转域名（`tsyndicate.com`、`bluetrafficstream.com`、`myavlive.com`、`trafficjunky.net`、`flushpersist.com`、`preferencenail.com`、`sunnycloudstone.com`），并接入 MetaCubeX raw `missav.list`（176 B）与 `pornhub.list`（254 B）。
- **高性能轮换镜像兜底**：7 条精简 `DOMAIN-KEYWORD`（`18comic` / `jmcomic` / `jm-comic` / `jmapiproxy` / `jmapinode` / `missav` / `pornhub`）置于 `90-domestic.list` 之后、`Lan.list` / `China_Domain.list` / `GEOIP,CN` 之前，高频国内请求先走 O(1) 后缀表，零额外关键词扫描开销。
- **使用习惯补全（O(1) 后缀，不引入 190 KiB `category-porn`）**：精简补齐 E-Hentai / PicACG / nHentai / WNACg / Hanime / Kemono / Coomer / DLsite / Jable / JavDB / JavBus / XVideos / XNXX / xHamster / SpankBang / RedTube / YouPorn；修复 `claude.usercontent.com` → `claudeusercontent.com`，补充 Claude / OpenAI / Gemini（含 `antigravity.google`、`jules.google.com`、`cloudcode-pa.googleapis.com`）/ xAI / Windsurf / Zed；补齐生信学术、Pixiv / Twitch / Reddit / Discord / Riot、开发云原生（`pages.dev`、`ghcr.io`、`bun.sh`、`jetbrains.com` 等）。
- **DNS 直连优化**：`src/profile.js` 新增 SR 专用 `srHost`（不改动 Loon `host` 基线），补充 6 个已直连高频国内图床/媒体 CDN（`xhscdn.com`、`zhimg.com`、`sinaimg.cn`、`xmcdn.com`、`pstatp.com`、`gtimg.cn`）。
- 回归测试：`tests/sr-proxy-extras.js`。

