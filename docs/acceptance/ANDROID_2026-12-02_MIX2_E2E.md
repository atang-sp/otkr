# Android APK 全功能端到端测试报告（Xiaomi Mi MIX 2 / `v0.16.7`）

- **测试日期**：2026-12-02（CST）
- **测试设备**：Xiaomi Mi MIX 2（真机已解锁且保持亮屏：`screen_off_timeout=1800000`、`mStayOnWhilePluggedInSetting=15`）
- **安装包信息**：
  - Package：`com.otkr.app`
  - Version：`0.16.7`（`versionCode=42`，`/about` 显示构建日期 `2026-12-02`）
  - EAS Build ID：`cb357bf9-b376-47a8-8ada-5693755036db`（`preview` profile）
  - Commit：`f77fd2554d9e9c5fe43073a6c3984ae52e0d5ee6`
  - APK SHA-256：`3e24e0502ace983b4f8efb6fde1b912884140fc32c4cda1faad2be8aa9525133`
- **环境指向**：`https://otkr.vercel.app` & 生产 Supabase 项目（按 `mobile/eas.json` `preview` 环境配置）

---

## 1. 测试账号登记与基线快照

为在不退出真机既有登录态（`@atang`，管理员账号，全程严禁退出登录）的前提下覆盖双账号权限边界、通知、私信、提问箱与举报审核，后台核查并新建了专用第二个测试账号。

| 角色 | 用户名 | User ID | Email / 说明 | 凭据与基线路径（非 Git 追踪，权限 `0600`） |
| --- | --- | --- | --- | --- |
| 主测账号（真机已登录） | `@atang` | `9b36e351-5555-4bbc-8eff-86deb8219ef2` | 管理员 / `is_premium: true`；保留原生登录会话 | `/home/atang/.config/otkr/acceptance/atang-baseline-20261202.json` |
| 第二测试账号（新建） | `@otkr_e2e_b_26ecb4` | `b25afbd7-8051-4c97-a356-ecdde835a15d` | `otkr_e2e_b_26ecb4@test.otkr.local`；通过测试邀请码 `E2E84D888FA` 创建并验证登录 | `/home/atang/.config/otkr/acceptance/e2e-account-b.json` |

> 说明：后台已有历史测试账号（如 `tester_b@otkr.test`、`otkr-test-b-7ef7ddaa947e@example.invalid`、`accept_1cce4965ca@example.test`、`otkr-acceptance-85effa7ed3-a/b@example.invalid`、`atang.agent.2025/2027@gmail.com` 等），本地均无明文密码留存，因此创建了 `@otkr_e2e_b_26ecb4` 供本次及后续自动化联调复用。**所有密码、Session Token、Service Role Key 与设备序列号均不写入 Git 仓库。**

---

## 2. 静态检查与接口基线（真机测试前）

| 检查项 | 命令 / 对象 | 结果 |
| --- | --- | --- |
| API 单元测试 | `bun test packages/api tests` | **通过**：`99 pass, 0 fail, 8902 expect() calls`（20 files） |
| 移动端类型与 Lint | `mobile`: `tsc --noEmit` & `bun run lint` | **通过**：exit 0（0 errors, 18 warnings） |
| 根目录类型与 Lint | `bun run typecheck` & `bun run lint` | **通过**：exit 0（0 errors, 3 warnings） |
| 匿名未鉴权边界 | `POST /api/posts`、`POST /api/posts/media`、`DELETE /api/posts/media?url=test`、`POST /api/profile`、`GET /api/admin/reports`（`https://otkr.vercel.app`） | **通过**：全部返回 HTTP `401` |
| i18n 审计脚本 | `bun scripts/audit-i18n.mjs --check` | **失败**：`ENOENT: scandir 'src/components'`（脚本仍引用旧目录路径） |

---

## 3. 端到端全功能测试结果矩阵

### 3.1 安装、升级、深链与推送初始化

