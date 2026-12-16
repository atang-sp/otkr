# 小米平板 4 整体回归与宿主 Release APK 验收（2026-12-16）

设备：Xiaomi Mi Pad 4（序列号 `930ecc0`，Android 11 / API 30，arm64-v8a，1200×1920）。  
源码基线：`master` / `f70a63a`（`v0.17.4`）+ 本轮未提交修复。  
完整评估与 10 小时计划：[`PLAN_2026-12-16_MIPAD4_10H.md`](../assessment/PLAN_2026-12-16_MIPAD4_10H.md)。

## 真机验证（debug 包 + Metro，当前工作树 JS）

- 首次登录、退出、B→C 账号切换；登录页不再显示返回按钮。
- 首页“为你推荐”回退到公开旧帖；搜索页热门标签显示，点击搜索按钮返回 `otk` 结果（修复前按钮被 disabled 且一直转圈）。
- 通知/私信：新关注/新私信实时更新角标（停留在 Feed 不切页也生效）；打开通知/会话后已读样式、列表未读与角标清除。
- 发现：定位受限时降级卡片正常展示，筛选/视图工具栏正常。
- 喜好瓶子：模板列表、填装页（颜色无障碍标签已本地化为“选择液体颜色: #…”）、保存提示“已保存”；测试后清理。
- 原生海报保存：提示“海报已保存到相册”，`/sdcard/DCIM` 出现 PNG 且进入 MediaStore；测试后删除。
- 发帖：DocumentsUI 选图上传发布成功（图片显示正常）；30 分钟窗口内编辑成功（显示 `edited`）；评论/点赞/收藏正常；删除后帖子、评论与媒体清理。
- 编辑资料页加载与保存正常；关于页显示 `版本号: 0.16.9 (12)`（debug 原生壳版本/构建号），不再显示伪造的当天日期。
- 测试写入已清理：B/C 的 posts/bottles/follows/blocks/reports 均为 0；设备上的测试图片与海报文件已删除。

## 宿主 Release APK

```text
build/android/20261216-012842-bd3798/OTKr-0.17.4-host-local.apk
package: com.otkr.app  versionName: 0.17.4  versionCode: 16  abi: arm64-v8a
size: 51438305 bytes
sha256: a330bdf93568120371b939bf909d25a0aaacce298e9a1f5cb63f33cd784cb71e
certificate: CN=OTKr Local Test, OU=Local Validation (local test key, not official release signing)
```

- 构建记录：`build/android/20261216-012842-bd3798/build-info.json`
- 校验项全部通过：ZIP CRC / Manifest+DEX+resources+JS bundle / 嵌入客户端配置 / 包名版本 ABI / 签名与选定 key 一致 / 16KB zipalign / ELF LOAD 16KB 对齐 / 26 个 native `.so`。
- 设备 `adb install -r` 成功（设备原无 `com.otkr.app`，保留 `com.otkr.app.debug`）。
- Release 真机冒烟：登录 B；首屏公开旧帖回退；搜索热门标签与结果；关于页 `版本号: 0.17.4 (16)`；无 JS/原生崩溃日志。
- Release 冷启动浸泡：12/12 次启动进程存活，0 次 `Fatal signal|SIGSEGV|mqt_v_js|MountingCoordinator|FATAL EXCEPTION`。

## 本轮新增的构建脚本修复

1. `mobile/patch-child.js` / `scripts/android-host/build.py`：补建 `mobile/node_modules/tailwindcss` 符号链接，解决宿主 release 构建在 `createBundleReleaseJsAndAssets` 卡死（Metro 启动后无输出）。
2. `scripts/android-host/signing.gradle`：改用 `androidComponents.finalizeDsl` 设置 release 签名，避免被 Expo 模板 `build.gradle` 的 debug 签名覆盖。
3. `scripts/android-host/build.py`：`apksigner` 证书解析兼容 build-tools 37 的 `V2 Signer:` 标签格式。
4. `docs/android-host-build.md` / `package.json`：新增 `build:android:host` 入口并修正宿主构建命令与说明。

## 未覆盖 / 后续

- EAS 生产 AAB 构建：Expo 免费额度已用完（2027-01-01 重置）。
- Firebase/FCM 配置缺失：本地/调试包 `getExpoPushTokenAsync` 失败，推送接收与点击跳转需正式配置后验收。
- `asks` 表未加入 `supabase_realtime` publication，问箱未读依赖显式刷新/导航节流；需要数据库迁移权限才能补齐实时事件。
- 生产数据库迁移：本机无 `~/.supabase/access-token`，`bun run db:status` 不可用。
- 搜索分页（首屏 20 条）、Web 端全量回归、>1 页评论在拉黑场景下的聚合计数等仍需后续迭代。
