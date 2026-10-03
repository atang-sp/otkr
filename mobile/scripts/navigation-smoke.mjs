import { translate } from '../../packages/i18n/index.ts';
// Browser regression for the Expo mobile UI, using mocked auth/data only.
// Start Expo Web with EXPO_PUBLIC_SUPABASE_URL=https://placeholder.supabase.co
// and EXPO_PUBLIC_SUPABASE_ANON_KEY=placeholder_key, then run with Bun.
// Playwright can be installed separately and supplied via PLAYWRIGHT_MODULE.
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdir } from "node:fs/promises";
const t = (value) => translate('zh', value);
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const baseUrl = process.env.MOBILE_BASE_URL || "http://localhost:8083";
const artifactDir =
  process.env.MOBILE_ARTIFACT_DIR || join(tmpdir(), "otkr-navigation-smoke");
await mkdir(artifactDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_EXECUTABLE,
  headless: true,
  args: ["--no-sandbox"],
});
try {
  const user = {
    id: "11111111-1111-4111-8111-111111111111",
    aud: "authenticated",
    role: "authenticated",
    email: "navigation@example.invalid",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  };
  const token = [
    btoa(JSON.stringify({ alg: "HS256", typ: "JWT" })),
    btoa(
      JSON.stringify({
        sub: user.id,
        exp: Math.floor(Date.now() / 1000) + 86400,
      }),
    ),
    "test-signature",
  ].join(".");
  const session = {
    access_token: token,
    refresh_token: "mock-refresh",
    expires_in: 86400,
    expires_at: Math.floor(Date.now() / 1000) + 86400,
    token_type: "bearer",
    user,
  };
  const profile = {
    id: user.id,
    username: t("navigation_test_with_a_long_username"),
    avatar_url: null,
    bio: "Mobile navigation preview",
    role: "",
    pronouns: "",
    location_region: "",
    kinks: [],
  };
  const post = {
    id: "22222222-2222-4222-8222-222222222222",
    author_id: user.id,
    caption: "A test post that opens its detail page when tapped.",
    title: "",
    tags: ["preview"],
    visibility: "public",
    created_at: "2026-10-02T00:00:00Z",
    profiles: profile,
    likes_count: 0,
    reposts_count: 0,
    comments_count: 0,
    trail_ids: [],
  };
  let errors = [];
  async function prepare(width, authenticated = true) {
    const context = await browser.newContext({
      viewport: { width, height: 851 },
      isMobile: true,
      hasTouch: true,
    });
    await context.route('**/parity-api.example.invalid/**', async route => route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type', 'Access-Control-Allow-Methods': 'POST,DELETE,OPTIONS' }, contentType: 'application/json', body: JSON.stringify({ data: { id: post.id } }) }));
    await context.route("**/placeholder.supabase.co/**", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      let data = [];
      if (url.pathname.includes("/auth/v1/user")) data = { user, ...user };
      else if (url.pathname.includes("/auth/v1/token")) data = session;
      else if (url.pathname.includes('/user_settings')) data = { user_id: user.id, locale: 'zh', default_post_visibility: 'public', show_sensitive: false };
      else if (url.pathname.includes("/profiles")) {
        const requested = url.searchParams.get('username');
        const selected = requested === 'eq.other-user' ? { ...profile, id: '33333333-3333-4333-8333-333333333333', username: 'other-user' } : profile;
        data = req.headers().accept?.includes("object") ? selected : [selected];
      }
      else if (url.pathname.includes("/posts"))
        data = req.headers().accept?.includes("object") ? post : [post];
      else if (
        url.pathname.includes("/conversations") &&
        req.headers().accept?.includes("object")
      )
        data = {
          id: "chat-test",
          participant1_id: user.id,
          participant2_id: "other-user",
          participant1: profile,
          participant2: { username: t("Other User") },
        };
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });
    if (authenticated)
      await context.addInitScript(
        (value) =>
          localStorage.setItem(
            "sb-placeholder-auth-token",
            JSON.stringify(value),
          ),
        session,
      );
    const page = await context.newPage();
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.log("RUNTIME", e.message);
    });
    page.on("console", (m) => {
      if (
        m.type() === "error" &&
        /not handled|No route|Cannot|Error:/.test(m.text())
      )
        errors.push(m.text());
    });
    await page.goto(baseUrl, {
      waitUntil: "domcontentloaded",
      timeout: 120000,
    });
    return { page, context };
  }
  async function chrome(page) {
    await page
      .getByRole("button", { name: t("返回上一页"), exact: true })
      .waitFor({ state: "visible" });
    await page
      .getByRole("button", { name: t("打开导航菜单"), exact: true })
      .waitFor({ state: "visible" });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "horizontal overflow",
    );
  }
  async function menu(page, label) {
    await page
      .getByRole("button", { name: t("打开导航菜单"), exact: true })
      .click();
    await page.getByRole("button", { name: t(label), exact: true }).click();
    await page.waitForTimeout(450);
    await chrome(page);
  }
  const { page, context } = await prepare(393);
  await page.getByRole("tab", { name: t("For You") }).waitFor();
  await chrome(page);
  await page.getByRole("tab", { name: t("For You") }).click();
  await page.getByText(post.caption, { exact: true }).waitFor();
  await page.screenshot({ path: join(artifactDir, "home.png") });
  await menu(page, "个人主页");
  await page.getByText(t("编辑个人资料"), { exact: true }).waitFor();
  await page.waitForTimeout(500);
  assert(
    (await page.getByText(t("编辑个人资料"), { exact: true }).boundingBox()).y <
      250,
    "profile edit button should be in header",
  );
  await page.screenshot({ path: join(artifactDir, "profile.png") });
  await page.getByRole("button", { name: t("返回上一页"), exact: true }).click();
  await page.getByRole("tab", { name: t("For You") }).waitFor();
  console.log("PASS home → profile → back");
  await page.getByText(post.caption, { exact: true }).click();
  await page.getByText(t("Comments"), { exact: true }).waitFor();
  await chrome(page);
  assert.equal(
    await page
      .getByRole("button", { name: t("查看动态详情"), exact: true })
      .count(),
    0,
    "detail post should not push itself",
  );
  await menu(page, "设置");
  await page.getByText(t("Edit Profile"), { exact: true }).click();
  await page.getByRole("button", { name: t("保存个人资料") }).waitFor();
  await chrome(page);
  await page.getByRole("button", { name: t("返回上一页"), exact: true }).click();
  await page.getByText(t("Edit Profile"), { exact: true }).waitFor();
  console.log("PASS post → menu → settings → edit → back");
  for (const label of ["SP 喜好瓶子", "通知", "私信", "提问箱", "首页"])
    await menu(page, label);
  await page.getByRole("button", { name: t("发布动态"), exact: true }).click();
  await page.getByRole("button", { name: t("Publish Post"), exact: true }).waitFor();
  await chrome(page);
  await page
    .getByPlaceholder(t("Mobile.postPlaceholder"))
    .fill("Mock navigation regression post");
  await page.getByRole("button", { name: t("Publish Post"), exact: true }).click();
  await page.getByText(t("Comments"), { exact: true }).waitFor();
  await page.getByRole("button", { name: t("返回上一页"), exact: true }).click();
  await chrome(page);
  assert.equal(
    await page.getByPlaceholder(t("Mobile.postPlaceholder")).count(),
    0,
    "published composer must leave navigation history",
  );
  console.log("PASS all drawer destinations and compose");
  await context.close();
  const narrow = await prepare(320);
  await menu(narrow.page, "个人主页");
  await narrow.page.getByText(t("编辑个人资料"), { exact: true }).waitFor();
  await chrome(narrow.page);
  await narrow.page.waitForTimeout(500);
  await narrow.page.screenshot({ path: join(artifactDir, "profile-320.png") });
  await narrow.page.getByRole("tab", { name: t("喜欢"), exact: true }).click();
  await narrow.page.getByText(translate("zh", "Mobile.emptyTab", { tab: t("Profile.likesTab") }), { exact: true }).waitFor();
  await narrow.page
    .getByText(t("编辑个人资料"), { exact: true })
    .scrollIntoViewIfNeeded();
  await narrow.page.goto(`${baseUrl}/profile/other-user`, {
    waitUntil: "domcontentloaded",
  });
  await narrow.page.getByText(t("Follow"), { exact: true }).waitFor();
  await chrome(narrow.page);
  await narrow.page.waitForTimeout(500);
  await narrow.page.screenshot({
    path: join(artifactDir, "other-profile-320.png"),
  });
  const followBounds = await narrow.page
    .getByText(t("Follow"), { exact: true })
    .boundingBox();
  assert(
    followBounds.x >= 0 && followBounds.x + followBounds.width <= 320,
    "follow action must fit narrow screen",
  );
  await narrow.page.goto(`${baseUrl}/my-profile`, {
    waitUntil: "domcontentloaded",
  });
  await narrow.page.getByText(t("编辑个人资料"), { exact: true }).waitFor();
  await narrow.page
    .getByRole("button", { name: t("返回上一页"), exact: true })
    .click();
  await narrow.page.getByRole("tab", { name: t("For You") }).waitFor();
  console.log(
    "PASS empty profile tab, other profile buttons, and authenticated deep link back fallback",
  );
  await menu(narrow.page, "设置");
  await narrow.page.getByText(t("Muted Tags"), { exact: true }).click();
  await chrome(narrow.page);
  await narrow.context.close();
  console.log("PASS 320px profile and settings");
  const anon = await prepare(393, false);
  await anon.page.getByText(t("Welcome Back"), { exact: true }).waitFor();
  await chrome(anon.page);
  await menu(anon.page, "注册");
  await anon.page
    .getByRole("button", { name: t("返回上一页"), exact: true })
    .click();
  await anon.page.getByText(t("Welcome Back"), { exact: true }).waitFor();
  await anon.page.goto(`${baseUrl}/my-profile`, {
    waitUntil: "domcontentloaded",
  });
  await anon.page.getByText(t("Welcome Back"), { exact: true }).waitFor();
  await chrome(anon.page);
  await anon.context.close();
  console.log("PASS logged-out menu and protected profile deep link");
  const logout = await prepare(393);
  await menu(logout.page, "个人主页");
  await logout.page.evaluate(() => {
    localStorage.removeItem("sb-placeholder-auth-token");
    const channel = new BroadcastChannel("sb-placeholder-auth-token");
    channel.postMessage({ event: "SIGNED_OUT", session: null });
    channel.close();
  });
  await logout.page.getByText(t("Welcome Back"), { exact: true }).waitFor();
  await logout.page
    .getByRole("button", { name: t("返回上一页"), exact: true })
    .click();
  await logout.page.getByText(t("Welcome Back"), { exact: true }).waitFor();
  await logout.context.close();
  console.log("PASS signing out clears authenticated navigation history");
  assert.deepEqual(errors, []);
  console.log("PASS no runtime navigation errors");
} catch (error) {
  const page = browser.contexts().at(-1)?.pages().at(-1);
  if (page) { await page.screenshot({ path: join(artifactDir, 'failure.png') }); console.log('MOCK UI AT FAILURE', await page.locator('body').innerText()); }
  throw error;
} finally {
  await browser.close();
}