| 测试项 | 验证路径与操作 | 结果 | 实测现象与备注 |
| --- | --- | --- | --- |
| 覆盖安装与会话保留 | `adb install -r` 安装 `v0.16.7` 后冷启动 | **通过** | `versionCode=42`、`versionName=0.16.7`，`@atang` 登录态无缝保留 |
| Android 推送注册 | 冷启动日志监控 | **告警（P2）** | `registerPushNotifications` 报错 `E_REGISTRATION_FAILED: Default FirebaseApp is not initialized / googleServicesFile missing` |
| Deep Link 拉起 | `otkr://post/...`、`otkr://profile/...` 等跳转 | **部分通过（P2）** | 传入 `-p com.otkr.app` 时均正常直达路由；因设备并存旧包 `com.atang.otkr`，不指定包名时系统弹出应用选择器 |

### 3.2 首页信息流、标签与搜索

| 测试项 | 验证路径与操作 | 结果 | 实测现象与备注 |
| --- | --- | --- | --- |
| 首页双 Tab & 标签筛选 | `为你推荐`、`关注中`、`#otk` 芯片筛选与 `清除筛选` | **通过** | 正确按关注关系与标签过滤；`/tag/e2e_tag` 标签页可正常展示匹配帖子 |
| 全文与用户/标签搜索 | `/search` 测试 `帖子`/`用户`/`标签` 三个 Tab | **部分通过（P1 Bug）** | 使用系统自带 `LatinIME` 按回车可检索并返回正确结果；但使用 Mix 2 默认搜狗输入法（`com.sohu.inputmethod.sogou`）点击键盘“搜索”键及 `KEYCODE_SEARCH`/`KEYCODE_ENTER` 均无法提交搜索（`mobile/app/(drawer)/search.tsx` 仅绑定 `onSubmitEditing`，无显式“搜索”提交按钮） |

### 3.3 发帖器、多图画廊、详情互动与编辑

| 测试项 | 验证路径与操作 | 结果 | 实测现象与备注 |
| --- | --- | --- | --- |
| 文本发布与 Markdown 工具栏 | `B`/`I` 快捷插入与 `实时预览` 切换 | **通过** | 成功发布纯文本帖 `cb208182`；**存在主题对比度 Bug**：页面 `:root` 渲染为白底 `#ffffff`，而 `MarkdownContent.tsx` 硬编码浅灰正文 `#d4d4d8` 与 `#fafafa` 标题，导致正文极淡、斜体/标题几乎不可见 |
| 原生选图与多图上传发布 | `create.tsx` 相册选取 3 张图片 -> 调整顺序/移除重选 -> 点击发布 | **失败（P0 Bug）** | 本地相册选取、排序、删减 UI 正常；点击发布时第 1 张即报失败（按钮变为 `重试`，提示 `部分图片上传失败，请先重试或移除失败的图片。`），`post-media` 存储桶未收到 `@atang` 上传对象（同账号 B 使用 Node `fetch` 直传 `https://otkr.vercel.app/api/posts/media` 返回 HTTP `200`） |
| 默认可见性与多可见性发布 | 依次发布 `followers_only`（`daacb4ae`）、`mutuals_only`（`43830b14`）、`private`+NSFW（`c23a13fa`），最后发布 Q&A 恢复 `public` | **通过** | 每次重开 Composer 均正确记忆上次可见性偏好并回写 `default_post_visibility` |
| NSFW 模糊门控（点击查看） | 打开 `c23a13fa`（`is_nsfw: true`）验证门控与解锁 | **部分通过（P1 UI Bug）** | 门控拦截有效，点击 `点击查看` 后正常展示正文及标签；**视觉缺陷**：未解锁前整张卡片呈近纯黑遮罩配深灰“点击查看”文字，几乎不可辨识 |
| 点赞 / 收藏 / 收藏 Tab / 转发 / 引用 | `cb208182` 点赞、收藏、我的主页 `收藏` Tab 核验、收录与引用收录 | **通过** | 收藏帖在 `我的主页 -> 收藏` 正常出现；收录与引用弹窗发帖均正常 |
| 评论与嵌套回复删除 | 对 `cb208182` 发表一级评论与嵌套回复并删除 | **部分通过（P1 Bug）** | 新增一级/二级回复正常，删除后数据库记录已清除；但 `mobile/app/(drawer)/post/[id]/index.tsx` 删除时仅过滤 `comments` 状态而未同步更新/清理 `expandedReplies`，导致已展开的被删二级回复在界面残留直到页面卸载 |
| 帖子编辑（`/post/[id]/edit`） | 发布后 30 分钟内编辑正文并保存 | **失败（P0 Bug）** | 前端弹出 `操作失败，请重试。`；直调 RPC 确认数据库报错 `42703: column "fts" of relation "posts" does not exist`（`supabase/migrations/20261115000008_post_edit.sql` 第 32 行引用了不存在的 `fts` 列，实际全文索引列为 `search_vector`） |
| 多图画廊与灯箱（Account B 3 图帖） | 深链打开 `ff145b39`，测试轮播、`宫格浏览`/`横滑浏览` 与全屏灯箱滑动 | **部分通过（P1 UI Bug）** | 轮播（`1 / 3`）、宫格切换、灯箱翻页（`1 / 3 -> 2 / 3`）交互正常；**布局缺陷**：`GalleryLightbox`（`mobile/components/PostGallery.tsx`）底部缩略图条与大图重叠，遮挡裁剪大图下半部分 |
| 跨账号可见性 RLS 边界 | `@otkr_e2e_b_26ecb4` 在（a）未关注、（b）单向关注 `@atang`、（c）互关 三阶段读取 4 种可见性并尝试评论 `private` 帖 | **通过** | （a）仅见 `public`，评论 `private` 被 RLS 拒绝；（b）见 `public`+`followers_only`；（c）见 `public`+`followers_only`+`mutuals_only`，`private` 仍不可见 |

