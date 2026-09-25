# OTKr MVP Roadmap

## 1. 🏗️ 前端基础骨架搭建（进行中/已初步完成）
- [x] 初始化 Next.js (App Router) + TypeScript 项目
- [x] 配置 Tailwind CSS + shadcn/ui
- [ ] 搭建通用的 Layout（导航栏、侧边栏、移动端适配）

## 2. 🗄️ 数据库与后端服务架构配置
- [x] 配置 Supabase 环境
- [x] 设计核心表结构：Users (Profiles), Posts, Invites, Likes, Follows
- [ ] 完善表结构：加入 `is_banned` 字段以支持“连坐机制”
- [x] 配置基础 RLS (Row Level Security) 权限控制

## 3. 🔒 严格邀请制鉴权系统开发
- [x] 完善 Auth 注册链路：通过 Database Trigger 严格校验邀请码（无效则阻断注册）
- [x] 在注册成功后自动核销邀请码，并绑定 `invited_by` 上下游关系
- [x] 实现连坐封禁逻辑（RPC 接口：封禁某人时，一并封禁其邀请注册的所有下线）
- [x] 搭建前端 Auth 页面（登录、注册带邀请码输入）与 Server Actions

## 4. ☁️ 降本极致化：图片存储与压缩 Pipeline
- [x] 将图片处理与存储适配器分离，封闭测试使用 Supabase Storage，保留 R2 适配器供后续切换
- [x] 引入 `sharp` 在服务端实现图片强制 WebP 转换和分辨率限制
- [x] 数据库保存 `image_url` 与 `compressed_image_url`

## 5. 🖼️ 前端核心体验开发
- [ ] 实现瀑布流图片 Feed (Masonry Layout) 组件
- [ ] 实现发帖界面（支持图片拖拽上传与标签输入）
- [ ] 完善个人主页（展示个人帖子、点赞数、关注者）
- [ ] 内容过滤：基于 NSFW 标记的遮罩效果 (Content Warning)

## 6. 💳 核心商业化逻辑闭环
- [ ] 跑通 Patreon API 认证 或接入其他免受网关风控的订阅体系
- [ ] 基于 VIP 权限控制上传图片的体积和发帖频次限制
- [ ] 免费/付费 UI 隔离与引导页面
