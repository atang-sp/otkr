# Android APK 全功能回归验收报告（Xiaomi Mi MIX 2 / `v0.16.8`）

- **测试日期**：2026-12-03（CST）
- **测试设备**：Xiaomi Mi MIX 2（USB ADB 已解锁亮屏）
- **安装包信息**：
  - Package：`com.otkr.app`
  - Version：`0.16.8`（`versionCode=44`，`/about` 页面实测显示 `版本号: 0.16.8`、`构建日期: 2026-12-03`）
  - EAS Build ID（`preview`）：`0ceb96ad-f6cd-4b1b-a04d-935302bf302f`（`appBuildVersion: 44`）
  - EAS Build ID（`production` AAB）：`6ce70a0b-3451-46af-8022-cb7da9faceb4`（`appBuildVersion: 45`）
  - Commit / Tag：`63f24fa0ee3ad34179dbc47392cbbb4ad317168b` / `v0.16.8`
  - APK SHA-256：`698394b7172edd8eee37085684e243bb1a4b6b5b3a5c8c7892cb201a331b74fa`
- **环境指向**：`https://otkr.vercel.app` & 生产 Supabase 项目（已应用迁移 `20261203000001_fix_edit_post_fts.sql`，58/58 校验通过）

---

## 1. 测试账号与基线说明

- **主测账号（真机保持登录态，全程未退出）**：`@atang`（`9b36e351-5555-4bbc-8eff-86deb8219ef2`，管理员）
- **第二测试账号（复测双账号交互与隔离）**：`@otkr_e2e_b_26ecb4`（`b25afbd7-8051-4c97-a356-ecdde835a15d`，凭据仅存于 `/home/atang/.config/otkr/acceptance/e2e-account-b.json`）

---

## 2. Bug #1–#9 回归验收结果（`v0.16.7` -> `v0.16.8`）

| 原问题编号 | 严重度 | 验证路径与真机实测结果 | 状态 |
| --- | --- | --- | --- |
| **Bug #1（原生多图发帖 + 头像上传失败）** | **P0** | ① Composer 选取 JPG (`600x600`) + PNG (`800x1000`) + WebP (`1000x600`) 3 图发布帖子 `86dc3913-b44b-4109-886b-528808d867ea`，`正在上传第 3/3 张图片…` 后发布成功，Storage 生成 6 个 `hd/sd.webp`；② `/settings/edit-profile` 选取并原生裁切头像，点击 `保存更改` 上传成功并写入 `profiles.avatar_url`（`...1796312190272-72360c14-43a3-4e04-a2c1-a7ab46d4af7f.webp`）；③ Vercel 生产 `POST` & `DELETE /api/posts/media` 返回 `200`（`{"data":{"deleted":2}}`）。 | **已修复通过** |
| **Bug #2（编辑帖子 `42703`）** | **P0** | 发布后 30 分钟内进入 `/post/[id]/edit`，修改正文与新增标签 `edited_mix2` 并点击 `保存修改`，弹窗显示 `帖子已更新。`，详情页实时展示 `已编辑`；DB 核实 `edited_at` 更新且 `post_edit_history` 新增 1 条历史记录。 | **已修复通过** |
| **Bug #3（瓶子分享到动态 `42501`）** | **P0** | 填报 `场景、管教关系与感官偏好` 并点击 `分享到主页 -> 发布动态`，弹窗提示 `已分享：喜好瓶子已分享到主页动态。`，DB 核实创建帖子 `91863c5a-b6e6-4aab-a1f4-804f699322e8`（`user_bottle_id=4b8305ea-022d-4684-bc8f-ca1efa44173d`）。 | **已修复通过** |
| **Bug #4（搜狗输入法无法提交搜索）** | **P1** | 保持系统默认 `com.sohu.inputmethod.sogou/.SogouIME`，在 `/search` 输入 `otk` 后点击输入框右侧玫瑰色 `搜索` 提交按钮，立即收起键盘并返回匹配帖子、`用户`、`标签` 结果。 | **已修复通过** |
| **Bug #5（删除嵌套回复 UI 残留）** | **P1** | 对新发帖子添加一级评论 `ParentCmt` 与二级回复 `NestedReplyDel`，在当前详情页直接删除 `NestedReplyDel`，不离开、不刷新页面，UI 立即移除被删二级回复且保留父评论 `ParentCmt`。 | **已修复通过** |
| **Bug #6（浅/深主题混搭与低对比度）** | **P1** | 首页、抽屉、搜索、发帖/预览、编辑、帖子详情、私信、通知、个人主页、粉丝列表、提问箱、设置、关于、举报审核台全部统一 `#09090b` 纯暗色背景；Markdown 粗/斜体正文可读；NSFW `敏感内容 / 点击查看` 门控卡片与私信字母占位头像对比度清晰。 | **已修复通过** |
| **Bug #7（灯箱底部缩略图重叠裁剪大图）** | **P1** | 打开 3 图帖灯箱滑至第 2 张竖图（`800x1000`），主图完整展示，底部 3 张缩略图不再与主图重叠裁剪。（注：竖屏底部仍有较多未使用黑色区域，见下方新发现 P2） | **重叠已修复（含 P2 布局待优化）** |
| **Bug #8（i18n 审计脚本路径失效）** | **P2** | `bun scripts/audit-i18n.mjs --check` 通过（`[]`，退出码 0），`/post/[id]/edit` 标签占位文本已纳入 i18n。 | **已修复通过** |
| **Bug #9（细节体验与文案）** | **P2** | ① 发现页筛选弹窗 `300 公里内` 已换行无右边界溢出；② `改编模板` 描述字段标签已修复为 `说明`；③ `BottleComparisonModal` 底部 `针对此瓶子提问` 玫瑰色按钮对比度清晰。其余：① `preview` 构建仍打印非致命日志 `googleServicesFile missing / E_REGISTRATION_FAILED`（未配 FCM 文件）；② `adb shell am start -a VIEW -d "otkr://bottles" -p com.otkr.app` 直达，设备若共存 `com.atang.otkr` 未指定包名仍会弹系统选择器。 | **核心 3 项已修复（2 项环境配置保持现状）** |

