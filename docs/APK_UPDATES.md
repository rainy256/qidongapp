# APK 更新渠道：签名不变，查版与下载不依赖运行时 GitHub

安装包有两份相同的字节：项目自有 HTTPS 域名供手机使用，GitHub Releases 保留正式发布记录和备份。链接按版本固定，例如 [v0.2.2 第一方下载](https://updates.apexdaishi.xyz/releases/v0.2.2/qidongapp.apk)。不要从第三方代理获取或重签 APK。

## 已装旧版如何过渡

- v0.2.2 等旧 APK 校验下载地址必须是本仓库的 GitHub release 前缀。旧版查版仍使用经过身份认证的 `/api/version`：已升级的业务 Worker 自己读第一方清单，但返回旧 APK 认识的 GitHub 地址。若手机连不上 GitHub，可以在浏览器用项目自有版本直链覆盖安装**后续带新客户端的正式签名版本**，不用卸载，不是重复安装 v0.2.2 就能改掉旧版下载逻辑。
- 新客户端使用 `/api/version?source=mirror`。登录并进入首页后，先呈现小队数据，再在前台空闲时间检查；每 12 小时至多自动重查一次（失败后 30 分钟）。仅有更高版本时显示可关闭的提醒，**不自动下载、不强制安装、不自动联系队友**。「我的 → 检查更新」不受此间隔限制。App 只接受指定版本的固定第一方下载路径，或旧 Worker 回退时的官方 GitHub 路径。
- 更新镜像维护的是已经公开的签名 APK 和版本清单。不公开业务数据，不需要 D1 迁移、访问成员会话或设置 WxPusher 密钥。取消安装、略过提醒不影响使用原版本。

## 原子发布与恢复

1. 先按[现有签名验收流程](PRODUCT.md#android-签名候选包与正式发布)发布正式 GitHub Release。镜像不重新构建或重新签名。不要覆盖同一 tag 的 APK。
2. 由[专用镜像工作流](../.github/workflows/android-mirror.yml)重建完整的静态发布目录。从 v0.2.2 起的每个正式标签均需匹配该标签已提交的 `product/RELEASE_CANDIDATE.json` 摘要、实际大小、包名、版本和原证书；比对线上 `archive.json` 防止旧链接消失或字节变化，检查目标仍是最新正式版。清单与所有 APK 一次发布到专用 Worker `qidongapp-updates` 的 Custom Domain `updates.apexdaishi.xyz`。不是 `qidongapp` 业务 Worker、不是 R2，也不需要开通 R2。单个文件上限 25 MiB。
3. CI 配置：仓库变量 `QIDONG_UPDATES_CF_ACCOUNT_ID`、专用 Actions Secret `QIDONG_UPDATES_CF_TOKEN`（只给镜像部署所需的 Workers 权限；管理绑定的自定义域名时还需对应区域权限）。不要使用 Android 签名凭据、业务 Worker 密钥或把令牌放入手机。没有配置时镜像流程失败，不改已有版本；GitHub Release 已存在，不要重新发布同一 tag。
4. 部署后从公网读取 `latest.json`、`archive.json` 与新 APK 完整字节，确认实际 SHA-256 与预期一致。若中断，在 GitHub Actions 的 **Publish verified APK mirror** 上对 `main` 运行 workflow_dispatch。这只重试镜像，不新建、替换 GitHub Release。公网复核属于部署后的独立检查；若这一步红灯，新的镜像**可能已经生效**。保留本次构建目录时先重跑 `python3 -B product/scripts/publish-mirror.py verify-live`，或在另一条网络复核。不要因一次网络超时自动回滚；仅在确认真实数据或内容异常后执行第 5 步。
5. 回滚：如镜像返回异常，先还原专用镜像 Worker 上一份完整部署（保留证书/域名；不要动业务库）。如果较新版已被撤回，绝不要将其静默替换成另一组字节；另发递增版本修复。若业务 Worker 的查版改动须回滚，只回滚业务 Worker 版本，保留其路由、绑定和数据库。新客户端仍能识别经过严格校验的 GitHub 正式链接；旧 APK 不会接受任意下载域。

## 首次启动（仅全新、没有任何历史安装包的镜像）

在再次部署前确认站点、账号、版本和域名。如果镜像已经存在，**不要用 seed 重置它**，用上述 `sync` 流程。下列 bootstrap 只接受 SHA 完全等于已验收 v0.2.2 的 APK；目录必须为空。

```sh
python3 -B product/scripts/publish-mirror.py bootstrap --apk /path/to/qidongapp.apk
# 先核对 product/updates/site/{archive.json,latest.json} 和 releases/v0.2.2/qidongapp.apk。
npx --yes wrangler@4.168.0 deploy --config product/updates/wrangler.jsonc
python3 -B product/scripts/publish-mirror.py verify-live
```

正常同步不会启用 bootstrap。可在干净的仓库副本中运行 `python3 -B product/scripts/publish-mirror.py sync --site /tmp/qidong-site` 只生成目录，不部署。需要全部 Git 标签、能读取正式归档的 GitHub CLI、Android Build Tools 35.0.0，以及可读的现有镜像。自定义域必须是独立 Worker **Custom Domain**，不是同区域上的普通 Worker Route，以支持业务 Worker 到镜像的 fetch。
