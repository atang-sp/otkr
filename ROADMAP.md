# OTKr MVP Roadmap

> Web 与原生移动端的功能对齐及重构，按 [双端重构计划](MOBILE_WEB_PARITY.md) 推进（2026-10-03 源码核对）。下方为历史 MVP 路线图，勾选状态不代表移动端已实现或通过双端验收。

## 1. 🏗️ 前端基础骨架搭建（已完成）
- [x] 初始化 Next.js (App Router) + TypeScript 项目
- [x] 配置 Tailwind CSS + shadcn/ui
- [x] 搭建通用的 Layout（导航栏、侧边栏、移动端适配）

## 2. 🗄️ 数据库与后端服务架构配置（已完成）
- [x] 配置 Supabase 环境
- [x] 设计核心表结构：Users (Profiles), Posts, Invites, Likes, Follows
- [x] 完善表结构：加入 `is_banned` 字段以支持“连坐机制”
- [x] 配置基础 RLS (Row Level Security) 权限控制
- [x] 拓展社交生态表：Comments（评论）, Reposts（转发/收录）, Asks（提问箱）, Notifications（通知）

## 3. 🔒 严格邀请制鉴权系统开发（已完成）
- [x] 完善 Auth 注册链路：通过 Database Trigger 严格校验邀请码（无效则阻断注册）
- [x] 在注册成功后自动核销邀请码，并绑定 `invited_by` 上下游关系
- [x] 实现连坐封禁逻辑（RPC 接口：封禁某人时，一并封禁其邀请注册的所有下线）
- [x] 搭建前端 Auth 页面（登录、注册带邀请码输入）与 Server Actions

## 4. 🛡️ 社区安全与风控闭环（已完成）
- [x] 开发 `blocks` 表与拉黑逻辑，实现双向阻断（取关、隐藏主页）
- [x] 防视奸机制：被拉黑后无法访问对方主页、无法发送私信和提问
- [ ] 举报系统：开发 `reports` 表与涉黄违规内容的管理后台 (待推进)

## 5. ☁️ 降本极致化：图片存储与压缩 Pipeline（已完成）
- [x] 将图片处理与存储适配器分离，封闭测试使用 Supabase Storage，保留 R2 适配器供后续切换
- [x] 引入 `sharp` 在服务端实现图片强制 WebP 转换和分辨率限制
- [x] 数据库保存 `image_url` 与 `compressed_image_url`

## 6. 🖼️ 前端核心体验开发（极度完善）
- [x] 实现瀑布流图片 Feed (Masonry Layout) 组件
- [x] 实现发帖界面（支持图片上传与标签输入）
- [x] 完善个人主页（原创/收录帖子、粉丝与关注、主页资料展示）
- [x] 圈内身份名片：增加 Role, Pronouns, Location, Kinks 标签并支持前端修改
- [x] 提问箱系统（Ask Box），支持匿名与实名双向互动
- [x] 实时端到端私信聊天室（Supabase Realtime WebSocket 驱动）
- [x] 内容过滤：基于 NSFW 标记的敏感遮罩效果 (Content Warning)
- [x] 纯长文/经验贴分享支持（允许无图发帖，支持图文/长文双模式与富文本 Markdown 排版、实时预览、专享阅读排版）

## 7. 💳 核心商业化逻辑闭环（待推进）
- [ ] 跑通 Patreon API 认证 或接入其他免受网关风控的订阅体系
- [ ] 基于 VIP 权限控制上传图片的体积和发帖频次限制
- [ ] 免费/付费 UI 隔离与引导页面


## 8. 🚀 下一阶段核心特性：生态与安全增强 (v1.1 & v2.0)

### 8.1 强力避雷与过滤系统 (Tag Muting & Content Warning)
- [x] **数据库设计**: 在 `user_tag_prefs` 独立表中新增 action (mute/blur) 和 tag 映射记录，支持高效扩展。
- [x] **查询与过滤**: 调整瀑布流获取帖子的 API 端点，在服务端通过 `&&` (overlaps) 原生过滤掉包含屏蔽标签的 Post。
- [x] **内容遮罩 (NSFW Blur)**: 对带有敏感警告标签的内容，前端默认渲染毛玻璃效果，需用户主动点击确认后展示原始图片。
- [x] **偏好设置页**: 新增用户设置中心 `/settings`，提供直观的 Tag 屏蔽和敏感内容展示偏好管理 UI。