---

## 3. 全功能核心链路复验（`v0.16.8` 真机实测）

- **信息流与 NSFW 门控**：Account B 发布公开 NSFW 帖 `539d50e0-48a1-4ba6-8107-d4e92b71901a` 后，真机 `为你推荐` 下拉刷新立即出现该帖；初始显示 `敏感内容 / 点击查看`，点击后正常展开 `Account B NSFW Title` / `Account B NSFW Feed Check`。
- **点赞 / 收藏 / 宫格画廊**：帖子详情点赞计数、收藏切换正常；画廊在 `横滑浏览` 与 `宫格浏览` 间切换正常。
- **通知、私信与匿名提问**：通知 Tab 实时展示角标 `1` 与 `某位用户 向你提了一个问题`（不泄露提问者身份）；私信列表角标 `1`、头像占位圈清晰，会话内回复 `Ack from Mix2` 即时发送。
- **管理员举报审核台（`/admin/reports`）**：Account B 提交举报后，审核台完整展示 `待处理` 卡片及详情，`驳回` 处置弹窗确认正常生效。
- **深链与会话保持**：`otkr://bottles`（`-p com.otkr.app`）直达喜好瓶子页；升级覆盖安装至测试结束全程保留 `@atang` 登录态。

---

## 4. 本轮新发现问题清单

| 编号 | 级别 | 模块 / 路径 | 问题描述与实测根因 |
| --- | --- | --- | --- |
| **New-P1（瓶子填写页标签黑字不可见）** | **P1** | `mobile/components/PreferenceBottleGrid.tsx`（由 `mobile/app/(drawer)/bottles/[id].tsx` 调用） | 进入模板填写瓶子页面（如 `场景、管教关系与感官偏好`）时，瓶身 SVG、顶部文字与 `选择液体颜色:` 可见，但分组标题（`互动场景`）及每个瓶子下方名称、`%`、`−`/`+` 几乎黑底黑字。根因：`PreferenceBottleGrid.tsx` 第 88/89/96/117 行同时写了 `style={{ color: textColor }}` 与 `className="text-foreground ..."`；当 `bottles/[id].tsx` 未传入 `textColor`（`undefined`）时，内联 `color: undefined` 覆盖了 Tailwind 前景色，回落为 Android 默认黑色。`我的喜好` 海报预览（`BottlePoster.tsx`）因显式传入 `textColor` 所以正常。 |
| **New-P2（灯箱底部缩略图条未贴底）** | **P2** | `mobile/components/PostGallery.tsx`（`GalleryLightbox`） | 在 Mix 2 18:9 竖屏下查看多图灯箱（2/3 竖图）时，缩略图条虽然不再遮挡主图，但停留在屏幕中段（约 `y=1076..1206`），下方保留了约 900px 空白黑色区域。 |

---

## 5. 数据清理与真机状态还原核对

- **数据库与存储桶清零**：已删除本轮产生的所有测试帖子（含关联点赞、收藏、评论与编辑历史）、`user_bottles`（`@atang` 与 Account B 各 1 条）、私信消息与会话、匿名提问、举报、通知，以及 6 个 `post-media` 测试图片对象和 1 个 `posts` 头像测试对象。核查统计：`posts=0`、`asks=0`、`user_bottles=0`、`messages=0`、`reports=0`、`notifications=0`、`storage=0`（2026-12-03 14:00Z 之后新增记录全清零）。
- **`@atang` 资料还原**：已将 `profiles.avatar_url` 还原为基线 `null`（`role: null`、`pronouns: null`、`location_region: null`、`kinks: []` 均对齐基线）。
- **Mix 2 设备还原**：已删除 `/sdcard/Pictures/OTKrTest` 与 `/sdcard/ui.xml`，系统默认输入法已恢复为 `com.sohu.inputmethod.sogou/.SogouIME`，App 保持在前台首页且 `@atang` 会话完好。
