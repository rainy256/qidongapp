# qidongapp 持续优化建议

> 统一建议池，由定期项目巡检维护。索引列出每项建议的当前处置；正文保留发现依据、实施结果和验收范围。
> 最新正式版以 [GitHub Releases](https://github.com/rainy256/qidongapp/releases/latest) 为准。下表最近一次对照的是 [v0.1.11](https://github.com/rainy256/qidongapp/releases/tag/v0.1.11)（2026-11-29）；最初巡检基线 v0.1.7 保留在历史记录中。

## 维护约定

- 范围：前端视觉、交互体验、时间与日程算法、性能、后端稳定性、安全性、测试发布及适合固定三人小队的新功能。
- 优先级：P0 已证实的安全/数据丢失/核心功能阻断；P1 日常使用明显受影响；P2 体验改善；P3 探索。
- 状态：待验证、待评估、建议实施、进行中、已完成、暂缓、已关闭。仅凭明确证据更新状态。
- 每次先核对当前 main、最新正式版本、近期提交和已有建议；同类问题更新原条目，不重复追加。没有有价值的新发现，不提交。
- 优先小成本、高收益、适合固定三人 Android APK 的改进。保留现有包名、签名、成员数据、API 和推送兼容性，不重新引入 PWA。
- 引用具体源码、提交、测试或可信外部资料链接；推测和未经实测的数据须注明。不记录令牌、口令、推送密钥或成员隐私。
- 本巡检只维护这份文档，不自动改业务代码、数据库、线上配置，不触发发布。

## 建议索引

| 编号 | 类别 | 优先级 | 建议 | 状态 |
| --- | --- | --- | --- | --- |
| OPT-001 | 后端稳定性 | P1 | 区分主备线路错误及健康状态 | 已包含于 v0.1.11 |
| OPT-002 | 性能 | P1 | 建立状态读取与保存耗时基线 | 诊断已包含于 v0.1.11，真机网络基线待测 |
| OPT-003 | 前端体验 | P1 | 明确显示最后成功同步时间 | 已包含于 v0.1.11 |
| OPT-004 | 时间与日程 | P2 | 下一段连续重合空闲的快捷入口 | 已关闭 |
| OPT-005 | 前端美观 | P2 | 统一小队、邀请和预约卡片的视觉层级 | 已关闭 |
| OPT-006 | 发布质量 | P1 | 建立轻量真机回归验收记录 | 已提供候选版验收模板，不等于真机通过 |
| OPT-007 | 日程交互 | P1 | 快捷填充时保护已有日程草稿 | 已包含于 v0.1.11 |
| OPT-008 | 前端性能 | P2 | 减少首页无意义的时钟刷新 | 已包含于 v0.1.11 |
| OPT-009 | 时间与日程 | P1 | 预约表单不静默更换已选择的开始时间 | 已包含于 v0.1.11 |
| OPT-010 | 预约交互 | P1 | 未修改时间的改期不应重置确认 | 已实施（待发布和真机） |
| OPT-011 | 预约交互 | P2 | 改期遇到版本冲突时保留所选时间 | 已实施（待真机） |
| OPT-012 | 日程交互 | P1 | 保存冲突后只用新读取重载日程 | 已实施（待真机） |
| OPT-013 | 日程交互 | P1 | 保存中及切页时保护每周模板草稿 | 已实施（待真机） |
| OPT-014 | 预约交互 | P1 | 预约写入回执丢失时支持安全重试 | 已实施（待 D1 迁移和部署） |
| OPT-015 | 后端稳定性 | P1 | 推送发送前复核催促和预约提醒 | 已实施（待部署） |
| OPT-016 | 发布质量 | P1 | 正式发布必须使用已验收的同一 APK | 已实施（待下一次候选验收） |
| OPT-017 | Android 可靠性 | P1 | 安全会话长期无法读取时提供本机恢复 | 已实施（待 Android 真机） |
| OPT-018 | 预约交互 | P1 | 隔离新建预约与改期草稿 | 建议实施（本地组件复现） |
| OPT-019 | 预约可见性 | P2 | 防止预约历史挤掉有效预约 | 建议实施（本地 Worker 复现） |
| OPT-020 | 账号可靠性 | P1 | 防止旧账号操作回执覆盖新登录 | 建议实施（本地组件复现） |
| OPT-021 | 车票导航 | P2 | 消息跳转车票时同时定位键盘焦点 | 建议实施（离线 DOM 复现） |
| OPT-022 | 日程交互 | P2 | 恢复周模板前预览该日改动 | 建议实施（正式 APK 网页资源离线复现） |
| OPT-023 | 更新可用性 | P2 | 检查更新失败时保留官方发布入口 | 建议实施（本地 Worker 和组件复现） |
| OPT-024 | 日程交互 | P1 | 说明「未来七天都没空」保存后不会还原旧时段 | 建议实施（正式 APK 网页资源和隔离 Worker 复现） |
| OPT-025 | 推送可靠性 | P2 | 不让冷却中的任务挤掉可发送的提醒 | 建议实施（本地 Worker 复现） |
| OPT-026 | 车票交互 | P2 | 车票过期后保留改约入口 | 建议实施（正式 APK 网页资源离线复现） |
| OPT-027 | 界面可读性 | P2 | 提高深色模式主按钮文字对比度 | 建议实施（正式 APK 样式离线测算） |
| OPT-028 | 日程完整性 | P1 | 七天日程保存绑定原编辑日期范围 | 建议实施（正式 APK 网页资源和隔离 Worker 复现） |
| OPT-029 | 账号可用性 | P2 | 账号设置读取失败后可原地重试 | 建议实施（正式 APK 网页资源离线复现） |
| OPT-030 | 可喊状态 | P1 | 弱网重试不重复延长可喊时限 | 建议实施（正式 APK 网页资源和隔离 Worker 复现） |
| OPT-031 | 预约反馈 | P2 | 预约发起成功后给出明确回执 | 建议实施（正式 APK 网页资源和隔离 Worker 复现） |
| OPT-032 | 预约草稿 | P2 | Android 返回时保护未提交的预约草稿 | 建议实施（正式 APK 网页资源离线复现） |
| OPT-033 | 通知导航 | P2 | 不让较早的冷启动通知覆盖后来点击 | 建议实施（正式 APK 网页资源和模拟原生桥复现） |
| OPT-034 | 免打扰设置 | P2 | 防止未改动的免打扰选项覆盖另一设备的新设置 | 建议实施（正式 APK 网页资源和隔离 Worker 复现） |
| OPT-035 | 通知验证 | P2 | 更换推送绑定后区分旧测试和当前验证状态 | 建议实施（正式 APK 网页资源和隔离 Worker 复现） |
| OPT-036 | 消息已读 | P2 | 批量标记部分失败后重试未完成项 | 建议实施（正式 APK 网页资源和隔离 Worker 复现） |
| OPT-037 | 车票可见性 | P2 | 消息能打开被列表上限挤掉的有效车票 | 建议实施（正式 APK 网页资源和隔离 Worker 复现） |
| OPT-038 | 预约预填 | P2 | 共同空闲预填时避开已占预约 | 建议实施（正式 APK 网页资源和隔离 Worker 复现） |
| OPT-039 | 共同空闲 | P2 | 连续空闲跨过 06:00 时仍能推荐 | 建议实施（正式 APK 网页资源和隔离 Worker 复现） |
| OPT-040 | 预约通知 | P2 | 取消后不补发已失效的预约确认推送 | 建议实施（隔离 Worker 与模拟通知服务复现） |
| OPT-041 | 预约取消 | P2 | 预约开始后让已打开的取消弹窗同步失效 | 建议实施（正式 APK 网页资源和隔离 Worker 复现） |
| OPT-042 | 日程保存 | P2 | 允许保存清空最后一个单日时段 | 建议实施（正式 APK 网页资源和隔离 Worker 复现） |
| OPT-043 | 日程状态 | P2 | 已填写但无未来空闲不视作未填写 | 建议实施（正式 APK 网页资源和隔离 Worker 复现） |
| OPT-044 | 建议信箱 | P2 | 切页时保留未提交的建议 | 建议实施（正式 APK 网页资源离线复现） |
| OPT-045 | 到场提醒 | P2 | 提示车票临近到期时到场提醒可能发不出 | 建议实施（隔离 Worker 与模拟调度复现） |
| OPT-046 | 设备管理 | P2 | 注销设备后不显示先前读取的旧列表 | 建议实施（正式 APK 网页资源和隔离 Worker 复现） |
| OPT-047 | 日程无障碍 | P2 | 日程时间轴提供键盘直达保存 | 建议实施（正式 APK 网页资源窄屏 DOM 复现） |
| OPT-048 | 弱网车票 | P2 | 慢速状态读取不提前判定车票过期 | 建议实施（正式 APK 网页资源和模拟网络时钟复现） |
| OPT-049 | 账号可用性 | P2 | 登录失效后默认选回刚才确认的身份 | 建议实施（正式 APK 网页资源和模拟原生桥复现） |


## 建议详情

### OPT-001 · 主备读取错误处理

- 修复前依据：[v0.1.7 的 state-read.ts](https://github.com/rainy256/qidongapp/blob/v0.1.7/product/state-read.ts)、[当时的 http.test.ts](https://github.com/rainy256/qidongapp/blob/v0.1.7/product/tests/http.test.ts)。主线路慢于 4.5 秒启动备用线路；任一路线返回部分 4xx 时会提前结束读取。
- 建议：补测备用线路先返回 403/404/429、主线路随后成功的场景；明确区分真实认证失效与线路级错误，不忽略有效的 401，不自动重放用户写操作。
- 验收：线路级失败不会阻断另一条健康线路；总超时仍受限，退出登录仍能取消请求；正常主线路仅发一次请求。
- 成本：小至中；风险：认证处理、额外请求量。先用测试验证，暂不认定为线上故障。

- 状态更新（2026-11-27）：[修复提交 6afb7c6](https://github.com/rainy256/qidongapp/commit/6afb7c636ccad43ea6b564a2f98d1d4933cbac39) 已实现主备线路错误仲裁，仅明确的 Worker 401 unauthorized 立即终止；其他线路错误等待健康线路，保留统一截止时间与取消机制。新增测试覆盖备用线路先返回 403/404/429、主线路失败后启动备用、非明确 401、双线路失败、取消及 POST 不自动重放。[该提交基础检查 CI](https://github.com/rainy256/qidongapp/actions/runs/45939564805) 已成功。代码及自动化验收层面已完成；当时的正式版仍为 v0.1.7，修复尚未在正式 APK 中确认，也未重新执行真机测试。线路健康状态的实际测量仍归 OPT-002，不重复追加建议。


- 发布核对（2026-11-29）：修复提交已包含于 v0.1.11；此结论来自版本对比，不等同于真机弱网验证。

### OPT-002 · 先测耗时，再优化

**本轮处置（2026-11-27）**　在「我的 → 网络耗时诊断」手动开始一轮测量。每类最多保留最近 100 个样本；读取与保存分别统计成功次数、成功耗时 P50/P95、客户端超时比例，另列备用线路比例和断网恢复到新请求成功的耗时。退出账号清空记录。真机 Wi-Fi、移动网络和弱网基线留给候选版按[记录表](DEVICE_CHECK.md)分别填写。

- 依据：[refresh-loop.mjs](../product/refresh-loop.mjs)、[worker/index.mjs](../product/worker/index.mjs)、[confirmed-write.ts](../product/confirmed-write.ts)。已有退避、重连补刷、确认写入后更新界面和 D1 batch 优化。
- 建议：利用现有 Worker 日志和必要的匿名客户端诊断，测量读取、保存耗时分布（P50/P95）、超时率、备用线路启用率及网络恢复到成功同步的时间。
- 验收：分别记录 Wi-Fi、移动网络、弱网及重连场景，可重复比较优化前后效果；不采集令牌、口令或成员私密日程。
- 成本：中；风险：诊断开销和隐私。优先轻量方案。

### OPT-003 · 更友好的同步状态

**本轮处置（2026-11-27）**　首页小队卡片显示最近一次成功读取距今多久。有旧快照时，一次失败只显示重连状态，连续失败才显示醒目提示；首次同步失败单独说明。成功刷新后自动恢复。单项写入确认不会刷新整队同步时间。

- 依据：[main.tsx](../product/main.tsx)。已有独立同步错误提示、手动刷新及自动重试。
- 建议：在小队区域显示最后一次成功同步时间（刚刚更新/N 分钟前/正在重连），区分首次加载与旧快照暂未刷新；短暂失败使用低干扰提示，持续失败再突出显示。
- 验收：断网后仍可查看已有快照且明确其可能过期，恢复后提示自动消失；登录失效不会被弱化为普通网络错误，不伪造成功写入。
- 成本：小；风险：过期数据误读。

### OPT-004 · 下一段连续重合空闲

**本轮处置（2026-11-27）**　关闭。固定三人小队已有日程页的三人共同空闲、预约预填及车票改约入口；两人有空仍需单独确认第三人的时间。在已有入口不足以完成具体任务前，首页保留即时发车。

- 依据：[PRODUCT.md](PRODUCT.md) 及现有日程推荐逻辑。
- 建议：在首页突出下一段满足所选时长的三人连续重合时间，没有三人时可展示两人重合并进入现有预约流程。严格区分未填写与明确没空。2026-11-27 已核对 [HomeView.tsx](../product/components/HomeView.tsx)、[main.tsx](../product/main.tsx)、[features.tsx](../product/features.tsx) 与 [rebook.mjs](../product/rebook.mjs)：已有日程页共同空闲列表、预约预填入口和车票改约时的冲突过滤，但首页没有独立的下一段共同空闲入口，候选时长目前固定为两格（1 小时）。复用现有连续交集算法和预约冲突过滤，增加独立入口及可选时长；两人候选也必须保证同一成员组合连续覆盖所选时长。
- 验收：覆盖跨午夜、已过时段、时长不足、周滚动和时区边界；不自动修改成员日程或创建预约。
- 成本：小至中；风险：时间边界及重复推荐。复用现有算法。

### OPT-005 · 卡片视觉与触控

**本轮处置（2026-11-27）**　关闭。本条没有指出某处可复现的截断、误触或布局错误，全面重排卡片缺少明确验收对象。今后有具体机型、截图和操作步骤时，按该缺陷单独建项。

- 依据：现有 React/CSS 产品首页及固定三人小队界面。
- 建议：统一标题、次要信息、主操作与反馈层级；三人状态使用稳定布局，避免刷新跳动；检查窄屏换行、长昵称、文字对比、触控区域和减少动态效果设置。保留紫色品牌风格。
- 验收：真实设备截图对比，长昵称不挤压主操作，状态不只靠颜色传达，弱网刷新不闪烁。
- 成本：小至中；风险：装饰过多损害信息密度。

### OPT-006 · 真机回归清单

**本轮处置（2026-11-27）**　[签名候选版工作流](../.github/workflows/android-candidate.yml)在验证升级后为每个验收包生成 device-check.md，包含版本、提交、包名、签名比对、APK 摘要以及[待填写的真机项目](DEVICE_CHECK.md)。自动校验和真机观察分别记录，本次没有签发候选版。

- 依据：[PRODUCT.md](PRODUCT.md)、[候选版签名 CI](https://github.com/rainy256/qidongapp/actions/runs/45927734941)。v0.1.7 自动化测试及签名升级检查已通过，用户确认真机运行正常。
- 建议：每个候选版记录包名、版本、签名比对、覆盖安装、登录保留、慢请求、断网重连、七天日程保存、邀请预约与锁屏通知跳转。
- 验收：候选版的关键场景有可追踪的实际结果，自动化测试与真机验收分别记录；失败项未解决前不标记通过。
- 成本：小；风险：流程过重，保持清单精简。

### OPT-007 · 快捷填充时保护已有日程草稿

**本轮处置（2026-11-27）**　快捷操作将替换非空时段时先展示日期和目标范围，取消即保留原草稿。未保存的编辑随当前成员在内存中跨页面保留；七天窗口滚动按绝对日期保留交集，新增日期读取服务端日程。跨设备更新保留原 revision，整周没空在窗口扩展后需重新确认。组件测试覆盖替换、取消、切页、跨日和 revision。

- 依据（2026-11-27 静态审阅）：[ScheduleEditor.tsx](../product/components/ScheduleEditor.tsx) 的 applyQuickSpan 直接把当前日期的草稿数组替换成单一时段；「跟队友重合」「全天都有空／剩余时间都有空」均复用该函数。先手动编辑两段时间再点快捷填充时，原草稿会被替换。这是源码中可确认的行为，不代表服务器已保存的数据会自动丢失。
- 建议：空草稿直接填充，有内容且会被覆盖时显示简明的替换预览及一次撤销入口，或轻量确认。不要擅自合并不连续时段或将未选择的空闲时间标记为可用。撤销只恢复当前日期的原草稿及编辑状态，不修改其他日期、不发写请求。
- 验收：两段已有草稿 → 点快捷填充 → 撤销，应恢复原两段；相同结果不产生多余提示；切换日期、轮询更新、保存冲突不让撤销误作用于其他草稿或覆盖服务器新版本；显式不可用、过去时段保护及 revision 并发校验继续通过。新增组件交互测试，真机检查触控流程。
- 成本：小；风险：撤销与跨设备 revision 的一致性。先处理当前日期的单次撤销，不做复杂历史系统。
- 补充（2026-11-27 再次审阅）：[main.tsx L384–396](https://github.com/rainy256/qidongapp/blob/42cff00706686c13b338ca225bd8ce3d34e9470f/product/main.tsx#L384-L396) 的日程标识随七天窗口首日变化，且 [L652–704](https://github.com/rainy256/qidongapp/blob/42cff00706686c13b338ca225bd8ce3d34e9470f/product/main.tsx#L652-L704) 仅在日程页挂载编辑器；底部导航直接切换页面。[ScheduleEditor.tsx L120–155](https://github.com/rainy256/qidongapp/blob/42cff00706686c13b338ca225bd8ce3d34e9470f/product/components/ScheduleEditor.tsx#L120-L155) 的本地草稿会随组件卸载或窗口标识变化而丢弃。建议将未保存草稿及其基础 revision 提升至会话级内存，或在主动切页前提供保存/保留/放弃选择；跨北京时间 06:00 时仅将仍在新窗口内的绝对时段映射回草稿，提示已过期内容及版本冲突，不静默覆盖其他设备修改。验收增加：编辑两天后切到消息再返回、通知跳页、05:59 到 06:00 自动刷新、跨设备 revision 变更、退出登录切换成员；未确认的草稿不能串账号或被当成已保存数据。优先采用内存方案，不默认持久化私密日程。未真机复现；不代表服务器数据丢失。

### OPT-008 · 减少首页无意义的时钟刷新

**本轮处置（2026-11-27）**　首页使用单调时钟按同步分钟、半小时、车票到期、ETA、可喊截止和在线状态边界更新，进入后台后停止 UI 计时。固定空闲快照下用 React Profiler 和可控时钟比较 60 秒，原版计时更新 120 次，新版 1 次（均不含首次挂载和网络轮询）。这是渲染次数，不是设备耗电数据。

- 依据（2026-11-27 静态审阅）：[HomeView.tsx](../product/components/HomeView.tsx) 挂载时每 500ms 更新 tick，使首页函数重新执行，重新计算邀请状态、成员可喊状态、备选预约并生成车票列表；visibilitychange 只更新时间，没有显式停止该定时器。定时器名义上每分钟触发 120 次，不等于已测得 120 次实际提交渲染，也不能据此断定耗电或卡顿。
- 建议：先在同一设备的测试构建中利用 React DevTools/Profiler 记录渲染次数和 actualDuration；若确有冗余，将时钟状态缩小到受影响组件，或根据文案分钟边界及最近的车票过期、可喊截止、ETA、在线状态 90 秒边界调度下一次更新。利用已有可见性及 Capacitor App 生命周期，后台暂停 UI 时钟，回到前台立即重算。保留服务器快照与单调时钟的时间推算，不改变网络轮询策略，不默认引入复杂缓存。
- 验收：同快照、同设备对比一分钟首页空闲场景的提交次数与渲染耗时；以无变化时至少减少一半提交次数作为待测目标。测试过期、可喊、ETA、重连和前后台切换的临界时刻，前台状态仍及时准确，后台不主动维持 UI 定时器，不增发请求。
- 成本：小至中；风险：降低刷新频率导致到期状态滞后；用边界测试及实际测量决定方案。当前无性能实测结果。
- 外部参考（2026-11-27 查阅）：[React Profiler](https://react.dev/reference/react/Profiler)、[MDN Page Visibility API](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API)。用于性能测量及页面可见性管理，非特定华为 WebView 的实测结论。

### OPT-009 · 预约表单不应静默更换已选择的开始时间

**本轮处置（2026-11-27）**　显式选择的开始时间失效时保留原值，提示重新选择并禁用提交。用户可以一键选择能容纳原时长且不与现有预约冲突的下一时段。新建及改期共用此逻辑，半小时边界和服务器快照均可推进校验。

- 类别：时间与日程；优先级：P1；状态：建议实施（静态审阅确认分支行为，未真机复现）。
- 依据：[features.tsx L349–392](https://github.com/rainy256/qidongapp/blob/42cff00706686c13b338ca225bd8ce3d34e9470f/product/features.tsx#L349-L392) 中 ReservationPanel 的 effectiveFrom 在已选 from 不再处于未来七天有效范围时回落到下一可用时间；valid 和 submit 均使用回落后的值。后台刷新 now 跨半小时边界时，用户已明确选择的时间可能在未操作表单的情况下变化。改期流程也共用此逻辑。现有 [logic.test.mjs](../product/tests/logic.test.mjs)、[worker.integration.test.mjs](../product/tests/worker.integration.test.mjs) 检查时段边界及预约服务端逻辑，但此次查看未见针对这一表单交互的回归测试。
- 建议：区分「尚未选择，自动初始化」和「用户已明确选择，但时间已失效」。前者允许随当前时间推荐；后者保留原选择并提示“所选时间已过，请重新选择”，禁用提交，提供一键选下一可用时段；只有用户主动确认才更新 from。不要改变原有预约时长、游戏、冲突检测、revision 和服务端校验，不新增 API。
- 验收：例如 20:29 选择 20:30 开始，轮询进入 20:30 后，不得未经重新选择直接提交 21:00。分别覆盖新建/改期、北京时间 06:00 窗口滚动、末日越界、预约冲突、正常刷新不影响有效选择，以及自动初始化无障碍提示。使用可控时钟和组件交互测试，真机验证。无请求成功前不显示已预约。
- 成本：小；风险：旧选择过期时增加一次操作，但可避免错误时间通知全队。当前未发现实际误预约记录，也未执行线上写入测试。

### OPT-010 · 未修改时间的改期不应重置确认

**本轮处置（2026-11-29）**　同时间改期前后端均不改变预约；Worker 不改版本、不追加消息，也不取消原提醒。

- 依据：[改期提交](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/features.tsx#L540-L559)允许原起止时间直接提交；[Worker 改期分支](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/worker/reservations.mjs#L24-L29)仍重置参加确认、递增版本，[数据库触发器](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/worker/migrations/0003_notifications_reservations.sql#L49-L53)随版本变更写消息并更新提醒。用实际迁移和 SQL 在内存 SQLite 验证：一次原样改期使确认从 3 人变为 1 人，原有待发提醒从 3 条变为 0 条，新增 3 条更新消息。未访问线上数据。
- 建议与验收：界面未修改时间时禁用改期提交；服务端对同一版本、同一起止时间的有效预约返回现有记录，不修改版本、确认状态和提醒，也不新增消息。真正改期仍正常要求重新确认，过期或旧版本请求仍按原规则处理。

### OPT-011 · 改期遇到版本冲突时保留所选时间

**本轮处置（2026-11-29）**　冲突时保留选定时段，明确采纳最新预约后才可提交；已取消、已开始或无法确认状态时禁止提交。

- 依据：[打开改期表单](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/features.tsx#L771-L779)保存当时的预约记录，[提交表单](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/features.tsx#L548-L569)继续使用其中的旧版本号。队友确认导致版本变化后，[收到 409 后刷新](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/main.tsx#L670-L676)只更新列表，同一表单再次提交仍可能冲突。源码审阅，未做界面或真机复现。
- 建议与验收：模拟队友在改期编辑期间确认。收到冲突后保留用户选择的时间，显示预约最新状态，由用户明确确认后才按新版本提交；不得自动重写。若预约已取消或已开始，阻止重新提交。

### OPT-012 · 保存冲突后只用新读取重载日程

**本轮处置（2026-11-29）**　冲突重载核对服务器返回的本成员版本；未取得较新版本保留草稿，加载完成前不允许把旧草稿作为新版本提交。

- 依据：[日程 409 分支](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/main.tsx#L654-L675)没有作废旧读取；[「拉取最新」绑定](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/main.tsx#L1089-L1104)可复用在途轮询，[编辑器](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/components/ScheduleEditor.tsx#L478-L494)收到成功就清草稿。轮询若在另一台设备保存前已经取得旧版本，点「拉取最新」仍可能重载旧日程。
- 建议与验收：普通刷新仍可复用在途读取；显式冲突重载必须使用冲突之后开始的新读取。模拟旧版本轮询在途、另一台设备已保存新版本、本机返回 409，旧响应不能结束重载或清空草稿；读取到新版本才重置，新读取失败时保留草稿。
- 验证范围：在独立 Node 进程运行[既有 4 条读取门控测试](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/tests/refresh-gate.test.mjs)及 1 条临时内存竞态测试，5/5 通过。竞态验证默认调用只读到旧结果，要求后续读取才取得新版本；未验证整套界面、生产或真机。

### OPT-013 · 保存中及切页时保护每周模板草稿

**本轮处置（2026-11-29）**　同一账号的周模板草稿在切页和通知跳转时保留；保存期间禁止修改，确认后按服务器返回的模板显示，账号之间隔离。

- 依据：[每周模板保存回执](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/features.tsx#L851-L879)会清除修改标记并同步为服务器模板，但等待回执时[添加、删除和时间选择](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/features.tsx#L927-L986)仍能编辑，旧提交成功可覆盖后续修改。[页面挂载条件](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/main.tsx#L1089-L1115)也使模板草稿在离开日程页后随组件卸载消失。此条针对每周模板，不是 OPT-007 的七天编辑器。静态审阅；影响未提交草稿，未验证线上或真机。
- 建议与验收：保存中禁用模板修改，或保留提交后的新改动；切页时保留当前成员的草稿和基础版本，或明确确认放弃。模拟保存 A 等待回执时尝试编辑 B，A 回执不得静默覆盖 B。主动切页或通过通知离开再返回时草稿不得无提示消失，切换账号不得显示前一成员草稿。

### OPT-014 · 预约写入回执丢失时支持安全重试

**本轮处置（2026-11-29）**　确认、改期和取消使用可重试编号；Worker 与预约更新同一事务记录原回执。迁移 `0010_reservation_receipts.sql` 先于 Worker 部署。

- 依据：[Worker 预约分支](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/worker/reservations.mjs#L7-L29)仅新建预约支持操作去重。使用 Worker 逻辑和内存 SQLite 验证：确认、改期和取消首次返回 200，模拟回执丢失后原样重试均返回 409。未执行线上写入。
- 建议与验收：为三类操作添加可选操作标识，首次写入仅执行一次，收到相同请求的重试返回原回执，不重复变更、写消息或安排推送；不同操作使用过时版本仍返回冲突。保持旧 APK 不传操作标识时的接口兼容。

### OPT-015 · 推送发送前复核催促和预约提醒

**本轮处置（2026-11-29）**　催促和预约提醒发送前重新核对有效性；用存量任务 ID 的预约版本来判断，已交给提供方的请求无法撤回。

- 依据：[催促入队检查](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/worker/index.mjs#L95-L102)只检查入队时的回复；[推送发送前复核](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/worker/push.mjs#L17-L40)目前只针对到场提醒，[预约变更触发器](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/worker/migrations/0003_notifications_reservations.sql#L49-L53)只作废尚未领取的待发预约提醒。模拟推送服务记录到收件人已回复「马上来」后的旧催促，以及任务已领取而预约随后取消的旧提醒。未发送真实通知。
- 建议与验收：发送前重新检查催促目标仍可催、预约仍有效且版本匹配。已「马上来」或「今天不玩」的成员不再被催；取消或改期后不发送旧版本提醒；有效任务照常发送。已交给推送服务的请求无法撤回。

### OPT-016 · 正式发布必须使用已验收的同一 APK

**本轮处置（2026-11-29）**　正式流程发布明确验收的同一 APK，重新核对版本、校验值、包名和证书，发布前核对远端标签；CI 使用锁文件和 `npm ci`。

- 依据：[v0.1.11 候选构建](https://github.com/rainy256/qidongapp/actions/runs/46235986477)与[正式发布](https://github.com/rainy256/qidongapp/actions/runs/46236473633)的 APK SHA-256 一致，也与[公开发布文件](https://github.com/rainy256/qidongapp/releases/tag/v0.1.11)吻合（`8f88568bbd209f23aa80f7621944bf8ed07b895ea2e136c9c164fd7b29f08159`）。[正式工作流](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/.github/workflows/android-release.yml#L58-L86)目前独立重建，未强制与候选文件比对。[候选工作流](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/.github/workflows/android-candidate.yml#L57-L85)验证从 v0.1.10 升级的包名、签名和版本兼容，未做真机覆盖安装。
- 建议与验收：优先发布已验收的候选 APK 原件；如重新构建，发布前必须与该候选核对 SHA-256、签名证书、包名和版本，不一致即阻断。提交 npm 锁文件并使用 `npm ci` 固定依赖，不据此保证构建逐字节可复现。继续使用 OPT-006 的真机验收记录。

### OPT-017 · 安全会话长期无法读取时提供本机恢复

**本轮处置（2026-11-29）**　安全会话持续读取失败后可明确确认本机恢复；临时或不明密钥错误保留现状，不改变服务端会话或业务数据。

- 依据：[SecureSession 解密逻辑](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/android/SecureSessionPlugin.java#L23-L34)在读取或解密异常时返回失败；[启动失败界面](https://github.com/rainy256/qidongapp/blob/3eab5723eeca5622afcd1014234f9006ac0ab37a/product/main.tsx#L847-L871)只允许「重新连接」重复读取。若既有密文持续无法解密，用户无法进入登录页。源码审阅，未在真机确认触发条件或频率。
- 建议与验收：保留短暂故障的重试；持续失败时提供经用户确认的「清除本机登录并重新登录」，仅清理本机会话并在必要时重建 App 的会话密钥，不明文保存凭据，不更改后端账户或其他设备会话。分别测试短暂失败后读回和持久失败后重新登录，未确认不得清除。

### OPT-018 · 隔离新建预约与改期草稿

- 类别：预约交互；优先级：P1；状态：建议实施（本地 React/jsdom 复现，未真机）。
- 依据：[表单状态及提交](https://github.com/rainy256/qidongapp/blob/029699032c66a54e2b0127cf479c86f41ab9bb3e/product/features.tsx#L487-L583)、[取消编辑](https://github.com/rainy256/qidongapp/blob/029699032c66a54e2b0127cf479c86f41ab9bb3e/product/features.tsx#L616-L626)、[改期入口](https://github.com/rainy256/qidongapp/blob/029699032c66a54e2b0127cf479c86f41ab9bb3e/product/features.tsx#L809-L824)。新建和改期共用起始时间与时长；进入改期覆盖这两项，退出却只清理改期模式。用正式版 v0.1.12 对应源码在本地渲染真实组件：先填新建草稿的游戏、时段 A，再打开已有预约改成空闲时段 C，点「取消编辑」。切回新建后保留的是原游戏和时段 C；点击「发起预约」，模拟写入收到 C。取消编辑本身没有发送预约请求，未触及线上数据。
- 建议与验收：新建与改期分开保存表单状态；取消改期、改期提交成功或切换另一条改期目标时，不串用选中的时间与时长。增加组件回归：新建 A → 改期 B 至 C → 取消或保存 → 新建仍是 A；检查下一次提交的请求时段及 OPT-009、OPT-011 原有保护不变。

### OPT-019 · 防止预约历史挤掉有效预约

- 类别：预约可见性；优先级：P2；状态：建议实施（隔离 Worker/SQLite 复现，未测生产规模）。
- 依据：[状态读取](https://github.com/rainy256/qidongapp/blob/029699032c66a54e2b0127cf479c86f41ab9bb3e/product/worker/index.mjs#L51-L61)让近期历史和有效预约共用按开始时间排序的 50 条上限；[创建预约](https://github.com/rainy256/qidongapp/blob/029699032c66a54e2b0127cf479c86f41ab9bb3e/product/worker/reservations.mjs#L35-L45)仍会检查未展示的有效预约。在施加全部迁移的内存 SQLite 中，直接调用 Worker 请求处理函数，先建一个较晚的待确认预约，再反复创建并取消较早的预约。有 49 条取消记录时，待确认预约仍在名单；第 50 条取消记录出现后，只返回 50 条已取消预约，尝试新建较晚的同一时段仍收到 409（预约冲突）。未访问生产环境或发送真实推送。
- 建议与验收：在现有七天窗口内单独保障有效预约可见，已取消和已结束记录独立限额；仅把历史排序放到最后，仍不能解决有效预约本身超过 50 条的问题。同步检查[客户端写入确认后的 50 条裁剪](https://github.com/rainy256/qidongapp/blob/029699032c66a54e2b0127cf479c86f41ab9bb3e/product/confirmed-write.ts#L21-L23)，避免重复显示，保留旧 APK 所用的字段及响应形状。增加回归：49/50 条历史、有效预约超过 50 条、收到成功写入回执后不再截掉有效预约、从消息定位预约，并确认列表与创建冲突判断一致。

### OPT-020 · 防止旧账号操作回执覆盖新登录

- 类别：账号可靠性；优先级：P1；状态：建议实施（本地 React/jsdom 两组复现，未真机）。
- 依据：[账号面板等回执再更改会话](https://github.com/rainy256/qidongapp/blob/fd05430f0de41ce90b6fd130998ade24328a30e0/product/account.tsx#L111-L166)、[同步发现旧会话失效](https://github.com/rainy256/qidongapp/blob/fd05430f0de41ce90b6fd130998ade24328a30e0/product/main.tsx#L319-L345)、[会话回调直接写入或清除本机登录](https://github.com/rainy256/qidongapp/blob/fd05430f0de41ce90b6fd130998ade24328a30e0/product/main.tsx#L1192-L1221)。在正式版对应源码的真实组件中模拟：旧账号操作已经生效但成功回执延迟；刷新先收到旧会话的 401 并回到登录页；新登录成功且读取到状态后，才放行旧回执。退出登录的旧回执会再次清除本机、把新登录踢回登录页；修改口令的旧回执会写回前一成员的会话，盖掉刚切换的成员。只用模拟接口与模拟原生存储，未读取真实账号或会话，也未测出现频率。
- 建议与验收：让回执带着发起时的会话代次和身份，实际写入或清除本机安全存储前再核对。串行处理本机会话持久化，确保在途的旧操作不会越过新登录；仍允许同一会话内正常完成退出与口令更新。回归覆盖延迟退出/改口令、刷新 401、同成员重新登录及切换成员，确认新会话不会被删除或覆盖。不改变服务端凭据及注销规则。

### OPT-021 · 消息跳转车票时同时定位键盘焦点

- 类别：车票导航；优先级：P2；状态：建议实施（正式 APK 网页资源离线 DOM 复现，未做真机读屏测试）。
- 依据：[消息跳转及车票定位](https://github.com/rainy256/qidongapp/blob/fd05430f0de41ce90b6fd130998ade24328a30e0/product/main.tsx#L1109-L1125)、[滚动到车票](https://github.com/rainy256/qidongapp/blob/fd05430f0de41ce90b6fd130998ade24328a30e0/product/main.tsx#L537-L560)、[车票卡片](https://github.com/rainy256/qidongapp/blob/fd05430f0de41ce90b6fd130998ade24328a30e0/product/components/HomeView.tsx#L255-L283)。核对 v0.1.12 签名 APK 的网页资源并在 jsdom 运行，接口全部模拟。从有键盘焦点的消息点开当前或历史车票时，目标已经渲染，代码会对它调用滚动定位，历史区也会展开，但焦点最终回到页面 body，未交给车票。相同测试中的预约消息正确聚焦预约卡片。这里是焦点问题，不是目标车票未找到。
- 建议与验收：为车票标题或有标题关联的卡片提供程序化聚焦；找到目标并展开历史区后，只聚焦一次，再按现有方式滚动，不改变正常 Tab 次序，也不在每轮刷新时抢焦点。分别覆盖当前车票、历史车票、既有预约跳转和目标未找到的情况；键盘及 TalkBack 实机表现另测。

### OPT-022 · 恢复周模板前预览该日改动

- 类别：日程交互；优先级：P2；状态：建议实施（正式 APK 网页资源的离线 DOM 验证，未真机）。
- 依据：[日期恢复按钮](https://github.com/rainy256/qidongapp/blob/998bb8434e1d4559ecc9754944c654cf753d7dd2/product/features.tsx#L1079-L1103)一次点击就提交带日程版本的恢复请求；[Worker 恢复分支](https://github.com/rainy256/qidongapp/blob/998bb8434e1d4559ecc9754944c654cf753d7dd2/product/worker/index.mjs#L125-L146)移除指定日期的临时覆盖与该日已保存的自定义时段。用 v0.1.12 签名 APK 的网页资源在 jsdom 复现：模拟某天已保存 21:00～23:00、周模板为空；点击该日「恢复模板」后，直接发出模拟 `/api/schedule/reset-day` 请求，提交时没有确认弹窗。处理模拟成功回执后，临时覆盖与该段空闲从界面消失。另用内存 SQLite 跑真实恢复分支，空模板变为无时段，有 20:00～22:00 的模板时变为该时段，均只更新这一天。这里是已保存日程的操作，未访问生产，也不代表发生过真实误触。
- 建议与验收：确认前显示哪一天、当前时段及恢复后将变成什么（无模板时明确恢复后没有空闲时段）；取消不发请求，确认只提交预览时核对的日期及版本。覆盖空模板、不同模板、取消、版本并发冲突和其他日期不变。与 OPT-007 的编辑中草稿保护、OPT-013 的周模板草稿保护分开。

### OPT-023 · 检查更新失败时保留官方发布入口

- 类别：更新可用性；优先级：P2；状态：建议实施（本地 Worker、React 组件及内存 SQLite 复现，未测线上）。
- 依据：[检查更新界面](https://github.com/rainy256/qidongapp/blob/998bb8434e1d4559ecc9754944c654cf753d7dd2/product/features.tsx#L1114-L1174)重查时清空上次得到的下载链接，失败时没有官方发布页入口；[Worker 查版本](https://github.com/rainy256/qidongapp/blob/998bb8434e1d4559ecc9754944c654cf753d7dd2/product/worker/version.mjs#L5-L23)每次查询上游发布信息。在隔离环境用真实处理函数和组件模拟：第一次返回符合要求的更高版本，出现 APK 链接；第二次上游返回 403，版本接口返回 503 并保留上游状态，诊断反馈成功写入测试库，但页面没有任何下载或官方发布入口。403 为测试输入，不推断生产原因或持续性。
- 建议与验收：查询失败时显示「暂时无法确认最新版本」，保留可点的 [GitHub 官方发布页](https://github.com/rainy256/qidongapp/releases/latest)供手动查看。若展示上次结果，须明确是旧结果，不显示成「已是最新」；不猜下载地址、不自动下载、不绕过正式候选验收。覆盖上游 403/429、超时、失败后恢复，并验证诊断仍能排队或送达。

### OPT-024 · 说明「未来七天都没空」保存后不会还原旧时段

- 类别：日程交互；优先级：P1；状态：建议实施（正式 APK 网页资源和隔离 Worker 复现，未真机）。
- 依据：[七天日程编辑](https://github.com/rainy256/qidongapp/blob/94fe379ba60f2b81cd60b05d76d26c71bab18ba2/product/components/ScheduleEditor.tsx#L663-L675)在「待确认」和「已标记」下都显示「之前选过的时间已保留，点右侧随时恢复」。但是[既定保存规则](https://github.com/rainy256/qidongapp/blob/94fe379ba60f2b81cd60b05d76d26c71bab18ba2/docs/PRODUCT.md#L25-L27)只在未保存时保留旧草稿，确认保存会覆盖未来七天的个人安排。用 v0.1.12 的网页资源对接隔离 Worker/SQLite：未保存时切回填时间，原 21:00～23:00 临时时段恢复且没有请求；确认后仅提交一次，写入七天临时覆盖，未来空闲被清除，周模板保持不变；重新打开编辑仍显示「随时恢复」，但切回填时间打开的是空草稿。未访问生产或核实真实误操作。
- 建议与验收：区分「只切换了未保存的草稿」和「已覆盖未来七天」。确认前说清覆盖效果；确认后不再承诺找回上次手填时间，切换到填写时按当前已保存状态打开。分别验证未确认切回、确认保存后重新打开以及周模板和其他成员不受影响。此项只改界面和提示，不改日程存储或现有保存规则；与单日恢复模板 OPT-022 不同。

### OPT-025 · 不让冷却中的任务挤掉可发送的提醒

- 类别：推送可靠性；优先级：P2；状态：建议实施（隔离 Worker/SQLite、模拟时钟与通知服务复现）。
- 依据：[推送候选选择与领取](https://github.com/rainy256/qidongapp/blob/94fe379ba60f2b81cd60b05d76d26c71bab18ba2/product/worker/push.mjs#L43-L50)先取计划发送时间最早的 12 条已就绪任务，再逐个检查同一成员 15 秒冷却，较早但还不能领取的任务也占满候选名额。在隔离库用实际到场触发器模拟另一成员已到提醒时间、距离失效还有 40 秒：有 11 条较早但受冷却限制的任务时，排第 12 的提醒被模拟服务受理；变为 12 条时，排第 13 的同一提醒未尝试发送。若中途没有新的触发，60 秒后的下一轮将它标记为过期。只模拟积压与调度，没有核实线上频率，也没有发送真实推送。
- 建议与验收：冷却中的成员不要吃完本轮名额，按可领取成员筛选或在有上限的范围内继续找其他可发送任务；原子领取时仍核对冷却、到期和状态。覆盖 11/12 条对照、占满一轮的同成员积压和临近失效的其他成员提醒；保留单轮处理上限、免打扰、普通任务遇明确 429 的退避、到场提醒不重发，以及 OPT-015 的发送前复核。

### OPT-026 · 车票过期后保留改约入口

- 类别：车票交互；优先级：P2；状态：建议实施（正式 APK 网页资源离线 DOM 复现，未真机）。
- 依据：[等待警告及待确认操作区](https://github.com/rainy256/qidongapp/blob/f180a7d5aae1b75cebccb4256be888c0e338cd4a/product/components/HomeView.tsx#L247-L250)、[警告渲染](https://github.com/rainy256/qidongapp/blob/f180a7d5aae1b75cebccb4256be888c0e338cd4a/product/components/HomeView.tsx#L316-L366)、[历史车票改约入口](https://github.com/rainy256/qidongapp/blob/f180a7d5aae1b75cebccb4256be888c0e338cd4a/product/components/HomeView.tsx#L396-L401)。在开启改约功能的 v0.1.12 离线模拟中，车票还剩约两分钟，点等待五分钟并保留「这张车票会先到期」提示，不提交回复。下一次模拟状态更新到截止后，同一未集结车票仍出现在历史，但「换个时间约」消失；离开首页再返回，同一快照下按钮恢复。过期后警告控件不再显示，保留的警告状态却继续挡住历史入口。模拟过程中没有发送回复、真实通知，也未连接生产。
- 建议与验收：未过期待确认时才允许该临时警告影响改约入口；车票过期并移入历史时，仍按现有开关和集结状态展示正确入口，不要求切页刷新，也不自动提交回复或预约。覆盖打开警告后过期、未开警告直接过期、已集结和改约关闭四种情况。

### OPT-027 · 提高深色模式主按钮文字对比度

- 类别：界面可读性；优先级：P2；状态：建议实施（正式 APK 样式离线测算，未做真机显示验收）。
- 依据：[深色配色](https://github.com/rainy256/qidongapp/blob/e29f3fe35720239c1d8f5077042a5e2e894d9a3c/src/original/styles/tokens.css#L125-L145)、[通用主按钮样式](https://github.com/rainy256/qidongapp/blob/e29f3fe35720239c1d8f5077042a5e2e894d9a3c/product/product.css#L237-L270)和[日程主按钮样式](https://github.com/rainy256/qidongapp/blob/e29f3fe35720239c1d8f5077042a5e2e894d9a3c/src/original/components/NightEditor.module.css#L522-L541)。从 v0.1.12 正式签名 APK 内的 CSS 取值测算：[「立即启动」](https://github.com/rainy256/qidongapp/blob/e29f3fe35720239c1d8f5077042a5e2e894d9a3c/product/components/HomeView.tsx#L541-L548)和[「保存我的时间」](https://github.com/rainy256/qidongapp/blob/e29f3fe35720239c1d8f5077042a5e2e894d9a3c/product/components/ScheduleEditor.tsx#L889-L899)在深色模式下都用白色文字；默认底色 `#6574f2` 的对比度约 3.937:1，悬停底色 `#7684f7` 约 3.274:1，低于 [WCAG 2.2 SC 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) 普通文本 4.5:1 的基准。浅色对应配色分别约 5.489:1 和 6.704:1。本次仅核对指定按钮的样式和配色，不代表整套应用的无障碍验收。
- 建议与验收：调整深色主题的主按钮文字色或底色，保留紫色风格，不改按钮操作、浅色主题或系统高对比设置。回归上述两个可用按钮的默认、悬停、按下和键盘焦点状态，文字对比度均至少 4.5:1，焦点提示保持清楚；使用未四舍五入的比值判断。

### OPT-028 · 七天日程保存绑定原编辑日期范围

- 类别：日程完整性；优先级：P1；状态：建议实施（正式 APK 网页资源和隔离 Worker 复现）。
- 依据：[日程编辑提交](https://github.com/rainy256/qidongapp/blob/d95e057e88de4ce68d5035ba8c9a09aa210082fd/product/components/ScheduleEditor.tsx#L450-L470)和[客户端请求](https://github.com/rainy256/qidongapp/blob/d95e057e88de4ce68d5035ba8c9a09aa210082fd/product/main.tsx#L817-L825)发送时段、日程版本和没空标记，不带用户看到的七天范围；[Worker 保存](https://github.com/rainy256/qidongapp/blob/d95e057e88de4ce68d5035ba8c9a09aa210082fd/product/worker/index.mjs#L123-L147)按[北京时间 06:00 划分的当前窗口](https://github.com/rainy256/qidongapp/blob/d95e057e88de4ce68d5035ba8c9a09aa210082fd/product/worker/logic.mjs#L5-L13)[计算覆盖](https://github.com/rainy256/qidongapp/blob/d95e057e88de4ce68d5035ba8c9a09aa210082fd/product/worker/weekly.mjs#L32-L36)。在 v0.1.12 和内存数据库模拟：旧窗口首日周六已单独设为空，用户只把仍在范围内的周日设为 21:00～22:00；服务端分别于 05:59:59 和 06:00:01 收到相同的时段编辑，均返回 200，日程版本由 7 变为 8。只有后一种会把提交前尚未显示的新周六写成空的单日覆盖，令该日原本由周模板生成的 21:00～23:00 消失；周模板本身未改。不同于 OPT-007 的界面收到新窗口后的草稿保护，本条是服务端解释已经发出的请求时改变了范围。未连接生产或使用真机。
- 建议与验收：新版请求携带编辑时的七天首日。未写入的过期范围单独返回清楚的日期范围冲突，不把版本相同误判为能保存。重新读取新窗口后保留仍适用的草稿与基础版本，新增日期取服务端当前日程，让用户复核再提交；仅日期范围变化时允许同一版本重载，不走必须提升版本的跨设备冲突路径。保留旧 APK 接口及已成功操作的原编号安全重试。回归跨 06:00 到达、首日有和没有时段、新进日期继承模板、全部没空、正常保存与已成功写入后的重试；拒绝情形不得写入或吞掉仍有效的草稿。

### OPT-029 · 账号设置读取失败后可原地重试

- 类别：账号可用性；优先级：P2；状态：建议实施（正式 APK 网页资源离线 DOM 复现，未真机）。
- 依据：[首次读取账号设置](https://github.com/rainy256/qidongapp/blob/d95e057e88de4ce68d5035ba8c9a09aa210082fd/product/account.tsx#L60-L85)失败时只记录提示，[未加载状态](https://github.com/rainy256/qidongapp/blob/d95e057e88de4ce68d5035ba8c9a09aa210082fd/product/account.tsx#L186-L193)仍显示正在读取，账号区的[刷新按钮](https://github.com/rainy256/qidongapp/blob/d95e057e88de4ce68d5035ba8c9a09aa210082fd/product/account.tsx#L313-L329)要等有数据才显示；[顶部刷新](https://github.com/rainy256/qidongapp/blob/d95e057e88de4ce68d5035ba8c9a09aa210082fd/product/main.tsx#L362-L366)不会重读账号。用 v0.1.12 网页资源模拟首次账号请求返回 503：「账号与设备」同时显示「正在读取账号设置…」和「无法读取账号设置，请刷新重试。」恢复模拟接口后，点顶部「刷新数据」成功重读小队，但账号请求次数不变；切到首页再回「我的」才重新读取并显示口令设置。未访问真实账号，也未执行口令或设备操作。
- 建议与验收：把读取中、失败与成功分开，失败时在账号区提供「重试」。同一会话内用当前凭据重新读取账号，成功清除错误，重复点击不并发，切换会话后丢弃旧读取结果。验收首次 503 后原地重试成功、重试仍失败时可再次操作、正常读取和设备刷新不退化。不更改认证、口令或会话撤销规则。

### OPT-030 · 弱网重试不重复延长可喊时限

- 类别：可喊状态；优先级：P1；状态：建议实施（正式 APK 网页资源和隔离 Worker 复现）。
- 依据：[首页提交与重试](https://github.com/rainy256/qidongapp/blob/aa204327c7b3ff6f2bf2a70d8363bba1f53d612a/product/components/HomeView.tsx#L178-L184)只记失败时选择的动作，[「重试」](https://github.com/rainy256/qidongapp/blob/aa204327c7b3ff6f2bf2a70d8363bba1f53d612a/product/components/HomeView.tsx#L474-L496)会用当前读取到的版本提交；[客户端生成操作编号](https://github.com/rainy256/qidongapp/blob/aa204327c7b3ff6f2bf2a70d8363bba1f53d612a/product/main.tsx#L624-L647)会因该版本变化而换号，[Worker](https://github.com/rainy256/qidongapp/blob/aa204327c7b3ff6f2bf2a70d8363bba1f53d612a/product/worker/availability.mjs#L3-L26)将新操作叠加到已有可喊截止时间上。用 v0.1.12 网页资源、原样网关与 Worker 模拟：20:00 点「接下来 1 小时」，Worker 已保存至 21:00，但模拟上游回执中断，网关返回 503。如果不先读取，点同一个「重试」沿用原编号与版本 0，仍为 21:00；如果先刷新到显示 21:00（手动刷新和自动轮询分别复现），重试提示仍在，点它会用版本 1 和新编号，把截止延长到 22:00、版本升到 2。两次提交均由用户操作触发，不是网关自动重放。未使用真实数据、网络或设备。
- 建议与验收：在当前会话中保留原动作、原版本和操作编号，重试不可因状态刷新或其他操作换号；不能仅凭截止时间相同认定原请求已成功。重试已生效的提交不得再延长；没有写入的超时能安全补交；其他设备已改状态时应提示冲突并让用户查看，不自动改成新操作。用户明确点「延长」时仍可单独发起新操作。覆盖回执丢失、刷新前后、其他设备更新与会话切换，不把不确定提交当作已生效。

### OPT-031 · 预约发起成功后给出明确回执

- 类别：预约反馈；优先级：P2；状态：建议实施（正式 APK 网页资源和隔离 Worker 复现）。
- 依据：[预约表单提交](https://github.com/rainy256/qidongapp/blob/aa204327c7b3ff6f2bf2a70d8363bba1f53d612a/product/features.tsx#L553-L583)成功后只清理冲突提示标志，[收到的预约进入本地列表](https://github.com/rainy256/qidongapp/blob/aa204327c7b3ff6f2bf2a70d8363bba1f53d612a/product/confirmed-write.ts#L16-L23)后，表单仍用原时段做[重叠检查并显示告警](https://github.com/rainy256/qidongapp/blob/aa204327c7b3ff6f2bf2a70d8363bba1f53d612a/product/features.tsx#L715-L748)。用 v0.1.12 网页资源与内存数据库模拟创建 21:00～22:30，[Worker](https://github.com/rainy256/qidongapp/blob/aa204327c7b3ff6f2bf2a70d8363bba1f53d612a/product/worker/reservations.mjs#L35-L44)返回 201、只创建一条预约，下方卡片正确显示「待确认」。但表单没有明确的成功回执，立即以「这个时间已有预约」告警并禁用提交；此处的「查看该预约」定位的就是刚创建的卡片。不是重复写入或服务端拒绝。本次未访问生产或发送真实提醒。
- 建议与验收：仅在收到成功回执时提示「已发起预约，待队友确认」，提供由用户主动点击的「查看预约」定位到回执对应的卡片。可保留该时段不可重复提交的约束，但不要把刚完成的提交只表现为冲突。回归正常成功（一次请求、一条记录、状态正确）、真实时段冲突、回执不明确或失败；不覆盖等待回执期间开始的新编辑，不误报成功，不强制滚动或自动再次提交。

### OPT-032 · Android 返回时保护未提交的预约草稿

- 类别：预约草稿；优先级：P2；状态：建议实施（正式 APK 网页资源和模拟返回事件验证，未真机）。
- 依据：[Android 返回事件](https://github.com/rainy256/qidongapp/blob/c5fff77b3ecf19fe1b557a776e0602dfd9efe217/product/main.tsx#L443-L459)默认从日程返回首页，切走会卸载[预约表单](https://github.com/rainy256/qidongapp/blob/c5fff77b3ecf19fe1b557a776e0602dfd9efe217/product/main.tsx#L1089-L1106)，其[草稿字段](https://github.com/rainy256/qidongapp/blob/c5fff77b3ecf19fe1b557a776e0602dfd9efe217/product/features.tsx#L487-L503)只存在组件内。在 v0.1.12 网页资源中模拟 Capacitor 返回事件：填好自定义游戏名、次日 21:00 和 2.5 小时但未提交，返回首页无确认；再进日程，游戏、日期、时间和时长均回到默认，原草稿不见。相同事件在[单日日程编辑器有未保存修改时](https://github.com/rainy256/qidongapp/blob/c5fff77b3ecf19fe1b557a776e0602dfd9efe217/product/components/ScheduleEditor.tsx#L415-L442)会提示是否放弃。测试没有发送任何预约请求，不涉及服务端已保存的数据。不同于 OPT-018 的新建与改期串用同一草稿。
- 建议与验收：按成员隔离并在同一登录会话内保留未提交的预约草稿，或返回前让用户明确确认放弃。验证返回首页再进入时保留原输入或有明确放弃选择，换账号不带入前一成员草稿，已过时间和重叠检查照常生效，不改变无草稿时的正常返回、不自动提交。无需持久保存。

### OPT-033 · 不让较早的冷启动通知覆盖后来点击

- 类别：通知导航；优先级：P2；状态：建议实施（正式 APK 网页资源和模拟原生桥复现，未做真机通知验证）。
- 依据：[客户端同时接收事件与冷启动地址](https://github.com/rainy256/qidongapp/blob/c5fff77b3ecf19fe1b557a776e0602dfd9efe217/product/main.tsx#L442-L467)，[两者都会改变当前目标](https://github.com/rainy256/qidongapp/blob/c5fff77b3ecf19fe1b557a776e0602dfd9efe217/product/main.tsx#L368-L407)。锁定的 Capacitor 7.0.1 [桥接初始化](https://github.com/ionic-team/capacitor/blob/7.0.1/android/capacitor/src/main/java/com/getcapacitor/Bridge.java#L225-L231)会保存首次地址，[Activity 启动](https://github.com/ionic-team/capacitor/blob/7.0.1/android/capacitor/src/main/java/com/getcapacitor/BridgeActivity.java#L45-L52)也会派发初始 Intent；[原生插件](https://github.com/ionic-team/capacitor/blob/7.0.1/android/capacitor/src/main/java/com/getcapacitor/Plugin.java#L661-L675)可缓存未有监听器时的事件，[注册后依次补发](https://github.com/ionic-team/capacitor/blob/7.0.1/android/capacitor/src/main/java/com/getcapacitor/Plugin.java#L707-L735)，[App 插件 7.0.0](https://github.com/ionic-team/capacitor-plugins/blob/%40capacitor/app%407.0.0/app/android/src/main/java/com/capacitorjs/plugins/app/AppPlugin.java#L90-L132)的冷启动查询仍返回首次地址。在 v0.1.12 模拟原生桥：先进入日程地址 A，再点消息地址 B，先后送达 A、B 事件；冷启动查询随后返回 A，最后停在日程而非消息。模拟中即使消息页已经渲染，晚到的 A 也会把它跳回日程。只有 A、或 A 查询先于 B 事件的对照均能打开正确目标。未使用真机或发送通知，不推断发生频率。
- 建议与验收：只在没有已接收的有效更新目标时用冷启动查询兜底；更晚的有效通知或用户主动切页不能被旧查询结果改写。只去重本次启动的重复传递，不阻止之后主动点击同一地址。覆盖单个冷启动链接、两次连续点击、等待本机会话时收到新链接、已显示新页面后迟到的冷启动结果及无效链接；保持旧通知地址、正常登录和页面跳转兼容。

### OPT-034 · 防止未改动的免打扰选项覆盖另一设备的新设置

- 类别：免打扰设置；优先级：P2；状态：建议实施（正式 APK 网页资源和隔离 Worker 复现）。
- 依据：[初次读取](https://github.com/rainy256/qidongapp/blob/03e7b42e096ab508c9f7924749b288f1c2a50f75/product/features.tsx#L73-L86)同时更新保存状态和两个时段选项，但[测试通知轮询](https://github.com/rainy256/qidongapp/blob/03e7b42e096ab508c9f7924749b288f1c2a50f75/product/features.tsx#L110-L125)只更新保存状态，[设置表单](https://github.com/rainy256/qidongapp/blob/03e7b42e096ab508c9f7924749b288f1c2a50f75/product/features.tsx#L343-L431)允许未编辑的旧选项重新提交，[Worker](https://github.com/rainy256/qidongapp/blob/03e7b42e096ab508c9f7924749b288f1c2a50f75/product/worker/index.mjs#L78-L81)会保存收到的时段。用 v0.1.12 网页资源及内存数据库，模拟同一成员的两个独立会话：设备 B 将 22:30～07:00 改为 23:30～08:30 并保存成功；设备 A 的测试状态轮询已读到新时段、徽标随之更新，但没有编辑过的两个选项仍显示旧值。此时手动点「保存免打扰」返回 200 并把服务端写回 22:30～07:00。不是轮询自动写入；测试只预置一条排队任务，未发送通知、读取生产数据或使用真机。
- 建议与验收：未编辑的选项随已读取的新设置更新，并禁用未作修改的保存；正在编辑时保留草稿，若读取到另一设备的新设置，展示差异并要求复核，不静默覆盖任何一方。覆盖两个会话、干净和有草稿两种状态、正常修改及关闭免打扰，保持北京时间与跨午夜时段含义。不要为保持一致而自动提交设置。

### OPT-035 · 更换推送绑定后区分旧测试和当前验证状态

- 类别：通知验证；优先级：P2；状态：建议实施（正式 APK 网页资源和隔离 Worker 复现）。
- 依据：[更换绑定](https://github.com/rainy256/qidongapp/blob/03e7b42e096ab508c9f7924749b288f1c2a50f75/product/worker/index.mjs#L68-L74)保存新凭证，[读取推送配置](https://github.com/rainy256/qidongapp/blob/03e7b42e096ab508c9f7924749b288f1c2a50f75/product/worker/index.mjs#L42-L49)仍按成员返回最近一次测试、没有区分绑定。[界面更新绑定回执](https://github.com/rainy256/qidongapp/blob/03e7b42e096ab508c9f7924749b288f1c2a50f75/product/features.tsx#L137-L143)和[测试状态](https://github.com/rainy256/qidongapp/blob/03e7b42e096ab508c9f7924749b288f1c2a50f75/product/features.tsx#L324-L339)也未区分。用 v0.1.12 和隔离 Worker 模拟：绑定测试凭证 A 后发起一次测试，让模拟服务受理，再点「我确认手机已收到」；更换为测试凭证 B，数据库已保存新绑定，B 没有发起测试。页面显示「绑定已保存」的同时仍显示旧测试「你已确认收到」，切出再进入、重新读取后仍是同一条旧测试。历史记录本身没有错，但界面没有说明它不代表当前绑定已验证。未使用真实凭证、真机或真实通知服务。
- 建议与验收：按实际发送所用的绑定区分当前测试与历史测试；更换后清楚标明当前绑定未测试，旧记录可保留并标注属于旧绑定。继续区分「提供方已受理」和「手机实际收到」，不自动发送、不给旧结果重新贴到新绑定、不回显或重置凭证。覆盖 A 已确认后更换为 B、B 未测试、B 后续单独测试与确认，以及旧测试迟到/重新进入设置；保留现有绑定和旧 APK 的响应兼容。

### OPT-036 · 批量标记部分失败后重试未完成项

- 类别：消息已读；优先级：P2；状态：建议实施（正式 APK 网页资源和隔离 Worker 复现）。
- 依据：[消息页批量标记](https://github.com/rainy256/qidongapp/blob/cf536425055650a4684441fe780c4e167e163990/product/components/MessagesView.tsx#L126-L153)使用本页未读 ID，[批量处理](https://github.com/rainy256/qidongapp/blob/cf536425055650a4684441fe780c4e167e163990/product/main.tsx#L717-L750)保存成功的一部分，但失败时使用全局提醒；[提醒内的「刷新」](https://github.com/rainy256/qidongapp/blob/cf536425055650a4684441fe780c4e167e163990/product/main.tsx#L969-L985)只[重读小队状态](https://github.com/rainy256/qidongapp/blob/cf536425055650a4684441fe780c4e167e163990/product/main.tsx#L362-L366)。用 v0.1.12 网页资源和隔离 Worker 测试：同时标记一条车票消息和一条预约动态，前者收到 200，后者人为模拟一次 503。点提醒内「刷新」只发生读取并消除提醒，未成功的预约动态仍未读。另一次相同情形中直接再点「本页全部已读」，只重试了未完成项，收到 200 后两条均已读，但原来那条失败提醒仍在。两条都一次成功的对照没有警告。未使用生产数据、真实通知或设备。
- 建议与验收：将批量标记结果与同步错误分开，部分失败时在消息页明确保留失败项及「重试未完成项」，已成功项不重复发。只在对应请求成功时清除此批次旧提示，保留其他同步或账号警告；不把未确认请求标成已读。回归全成功、部分失败、成功重试和再次失败，保持当前成员及本页范围。

### OPT-037 · 消息能打开被列表上限挤掉的有效车票

- 类别：车票可见性；优先级：P2；状态：建议实施（正式 APK 网页资源和隔离 Worker 复现）。
- 依据：[同一次状态读取](https://github.com/rainy256/qidongapp/blob/cf536425055650a4684441fe780c4e167e163990/product/worker/index.mjs#L51-L63)只回最新 20 张车票，却回最多 100 条车票消息；[消息点击](https://github.com/rainy256/qidongapp/blob/cf536425055650a4684441fe780c4e167e163990/product/main.tsx#L1109-L1125)在[当前列表定位目标](https://github.com/rainy256/qidongapp/blob/cf536425055650a4684441fe780c4e167e163990/product/main.tsx#L537-L560)。在隔离 Worker 经[正常创建路径](https://github.com/rainy256/qidongapp/blob/cf536425055650a4684441fe780c4e167e163990/product/worker/index.mjs#L104-L112)每隔 61 秒创建一张测试车票，再用 v0.1.12 网页资源打开最早那条消息。存在 20 张有效车票时能定位并看到回复按钮；变为 21 张时仍有 21 条消息，但只返回 20 张车票，点击最早消息会跳回首页并显示「这张车票已过期或不在当前列表中」。该车票在库中仍有效约 9 分钟，收件人仍待回复，界面却没有对应卡片或回复按钮。这是模拟数量上限，不代表实际三人小队有这样的流量；与 OPT-019 的预约列表独立。
- 建议与验收：从消息或通知打开指定车票时，不把首页列表缺席当成最终结果；可对目标做独立鉴权读取，再按实际有效性与原有权限展示。保留列表上限、历史规则、真正过期时的限制和旧 APK 响应形状，不开放额外访问或自动回复。回归 20/21 张、目标在/不在首页列表、有效可定位、过期/不存在与临时读取失败，避免因重复读取制造重复卡片。

### OPT-038 · 共同空闲预填时避开已占预约

- 类别：预约预填；优先级：P2；状态：建议实施（正式 APK 网页资源和隔离 Worker 复现）。
- 依据：[填入共同空闲](https://github.com/rainy256/qidongapp/blob/8d590b016ea75209e0516e39056eacbe3542f0c3/product/features.tsx#L598-L614)按候选起点和空闲长度（最多 4 小时）预填，不先扣除[已有预约](https://github.com/rainy256/qidongapp/blob/8d590b016ea75209e0516e39056eacbe3542f0c3/product/features.tsx#L534-L558)，只有提交区之后提示冲突。在 v0.1.12 网页资源和隔离 Worker 里，三人的共同空闲为 21:00～次日 00:00，已有一条可见、待确认的 22:00～23:00 预约。点「填入共同空闲」仍填 21:00 起 3 小时，提交按钮随即因重叠而禁用；手动改为 1 小时后，隔离 Worker 对 21:00～22:00 返回 201。没有已占预约时，原预填可用；启用改约功能的[首页改约入口](https://github.com/rainy256/qidongapp/blob/8d590b016ea75209e0516e39056eacbe3542f0c3/product/rebook.mjs#L4-L21)在相同数据中能避开占用，填到 21:00～22:00。测试只用内存数据，未发送真实通知或使用真机。
- 建议与验收：仅调整预约预填，从共同空闲内选未被有效预约占用的连续子段；没有可用子段时明确说明，并保留手选。三人共同空闲列表仍反映成员日程，而不是预约是否占用；提交时的本地和服务端冲突校验不变。覆盖中间有占用、整段占用、无占用、已取消预约和快照更新；不自动预约，不增加新入口。

### OPT-039 · 连续空闲跨过 06:00 时仍能推荐

- 类别：共同空闲；优先级：P2；状态：建议实施（正式 APK 网页资源和隔离 Worker 复现）。
- 依据：[迁移 0006](https://github.com/rainy256/qidongapp/blob/8d590b016ea75209e0516e39056eacbe3542f0c3/product/worker/migrations/0006_preserve_legacy_schedule.sql#L13-L27)保留跨逻辑日的旧绝对时段，[Worker](https://github.com/rainy256/qidongapp/blob/8d590b016ea75209e0516e39056eacbe3542f0c3/product/worker/weekly.mjs#L13-L25)也能返回连续区间；客户端[按北京时间 06:00 拆分日期与时段](https://github.com/rainy256/qidongapp/blob/8d590b016ea75209e0516e39056eacbe3542f0c3/product/main.tsx#L752-L785)，[推荐算法](https://github.com/rainy256/qidongapp/blob/8d590b016ea75209e0516e39056eacbe3542f0c3/src/original/domain/recommend.ts#L174-L199)却要求整小时落在同一个逻辑日内。在内存库回放旧日程迁移及 v0.1.12 网页资源：三名成员均有连续的 05:30～06:30，服务端完整返回，两个日期页各显示「3人空」，但「三人共同空闲」却提示没有连续 1 小时；手动约同一时段在隔离环境返回 201。05:00～06:00 不跨分界的对照正常。上海和洛杉矶进程时区下结果一致，未做真机测试。本条是现有推荐漏算，不是 OPT-028 的保存跨界，也未发现迁移丢失。
- 建议与验收：共同空闲推荐应按一致成员的实际连续时间计算，再标注跨日日期与时间；保留 06:00 的日程编辑分组、七天窗口和现有接口。测试跨 06:00、恰好在 06:00 结束、两半之间有缺口、成员集合不同、已过时段及窗口末尾，确保不拼接不连续或不同成员的候选，不改动成员日程或预约规则。

### OPT-040 · 取消后不补发已失效的预约确认推送

- 类别：预约通知；优先级：P2；状态：建议实施（隔离 Worker 与模拟通知服务复现）。
- 依据：[预约变更及通知入队](https://github.com/rainy256/qidongapp/blob/08411a26146a83c3de3d0cfe471cb490c3796b4e/product/worker/migrations/0003_notifications_reservations.sql#L49-L57)会生成「三人确认预约」「预约已取消」等事件通知（`reservation`）；[发送前检查](https://github.com/rainy256/qidongapp/blob/08411a26146a83c3de3d0cfe471cb490c3796b4e/product/worker/push.mjs#L23-L42)会复核预约开始前的提醒（`reminder`），但未复核这类较早的确认通知，[明确 429 时仍可退避再发](https://github.com/rainy256/qidongapp/blob/08411a26146a83c3de3d0cfe471cb490c3796b4e/product/worker/push.mjs#L57-L71)。用隔离 Worker、内存库和模拟通知服务复现：一位成员的旧确认通知收到 429；队友随后取消预约，模拟服务先受理同一成员的「预约已取消」；到旧任务的重试时间，再受理旧「三人确认预约」。此时数据库仍是已取消，三个旧的开始提醒也正确失效，站内历史均保留。未发生取消的对照会正常补发确认。不同于 OPT-015 的开始前提醒；未发送真实通知或估计线上发生频率。
- 建议与验收：普通预约确认推送尚未被提供方受理、准备发送或重试时，核对其预约状态是否已被取消；过时的确认不再发，取消通知、仍有效的确认和重试照常。保留站内历史、原任务失效与冷却规则，不宣称能撤回已经交给服务的请求。覆盖模拟 429 后取消、未取消时退避成功及正常取消通知，保持旧 APK 接口与预约状态不变。

### OPT-041 · 预约开始后让已打开的取消弹窗同步失效

- 类别：预约取消；优先级：P2；状态：建议实施（正式 APK 网页资源和隔离 Worker 复现）。
- 依据：[时间更新](https://github.com/rainy256/qidongapp/blob/08411a26146a83c3de3d0cfe471cb490c3796b4e/product/features.tsx#L505-L516)使[预约卡片](https://github.com/rainy256/qidongapp/blob/08411a26146a83c3de3d0cfe471cb490c3796b4e/product/features.tsx#L752-L760)在开场时不再允许操作；但[已经打开的取消弹窗](https://github.com/rainy256/qidongapp/blob/08411a26146a83c3de3d0cfe471cb490c3796b4e/product/features.tsx#L826-L865)保留打开时的目标，确认按钮未同步检验开始时间。用 v0.1.12 网页资源和隔离 Worker 模拟：预约 20:30 开始，提前约两秒打开确认框。不等任何状态刷新，时钟到达开始时间后，卡片取消入口已消失，弹窗仍能提交；[Worker](https://github.com/rainy256/qidongapp/blob/08411a26146a83c3de3d0cfe471cb490c3796b4e/product/worker/reservations.mjs#L12-L25)正确拒绝 409、没有改动预约，界面却只给出泛化的「预约状态已更新或已失效，请刷新后重试」。到点前确认的对照返回 200 并正常取消。仅为模拟界面和内存数据，不是服务端允许了无效取消。
- 建议与验收：已打开的弹窗跟随当前有效性更新，确认点击时再检查一次；客户端已经知道预约已开始时，明确提示到点无法取消并禁用或关闭确认，不发送无效请求。若日期或版本变化，让用户查看新情况，不用旧确认直接取消变更后的预约。覆盖开始前成功、弹窗内到达开始时间、已取消或远端改期及真实网络错误；后端再校验、合法取消和回执重试规则不变。

### OPT-042 · 允许保存清空最后一个单日时段

- 类别：日程保存；优先级：P2；状态：建议实施（正式 APK 网页资源和隔离 Worker 复现）。
- 依据：[「清空当天」](https://github.com/rainy256/qidongapp/blob/0d11237b2fc6aec095af7e33bce939679ffa5126/product/components/ScheduleEditor.tsx#L752-L759)移除当天时段，但[保存前校验](https://github.com/rainy256/qidongapp/blob/0d11237b2fc6aec095af7e33bce939679ffa5126/product/components/ScheduleEditor.tsx#L450-L470)把没有剩余未来或已过时段一概当成没选时间。在 v0.1.12 与隔离 Worker 测试，未来七天仅有周模板在周一生成的 21:00～23:00。改周一并点「清空当天」后保存，提示「请先选择未来空闲时间，或标记都没空」，没有发送保存请求，存量日程没变。另用同一隔离 Worker 直接模拟[普通保存](https://github.com/rainy256/qidongapp/blob/0d11237b2fc6aec095af7e33bce939679ffa5126/product/worker/index.mjs#L123-L135)（空时段且明确未选「都没空」），返回 200；[只写入周一临时空白](https://github.com/rainy256/qidongapp/blob/0d11237b2fc6aec095af7e33bce939679ffa5126/product/worker/weekly.mjs#L32-L36)，周模板原样保留。若周二另有空闲，用原 APK 清空周一能正常保存并保留周二；真正没填过且没修改的空草稿仍不提交。不是 OPT-022 的恢复模板、OPT-024 的七天全部没空或 OPT-028 的跨界保存。未访问生产或使用真机。
- 建议与验收：区分明确清空已有单日时段与没有填写、未完成或尚无变化的草稿；前者允许按普通单日修改保存，不转为「未来七天都没空」。覆盖只有当天一段、仍有其他日期、空白未修改、模板和临时资料同时存在，保留已过时段及现有冲突、日界线保护；其他日期和周模板不变，不在清空动作时自动提交。

### OPT-043 · 已填写但无未来空闲不视作未填写

- 类别：日程状态；优先级：P2；状态：建议实施（正式 APK 网页资源和隔离 Worker 复现）。
- 依据：[Worker 的日程状态](https://github.com/rainy256/qidongapp/blob/0d11237b2fc6aec095af7e33bce939679ffa5126/product/worker/weekly.mjs#L18-L28)按是否还剩未来完整时段等条件分类；[日程状态行](https://github.com/rainy256/qidongapp/blob/0d11237b2fc6aec095af7e33bce939679ffa5126/product/main.tsx#L1052-L1057)和启用改约时的[首页文案](https://github.com/rainy256/qidongapp/blob/0d11237b2fc6aec095af7e33bce939679ffa5126/product/components/HomeView.tsx#L175-L200)把成员归为没填写。用 v0.1.12 网页资源和隔离 Worker 模拟：一名队友唯一保存的时段为北京时间 21:00～21:30。20:59 显示「已填空闲」；21:10 刷新，返回的时段与日程版本完全相同，但显示「未填写」，首页改约还提示这名队友没填时间。完全未填的对照也返回同样的状态；明确标记七天都没空的成员仍显示「已确认没空」。观察界面时客户端只读预置的测试数据，没有发送业务写入；不表示进行中的半小时可用来发起新的预约。
- 建议与验收：区分「还没填写」「已填写，暂无未来空闲」「已确认没空」，已有数据但没有将来可用的成员不应出现在催填写名单里；明确没空优先于保留的已过记录。覆盖时段开始前、只剩当前不足半小时、已结束但存量仍在、完全未填写、明确没空及新七天窗口。保持未来完整时段的资格、共同空闲推荐、旧 APK 字段和保存行为不变。

### OPT-044 · 切页时保留未提交的建议

- 类别：建议信箱；优先级：P2；状态：建议实施（正式 APK 网页资源和模拟原生桥复现，未真机）。
- 依据：[建议输入](https://github.com/rainy256/qidongapp/blob/a2d35fe614ebd711a511ffc25fc054c417e9b7d1/product/components/SuggestionBox.tsx#L11-L30)仅存在组件内，[「我的」页切出](https://github.com/rainy256/qidongapp/blob/a2d35fe614ebd711a511ffc25fc054c417e9b7d1/product/main.tsx#L1142-L1144)会卸载[建议信箱](https://github.com/rainy256/qidongapp/blob/a2d35fe614ebd711a511ffc25fc054c417e9b7d1/product/main.tsx#L1224-L1234)，通过[通知切页](https://github.com/rainy256/qidongapp/blob/a2d35fe614ebd711a511ffc25fc054c417e9b7d1/product/main.tsx#L368-L397)也一样。用 v0.1.12 网页资源，在「我的」输入 470 字符，普通刷新未丢失；从底部切到「消息」再返回，或模拟已运行时通过通知进入「消息」再返回，输入和字数都清空，无确认、无排队记录、无反馈请求。对照：明确离线提交后再切页，「已存本机，待发送」及排队记录都还在。这是未提交草稿丢失，不是反馈收件失败；未使用真机、真实建议或通知。
- 建议与验收：同一登录会话内按成员保留未提交的建议，或离开前让用户明确选择是否放弃；优先不打断有效通知跳转。不把草稿自动提交或持久保存，切换成员不串用草稿，明确提交后仍按现有规则排队、核对回执。覆盖普通切页、原生通知跳转、刷新、离线提交和切换账号。

### OPT-045 · 提示车票临近到期时到场提醒可能发不出

- 类别：到场提醒；优先级：P2；状态：建议实施（隔离 Worker、内存数据库、模拟调度和通知服务复现）。
- 依据：[到场提醒入队](https://github.com/rainy256/qidongapp/blob/a2d35fe614ebd711a511ffc25fc054c417e9b7d1/product/worker/migrations/0008_squad_availability_arrival.sql#L17-L24)允许预计到场时间早于车票到期，但[取任务](https://github.com/rainy256/qidongapp/blob/a2d35fe614ebd711a511ffc25fc054c417e9b7d1/product/worker/push.mjs#L43-L55)要求运行时既已到点又未过期；[示例调度](https://github.com/rainy256/qidongapp/blob/a2d35fe614ebd711a511ffc25fc054c417e9b7d1/product/wrangler.example.jsonc#L16-L20)每分钟一次，[首页现有警告](https://github.com/rainy256/qidongapp/blob/a2d35fe614ebd711a511ffc25fc054c417e9b7d1/product/components/HomeView.tsx#L331-L344)只提示预计到场不早于到期的情形。隔离测试中车票 20:30:45 到期，20:25:15 选择「等5分钟」成功，提醒 20:30:15 才可发。模拟仅在 20:30:00 和 20:31:00 运行：前一轮尚未到点，后一轮已过期，任务零次尝试，即使没有积压或冷却。若预计到场早一分钟，或中间有额外请求触发处理（20:30:20），对照组能交给模拟通知服务。此为标称每分钟调度和无额外触发时的限制，不推断生产调度延迟、命中率或手机收件。
- 建议与验收：当到场时间虽早于截止、但按分钟调度可能没有发送机会时，明确提示可能收不到到场提醒，同时保留正常等待回复。覆盖等于/越过到期、很短的有效窗口、能遇到分钟触发和有额外触发；保持原有效性、免打扰、限流与不重发规则，不提前或过期后发送、不延长车票。若需要更精确的调度，另行验证后再做。

### OPT-046 · 注销设备后不显示先前读取的旧列表

- 类别：设备管理；优先级：P2；状态：建议实施（正式 APK 网页资源和隔离 Worker 复现）。
- 依据：[读取设备](https://github.com/rainy256/qidongapp/blob/21f46af98c0e331aad77835a6a5c131959b38837/product/account.tsx#L60-L62)会直接替换列表，[注销回执](https://github.com/rainy256/qidongapp/blob/21f46af98c0e331aad77835a6a5c131959b38837/product/account.tsx#L153-L165)仅按当前列表移除目标，未使更早的读取失效。以 v0.1.12 网页资源与隔离 Worker 模拟同一成员的两个登录：点击设备列表「刷新」，暂缓交付 Worker 已完成的读取（两条设备记录），再成功注销另一台设备。界面先剩一台并显示「旧设备已注销」，迟到的先前响应却让已注销设备及操作按钮再次显示。服务端仍只有当前会话，已注销的模拟会话后续读取返回 401；重新刷新可纠正。对照为相同读取在注销前送达，注销后列表保持正确。没有真实账号、设备或生产操作。
- 建议与验收：列表读取按当前登录会话和请求次序处理；注销确认后不接受早于该操作的旧列表，同时允许之后真正发起的刷新正常显示结果。覆盖读取先到与迟到、注销失败、随后重新登录或刷新，保留当前设备标识和现有服务端登录/注销规则。

### OPT-047 · 日程时间轴提供键盘直达保存

- 类别：日程无障碍；优先级：P2；状态：建议实施（正式 APK 网页资源窄屏 DOM 模拟，未真机）。
- 依据：[时间格](https://github.com/rainy256/qidongapp/blob/21f46af98c0e331aad77835a6a5c131959b38837/product/components/OverlapTimeline.tsx#L155-L163)是默认可聚焦按钮，[展开完整剩余时间轴](https://github.com/rainy256/qidongapp/blob/21f46af98c0e331aad77835a6a5c131959b38837/product/components/OverlapTimeline.tsx#L182-L201)会再绘制重合部分相同的时段，[日程编辑器](https://github.com/rainy256/qidongapp/blob/21f46af98c0e331aad77835a6a5c131959b38837/product/components/ScheduleEditor.tsx#L775-L786)把时间轴放在[保存区](https://github.com/rainy256/qidongapp/blob/21f46af98c0e331aad77835a6a5c131959b38837/product/components/ScheduleEditor.tsx#L879-L902)前。使用 v0.1.12 网页资源模拟 360 像素触屏宽度，两名队友各自保存同一个未来整天的空闲。最后一个时间下拉框到「保存我的时间」之间，默认有 48 个可聚焦时间格，展开后有 96 个，其中 48 个时段的可访问标签各出现两次；重合两小时及无重合的对照分别是 6 个和 0 个。检查的是 DOM 顺序与按钮焦点能力，不是物理键盘、TalkBack 或真机布局。
- 建议与验收：在时间轴前提供可聚焦的「跳到保存」入口，或让时间格组支持受控焦点移动，让用户从时间输入往后走时不必逐格经过几十个时间格；仍能主动进入完整时间轴、听读或查看成员和时段，保留触屏操作。覆盖折叠、展开、无重合、整天重合，补做真实 Android 键盘与 TalkBack 验证；不改日程数据或保存语义。

### OPT-048 · 慢速状态读取不提前判定车票过期

- 类别：弱网车票；优先级：P2；状态：建议实施（正式 APK 网页资源、隔离 Worker 和模拟网络时钟复现）。
- 依据：[状态读取](https://github.com/rainy256/qidongapp/blob/2d048a3fd44dbd5944d2894d21ac7b348a0497e9/product/state-read.ts#L45-L57)记录最终采纳那一路请求的发起时刻，[快照](https://github.com/rainy256/qidongapp/blob/2d048a3fd44dbd5944d2894d21ac7b348a0497e9/product/main.tsx#L296-L305)把这个时刻与实际在之后取得的 [Worker 时钟](https://github.com/rainy256/qidongapp/blob/2d048a3fd44dbd5944d2894d21ac7b348a0497e9/product/worker/index.mjs#L15-L16)配对，[首页](https://github.com/rainy256/qidongapp/blob/2d048a3fd44dbd5944d2894d21ac7b348a0497e9/product/components/HomeView.tsx#L71-L75)再加上从发出请求到当前的时间，并据此[判定车票过期](https://github.com/rainy256/qidongapp/blob/2d048a3fd44dbd5944d2894d21ac7b348a0497e9/product/components/HomeView.tsx#L168-L170)。隔离测试中车票 20:30:00 到期，两组均于 20:29:58 收到 Worker 成功返回的待回复车票；无延迟组能在首页回复且获 200；仅模拟请求到达 Worker 前多耗时 4 秒、回程无额外时延的组却提前将车票移入历史、移除回复入口。同一时刻由测试直接验证的回复仍获 200，真正到期后对照被 Worker 拒绝（409）。仅验证模拟链路，不推断线上延迟或频率。
- 建议与验收：区分测量请求耗时与推算服务端时间。保留单调时钟；不把去程等待算成服务端采样后的时间，未明确到期时不按偏快的估计隐藏回复。覆盖快速、去程慢、回程慢及真实到期，保持 Worker 截止时间、人工确认、失败反馈及原有轮询规则，不自动发送或重试回复。

### OPT-049 · 登录失效后默认选回刚才确认的身份

- 类别：账号可用性；优先级：P2；状态：建议实施（正式 APK 网页资源、模拟原生桥和隔离 Worker 复现）。
- 依据：[登录身份选择](https://github.com/rainy256/qidongapp/blob/2d048a3fd44dbd5944d2894d21ac7b348a0497e9/product/main.tsx#L66-L72)默认成员一，[启动恢复](https://github.com/rainy256/qidongapp/blob/2d048a3fd44dbd5944d2894d21ac7b348a0497e9/product/main.tsx#L243-L247)和[会话失效返回登录](https://github.com/rainy256/qidongapp/blob/2d048a3fd44dbd5944d2894d21ac7b348a0497e9/product/main.tsx#L320-L345)未利用此前成功读取确认的成员身份，[提交登录](https://github.com/rainy256/qidongapp/blob/2d048a3fd44dbd5944d2894d21ac7b348a0497e9/product/main.tsx#L575-L588)照当前选择请求。模拟启动读出成员二的有效会话并成功加载小队，待会话过期收到 401 后退回登录页，却默认选中成员一。按此默认项输入成员二正确的测试口令，实际 Worker 仍按成员一核验，正确返回 401；手动切回成员二，同一口令即可登录。成员一的对照原样一次成功。测试没有真实账号、手机和生产操作，未发现身份被错误接受。
- 建议与验收：同一次 App 运行中，因会话失效重登时，默认选回由该会话成功读取确认的成员，并明显展示该选择；允许手动更换。覆盖成员二/三失效重登、已主动切换、首次启动无法确认旧身份，保留会话清理及服务端验证规则，不保存或自动填入口令，也不自动发起登录。

## 更新记录

- 2026-11-27：初始化建议池；来源为 v0.1.7 的既有代码审核及 CI 结果。本轮未另行联网研究，也未执行新的真机测试。
- 2026-11-27：首次专项巡检（基线 main 35e1510、正式版 v0.1.7）；新增 OPT-007、OPT-008，细化 OPT-004。核对[正式发布 CI](https://github.com/rainy256/qidongapp/actions/runs/45930707324)及[基础检查 CI](https://github.com/rainy256/qidongapp/actions/runs/45930707398)均成功。检查源码与既有测试，未重新运行测试或测量真机性能；仅更新本文件。
- 2026-11-27：再次巡检（main 42cff00、正式版 v0.1.7）；新增 OPT-009，补充 OPT-007 的切页及 06:00 滚动草稿保护。最新正式发布与基础检查 CI 均成功，近期两次提交仅文档；本轮静态检查源码及既有测试，未重新执行测试或访问生产数据。仅更新本文件。

- 2026-11-27：巡检 main 6afb7c6，最新正式版仍为 v0.1.7；核对修复 diff、回归测试及成功的基础检查 Actions，更新 OPT-001 为 main 已完成、待正式版。未重新运行测试或执行生产变更。

- 2026-11-27：按维护者要求处理 OPT-002 至 OPT-009，处置及依据见索引和各条目开头。产品测试包括 [React 交互回归](../product/tests/interface.test.tsx)。正式版基线为 v0.1.7，真机记录留待实际候选包填写。

- 验证：[实施提交 cb04378](https://github.com/rainy256/qidongapp/commit/cb04378ed31aefd8131cfd72c8a7e0b668779bec) 的本地 100 项自动化测试通过。Chromium 配合模拟接口验证了草稿切页、单次及连续读取失败、重连补刷、401 后切换成员的草稿隔离。[产品 Android 构建](https://github.com/rainy256/qidongapp/actions/runs/45971162314)和[探针 Android 构建](https://github.com/rainy256/qidongapp/actions/runs/45971162303)均通过，已生成调试包。本次未执行真机覆盖安装、真实推送及实际网络耗时测量。

- 2026-11-29：对照 [OPT-001 修复至 v0.1.11](https://github.com/rainy256/qidongapp/compare/6afb7c636ccad43ea6b564a2f98d1d4933cbac39...v0.1.11) 和 [后续优化实施至 v0.1.11](https://github.com/rainy256/qidongapp/compare/cb04378ed31aefd8131cfd72c8a7e0b668779bec...v0.1.11)，更新现行索引。未补填真机验收或网络实测结果。

- 2026-11-29：基于 main `3eab572` 完成四路审查，新增 OPT-010 至 OPT-017。分组运行的 41 项 Node 测试与 4 项数据库模式测试均通过；专项模拟及公开发布产物核对的范围见各条。没有向生产写入，也未执行真机验收、构建或发布 APK；本次只更新建议文档。

- 2026-11-29：实施 OPT-010 至 OPT-017。六路修改后交叉验收；合并后产品 152 项与探针 6 项本地测试全部通过，产品构建、Worker dry-run、Android 工程生成及同步通过。未应用生产迁移、部署 Worker、更新发布版本号或发 APK；Android 真机与真实通知待验。

- 2026-11-29：对照 [v0.1.12 正式版](https://github.com/rainy256/qidongapp/releases/tag/v0.1.12)及 main `0296990`，交叉核对并新增 OPT-018、OPT-019。仅运行本地组件和隔离 Worker 验证；本次只更新建议文档，未修复代码、访问生产数据或发布 APK。

- 2026-11-29：定期巡检 main `fd05430` 与 v0.1.12，交叉核对并新增 OPT-020、OPT-021。仅执行本地组件、模拟原生存储和正式 APK 网页资源的离线 DOM 测试；本次只更新建议文档，未改应用代码、访问生产数据或发布 APK。

- 2026-11-29：定期巡检 main `998bb84` 与 v0.1.12，交叉核对并新增 OPT-022、OPT-023。只运行离线 APK 网页资源与本地 Worker/组件模拟；本次只更新建议文档，未改代码、访问生产数据或发布 APK。

- 2026-11-29：定期巡检 main `94fe379` 与 v0.1.12，交叉核对并新增 OPT-024、OPT-025。只运行正式 APK 网页资源和隔离 Worker/SQLite 测试，未触及生产或真实推送；本次只更新建议文档，未变更代码或发布 APK。

- 2026-11-29：定期巡检 main `f180a7d` 与 v0.1.12，交叉核对并新增 OPT-026。仅运行正式 APK 网页资源的离线 DOM 模拟；本次只更新建议文档，未改应用、接触生产数据或发布 APK。

- 2026-11-29：定期巡检 main `e29f3fe` 与 v0.1.12，离线测算并交叉核对深色主按钮配色，新增 OPT-027。本次只更新建议文档，未改应用代码、接触生产数据、运行真机或发布 APK。

- 2026-11-29：定期巡检 main `d95e057` 与 v0.1.12，交叉核对并新增 OPT-028、OPT-029。仅运行正式 APK 网页资源的离线 DOM 与内存数据库/Worker 测试；本次只更新建议文档，未改应用代码、访问生产数据或发布 APK。

- 2026-11-29：定期巡检 main `aa20432` 与 v0.1.12，交叉核对并新增 OPT-030、OPT-031。只运行正式 APK 网页资源、隔离网关、Worker 和内存数据库测试；本次仅更新建议文档，未修改应用、接触生产数据或发布 APK。

- 2026-11-29：定期巡检 main `c5fff77` 与 v0.1.12，交叉核对并新增 OPT-032、OPT-033。仅运行正式 APK 网页资源和本地模拟返回/原生桥测试；本次只更新建议文档，未改应用、接触生产数据、发送通知或发布 APK。

- 2026-11-29：定期巡检 main `03e7b42` 与 v0.1.12，交叉核对并新增 OPT-034、OPT-035。仅运行正式 APK 网页资源、隔离 Worker/内存数据库和模拟通知服务测试；本次只更新建议文档，未改应用、接触生产数据、发送真实通知或发布 APK。

- 2026-11-29：定期巡检 main `cf53642` 与 v0.1.12，交叉核对并新增 OPT-036、OPT-037。只运行正式 APK 网页资源、隔离网关/Worker 和内存数据库模拟；本次只更新建议文档，未改应用、接触生产数据、送出真实通知或发布 APK。

- 2026-11-29：定期巡检 main `8d590b0` 与 v0.1.12，交叉核对并新增 OPT-038、OPT-039。仅运行正式 APK 网页资源、隔离网关/Worker 与内存库迁移模拟；本次只更新建议文档，未改应用、接触生产数据、送出真实通知或发布 APK。

- 2026-11-29：定期巡检 main `08411a2` 与 v0.1.12，交叉核对并新增 OPT-040、OPT-041。仅运行隔离 Worker、内存数据库、模拟通知服务和正式 APK 网页资源测试；本次只更新建议文档，未改应用、接触生产数据、发送真实通知或发布 APK。

- 2026-11-29：定期巡检 main `0d11237` 与 v0.1.12，交叉核对并新增 OPT-042、OPT-043。只运行正式 APK 网页资源、隔离 Worker/网关和内存数据库测试；本次只更新建议文档，未改应用、接触生产数据、发出真实通知或发布 APK。

- 2026-11-29：定期巡检 main `a2d35fe` 与 v0.1.12，交叉核对并新增 OPT-044、OPT-045。仅运行正式 APK 网页资源、模拟原生桥及隔离 Worker/调度/通知服务测试；本次只更新建议文档，未改应用、接触生产数据、发送真实通知或发布 APK。

- 2026-11-29：定期巡检 main `21f46af` 与 v0.1.12，交叉核对并新增 OPT-046、OPT-047。仅运行正式 APK 网页资源窄屏 DOM、隔离 Worker/网关及内存数据库测试；本次只更新建议文档，未改应用、接触生产数据、运行真机或发布 APK。

- 2026-11-29：定期巡检 main `2d048a3` 与 v0.1.12，交叉核对并新增 OPT-048、OPT-049。仅运行正式 APK 网页资源、模拟网络/原生桥和隔离 Worker/网关及内存数据库测试；本次只更新建议文档，未改应用、接触生产数据、运行真机或发布 APK。
