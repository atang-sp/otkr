# 图片存储适配器

`src/lib/image-service.ts` 负责将图片转为 WebP、生成帖子高清/小图和头像。`src/lib/storage/` 负责上传、删除及识别本服务生成的公开 URL。新增存储方案时实现 `ImageStorage` 接口，并在 `src/lib/storage/index.ts` 中注册；帖子、头像的 Server Action 不需要直接调用供应商 SDK。

## 当前配置

| `IMAGE_STORAGE_PROVIDER` | 用途 | 所需环境变量 |
| --- | --- | --- |
| 未设置或 `supabase` | 封闭测试默认方案，使用现有公开 `posts` 桶 | `NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| `r2` | 后续可切换到 Cloudflare R2 | 上述 Supabase 变量，以及 `R2_ACCOUNT_ID`、`R2_ACCESS_KEY_ID`、`R2_SECRET_ACCESS_KEY`、`R2_BUCKET_NAME`、`R2_PUBLIC_URL` |

新增图片的对象路径以用户 ID 开头，例如 `<user-id>/posts/<uuid>-hd.webp` 和 `<user-id>/avatars/<uuid>.webp`。Supabase Storage 的上传和删除沿用登录用户的 JWT 与 RLS；不要在浏览器或仓库中放服务端密钥。公开 `posts` 桶中的图片可匿名读取，但上传和删除仍受策略约束。发布前执行数据库迁移；旧的 Supabase 图片 URL 仍可显示和删除。如未来改用 R2，设置 `IMAGE_STORAGE_PROVIDER=r2` 和五项 R2 变量，部署会运行 R2 上传、公开读取、删除检查；需要继续清理旧 R2 对象时保留相应凭据。

`scripts/check-storage.mjs` 在 Supabase 模式仅以匿名请求确认公开桶可访问，不能代替登录用户的上传/删除测试。发布后用受邀测试账号上传帖子图片和头像，检查公开 URL 内容，再删除并确认对象消失。Vercel Function 请求体上限为 4.5 MB，浏览器先将大图压缩到 3.5 MB 以下，服务端仍会生成最终 WebP 版本；服务端 Server Action 限额设为 4 MB。

Supabase Free 方案目前含 1 GB 文件存储和 5 GB 出站流量，适合封闭测试；图片量或访问量增长时检查实际用量再决定是否切换。价格以 [Supabase 官方价格](https://supabase.com/pricing)为准。Vercel 的请求上限见 [官方说明](https://vercel.com/docs/functions/limitations)。
