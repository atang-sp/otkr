# 真实双端与 Android 验收操作

续接 goal：`01a1001d-2c10-7bf0-b6f0-51a716f2378d`；原 goal：`01a0ff8b-dcbf-7ac3-9a6c-d865065346d1`。两者均未被宣称完成。本次代码不正式发版。

## 环境准备与安全输入

1. 明确获授权的验收 Supabase 项目及 Web / API origin，先审阅 [迁移说明](../../supabase/PARITY_MIGRATIONS.md)。隔离 SQL 回归不能替代目标项目的实际迁移；未经授权不运行生产迁移或历史媒体迁移。
2. API 与两端使用同一个项目，原生 EXPO_PUBLIC_API_URL 指向该 API origin，禁止 placeholder。Auth redirect allowlist 包含 Web 密码恢复 / OAuth 回调及 `otkr://auth/callback`。恢复、退出和错误重试都要实际操作。
3. 两个获授权账号 A / B 的会话只保存在本机私有文件，不在聊天、日志、截图或 Git 中传递。复制示例到安全目录后本地配置账号 ID / 会话路径及既有公开客户端配置；配置、会话文件均为 0600，目录 0700。默认不开启写入。过期会话由获授权登录流程刷新，脚本不会请求密码。
4. 代码合入 master 后才允许 EAS 构建可验收 APK；记录 EAS artifact URL、构建 ID、master commit、APK SHA-256。当前改动未提交，当前没有包含这些改动的合规 APK。Android JS / Hermes 导出无法替代 APK 或真机验收。
5. 安全设备配置记录单一获授权 adb serial、确认物理设备、已安装包 `com.otkr.app`、会话授权、APK digest 与 master commit。脚本只连接指定设备；检查已安装 base.apk 与批准 artifact 的哈希一致，并检查 commit 属于 master。

命令均从仓库根目录运行。配置路径通过本地环境变量传入，不把内容打印出来：

```sh
rtk proxy bun scripts/acceptance/real-data-preflight.mjs
# 只有配置明确开启 allowTestWrites 和 new-synthetic-posts-only 才会写入：
rtk proxy bun scripts/acceptance/bidirectional-data.mjs
rtk proxy bun scripts/acceptance/android-physical.mjs
rtk proxy bun scripts/acceptance/android-physical.mjs --run
```

环境变量：`OTKR_ACCEPTANCE_CONFIG`、`OTKR_ANDROID_CONFIG`，可分别指定 `OTKR_ACCEPTANCE_OUTPUT` / `OTKR_ANDROID_OUTPUT`。默认报告位于 `/tmp/otkr-real-acceptance` 与 `/tmp/otkr-android-acceptance`，报告不包含 cookie、bearer 或 refresh token。报告和设备截图仍保留在私有目录。

只读 preflight 核对两个会话身份、必要列 / RPC / 对象入口及匿名 API 拒绝。bidirectional-data 是 **API / 数据探针**：Web cookie / Native bearer 各发布新的 public / private 合成帖子，由另一账号读取，随后仅清理当前随机 marker 对应、已核对归属的帖子。它不修改已有帖子、资料、设置、关系或媒体，不模拟实际 Web / App UI，成功也只标 partial。失败后查看 private report 的 cleanup-pending，禁止扩大删除范围。

Android runner 的三份 Maestro flow 只覆盖片段。flow-passed 不能自动变成完整真机通过；选择照片、上传成功、真实登录回调、相册实际保存文件、分享接收端结果仍要记录独立证据。

## 两账号双向操作

每项必须执行 A 在 Web 写入 → B 在 App 读取 / 互动 → A 在 Web 刷新，以及 B 在 App 写入 → A 在 Web 读取 / 互动 → B 在 App 刷新。同账号设置 / 资料同步另用 A 的 Web 和 App 登录同一账号验证。每条填写操作端、账号、时间、实际对象 ID、截图或录屏、结果、恢复 / 清理结果。