### 3.4 通知、私信、提问箱、屏蔽与标签屏蔽

| 测试项 | 验证路径与操作 | 结果 | 实测现象与备注 |
| --- | --- | --- | --- |
| 通知中心与跳转消红 | Account B 关注/点赞/评论/实名提问/匿名提问 -> 查看通知角标、列表与点击跳转 | **通过** | 角标实时展示（`2`），匿名提问显示为 `某位用户 向你提了一个问题`（不泄露身份），点击评论通知直达 `cb208182`，返回后角标清除 |
| 私信收发与已读回执 | Account B 发私信 -> 真机查看未读角标（`1`）-> 进入会话回复 -> Account B 读取 | **通过** | 列表未读计数准确，对方阅读后界面实时同步显示 `已读 · 22:41`，返回列表后未读角标清零 |
| 提问箱多选合并回答与历史 Tab | 勾选 1 条匿名提问 + 1 条实名提问 -> `回答选中项 (2)` 发布公开问答帖 `2d578bd3`；拒绝 `Anon Ask 2`；核对 `已回答`/`已婉拒` | **通过** | 合并问答帖正确保留匿名与实名展示；拒绝弹窗确认后转入 `已婉拒`（提供 `恢复到待回答`）；`已回答` 提供 `查看回答动态 →` |
| 匿名提问静默屏蔽与列表管理 | 对 `Anon Ask 3` 点击 `屏蔽 / 举报提问者` -> `仅静默屏蔽（不举报）` -> 验证 B 提问被 RLS 拦截 -> 打开 `已屏蔽的匿名提问` -> `解除屏蔽` | **通过** | 静默屏蔽不暴露提问者 `@username` 即可在 RLS 层阻断 B 再次提问；`已屏蔽的匿名提问` 仅展示提问片段且支持一键 `解除屏蔽` |
| 向他人提问与 `我发出的` Tab | 通过 `otkr://profile/otkr_e2e_b_26ecb4/ask` 测试破冰问题与发送，查看 `我发出的` Tab | **部分验证** | 随机破冰问题填充与提交成功（中途遇到 1 次设备 Wi-Fi DHCP 续租闪断重试后成功），`我发出的` Tab 正确列出 `致 @otkr_e2e_b_26ecb4`、`等待回复` 与 `撤回提问` 按钮（注：未实际点击 `撤回提问` 动作） |
| 设置页提问权限控制 | 在设置页依次测试 `允许匿名提问` 关闭、提问权限 `暂停接收提问`/`仅互关好友`/`所有人` 并在后台以 Account B 验证 | **通过** | 匿名关闭与 `暂停接收提问` 均在数据库 RLS 拦截；互关状态下 `仅互关好友` 允许提交；测试后已恢复 `所有人` |
| 标签屏蔽与敏感内容开关 | `/settings/muted-tags` 测试 `隐藏标签`（隐藏 B 帖）、`模糊标签`（触发 `点击查看` 遮罩）、删除标签与 `默认显示敏感内容` 开关 | **通过** | `隐藏`/`模糊` 策略均在信息流及帖子详情生效；开启 `默认显示敏感内容` 后 `833a3b52`（NSFW）自动展开，随后已恢复关闭 |
| 用户拉黑与黑名单管理 | 主页 `拉黑用户` 屏蔽 Account B -> 验证 B 无法读取 `@atang` 主页/帖子且无法发问/私信 -> `/settings/blocks` `解除屏蔽` -> 验证读权限恢复 | **通过** | 拉黑后四项互动/读取全部被 RLS 隔离，解除屏蔽后立即恢复正常访问 |

