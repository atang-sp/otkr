import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Supabase Auth 中间件
 * 作用：
 * 1. 自动刷新用户 Session（保持登录状态）
 * 2. 保护需要登录的路由，未登录时跳转到 /login
 */
export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // 刷新 session（重要：不要在此处写任何其他逻辑）
  const { data: { user } } = await supabase.auth.getUser();

  // 受保护的路由列表：未登录时重定向到 /login
  const protectedPaths = ["/feed", "/upload", "/profile", "/settings", "/invites"];
  const isProtected = protectedPaths.some((path) =>
    request.nextUrl.pathname.startsWith(path)
  );

  if (isProtected && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("redirect", request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  // 已登录用户访问 /login 或 /invite 时跳回首页
  if (user && (request.nextUrl.pathname === "/login")) {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = "/";
    return NextResponse.redirect(homeUrl);
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    // 排除静态文件和 API 路由，只对页面路由生效
    "/((?!_next/static|_next/image|favicon.ico|api/).*)",
  ],
};
