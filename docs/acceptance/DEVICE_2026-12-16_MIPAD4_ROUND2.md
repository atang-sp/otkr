# 小米平板 4 整体回归、缓存持久化与宿主 Release 验收（2026-12-16 第二轮）

设备：Xiaomi Mi Pad 4（序列号 `930ecc0`，Android 11 / API 30，arm64-v8a，1200×1920 / 320dpi，已 root）。  
源码基线：`master` / `1c0a478`（`v0.17.5`）+ 本轮未提交改动（`source_dirty=true`）。  
评估与 10 小时计划：[`PLAN_2026-12-16_ROUND2_10H.md`](../assessment/PLAN_2026-12-16_ROUND2_10H.md)。

## 自动化检查（最终工作树）

```text
bun test packages/api tests          145 pass / 0 fail / 9103 expect() / 24 files
bun run typecheck                    clean
bun run lint                         0 errors（既有 .eslintignore 弃用提示）
cd mobile && bunx tsc --noEmit       clean
cd mobile && bunx eslint .           0 errors / 0 warnings
bun scripts/audit-i18n.mjs --check   []（无未翻译/未解析 UI 文本）
bun run build                        Next.js 生产构建成功（10 个路由）
cd mobile && bunx expo export --platform web   Web 导出成功（6MB bundle）
```

说明：本机未安装 Playwright / Chromium，未执行 `mobile/scripts/parity-ui-smoke.mjs`、`navigation-smoke.mjs`。

## 最终宿主 Release APK

发布版本 `mobile/app.json` 已从 0.17.5 (17) 升级为 **0.17.6 (18)**。

```text
build/android/20261216-161804-438889/OTKr-0.17.6-host-local.apk
package: com.otkr.app  versionName: 0.17.6  versionCode: 18  abi: arm64-v8a
size: 51459993 bytes
sha256: ef51e70dff1f09b76428d57ffeb07f897267163e94b882d588bab854e945f489
certificate: CN=OTKr Local Test, OU=Local Validation (SHA-256 d5179476…a0493)
build-info: build/android/20261216-161804-438889/build-info.json
```

- `adb install -r` 成功升级设备上的 `com.otkr.app`（0.17.4 (16) → 0.17.6 (18)，保留登录会话与数据）；启动后 Feed 正常显示、无崩溃日志。
- 上一轮中间构建（`132847-5700e5`、`134030-252482`、`134922-7669f4`，v0.17.5）用于迭代验证；功能验收证据在加上版本号提升后代码完全一致。
- 构建校验全部通过：根/mobile lint+typecheck、依赖安装、ZIP CRC、Manifest/DEX/resources/JS bundle、签名、16KB zipalign 与 ELF 对齐。
- 说明：中途两次中间构建（`132847-5700e5`、`134030-252482`）用于迭代验证内容偏好持久化；最终验收使用上表 `134922-7669f4`。

## 真机验证

### 1. 冷启动与持久化缓存

- **缓存写入确认**：root 设备直接读取 `/data/data/com.otkr.app/databases/RKStorage`，确认 AsyncStorage 存在：
  - `otkr.contentPrefs.v1`（内容偏好 / 设置）
  - `otkr.queryCache.v1`（`feed:forYou::<userId>` 与 `trending:tags`）
- **飞行模式离线冷启动**（`cmd connectivity airplane-mode enable` → force-stop → 启动）：Feed 顶部显示“加载失败，请重试。”重试提示，同时仍展示已缓存的公开帖子（`测试文章 / This is a test`、`#spanking` 等）；证明查询缓存与内容偏好均在首帧参与渲染。
- **在线缓存冷启动**（uiautomator 轮询，约 2–4s 粒度）：
  - 修复前（无持久化缓存）：Feed 外壳 4.6s，帖子内容 7.6s（相差约 3s，等待网络查询）。
  - 本轮最终：Feed 外壳与帖子内容同为 5.0s（同一帧渲染），网络 revalidate 在后台完成。
- **冷启动浸泡**：12/12 次 force-stop → 启动后进程存活，`logcat` 无 `Fatal signal|SIGSEGV|FATAL EXCEPTION|mqt_v_js|MountingCoordinator`。

### 2. Android 多按钮 Alert 修复（ActionSheet）

- 使用 B 账号通过 `/api/posts` 创建临时帖子 `Round2 ActionSheet Test`（id `e15d3746-94f3-431d-b7da-b0b20339aaf7`）。
- 个人主页 → 帖子“更多操作”：真机弹出底部 ActionSheet，完整显示 **编辑帖子 / 删除动态 / 举报帖子 / 取消** 4 项（修复前 Android Alert 会丢弃第 4 项“取消”）。
- 点击“举报帖子”：完整显示 **垃圾内容 / 不当内容 / 骚扰 / 取消** 4 项；点击取消正常关闭。
- 截图：`/tmp/opencode/r2-actionsheet.png`、`/tmp/opencode/r2-reportsheet.png`。

### 3. 删除、缓存失效与数据清理

- 进入帖子详情 → 更多操作 → 删除动态 → 确认 Alert → 成功返回 Feed。
- 重新进入“我的主页”：不显示已删除帖子（`暂无原创。`），验证详情删除后的缓存失效。
- 期间点赞/取消点赞操作成功（乐观更新后状态立即可见，并恢复未点赞）。
- API 复查 B 账号：`posts=[]`、`likes=[]`、`bottles=0`、`follows=0`、`blocks=0`、`reports=0`。
- 最终构建启动后，`#round2test` 已从热门标签消失（`trending:tags` 失效生效）。

### 4. 搜索（重写分页后）

- 搜索 `otk`：帖子 Tab 返回结果正常。
- 用户 Tab 搜索 `otkr`：显示 `otkr_e2e_b_26ecb4`、`otkr_e2e_c_2217ec`。
- 标签 Tab 搜索 `otk`：显示 `#otk` 标签芯片 + 对应帖子列表。
- 分页逻辑（`limit+1` / `nextOffset` / 游标校验）由 `packages/api/hardening.test.js` 覆盖。

### 5. 其他巡检

- 登录态保留、Feed、通知、私信、发现（定位拒绝降级卡片）、设置、喜好瓶子页在升级后均正常打开，无 JS/原生崩溃日志。

## 未覆盖 / 后续

- 推送登出清理（`push_tokens` / `profiles.push_token`）已实现并有 API 单测，但设备缺少 `google-services.json` 导致 Expo Push Token 获取失败，无法在真机上验证真实 token 注销与 FCM 推送；需补齐 Firebase 配置后复验。
- EAS 生产 AAB 构建仍受免费额度限制（2027-01-01 重置）；本地测试签名 APK 仅用于验证。
- 本轮无数据库迁移改动；生产迁移权限（`~/.supabase/access-token`）仍缺失。
- Playwright / Chromium 未安装，Web UI smoke 未执行；已执行 `expo export --platform web` 编译验证。
- 搜索分页真机因测试数据不足仅验证首屏，多页加载由 API 单测覆盖。
- 后续可评估：列表分页缓存持久化范围、评论/点赞跨页面缓存一致更新、更多页面的 loading/error 态统一。