### 3.5 发现页（Discover）

| 测试项 | 验证路径与操作 | 结果 | 实测现象与备注 |
| --- | --- | --- | --- |
| 定位权限与位置隐私弹窗 | 打开 `发现` Tab，检查系统定位权限并切换 `附近的人（默认）`/`仅显示城市`/`隐藏` | **通过** | 系统权限 `ACCESS_FINE_LOCATION` & `ACCESS_COARSE_LOCATION` 已授予；隐私弹窗切换后顶部标签即时更新，测试完恢复 `附近的人` |
| 手势滑卡、撤销与快捷按钮 | 左滑跳过 `@otkr_e2e_b_26ecb4` -> 点击 `撤销跳过` -> 点击 `查看主页` -> 右滑关注 | **通过** | 左滑、`撤销跳过` 还原卡片、查看主页、右滑关注均响应正常 |
| 列表/卡片切换与筛选弹窗 | `列表`/`卡片` 模式切换；`筛选` 弹窗设置 `≥ 90%` 查看空态并点击 `清除所有筛选` | **部分通过（P2 UI 细节）** | 功能与空态提示均正常；**布局细节**：`筛选` 弹窗内距离选项 `300 公里内` 在窄屏下溢出屏幕右侧边缘 |

### 3.6 SP 喜好瓶子与原生海报分享

| 测试项 | 验证路径与操作 | 结果 | 实测现象与备注 |
| --- | --- | --- | --- |
| 官方模板填写、液体颜色与置顶 | 填报 `场景、管教关系与感官偏好`（`81d69f92`），选 `#3b82f6` 蓝色，调节刻度保存并 `置顶到主页` | **通过** | 液体水位与颜色实时渲染，保存后弹出引导弹窗；置顶状态切换为 `已置顶` |
| 分享瓶子到主页动态（`ShareBottleModal`） | 点击 `分享到主页` -> 点击 `发布动态` | **失败（P0 Bug）** | 点击 `发布动态` 必现 `分享失败：操作失败，请重试。`；根因：`ShareBottleModal` 调用 `packages/api/bottle.ts` 的 `shareBottleToFeed` 直接执行 `.from('posts').insert(...)`，因历史迁移移除 `posts` 直接 `INSERT` 策略而触发 `42501` RLS 拦截（同功能应改走支持 `user_bottle_id` 的 RPC） |
| 瓶子海报功能（`BottlePoster`） | 测试 `切换浅色海报`/`切换深色海报`、`复制分享链接`、`保存海报` 与 `分享海报` | **通过** | 浅/深色切换正常；复制链接提示 `链接已复制`；保存海报成功写入 `/sdcard/DCIM/ReactNative-snapshot-image*.png`（Scoped Storage 下无需 `READ_MEDIA_IMAGES`）；`分享海报` 成功调起 Android 原生分享面板且预览完整 |
| 同填的人与契合度对比弹窗 | Account B 填报同款模板 `81d69f92` -> 打开 `同填的人` -> 点击 `对比详情` | **通过** | 正确显示 `@otkr_e2e_b_26ecb4`，对比弹窗展示 `双向契合指数 77%`、`边界冲突项 0` 与逐项对照柱状条 |
| 自定义模板改编、编辑与归档 | 对官方模板点击 `改编模板` 保存 -> 在 `我创建的` 中点 `管理模板` 修改标题保存 -> `删除模板` 归档 | **部分通过（P2 文案问题）** | 改编、修改标题、归档移除均功能正常；**细节瑕疵**：模板编辑器中描述字段标签错误复用为 `个人简介` |

