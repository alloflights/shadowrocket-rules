# Shadowrocket / Loon Traffic Routing and Ad Blocking

English | [简体中文](./README.zh-CN.md)

Traffic-routing configurations and ad-blocking modules for iPhone, with routing for domestic and international apps, ad blocking for popular apps, and browsing enhancements.

## Features

- **Smart routing:** Connect domestic apps directly and route international apps through a proxy according to rules. Separate policy groups are available for AI, streaming, social media, and more.
- **Direct connections for Apple services:** In the Shadowrocket configuration, Apple Music, iCloud, the App Store, system push notifications, and other Apple services connect directly.
- **App ad blocking:** Removes some splash-screen, feed, and pop-up ads in popular apps including Xianyu, Taobao, JD, Pinduoduo, Zhihu, Weibo, Bilibili, and Xiaohongshu.
- **Browsing and saving enhancements:** Open external links directly, reduce webpage interruptions, and improve image and video saving in some apps.
- **Flexible options:** Use the comprehensive ad-blocking module or enable individual app modules as needed.

> This project does not provide proxy servers. You must supply your own servers or subscription. Use the configurations and modules intended for your client; Shadowrocket and Loon may offer different coverage.

## Shadowrocket Setup

### 1. Import a routing configuration

On Shadowrocket’s **Config** page, download **one** of these configurations from its URL:

| Configuration | Best for | Link |
| :--- | :--- | :--- |
| **Policy Group Edition (recommended)** | Choosing separate routes for AI, streaming, social media, and other services | [Import URL](https://cdn.jsdelivr.net/gh/alloflights/shadowrocket-rules@main/Shadowrocket_LazyGroup_Merged.conf) |
| **Streamlined All-in-One Edition** | Simpler setup with only proxy and direct routing | [Import URL](https://cdn.jsdelivr.net/gh/alloflights/shadowrocket-rules@main/Shadowrocket_AllInOne_Ultimate.conf) |

After importing and selecting the configuration, add your proxy subscription, select an available server or policy group, and connect using **Config** mode.

### 2. Add an ad-blocking module

The main configuration handles routing only. To block ads, add a separate module: go to **Config → Modules → +**, copy the appropriate link, then add and enable the module.

| Module | Best for | Link |
| :--- | :--- | :--- |
| **Comprehensive Ad Blocking (recommended)** | Blocking ads across popular apps | [Module URL](https://cdn.jsdelivr.net/gh/alloflights/shadowrocket-rules@main/modules/adblock-ultimate.sgmodule) |
| **Lightweight Ad Blocking** | Basic ad blocking only | [Module URL](https://cdn.jsdelivr.net/gh/alloflights/shadowrocket-rules@main/modules/adblock.sgmodule) |

Choose one of these modules. To block ads in only a few apps, use the [individual app modules](./modules/) instead; do not enable them alongside the comprehensive module.

### 3. Install and trust the certificate

The comprehensive module and most individual app ad-blocking modules require HTTPS decryption:

1. Open the details of your current configuration and go to **HTTPS Decryption**.
2. Generate and install a CA certificate for this device, following the system prompts to install the profile. After downloading it in the browser, open the downloaded profile in system settings and install it.
3. On your iPhone, go to **Settings → General → About → Certificate Trust Settings** and trust the certificate you just installed.
4. Return to Shadowrocket, enable HTTPS decryption, and reconnect.

The lightweight ad-blocking module does not require a certificate. Only install and trust certificates you generated yourself and whose origin is clear.

## Loon Setup

1. Import the [Loon Policy Group Configuration](https://cdn.jsdelivr.net/gh/alloflights/shadowrocket-rules@main/Loon_LazyGroup.conf) using **Config → Download Config from URL**.
2. Add your subscription under **Node Subscriptions** and select an available route.
3. Keep the preset plugin combination: the Kelee plugin and this project’s supplemental plugin are enabled by default.
4. If switching to this project’s comprehensive ad-blocking plugin, first disable the Kelee plugin and the supplemental plugin to avoid duplicate filtering.
5. Go to **Config → MitM** to generate and install a certificate, trust it under **Certificate Trust Settings** in iOS settings, and then enable MitM. When using the YouTube plugin, also enable **MitM over HTTP/2**.

Download and update the Kelee plugin within Loon.

## Updates and Notes

- **Updates:** Update your active main configuration, modules or plugins, and remote scripts together, then reconnect. Back up your configuration and server settings before updating.
- **Avoid overlapping modules:** Do not enable the comprehensive module alongside individual app modules from the same project. Also watch for overlap or conflicts with ad-blocking modules from other projects.
- **Cached ads:** If an old splash-screen ad still appears, try clearing the app’s cache and reopening it. Back up drafts and other local data first; reinstalling the app is not necessary as a first step.

## Acknowledgments

Thanks to the following projects for their rules, plugins, and references:

- [Kelee / luestr/ProxyResource](https://github.com/luestr/ProxyResource) · [Plugin homepage](https://hub.kelee.one)
- [fmz200/wool_scripts](https://github.com/fmz200/wool_scripts)
- [ack20a/sr-ad-plugins](https://github.com/ack20a/sr-ad-plugins)
- [blackmatrix7/ios_rule_script](https://github.com/blackmatrix7/ios_rule_script)
- [TG-Twilight/AWAvenue-Ads-Rule](https://github.com/TG-Twilight/AWAvenue-Ads-Rule)
