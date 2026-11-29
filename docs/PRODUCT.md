# 正式 Android 版维护指南

「启动！」是固定三人小队的 Android APK，不提供 PWA 或网页登录。安装与日常操作见[项目 README](../README.md)，最新版以 [GitHub Releases](https://github.com/rainy256/qidongapp/releases/latest) 为准。旧版记录和探针资料见[历史资料](#历史资料)。

## 正式服务与部署

- 正式 Worker 为 `qidongapp`，正式数据库为 `qidongapp-db`，D1 绑定名为 `DB`。只维护对应的 `app_` 表，不连接旧网页项目的 `qidong-db`，不删除同库的 `probe_` 表。
- APK 的主入口是 `https://qidong.apexdaishi.xyz/app-api/`。`qidongapp-api-entry` 只接管该前缀，通过服务绑定 `APP` 转发到正式 Worker 的 `/api/`，不转发 Cookie。保留 `https://qidongapp.apexdaishi.xyz` 直连及旧 APK 仍使用的接口，不修改旧站其他路由。
- WxPusher 通知保留 `/game/:id` 和 `/open/:page` 的 HTTPS 落地页，只显示打开 App 的入口，不公开业务数据；受保护的业务接口仍要用 APK 内的 Bearer 会话。
- [Wrangler 示例](../product/wrangler.example.jsonc)不是生产配置。使用已核对的 D1 ID、域名/服务绑定、兼容日期、Secret 和功能开关；到场提醒及预约提醒依赖每分钟 Cron。`ENABLE_REBOOKING` 缺省关闭，仅字符串 `true` 开启；示例显式开启，不能据此推断线上状态。

1. 在仓库根目录运行 `npm run test:product`、`npm run build:product` 和 `npm run build:worker`。Worker 命令是本地 dry-run，输出 `product/.wrangler/qidongapp-worker/index.js`，不部署。
2. 备份正式 D1、核对目标环境已应用的迁移，只按编号补[缺失迁移](../product/worker/migrations/)。使用版本上传时，可以先上传待发布 Worker，但在迁移完成前不要切换流量。正式部署保留现有绑定、密钥、Cron 和路由。
3. 部署后检查 `/app-api/health` 和 `/open/schedule`，再用授权设备验证登录、日程读写和真实通知跳转。健康检查只能证明基本连通，不证明迁移、收件或推送成功。线上迁移及 Worker 版本需以实际环境核对为准。

预约确认、改期和取消的可重试回执依赖 `0010_reservation_receipts.sql`。正式启用前先在备份后的正式 D1 应用该迁移，再部署 Worker；保留不发送操作编号的旧 APK 的兼容路径。

## 成员登录与推送

- 登录时选择自己的固定成员身份。首次激活用管理员私下签发的激活码；已设置长期口令后可在新设备用原账号登录。旧设备仍有有效会话、但没有长期口令时，先在「我的」设置；忘记口令且无有效会话时才找管理员恢复。服务端从 Bearer 会话确定业务写入的操作者，不能由请求中的成员字段冒充。Android 会话凭证由 Keystore 保护。
- 管理员可在可信环境运行 `node product/scripts/issue-activation.mjs m1`（也可用 `m2`、`m3`），只将生成的哈希 SQL 用于正式 D1 中对应的未发放、未激活成员。明文仅私下交给本人，不进 Git、日志或 CI；更新为零行时先核对，不覆盖旧凭证。
- 各成员在「我的」自行绑定 WxPusher SPT，测试通知要确认实际收到。绑定按成员共享，不按设备重复发。正式 Worker 的 `SPT_ENCRYPTION_KEY` 使用 32 字节随机数据的十六进制表示，保留现有密钥；更换前需先安排密文迁移。探针密钥及 SPT 不迁入正式服务。
- 预约、催促和到场提醒按已保存的规则发送。普通通知只有明确 HTTP 429 且未超过次数和时限才退避重试；到场提醒和结果未知的请求不重发。已发给 WxPusher 的请求不能撤回。

## 日程保存与冲突

未填写和「未来七天都没空」是不同状态。未保存时切回填时间可以使用原草稿；确认保存「都没空」会覆盖未来七天的个人空闲安排。之后「恢复模板」只恢复当天的每周模板，不会找回之前临时填的时段。写入以服务器确认为准，确认后先显示写入结果，再刷新小队快照。

## Android 签名、候选包与正式发布

- 沿用包名 `com.rainy256.qidongapp` 和原发布证书，版本号必须递增。签名工作流优先读 `ANDROID_SIGNING_BUNDLE`（包含原 keystore 和对应密码、别名），未设置才回退旧四项 Secrets。现有项目不要重跑面向首次配置的旧 PowerShell 脚本或生成替换证书；不把凭证放进 Git 或日志。

1. 在 `main` 更新 `product/CANDIDATE_VERSION`，触发[签名候选版](../.github/workflows/android-candidate.yml)。工作流核对上一正式 APK 的校验值、包名、证书和 versionCode。Actions 的 `qidongapp-signed-acceptance` ZIP 包含 APK、SHA-256 和 `device-check.md`；这一步不发布。
2. 核对候选 APK 的摘要，按[真机验收模板](DEVICE_CHECK.md)从上一正式版直接覆盖，不先卸载。确认成员身份、日程、推送绑定、弱网、预约以及冷启动/前台/后台通知跳转；有华为／卓易通设备时单独记录。自动测试和模拟器不能代替真机。
3. 真机通过后，把候选运行摘要或 `device-check.md` 提供的 JSON 保存到 `product/RELEASE_CANDIDATE.json`。它包含 `tag`、`candidate_run_id` 和 `apk_sha256`，不含签名密钥。与相同版本的 `product/RELEASE_VERSION` 一起提交到 `main`。若需重跑，可在 Actions 重新运行原任务，或从保留同一验收记录和版本号的 `main` 手动运行；不手工推送版本标签触发发布。
4. [正式工作流](../.github/workflows/android-release.yml)只发布指定且通过核对的候选 APK，不重新构建或签名。它拒绝未验收的运行、构建输入变化、摘要不符、升级兼容性不符及已有正式 Release。候选产物过期或构建输入有变化时，重新生成并验收候选。正式 Release 提供 APK 直链和 SHA-256 校验文件。

## 建议信箱与设备报错

v0.1.11 起提供建议信箱。线上收件依赖正式 D1 迁移 `0009_feedback.sql` 和支持 `/api/feedback` 的 Worker；只发布 APK 不代表后端已启用。成员在「我的 → 建议信箱」提交建议，检查更新失败或日程保存遇到网络及服务端故障时会自动生成报错。反馈先按成员保存在设备上，收到服务端对应编号的回执后才显示已送达。

在正式 D1 的 `app_feedback` 中可按编号定位一条反馈。成员 ID 和昵称来自接收时的登录身份。本机编号是安装时生成的随机标识，界面展示前八位，清除应用数据或重装后会重新生成。

```sql
-- 最近的建议。按反馈编号或本机编号排查时可追加对应的 WHERE 条件。
SELECT datetime(received_at / 1000, 'unixepoch', '+8 hours') AS received_beijing,
       member_nickname, member_id, substr(installation_id, 1, 8) AS device, id, message
FROM app_feedback WHERE kind = 'suggestion' ORDER BY received_at DESC LIMIT 50;

-- 将下面的编号替换为用户界面显示的反馈编号。
SELECT member_nickname, member_id, installation_id, app_version, operation, reason,
       http_status, upstream_status, elapsed_ms,
       datetime(occurred_at / 1000, 'unixepoch', '+8 hours') AS occurred_beijing
FROM app_feedback WHERE kind = 'error' AND id = '填入反馈编号';
```

## 历史资料

[v0.1.11 发布时的产品文档快照](https://github.com/rainy256/qidongapp/blob/bed83700b42d9611e6658b716f965ed124143981/docs/PRODUCT.md)保留早期激活、签名配置、v0.1.2–v0.1.4 验收和迁移记录。其中指定旧版号的步骤不是现行流程。另见[探针交接](HANDOFF.md)、[探针验证记录](PROBE.md)和[旧网页项目快照](https://github.com/rainy256/qidong/tree/b318ce568e217eb757dd5ff15f94df42e292636e)。
