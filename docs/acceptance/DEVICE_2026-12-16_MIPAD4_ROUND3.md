# 小米平板 4 第三轮真机验收（2026-12-16，v0.17.7 / 19）

- 设备：Xiaomi Mi Pad 4（`930ecc0`，Android 11 / API 30，arm64-v8a，1200×1920 / 320dpi）。
- 源码基线：`master` / `0861b65`（`v0.17.6`）+ 本轮未提交改动（`source_dirty=true`）。
- 评估与计划：[`PLAN_2026-12-16_ROUND3_10H.md`](../assessment/PLAN_2026-12-16_ROUND3_10H.md)。
- 测试账号：`@otkr_e2e_b_26ecb4`（B，设备当前登录）；凭据仅在 `~/.config/otkr/acceptance/`。

## 自动化验证（最终工作树）

```text
bun test packages/api tests          158 pass / 0 fail / 9478 expect() / 28 files
bun run typecheck                    clean
bun run lint                         0 errors（既有 .eslintignore 弃用提示）
cd mobile && bunx tsc --noEmit       clean
cd mobile && bunx eslint .           0 errors / 0 warnings
bun scripts/audit-i18n.mjs --check   []
bun run build                        Next.js 生产构建成功（10 个路由）
cd mobile && bunx expo export --platform web   Web 导出成功（6MB bundle）
```

新增测试：`tests/drafts.test.js`、`tests/share-links.test.js`、`tests/followed-tags.test.js`、`tests/round3-ui.test.js`；i18n 7 语言 key 对齐、占位符一致与无重复 key 校验通过。

## 宿主 Release APK

```text
build/android/20261216-171415-bd811a/OTKr-0.17.7-host-local.apk
package: com.otkr.app  versionName: 0.17.7  versionCode: 19  abi: arm64-v8a
size: 51,520,417 bytes
sha256: 15b0bb179cdc4df32860ff95ff70f558549e2bad4318eb26bb08906b647626d5
certificate: CN=OTKr Local Test, OU=Local Validation (SHA-256 d5179476…a0493)
build-info: build/android/20261216-171415-bd811a/build-info.json
```

- `adb install -r` 升级成功（0.17.6 (18) → 0.17.7 (19)，保留登录会话、AsyncStorage 与缓存）。
- APK 校验全部通过：ZIP CRC、Manifest/DEX/resources/JS bundle、签名、16KB zipalign、ELF LOAD 段对齐（26 `.so`）。
- 上一轮中间构建 `20261216-170938-2adcad` 用于首轮真机 fixtures；发现并修复 `useFollowedTags` 无限渲染后重新构建为最终验收包。

## 真机验证记录

### 1. 18+ 年龄确认门与安全准则

- 首次启动新包直接显示 `age-gate`，只有 18+ 确认与退出操作，社区 Drawer/Feed 未挂载，无内容闪现；文案含 5 条社区安全与知情同意准则。
- 点击“我已年满 18 周岁 — 进入”后进入 Feed；强制停止并重装升级后不再弹出（`otkr.ageGate.v1` 持久化生效）。
- 安全与同意准则页可从 Drawer、设置页底部、关于页进入；关于页同时显示 `版本号: 0.17.7 (19)` 与安全准则入口。
- 截图：`/tmp/opencode/round3/01-agegate.png`、`/tmp/opencode/round3/03-safety.png`。

### 2. 本地草稿箱

- 发帖页显示 `草稿箱` / `存草稿`；输入标题 `Round3 Draft Title` 与正文 `Round3 draft body` 后约 1s 自动保存，显示 `已保存`、`草稿箱 (1)` 与 `未发布草稿：1` 横幅。
- force-stop → 重新启动 → Drawer → 草稿箱：草稿仍在（`刚刚`、标题与摘要、仅文字保存提示）；点草稿恢复发帖页标题/正文及“仅保存文字内容”提示。
- 从恢复的草稿发布成功并跳转帖子详情；再进草稿箱已为空（发布成功自动清理）。
- 新建草稿 `Round3 Delete Draft` 后在草稿箱点删除并确认，列表回到 `暂无草稿。`。
- 截图：`/tmp/opencode/round3/04-drafts.png`、`/tmp/opencode/round3/05-drafts-empty.png`。