### 3.7 个人资料编辑、其他设置、举报审核台与多语言

| 测试项 | 验证路径与操作 | 结果 | 实测现象与备注 |
| --- | --- | --- | --- |
| 编辑资料文本字段与主页渲染 | `/settings/edit-profile` 更新简介、`Dom（主）`、`他 (He/Him)`、`上海`、`kinks` 标签并保存 | **通过** | 保存后 `我的主页` 正确渲染所有角色、代词、地区与标签信息 |
| 编辑资料头像裁剪与上传 | 选中 `otkr_test_1_square.png` 进入原生裁切 -> 点 `裁切` -> 点击 `保存更改` | **失败（P0 Bug）** | 裁切预览正常显示，点击 `保存更改` 后底部报错 `操作失败，请重试。`，复现与发帖器一致的 Android 原生图片上传失败问题 |
| 邀请码、关联论坛、修改密码与关于 | 依次检查 `/settings/invites`、`/settings/link-forum`（输不存在用户名）、`/settings/reset-password`（不一致校验）、`/about` | **通过** | 邀请码树（`邀请人 @agent_smoke_test`）与邀请码展示正常；关联论坛返回 `未找到此论坛用户名，或已被其他人关联。`；修改密码客户端阻断提交并弹窗 `两次密码不一致。`（未提交真实改密）；`/about` 显示 `0.16.7` & `2026-12-02` |
| 管理员举报审核台（`/admin/reports`） | Account B 举报 `cb208182` -> 审核台检查过滤 Tabs、`查看原对象` 跳转、点击 `驳回` 处置 | **通过** | 待处理举报展示完整；点击 `查看原对象` 直达原帖；点击 `驳回` 弹窗确认 `举报处置已生效。`，数据库核实更新为 `status='rejected'`、`resolution_action='dismiss'` |
| 7 国语言实时切换 | 在设置页依次切换 `English`、`日本語`、`Deutsch`、`Русский`、`Español`、`Français` 后切回 `简体中文` | **通过** | 7 种语言均即时更新页面标签并已还原为 `zh` |

---

## 4. 发现问题清单（按严重程度分级）