| 场景 | 必做操作与判定 |
| --- | --- |
| P01–P05 发布 / Markdown | 文本、图片、图文、多问题回答；标题 200 / 201、普通正文 10000 / 10001、premium 50000 / 50001（必须使用真实可信 premium 账号）；emoji 按 UTF-16 边界；空白输入、标签分隔 / 去重 / 10 项 / 30 字、四 visibility、敏感与默认 visibility；真实选区加粗、预览、表格 / 代码 / 链接和长文阅读。 |
| P03 / P06 / C03 权限 | 先记录双方原关注 / 拉黑状态；无关注、单向关注、互关逐一检查四范围及转发链。分别 A 拉黑 B、B 拉黑 A，核对主页、原帖、源帖、关注、私信、提问不可访问；解除后历史可恢复。最后恢复原关系。无授权时不改已有关系。 |
| C01 / C02 阅读偏好 | 同一账号 Web 添加 mute → App 各阅读入口隐藏；App 改为 blur → Web 整卡（标题、正文、问题、链与图片）须主动揭示；移除、敏感开关、恢复前后台后再确认。失败保存保留旧值，不在读取失败时放开敏感内容。 |
| P07 / D01 / D02 互动删除 | 双端分别点赞 / 取消、评论、收录 / 取消、带评论转发。断网失败要有反馈并可重试；作者与非作者删除边界；确认、取消、清理、新列表 / 详情刷新、受限转发来源不泄漏。 |
| I01–I03 媒体 | 上传 JPEG / PNG / WebP、EXIF 旋转大图、高清 / 压缩、水印、头像裁剪；认证 / 文件类型 / 体积拒绝及上传 / DB 失败清理。新私有引用无会话不能签名或访问，双方 block / visibility 策略实际生效；60 秒后链接过期可用当前授权重试。旧公开 posts / R2 URL 另列历史迁移状态，不能据新桶验收声称旧 URL 已封闭。 |
| U01–U03 资料 | 同账号两端修改用户名、简介、role、pronouns、地区、kinks、头像，刷新与无历史深链接使用新用户名；验证取消、失败、字段边界。测试前备份、测试后恢复经授权资料。 |
| M01–M03 私信通知 | 双向发送，超过 50 条历史、超过 30 条通知；精确单会话与总未读；仅实际加载 / 聚焦前台的数据标已读；断网重连多页补拉、重复消息去重、失败保持正文并用同 UUID 重试；读取旧消息，后台 / 返回 / 再打开两端计数一致。 |
| A01 / A02 / C04 提问回答 | 关闭匿名时匿名提交被服务端拒绝，实名可用；开启后收件人看不到匿名身份；选择两条或更多问题，源问题加载失败禁止发布，合并图文回答四范围并关联；重复回答或非本人问题整笔回滚；拒绝提问、通知目标与删除后的权限。 |
| B01–B05 瓶子模板 | 官方 4 分类 / 27 项每项一瓶，0–100、颜色；历史异构填写显示 / 编辑后原字段保留；自定义模板标题 / 简介 / 分组 / 项目、管理、归档保留历史；已有填写禁止改 schema；同账号互读、契合度与重合喜好、海报。用户自定义文字不随界面语言翻译。 |
| L01 / N01–N03 | 七语言切换并同步账号，保存失败不能假成功；每页菜单、返回、无历史 fallback、资料 / 帖子 / 私信深链接；登录回调、会话恢复、退出清理历史、密码恢复；320px / 长用户名 / 长文本、键盘遮挡与 Android 系统返回。 |

## Android 真机证据

必须记录安装 APK 身份、设备型号 / Android 版本、是否为物理设备；不把 serial 或账号凭据放进公开报告。每个流程在批准 APK 上运行：

- 冷启动会话恢复、OAuth / 密码恢复的系统跳转返回、退出后返回不能重开认证页面。
- 相册拒绝 / 取消、真实选图上传与头像编辑，系统键盘、光标选区、工具条与 Android 返回；窄屏和长文本。
- 海报保存后在相册打开生成文件，系统分享 chooser 取消与接收端实际收取；图片质量 / 内容需核对。
- 发布 / 阅读 / 权限 / 拉黑 / 偏好 / 资料 / 问答 / 私信 / 通知 / 瓶子 / 删除的全部核心流程，前后台和网络切换。

证据不足的项目记“未执行”或“失败”，填写具体原因。全部必做项完成后才允许更新总目标为 complete。本次没有真实安全会话或设备连接，三个脚本返回 78 / blocked，无真实写入、真实双端 UI、真机或 APK 构建结果。