### 8.2 细粒度帖子隐私控制 (Per-post Privacy)
- [x] **数据库设计**: `Posts` 表增加 `visibility` 字段（枚举：`public`, `followers_only`, `mutuals_only`, `private`）。
- [x] **RLS 安全策略重构**: 强化 Supabase 的 Row Level Security 策略。针对 `followers_only` 和 `mutuals_only` 的帖子，在策略中 Join `Follows` 表校验实时单/双向关注状态，确保数据从数据库层即被隔离。
- [x] **发布器增强**: 发帖组件 (Composer) 增加可见度选择下拉框，并支持记忆用户上次的发布偏好。
- [x] **隐私标识 UI**: 在信息流和详情页中，为受限可见的帖子添加显眼的标识（如锁形图标、互关图标），极大提升创作者的安全感。

### 8.3 串联与接龙生态 (Tumblr-style Reblog Chains)
- [x] **数据结构升级**: 突破单纯的 `Reposts` 关联表，在 `Posts` 表引入 `parent_post_id` (直接父节点) 和 `root_post_id` (源节点)，以支持树状结构的“带评论转发 (Quote Reblog)”。
- [x] **转发交互**: 前端实现转发模态框，用户在收录图片的同时，可以撰写自己的感想、热评并添加新标签。
- [x] **UI 渲染重构**: 在瀑布流和详情页中实现嵌套样式的 UI 组件，逐层展示转发链条上的用户评论（类似 Tumblr 的堆叠块 UI），激发社区二次创作。

### 8.4 创作者保护与激励机制 (Creator Protection & Incentives)
- [x] **防盗图机制 (前端)**: 针对帖子图片组件实现全局防护，禁用右键菜单 (`onContextMenu`) 和拖拽操作 (`onDragStart`)。
- [x] **服务端动态水印**: 扩展已有的 `sharp` 图片处理 Pipeline。在服务端压缩转换为 WebP 存入 Supabase Storage 前，将发帖人的 Username 或特定标识作为半透明水印合成到图片边缘，增加盗图开盒成本。
- [ ] **创作者商业化探索**: 允许用户在个人主页挂载第三方赞赏链接（如 Patreon, Buy Me a Coffee），后期探索“打赏解锁专属图集”功能，形成优质内容生产的正向闭环。

### 8.5 UGC 互动属性瓶子系统 (Interactive Kink Bottle Builder)
- [x] **数据结构设计**: 在 Supabase 中设计 `bottle_templates` (模板表，存储分类与标签配置) 和 `user_bottles` (用户涂色结果表)，支持 JSONB 格式的高效存储。
- [x] **官方预设与自定义 (Builder)**: 前端实现“瓶子生成器”。提供 2-3 套官方预设模板（如纯小圈 SP 模板、BDSM 进阶模板），同时支持用户自定义分类、创建专属标签并生成独立模板。
- [x] **动态涂抹交互 (Framer Motion)**: 开发带丝滑动画的 SVG 互动瓶子组件，用户可通过滑动/点击改变瓶子内“液面高度”，并自定义液体颜色。
- [x] **个人主页展示与社交契合度**: 在用户主页新增 [属性瓶子] Tab。系统基于 JSON 数据自动计算访客与主页主人的“XP 契合度 / 重合标签”并进行视觉高亮。
- [x] **病毒式传播与一键海报**: 引入 `html-to-image`，支持一键将用户的瓶子网格、ID 及专属链接渲染成精美海报，方便在信息流及其他社交媒体进行分享。


## 2026-10-03 Web / Expo / RN 续接核验

本次实现与自动验证以 [最新验收证据](docs/acceptance/LATEST_2026-10-03.md) 和 [逐项矩阵](docs/acceptance/mobile-web-parity.md) 为准。旧勾选不代表真实双端或 Android 真机验收。新增九份迁移未应用生产，工作树未提交，本次不正式发版；真实账号、设备、历史公开媒体迁移和 master APK 尚缺，续接 goal 保持 active。
