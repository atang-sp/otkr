# 小米平板 4 第四轮真机验收（2026-12-16，v0.17.8 / 20）

- 设备：Xiaomi Mi Pad 4（`930ecc0`，Android 11 / API 30，arm64-v8a，1200×1920 / 320dpi）。
- 源码基线：`master` / `0e380d8`（`v0.17.7`）+ 本轮未提交改动（`source_dirty=true`）。
- 评估与计划：[`PLAN_2026-12-16_ROUND4_10H.md`](../assessment/PLAN_2026-12-16_ROUND4_10H.md)。
- 测试账号：`@otkr_e2e_b_26ecb4`（B，设备当前登录）、`@otkr_e2e_c_2217ec`（C）；凭据仅在 `~/.config/otkr/acceptance/`。

## 自动化验证（最终工作树）

```text
bun test packages/api tests          170 pass / 0 fail / 9687 expect() / 31 files
bun run typecheck                    clean
bun run lint                         0 errors（既有 .eslintignore 弃用提示）
cd mobile && bunx tsc --noEmit       clean
cd mobile && bunx eslint .           0 errors / 0 warnings
bun scripts/audit-i18n.mjs --check   []
bun run build                        Next.js 生产构建成功（9 个路由）
cd mobile && bunx expo export --platform web   Web 导出成功（6MB bundle）
```

新增测试：`tests/recent-searches.test.js`、`tests/invite-code.test.js`、`tests/round4-ui.test.js`、`tests/share-links.test.js`（邀请链接）、`packages/api/hardening.test.js`（双向关注查询与 UUID 校验）、`packages/api/reports.test.js`（user/comment 目标举报与重复举报拦截）。

## 宿主 Release APK

```text
build/android/20261216-192623-8c6b00/OTKr-0.17.8-host-local.apk
package: com.otkr.app  versionName: 0.17.8  versionCode: 20  abi: arm64-v8a
size: 51,549,585 bytes
sha256: 8ae5a2ab95a9518f06b866bdd8c8135de4e094ae6e900c6a23a5d0177b5bf0f0
certificate: CN=OTKr Local Test, OU=Local Validation (SHA-256 d5179476…a0493)
build-info: build/android/20261216-192623-8c6b00/build-info.json
```

- `adb install -r` 升级成功（0.17.7 (19) → 0.17.8 (20)，保留登录会话与 AsyncStorage）。
- APK 校验全部通过：ZIP CRC、Manifest/DEX/resources/JS bundle、嵌入客户端配置、签名、16KB zipalign、ELF LOAD 段对齐（26 个 `.so`）。
- 中间构建：`20261216-185843-015f04` 用于首轮真机验证；`20261216-190644-771f24` 补入“粘贴整条邀请链接自动提取 `invite=`”；`20261216-192623-8c6b00` 补入“私信拉黑后回私信列表”，为最终验收包。

## 真机验证记录

### 1. 邀请链接可读性、分享与注册深链

- 设置页“修改密码”入口已显示 `修改密码`（不再错误显示 `忘记密码?`）。
- 邀请页 `@otkr_e2e_c_2217ec` 邀请人与“已邀请用户”链接呈玫瑰色可读（修复前 `<Link className>` 在原生端为黑底不可读）；截图 `/tmp/opencode/round4/01-invites-links-readable.png`。
- 生成未使用邀请码 `ADD60B4BF974` 后出现 `分享邀请`、`复制邀请链接` 按钮；`复制邀请链接` 弹窗显示 `https://otkr.app/register?invite=ADD60B4BF974`；`分享邀请` 调起 Android 系统分享面板，预览文案含 `ADD60B4BF974` 与完整注册链接；截图 `/tmp/opencode/round4/02-invite-share-sheet.png`。
- 退出登录后打开 `otkr://register?invite=ADD60B4BF974`（deep link）直接进入注册页且邀请码已预填；清空输入框后点 `粘贴`，从剪贴板的完整链接 `https://otkr.app/register?invite=ADD60B4BF974` 中正确提取 `ADD60B4BF974`；点击 `继续` 通过真实 `check_invite_code` 校验进入资料填写步骤（未提交注册）；截图 `/tmp/opencode/round4/03-register-deeplink-paste.png`。
- 随后重新登录 B 成功，首页正常显示社区公开帖。

### 2. 主页关注关系徽章

- C 关注 B（B 未关注 C）时，B 打开 C 的主页显示 `关注了你`；截图 `/tmp/opencode/round4/04a-profile-follows-you.png`。
- B 点击 `关注` 后变成 `互关`（同时关注数 `0 → 1`）；截图 `/tmp/opencode/round4/04b-profile-mutual.png`。
- B 取消关注后恢复 `关注了你` 且粉丝数回退；`getFollowRelationship` 真实 Supabase 查询验证通过，设备日志：
  `profile initial [..., '关注了你']` / `profile after follow [..., '互关']` / `profile after unfollow [..., '关注了你']`。
- 清理后 B/C 之间无关注关系。

### 3. 主页举报/拉黑入口

- 打开 C 主页 → 右上 `…` → `ActionSheet` 显示 `举报用户`、`拉黑用户`、`取消`。
- 点击 `举报用户` 打开 `ReportReasonSheet`：标题 `举报用户`、说明 `你为什么举报该用户？`、`垃圾内容/不当内容/骚扰/取消` 全部可见；截图 `/tmp/opencode/round4/06-user-report-sheet.png`。
- 因生产 `reports` 表没有删除/撤回策略，真机只验证到原因面板后取消，不写入无法清理的举报记录；`submitReport` 对 `user`/`comment` 写入与重复 pending 拦截由单测覆盖。

