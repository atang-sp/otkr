# OTKr — 社区架构文档

**OTKr** 是一个面向海外（及中英文双语）Spanko / SM 亚文化圈的 UGC 图片社区 MVP。
旨在解决现有平台（如 Bdsmlr）体验差、Bug 多、服务器成本极高及法律风险大的痛点。

**品牌理由**：OTK（Over The Knee）是 Spanko 亚文化的核心标志性词汇，在中英文圈子均可秒懂。对圈外人而言是无法解读的缩写，完美规避支付/平台关键词审查。

平台特性：**主打图文瀑布流（无原生视频），弱长文，注重视觉和浏览体验**。

## 核心商业与产品逻辑

1. **目标用户**：海外纯小圈（Spanko 及相关亚文化）爱好者。
2. **注册机制**：**严格邀请制（Invite-only）**，且采用“连坐机制”。极大降低灰产、机器爬虫及非法 UGC 内容带来的法律风险。
3. **盈利模式**：**订阅制（Freemium）** + 规避高风险网关。
   - **免费用户**：每月限制发图量，仅允许上传压缩标清图片。
   - **VIP 用户**：解锁无限量发帖、高清大图浏览及更高阶权限。
4. **支付通道方案**：
   - 首选：Patreon / SubscribeStar API 认证（利用第三方平台收单，将涉黄封禁风险转嫁给平台）。
   - 备选：基于 BTCPay Server 的加密货币支付，或 CCBill 等海外成人网关。

## 开源竞品与技术路线取舍分析

在项目初期，我们评估了目前主流的 Fediverse（联邦宇宙）开源替代方案，最终决定**放弃直接使用开源系统，选择从零自研 (Build from Scratch)**。以下是详细的取舍分析：

### 1. 联邦宇宙开源方案评估
*   **Mastodon (长毛象)**
    *   **架构**: Ruby on Rails + React
    *   **优点**: 极度稳定，生态系统完善，拥有优秀的“内容警告 (CW)”机制。
    *   **缺点**: 侧重于类似 Twitter 的时间线文字流，不适合主打图片的社区；架构极其沉重，依赖 Postgres/Redis/Sidekiq，服务器维护成本极高。
*   **Pixelfed**
    *   **架构**: PHP (Laravel) + Vue
    *   **优点**: 视觉体验极佳，类似 Instagram，完美契合主打图片的社区。
    *   **缺点**: 开发进度较慢，底层 UI 耦合度高，较难高度定制。
*   **Misskey**
    *   **架构**: Node.js/TypeScript (NestJS) + Vue 3
    *   **优点**: 全栈 TS 架构极度现代化；内置极佳的 NSFW 内容隐藏和打码机制；互动性强。
    *   **缺点**: 默认 UI 偏向二次元且较为繁杂，对于追求极简的欧美用户不够友好。

### 2. 最终决定：为什么选择“自研手搓”？
以上三个开源项目虽然优秀，但都带有一个巨大的“历史包袱”——**ActivityPub 协议**。
为了实现分布式跨站通信，这些系统在数据库架构和后台任务上极其复杂。
对于一个**严格邀请制、封闭的小圈社区**，我们根本不需要与其他服务器互联。引入联邦宇宙不仅会大幅拉高初期云服务器账单，还会让后期的二次开发（如接入订阅制）变得举步维艰。

因此，最极客、最省钱、且 100% 掌握控制权的做法是：**弃用联邦协议，使用现代 Serverless 栈从零开发轻量级 MVP**。

## 最终技术架构选型（降本增效核心）

为了将个人开发者的服务器流量（Egress）和存储成本压缩到极致，采用以下现代 Serverless 架构：

### 1. 客户端与组件库 (Client)

> 状态核对（2026-12-04）：本仓库只有一个客户端实现 **Expo / React Native**（`mobile/`），
> Web 版是同一套代码的 `expo export --platform web` 产物。`src/app` 下的 Next.js 站点
> 只承载 8 个 `/api` 路由、CORS 中间件和一条到 Expo Web 的跳转，不再是 UI 层。
> 下文的 Next.js / shadcn/ui 描述仅保留为历史选型背景。

- **客户端**: **Expo (SDK 57) + React Native + expo-router**，同时导出到 Android / Web
- **UI & 样式**: **nativewind**（Tailwind 语法）+ 自建组件（`mobile/components`），未使用 shadcn/ui
- **数据访问**: 统一走 `@otkr/api`（Supabase JS 的 RLS 客户端），页面只做展示；
  读取结果经 `mobile/hooks/useQuery.ts` 共享缓存，避免每次 focus 重复请求
- **布局**: 瀑布流 (Masonry) 是核心浏览模式

### 2. 后端与数据库 (Backend & DB)
- **BaaS (后端即服务)**: **Supabase**
  - 自带 PostgreSQL 数据库。
  - 开箱即用的 Auth (支持邮箱鉴权)。
  - RLS (行级安全策略) 完美解决数据权限控制（比如私密内容只有邀请用户可见）。

### 3. 存储与分发 (Storage & CDN)
- **对象存储**: 封闭测试使用 **Supabase Storage** 的公开 `posts` 桶；图片处理与存储适配器分离，可通过 `IMAGE_STORAGE_PROVIDER` 切换到 **Cloudflare R2**。
  - Supabase 免费额度适合小规模测试；图片流量增加后可比较 R2 等对象存储的费用和迁移成本。
- **CDN 与缓存**: 当前图片使用 Supabase Storage 的公开地址；后续按流量需求评估 Cloudflare。

### 4. 数据处理 (Data Processing)
- **图片极速压缩**:
  - 用户上传图片时，后端强制通过 `sharp` 等库将图像转换为 **WebP** 格式。
  - 限制最大宽度（如 1080px），将原始图片体积压缩高达 90% 以上。

## MVP 阶段开发路线图

- [ ] 搭建前端基础骨架（Next.js + shadcn/ui）
- [ ] 配置 Supabase 并设计核心表结构（Users, Posts, Invites）
- [ ] 搭建后台 Auth 系统（优先实现**邀请码连坐机制**）
- [ ] 跑通 Cloudflare R2 的图片上传与 WebP 压缩 Pipeline
- [ ] 实现前端瀑布流图片 Feed (Masonry)
- [ ] 跑通 Patreon API / 付费会员逻辑
