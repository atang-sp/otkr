This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

服务作用、`otkr` 当前接入情况及成本边界见 [初创项目服务选型与成本速查](./STARTUP_STACK.md)。
图片存储的接口、环境变量与迁移步骤见 [图片存储适配器](./STORAGE.md)。

## Getting Started

依赖与脚本统一用 Bun（仓库里只有 `bun.lock`，`package-lock.json` 已移除并被忽略）：

```bash
bun install          # 安装依赖
bun run dev          # Next.js API 服务（/api 路由 + CORS）
bun test             # 单元测试（packages/api、tests）
bun run typecheck    # 根项目类型检查（不含 mobile）
cd mobile && bunx expo start   # Expo 客户端（Android / Web）
cd mobile && bunx tsc --noEmit # 移动端类型检查
```

界面（Web 与原生）都在 `mobile/`，`src/app` 只提供 8 个 `/api` 路由与到 Expo Web 的跳转。

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