### 3. 分享与链路

- 帖子“更多操作”ActionSheet 完整显示 5 项（编辑/删除/分享/复制链接/举报），非作者帖子显示 4 项（分享/复制链接/拉黑作者/举报），均含取消按钮。
- 复制动态链接弹出 `链接已复制` 与 `https://otkr.app/post/4b6ea302-22d9-4fcd-9eda-a3d7b4fa0860`。
- 分享动态调起 Android 系统分享面板，内容为 `otkr_e2e_b_26ecb4 在 OTKr 发布了一条动态` + 链接；主页分享按钮调起面板，内容为关注提示 + `https://otkr.app/profile/otkr_e2e_b_26ecb4`。
- 登录态执行 `am start -a android.intent.action.VIEW -d otkr://post/<id>` 成功打开对应帖子详情。
- 测试帖子随后在帖子详情“删除动态”中删除，返回 Feed，数据库 B 账号 `posts=0`。
- 截图：`/tmp/opencode/round3/06-post-menu.png`、`/tmp/opencode/round3/08-share-sheet.png`、`/tmp/opencode/round3/09-profile-share.png`。

### 4. 标签小圈体验

- 标签页 `#otk` 头部提供 `关注标签`、`屏蔽标签`、`模糊标签`；关注后变为 `取消关注`，首页顶部出现 `已关注标签 #otk` 快捷筛选行。
- 屏蔽 `#otk` 后显示 `取消过滤`，首页已加载的两条 `#otk` 动态被过滤隐藏；取消过滤后恢复显示。
- 取消关注后首页 `已关注标签` 行消失。
- 清理验证：B 账号 `user_tag_prefs=[]`。
- 截图：`/tmp/opencode/round3/10-tag-controls.png`、`/tmp/opencode/round3/11-followed-tag-home.png`。

### 5. 帖子菜单直接拉黑作者

- 非本人帖子菜单显示 `拉黑 @atang`；确认弹窗后该用户帖子从 Feed 移除并显示 `未找到帖子。`。
- 设置 → 黑名单管理显示 `@atang` 并执行 `解除屏蔽`；返回 Feed 帖子恢复。
- 清理验证：B 账号 `blocks=0`。

### 6. 日志与稳定性

- 最终包安装、启动、年龄门确认、草稿恢复、发布、分享、标签操作、拉黑/解除、重启过程中无 `FATAL EXCEPTION` / JS 崩溃；仅保留预期日志 `Push registration unavailable`（设备缺少 `google-services.json`，既有阻塞）。
- 本轮修复的运行时缺陷：`useFollowedTags` 的 `peekFollowedTags` 在无缓存时每次返回新数组，导致 `useSyncExternalStore` 触发 `Maximum update depth exceeded`；改为稳定空数组常量后回归通过。

## 清理结果

- 设备端：测试帖子已删除，草稿箱为空，标签关注/过滤已清除；B 登录态保留。
- 服务端（B 账号 API 复查，未输出凭据）：`posts=0`、`blocks=0`、`user_tag_prefs=[]`。
- 未修改生产数据库迁移；本机仍缺 `~/.supabase/access-token` 与 FCM 配置。

## 后续 Backlog（需外部能力/迁移）

- 数据库迁移类：置顶帖、用户软静音、私密账号/关注请求、列表/圈子、调度队列、`asks` Realtime publication。
- 发布链路：EAS 免费构建额度 2027-01-01 重置；正式 AAB 或正式凭据本地构建；Firebase/FCM 真机推送验收。
- 标签关注目前按账号保存在本机；如需跨设备同步需新增数据库表/字段与迁移。
- 草稿目前为纯文字本地草稿；跨设备草稿/图片草稿需对象存储与数据库支持。
- Web 端全量真机/浏览器回归与既有 Playwright smoke 环境仍待补齐。