### 4. 评论与回复举报

- 以 C 在 `@atang` 公开帖 `a7cf8f6a…` 创建一级评论与二级回复，B 打开帖子详情看到两条评论均带 `举报评论` 按钮，且自己（B）的评论不显示举报按钮。
- 点击一级评论 `举报评论` → `ReportReasonSheet` 显示 `举报评论 / 你为什么举报这条评论？ / 垃圾内容 / 不当内容 / 骚扰 / 取消`；取消后关闭。
- 展开 `查看 1 条回复` 后点击回复的 `举报评论`，同样弹出原因面板并取消（未写入举报记录）。随后删除测试评论并确认数据库评论数归零。

### 5. 私信会话安全入口

- 打开 B 与 C 的会话 `otkr://messages/ff238e20-7d95-49a5-b82b-0e16c61f8349`，顶部标题为对方用户名，右上新增 `…` 菜单；菜单项为 `查看主页 / 举报用户 / 拉黑用户 / 取消`。
- `举报用户` 打开原因面板并取消。
- `拉黑用户` 弹出二次确认（`拉黑该用户？对方将无法给你发私信或查看你的内容。`）；确认后数据库出现 B→C `blocks` 记录，界面回到私信列表且 C 会话隐藏（最终包 `20261216-192623-8c6b00` 验证）；随后解除拉黑恢复基线。

### 6. 最近搜索

- 首次进入搜索页仅显示热门标签，无“最近搜索”。
- 输入 `otk` 点击搜索后返回帖子结果；退出再进入搜索页显示 `最近搜索 / 清空 / otk`；点击 `otk` chip 直接重新得到搜索结果；截图 `/tmp/opencode/round4/05-search-recent.png`。
- `force-stop` 重启后仍显示 `最近搜索` 与 `otk`（持久化生效）；点击 `清空` 后再重启，最近搜索与 chip 不再出现。

### 7. 编辑记录与引用转发

- 设备上创建 B 文本帖 `Round4EditTest`（正文 `round4_initial_body`，标签 `otk`），发布成功且草稿自动清理；进入编辑页追加 `_v2` 保存，数据库 `edited_at` 与 `post_edit_history`（旧正文 `round4_initial_body`、标签 `['otk']`）正确生成。
- 重新打开帖子详情显示 `3分钟前 · 已编辑`、`编辑记录`；点击打开编辑记录弹窗，显示 `编辑记录 / 关闭 / 2026/12/16 / round4_initial_body / #otk`，关闭正常。
- 以 C 通过 `/api/posts` 创建 4 条引用转发后，B 帖子详情显示 `4 条引用转发`、前 3 条卡片与 `还有 1 条`；点击 `还有 1 条` 展开全部 4 条；点击第一条卡片成功进入引用帖详情并显示原帖链路。
- 说明：首次进入详情时若命中 30 秒内缓存会短暂显示旧引用数，等待/重新进入后刷新（缓存策略既有行为）。

### 8. 回归与稳定性

- 首页、草稿箱（发布后显示 `暂无草稿。`）、我的主页（B 无内容时正确空态）、通知、私信列表、发现页加载正常；发现页拒绝定位权限后显示 `定位关闭` 降级提示与社区卡片，无卡死（截图 `/tmp/opencode/round4/07-discover-no-location.png`）。
- 首页在外部清理测试数据后重新聚焦并等待网络刷新，已恢复仅显示 `@atang` 的两条历史公开帖。
- 全程（升级安装、冷启动、页面跳转、分享面板、举报面板、拉黑/解除、编辑/删除、重启）`logcat` 无 `FATAL EXCEPTION` / `Fatal signal` / JS 崩溃日志。

## 清理结果

- 设备端：草稿箱为空；最近搜索已清空；剪贴板保留过邀请链接（非账户数据）；B 登录态保留，版本 `0.17.8 (20)`。
- 服务端（B 账号 API 复查）：`B posts=0 / blocks=0 / tagPrefs=0 / bottles=0`、`C posts=0 / blocks=0 / tagPrefs=0 / bottles=0`；测试帖、4 条引用帖、测试评论与编辑历史均已删除；`reports=0`；关注关系恢复基线（仅 `tester_b → atang` 1 条）。
- 残留说明：为验证邀请分享链路，B 生成了 1 个未使用邀请码 `ADD60B4BF974`（`invites` 表无删除策略，保留为正常可用邀请码）；测试评论触发的 `@atang` 通知无删除策略，未做清理（现有 acceptance 账号数据）。
- 未修改生产数据库迁移；本机仍缺 `~/.supabase/access-token` 与 FCM 配置。

## 后续 Backlog（需外部能力/迁移）

- 数据库迁移类：置顶帖、用户软静音、私密账号/关注请求、列表/圈子、定时发帖、`asks` Realtime publication、邀请码撤销/删除、举报撤回/删除。
- 举报体验：信息流评论活动卡（`feed_comment`）内直接举报评论（当前需进入帖子详情举报）。
- 外部配置：Firebase/FCM `google-services.json` 真机推送验收；EAS 免费构建额度 2027-01-01 重置/正式签名 AAB；生产服务端清理凭据。
- Web 端：分享/举报/关注徽章/最近搜索的浏览器端回归测试（本轮代码共用同一套 Expo 导出，但仅做 Android 真机验收）。