| 编号 | 级别 | 模块 / 路径 | 问题描述与实测根因 |
| --- | --- | --- | --- |
| **Bug #1（原生图片上传失败）** | **P0** | `mobile/app/(drawer)/create.tsx`、`mobile/app/(drawer)/settings/edit-profile.tsx`、`mobile/utils/multipart-image.ts`、`mobile/utils/server.ts` | Android `v0.16.7` 真机端选图（发帖附图 & 头像裁切后上传）均失败：`create.tsx` 显示 `重试` / `部分图片上传失败`，`edit-profile.tsx` 底部提示 `操作失败，请重试。`，未成功写入 `post-media` 存储桶；同账号通过 Node `fetch` 直传 `https://otkr.vercel.app/api/posts/media` 返回 `200`，说明问题位于客户端原生文件封装 / `expo/fetch` Multipart 上传链路。 |
| **Bug #2（编辑帖子必败 `42703`）** | **P0** | `mobile/app/(drawer)/post/[id]/edit.tsx`、`supabase/migrations/20261115000008_post_edit.sql` | 任何编辑保存均提示 `操作失败，请重试。`。后端 `public.edit_post` RPC 第 32 行 `UPDATE public.posts SET ..., fts = to_tsvector(...)` 引用了不存在的 `fts` 列（表实际列为 `search_vector`），导致 PostgreSQL 报错 `42703`。 |
| **Bug #3（瓶子分享到动态必败 `42501`）** | **P0** | `mobile/components/ShareBottleModal.tsx`、`packages/api/bottle.ts` | 点击 `分享到主页 -> 发布动态` 必现 `分享失败：操作失败，请重试。`。`shareBottleToFeed()` 仍直接调用 `client.from('posts').insert(...)`，在生产 RLS 移除直接插入权限（改由 `publish_post` / `create_post_v2` RPC 创建帖子）后恒定被 `42501` 拒绝。 |
| **Bug #4（搜狗输入法无法提交搜索）** | **P1** | `mobile/app/(drawer)/search.tsx` | 搜索页仅依赖 `TextInput` 的 `onSubmitEditing`，页面无显式搜索提交按钮；Mix 2 默认搜狗输入法点击键盘“搜索”及 `KEYCODE_SEARCH`/`KEYCODE_ENTER` 均无法触发搜索（切换至 `LatinIME` 按回车正常）。 |
| **Bug #5（删除嵌套评论 UI 残留）** | **P1** | `mobile/app/(drawer)/post/[id]/index.tsx` | 删除嵌套回复时数据库删除成功，但前端仅更新 `comments` 而未清理已展开的 `expandedReplies`，导致被删回复在页面退出前持续残留显示。 |
| **Bug #6（浅/深主题混搭与低对比度）** | **P1** | `mobile/global.css`、`mobile/components/MarkdownContent.tsx`、NSFW 门控与多处详情列表 | `:root` 内容区在真机上渲染为纯白底 `#ffffff`，而顶部导航/底栏/抽屉为黑底，且 `MarkdownContent.tsx` 硬编码浅色前景（`#d4d4d8`/`#fafafa`），致使帖子 Markdown 正文极淡、斜体/标题几乎隐形；另外未展开的 NSFW 门控卡片整卡近黑背景配深灰 `点击查看`、关注/粉丝列表缺少次要信息、私信头像占位圈对比度偏低。 |
| **Bug #7（灯箱底部缩略图裁剪遮挡大图）** | **P1** | `mobile/components/PostGallery.tsx`（`GalleryLightbox`） | 全屏查看多图灯箱时，底部缩略图栏覆盖/裁剪了主图下半部分显示区域。 |
| **Bug #8（i18n 审计脚本路径失效）** | **P2** | `scripts/audit-i18n.mjs` | 运行 `bun scripts/audit-i18n.mjs --check` 报错 `ENOENT: scandir 'src/components'`，脚本目录未随 App Router 重构同步更新。 |
| **Bug #9（其余轻度体验与文案问题）** | **P2** | 推送配置、深链包名、`discover.tsx`、`template-editor.tsx`、主/次按钮对比度 | ① 启动推送报错 `googleServicesFile missing`；② 设备同装 `com.atang.otkr` 导致未指定包名的 `otkr://` 触发选择器；③ 发现页筛选弹窗 `300 公里内` 超出右边界；④ 瓶子模板编辑器描述标签文案错误显示为 `个人简介`；⑤ 对比弹窗底部粉色按钮白色文字及未读提问提示条浅色对比度偏弱。 |

---

## 5. 数据清理与基线还原核对

测试结束后已执行全量清理并对齐 `/home/atang/.config/otkr/acceptance/atang-baseline-20261202.json` 核查：

- **Account B & 测试交互清理**：删除今日产生的测试帖子（含 Account B 与 `@atang` 发布的全部测试帖）、评论、点赞、收藏、转发、私信会话、提问、通知（含匿名提问产生的 `actor_id=null` 通知）、举报记录、偏好瓶子填写、自定义测试模板及 `post-media` 存储桶测试对象。核查统计：`postsSince=0`、`asksSince=0`、`commentsSince=0`、`likesSince=0`、`bottlesToday=0`、`templatesToday=0`、`reportsSince=0`、`notifsSince=0`、`storageBPosts=0`。
- **Account B 账号保留状态**：`@otkr_e2e_b_26ecb4` 账号本身保留在后台（`accountBExists=true`）且无测试残留数据，便于后续回归复测。
- **`@atang` 基线还原**：`user_settings`（`show_sensitive: false`、`default_post_visibility: 'public'`、`locale: 'zh'`）与 `follows`（仅保留既有粉丝 `7ead1f2d -> 9b36e351`）、`blocks`（空）100% 匹配基线；`profiles` 字段全部还原（注：`profiles.bio` 在数据库 `validate_profile_write` 触发器下规范化为 `''`，基线快照为 `null`，其余字段完全一致）。
- **真机端还原**：已清除 `/sdcard/Pictures/OTKrTest/` 与 `/sdcard/DCIM/ReactNative-snapshot-image*.png` 并触发 MediaScanner 刷新，系统默认输入法已恢复为 `com.sohu.inputmethod.sogou/.SogouIME`，App 返回首页且 `@atang` 登录态保持完好。
