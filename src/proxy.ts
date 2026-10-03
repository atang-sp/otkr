import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const handleI18nRouting = createMiddleware(routing);

/**
 * Next.js 16 Proxy
 * 作用：
 * 1. 处理 next-intl 多语言路由重定向与头信息
 * 2. 自动刷新 Supabase Auth Session
 * 3. 保护受限路由，未登录重定向至 /[locale]/login
 * 4. 已登录用户访问 /[locale]/login 或 /[locale]/register 时重定向至 /[locale]
 */
export async function proxy(request: NextRequest) {
  // 1. 先执行 next-intl 路由处理
  const response = handleI18nRouting(request);

  // 如果 next-intl 进行了重定向（例如 / -> /en），直接返回
  if (response.headers.get("location")) {
    return response;
  }

  // 2. 初始化 Supabase SSR Client，与 response cookies 联动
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
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // 3. 验证并刷新 session
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // 4. 解析当前语言与去掉语言前缀的相对路径
  const pathname = request.nextUrl.pathname;
  const segments = pathname.split("/").filter(Boolean);
  const pathLocale = routing.locales.find((l) => l === segments[0]);
  const currentLocale = pathLocale || routing.defaultLocale;
  const pathnameWithoutLocale = pathLocale
    ? `/${segments.slice(1).join("/")}`
    : pathname;

  const isPublicRoute =
    pathnameWithoutLocale === "/login" ||
    pathnameWithoutLocale === "/register" ||
    pathnameWithoutLocale === "/forgot-password" ||
    pathnameWithoutLocale === "/reset-password" ||
    pathnameWithoutLocale === "/auth/callback";

  // 5. 未登录用户重定向到对应的 /[locale]/login
  if (!isPublicRoute && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = `/${currentLocale}/login`;
    loginUrl.search = "";
    loginUrl.searchParams.set(
      "redirect",
      `${request.nextUrl.pathname}${request.nextUrl.search}`
    );
    const redirectResponse = NextResponse.redirect(loginUrl);
    response.cookies.getAll().forEach((cookie) => {
      redirectResponse.cookies.set(cookie.name, cookie.value, cookie);
    });
    return redirectResponse;
  }

  // 6. 已登录用户访问 /login 或 /register 时重定向回主页 /[locale]
  if (
    user &&
    (pathnameWithoutLocale === "/login" ||
      pathnameWithoutLocale === "/register")
  ) {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = `/${currentLocale}`;
    homeUrl.search = "";
    const redirectResponse = NextResponse.redirect(homeUrl);
    response.cookies.getAll().forEach((cookie) => {
      redirectResponse.cookies.set(cookie.name, cookie.value, cookie);
    });
    return redirectResponse;
  }

  return response;
}

export const config = {
  matcher: [
    // 排除静态文件、图片优化、favicon 和常见静态扩展名
    "/((?!api(?:/|$)|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
