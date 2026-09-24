# 初创项目服务选型与成本速查

核对日期：2026-09-25。本文供 `otkr` 后续选型时查阅；价格、免费额度和条款会变，采购或上线前以链接中的官方页面为准。下表的“项目状态”仅依据本仓库代码和 `RELEASE.md` 已记录的部署事实，不代表已检查各服务商账号。

## 这些服务分别解决什么问题

| 服务 | 作用与适用场景 | `otkr` 当前状态 | 价格与边界（核对时） |
| --- | --- | --- | --- |
| [Claude](https://claude.com/pricing) | 辅助写代码、分析问题和文档；Claude Code 是开发工具，网站运行本身不需要订阅 Claude。若产品调用模型 API，需另算 API 费用。 | 无法从仓库判断个人订阅情况；不是运行依赖。 | 个人 Pro 按月付约 **$20/月**，有使用限制；税费和地区价格可能不同。 |
| [Supabase](https://supabase.com/pricing) | 托管 PostgreSQL、用户认证、权限规则、API 和文件存储。 | **已接入**：数据库、Supabase Auth、RLS；图片新流程使用 R2。 | Free 为 $0，含 500 MB 数据库、50,000 月活跃用户等；空闲约 1 周可暂停，免费层没有自动备份。Pro 从 $25/月起。 |
| [Vercel](https://vercel.com/pricing) | 部署和运行网站、提供域名入口、构建与函数计算。 | **已接入**：生产项目和 GitHub Actions 发布流程。 | Hobby $0，**只允许个人、非商业用途**；商业化前需核对并选择合适方案。Pro 起价 $20/月，含 $20 资源用量额度，超额或增加团队席位可能另收费。参见 [Hobby 条款](https://vercel.com/docs/plans/hobby)。 |
| [Namecheap](https://www.namecheap.com/domains/registration/gtld/com/) | 注册和续费域名；域名注册商与 DNS 托管商可以不同。 | 仓库无法确认现有域名是否在 Namecheap 购买。 | “$12/年”只能作示例。以 `.com` 为例，核对时首年促销价和续费价不同，续费标价约 **$18.48/年**，部分订单另有 ICANN 费用；实际按域名和结算页计算。 |
| [Stripe](https://stripe.com/pricing) | 接收付款、结账、订阅和支付相关管理；只有开始收费时才需要。 | **未接入**；当前没有支付流程。 | 美国标准线上本地银行卡示例为 **2.9% + $0.30/笔**，不是单独 2.9%；跨境、换汇、支付方式及所在国家/地区可能改变费率。 |
| [GitHub](https://github.com/pricing) | 托管 Git 代码、代码审查、Issues 和 Actions 自动构建/发布。 | **已接入**：仓库和 Actions 工作流。 | Free 可用；私有仓库 Actions 有免费分钟和存储额度，超出后可能计费，公开仓库标准 Actions 分钟免费。参见 [Actions 计费](https://docs.github.com/en/billing/concepts/product-billing/github-actions)。 |
| [Resend](https://resend.com/pricing) | 发送注册确认、找回密码等事务邮件；也可用于其他邮件场景。 | **已配置**：作为 Supabase Auth 的自定义 SMTP；见 `RELEASE.md`。 | Free $0，当前为 **3,000 封/月、100 封/天**；还要受 Supabase Auth 自身发送速率限制。 |
| [ProductBridge](https://productbridge.io/pricing) | 收集用户反馈、投票、路线图、更新日志和客服信息。 | **未接入**；有真实用户反馈量时再评估。 | Free $0，含 **1 个反馈板**、公开路线图和更新日志；更多板和自动归集等在付费方案。 |
| [Clerk](https://clerk.com/pricing) | 提供现成注册、登录、用户管理和认证组件。 | **未接入**；当前已有 Supabase Auth，接入 Clerk 意味着重新设计/迁移认证。 | Hobby $0，最多 50,000 **月留存用户（MRU）**/应用；MRU 与 Supabase 的 MAU 口径不同，部分功能需付费。 |
| [Cloudflare DNS](https://www.cloudflare.com/plans/) | 管理域名的 DNS 记录，将网站、邮件和图片域名指向对应服务；注册域名不等于配置 DNS。 | 架构文档有规划；仓库不能证明 DNS 已托管在 Cloudflare。 | Free 方案含 DNS；这**不等于 R2 对象存储已开通**。 |
| [PostHog](https://posthog.com/product-analytics) | 统计访问、注册、留存、漏斗等产品行为，用于判断功能是否被使用。 | **未接入**。 | 产品分析每月前 **100 万事件**免费；其他产品和超额事件分别计费。收集前先确定事件和隐私需求。 |
| [Sentry](https://sentry.io/pricing/) | 捕获前后端异常、堆栈和追踪信息，帮助定位线上故障。 | **未接入**。 | Developer $0，限 **1 位用户**，页面列出每月 **5,000 条错误**额度；团队功能另有付费方案。 |
| [Upstash Redis](https://upstash.com/pricing/redis) | 托管 Redis，适合限流、短期缓存、验证码或队列等需要快速读写的场景。 | **未接入**；先确认具体性能或限流需求。 | Free $0，当前含 **256 MB、每月 50 万命令、10 GB 带宽**；升级到按量付费会改变计费方式。 |
| [Pinecone](https://www.pinecone.io/pricing/) | 托管向量检索，适合语义搜索、推荐和 RAG 等已有向量数据的功能。 | **未接入**；当前功能没有此依赖。 | Starter 免费但有限额；扩大用量或生产级能力可能需要 Builder（$20/月）或 Standard（最低 $50/月用量）等方案。向量化所用模型可能另收费。 |

## `otkr` 还需要清单外的 Cloudflare R2

[Cloudflare R2](https://developers.cloudflare.com/r2/get-started/) 是图片对象存储，和 Cloudflare DNS 是两项不同服务。项目中的图片上传代码已使用 R2 的 S3 API；生产发布仍要求在 Vercel Production 保存 `R2_ACCOUNT_ID`、`R2_ACCESS_KEY_ID`、`R2_SECRET_ACCESS_KEY`、`R2_BUCKET_NAME`、`R2_PUBLIC_URL`，见 `RELEASE.md`。未配置前，图片上传与公开读取的发布检查无法通过。

R2 的 Standard 存储每月免费额度当前为 **10 GB-month 存储、100 万次 A 类操作、1,000 万次 B 类操作**；超出额度计费，出站流量本身免费。开通 R2 需完成订阅结算流程，免费月额度不代表无需付款方式。生产图片地址应使用绑定存储桶的 HTTPS 自定义域名；`r2.dev` 是受限的开发地址。参见 [R2 价格](https://developers.cloudflare.com/r2/pricing/)、[开通](https://developers.cloudflare.com/r2/get-started/)、[公开访问](https://developers.cloudflare.com/r2/buckets/public-buckets/)。

## 如何理解“总月成本约 $20”

这只是**个人开发阶段、所有其他服务均处在免费额度内**的简化估算，不能作为初创公司上线预算。

- **开发工具**：如果个人订阅 Claude Pro，约 $20/月；这不是网站的运行成本。
- **域名**：如需自有域名，按年支付注册和续费费用；折成月成本也应计入，续费价可能高于首年促销价。
- **生产运行**：商业用途不能以 Vercel Hobby 的 $0 作为长期预算。若采用 Vercel Pro，单其起价就约 $20/月；加上 Claude Pro，已经约 **$40/月**，还未计域名和超额用量。
- **用量与交易**：Supabase、Resend、R2、Actions、分析和监控均有额度或套餐边界；Stripe 收费随实际交易增加。免费层也可能有暂停、限制或功能缺口。
- **新增服务**：Clerk 与现有 Supabase Auth 功能重叠；Upstash、Pinecone、PostHog、Sentry、ProductBridge 均应在出现相应需求后再接入，接入本身也有维护成本。

因此，做预算时分别列出：**固定订阅 + 域名年费折月 + 用量超额 + 支付手续费**。每次准备上线收费、扩大测试人数或开通新服务时，重新核对上述官方价格及当前账单。
