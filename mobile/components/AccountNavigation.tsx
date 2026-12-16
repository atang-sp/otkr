import { useLanguage } from './Language';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Alert, AppState, BackHandler, Platform, Image, Text, TouchableOpacity, View } from "react-native";
import { useNavigation, usePathname, useRouter, type Href } from "expo-router";
import {
  DrawerContentScrollView,
  type DrawerContentComponentProps,
} from "expo-router/drawer";
import { DrawerActions } from "expo-router/react-navigation";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ArrowLeft,
  Bell,
  Compass,
  Home,
  LogOut,
  Mail,
  MessageCircle,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
  X,
  Info,
  FileText,
} from "lucide-react-native";
import type { Session } from "@supabase/supabase-js";
import type { Database } from "@otkr/types";
import { supabase } from "../utils/supabase";
import { checkIsAdmin, unreadCounts } from '@otkr/api';
import { signOutAccount } from '../utils/auth';
import { bindConversationInbox } from '../utils/realtime';

type Profile = Pick<
  Database["public"]["Tables"]["profiles"]["Row"],
  "id" | "username" | "avatar_url" | "is_premium"
>;
const AccountContext = createContext<{
  session: Session | null;
  profile: Profile | null;
  isAdmin: boolean;
  unread: { notifications: number; messages: number; pendingAsks: number };
  refreshProfile: () => Promise<void>;
  refreshUnread: () => Promise<void>;
}>({ session: null, profile: null, isAdmin: false, unread: { notifications: 0, messages: 0, pendingAsks: 0 }, refreshProfile: async () => {}, refreshUnread: async () => {} });

export function AccountNavigationProvider({
  session,
  children,
}: {
  session: Session | null;
  children: ReactNode;
}) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [adminState, setAdminState] = useState<{ userId: string; isAdmin: boolean }>({ userId: '', isAdmin: false });
  const [unread, setUnread] = useState({ userId: '', notifications: 0, messages: 0, pendingAsks: 0 });
  const pathname = usePathname();
  const userId = session?.user.id;
  const unreadRequest = useRef(0);
  const lastUnreadRefresh = useRef(0);
  const unreadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshUnread = useCallback(async () => {
    if (!userId) return;
    const request = ++unreadRequest.current;
    lastUnreadRefresh.current = Date.now();
    try {
      const counts = await unreadCounts(supabase, userId);
      if (request === unreadRequest.current) setUnread({ userId, ...counts });
    } catch { /* Keep known counts and retry on focus/reconnect. */ }
  }, [userId]);
  const scheduleUnreadRefresh = useCallback(() => {
    if (!userId) return;
    if (unreadTimer.current) clearTimeout(unreadTimer.current);
    unreadTimer.current = setTimeout(() => {
      unreadTimer.current = null;
      void refreshUnread();
    }, 350);
  }, [refreshUnread, userId]);
  useEffect(() => {
    if (!userId) return;
    lastUnreadRefresh.current = 0;
    void Promise.resolve().then(() => refreshUnread());
    const channel = bindConversationInbox(supabase.channel(`account-unread:${userId}`), userId, scheduleUnreadRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${userId}` }, scheduleUnreadRefresh)
      .subscribe(status => { if (status === 'SUBSCRIBED') scheduleUnreadRefresh(); });
    const listener = AppState.addEventListener('change', status => { if (status === 'active') void refreshUnread(); });
    return () => {
      if (unreadTimer.current) { clearTimeout(unreadTimer.current); unreadTimer.current = null; }
      listener.remove();
      void supabase.removeChannel(channel);
    };
  }, [userId, refreshUnread, scheduleUnreadRefresh]);
  useEffect(() => {
    if (!userId) return;
    if (!lastUnreadRefresh.current || Date.now() - lastUnreadRefresh.current < 5_000) return;
    void Promise.resolve().then(() => refreshUnread());
  }, [pathname, refreshUnread, userId]);
  const profileRequest = useRef(0);
  const fetchProfile = useCallback(async () => {
    if (!userId) return null;
    const { data } = await supabase
      .from("profiles")
      .select("id, username, avatar_url, is_premium")
      .eq("id", userId)
      .maybeSingle();
    return data;
  }, [userId]);
  const refreshProfile = useCallback(async () => {
    if (!userId) { setProfile(null); return; }
    const request = ++profileRequest.current;
    try {
      const data = await fetchProfile();
      if (request === profileRequest.current) setProfile(data);
    } catch { /* Keep the last known profile; later screens can refresh. */ }
  }, [fetchProfile, userId]);
  useEffect(() => {
    let active = true;
    if (!userId) return;
    const request = ++profileRequest.current;
    void fetchProfile().then((data) => {
      if (active && request === profileRequest.current) setProfile(data);
    }).catch(() => {});
    void checkIsAdmin(supabase).then((allowed) => {
      if (active) setAdminState({ userId, isAdmin: allowed });
    });
    return () => {
      active = false;
    };
    // Profile and admin rights do not change while navigating; edit-profile
    // calls refreshProfile explicitly after saving.
  }, [userId, fetchProfile]);
  const isAdmin = Boolean(userId && adminState.userId === userId && adminState.isAdmin);
  return (
    <AccountContext.Provider
      value={{ session, profile: profile?.id === userId ? profile : null, isAdmin, unread: unread.userId === userId ? unread : { notifications: 0, messages: 0, pendingAsks: 0 }, refreshProfile, refreshUnread }}
    >
      {children}
    </AccountContext.Provider>
  );
}

export function useAccountNavigation() {
  return useContext(AccountContext);
}

export function AccountAvatar({ size = 32 }: { size?: number }) {
  const { t } = useLanguage();
  const { profile } = useAccountNavigation();
  const style = { width: size, height: size, borderRadius: size / 2 };
  if (profile?.avatar_url)
    return <Image source={{ uri: profile.avatar_url }} style={style} />;
  return (
    <View
      style={[
        style,
        {
          backgroundColor: "#f43f5e",
          alignItems: "center",
          justifyContent: "center",
        },
      ]}
    >
      <Text style={{ color: "#fff", fontWeight: "700", fontSize: size * 0.45 }}>
        {(profile?.username || t("U"))[0].toUpperCase()}
      </Text>
    </View>
  );
}

const titles: Record<string, string> = {
  "/": "OTKr",
  "/bottles": "SP 喜好瓶子",
  "/discover": "发现",
  "/notifications": "通知",
  "/messages": "私信",
  "/my-profile": "个人主页",
  "/search": "Search.title",
  "/settings": "设置",
  "/settings/edit-profile": "编辑个人资料",
  "/settings/blocks": "已屏蔽用户",
  "/settings/muted-tags": "屏蔽标签",
  "/settings/invites": "邀请好友",
  "/settings/reset-password": "Settings.resetPassword",
  "/asks/inbox": "提问箱",
  "/admin/reports": "Admin.reportsTitle",
  "/create": "发布动态",
  "/drafts": "Drafts.title",
  "/bottles/templates": "选择喜好模板",
  "/about": "Sidebar.about",
  "/safety": "Safety.title",
  "/login": "登录",
  "/register": "注册",
  "/forgot-password": "找回密码",
};

export function AppHeader({
  title,
  action,
}: {
  title?: string;
  action?: ReactNode;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const navigation = useNavigation("/");
  const pathname = usePathname();
  const { session, unread } = useAccountNavigation();
  const insets = useSafeAreaInsets();
  const label = titles[pathname] ? t(titles[pathname]) : title || "OTKr";
  const isTabRoot = ["/", "/bottles", "/discover", "/notifications", "/messages"].includes(
    pathname,
  );
  const isLoginLanding = pathname === "/login";
  const hasUnread = unread.notifications + unread.messages + unread.pendingAsks > 0;
  const buttonStyle = {
    width: 48,
    height: 48,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  };
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (router.canGoBack() || pathname === '/' || pathname === '/login') return false;
      router.replace(session ? '/(drawer)/(tabs)' : '/login');
      return true;
    });
    return () => listener.remove();
  }, [router,pathname,session]);
  const backButton = (
    <TouchableOpacity
      accessibilityRole="button"
      testID="navigation-back"
      accessibilityLabel={t("返回上一页")}
      onPress={() => {
        if (router.canGoBack()) router.back();
        else router.replace(session ? "/(drawer)/(tabs)" : "/login");
      }}
      style={buttonStyle}
    >
      <ArrowLeft size={24} color="#fafafa" />
    </TouchableOpacity>
  );
  const menuButton = (
    <TouchableOpacity
      accessibilityRole="button"
      testID="navigation-menu"
      accessibilityLabel={t("打开导航菜单")}
      onPress={() => navigation.dispatch(DrawerActions.openDrawer())}
      style={buttonStyle}
    >
      <AccountAvatar />
      {hasUnread && (
        <View
          style={{
            position: "absolute",
            top: 8,
            right: 8,
            width: 9,
            height: 9,
            borderRadius: 5,
            backgroundColor: "#f43f5e",
          }}
        />
      )}
    </TouchableOpacity>
  );
  const searchButton = (
    <TouchableOpacity
      accessibilityRole="button"
      testID="header-search"
      accessibilityLabel={t("Search.title")}
      onPress={() => router.push("/search")}
      style={buttonStyle}
    >
      <Search size={22} color="#fafafa" />
    </TouchableOpacity>
  );
  return (
    <View
      style={{
        paddingTop: insets.top,
        paddingLeft: insets.left,
        paddingRight: insets.right,
        backgroundColor: "#09090b",
        borderBottomWidth: 0.5,
        borderBottomColor: "#2f3336",
      }}
    >
      <View
        style={{
          minHeight: 56,
          flexDirection: "row",
          alignItems: "center",
          paddingHorizontal: 4,
        }}
      >
        {isTabRoot ? menuButton : isLoginLanding ? <View style={buttonStyle} /> : backButton}
        <Text
          numberOfLines={1}
          accessibilityRole="header"
          style={{
            flex: 1,
            color: "#fafafa",
            fontSize: 20,
            fontWeight: "700",
            marginHorizontal: 8,
            textAlign: isTabRoot ? "center" : "left",
          }}
        >
          {label}
        </Text>
        {action}
        {isTabRoot ? (!action && session ? searchButton : <View style={buttonStyle} />) : menuButton}
      </View>
    </View>
  );
}

const menuItems = [
  { href: "/(drawer)/(tabs)", label: "首页", Icon: Home, path: "/" },
  { href: "/my-profile", label: "个人主页", Icon: User, path: "/my-profile" },
  { href: "/drafts", label: "Drafts.title", Icon: FileText, path: "/drafts" },
  { href: "/bottles", label: "SP 喜好瓶子", Icon: Sparkles, path: "/bottles" },
  { href: "/discover", label: "发现", Icon: Compass, path: "/discover" },
  { href: "/notifications", label: "通知", Icon: Bell, path: "/notifications" },
  { href: "/messages", label: "私信", Icon: MessageCircle, path: "/messages" },
  { href: "/asks/inbox", label: "提问箱", Icon: Mail, path: "/asks/inbox" },
  { href: "/settings", label: "设置", Icon: Settings, path: "/settings" },
  { href: "/safety", label: "Safety.title", Icon: ShieldCheck, path: "/safety" },
  { href: "/about", label: "Sidebar.about", Icon: Info, path: "/about" },
] as const;

export function AccountDrawerContent(props: DrawerContentComponentProps) {
  const { t, errorText } = useLanguage();
  const { session, profile, isAdmin, unread } = useAccountNavigation();
  const router = useRouter();
  const pathname = usePathname();
  const drawerMenuItems = isAdmin
    ? [
        ...menuItems,
        { href: "/admin/reports", label: "Admin.reportsTitle", Icon: ShieldAlert, path: "/admin/reports" },
      ]
    : menuItems;
  const navigate = (href: Href) => {
    props.navigation.closeDrawer();
    router.navigate(href);
  };
  return (
    <DrawerContentScrollView
      {...props}
      style={{ backgroundColor: "#09090b" }}
      contentContainerStyle={{ flexGrow: 1 }}
    >
      <View
        style={{
          padding: 16,
          borderBottomWidth: 0.5,
          borderBottomColor: "#2f3336",
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t(session ? "Parity.openProfile" : "登录")}
            onPress={() => navigate(session ? "/my-profile" : "/login")}
          >
            <AccountAvatar size={56} />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t("关闭导航菜单")}
            onPress={() => props.navigation.closeDrawer()}
            style={{
              width: 48,
              height: 48,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <X size={24} color="#fafafa" />
          </TouchableOpacity>
        </View>
        <Text
          numberOfLines={1}
          style={{
            color: "#fafafa",
            fontSize: 20,
            fontWeight: "700",
            marginTop: 12,
          }}
        >
          {profile?.username || t("欢迎来到 OTKr")}
        </Text>
        {profile?.username && (
          <Text
            numberOfLines={1}
            style={{ color: "#a1a1aa", fontSize: 15, marginTop: 4 }}
          >
            {t("@")}{profile.username}
          </Text>
        )}
      </View>
      {(session
        ? drawerMenuItems
        : [
            { href: "/login", label: "登录", Icon: User, path: "/login" },
            { href: "/register", label: "注册", Icon: User, path: "/register" },
          ]
      ).map(({ href, label, Icon, path }) => (
        <TouchableOpacity
          key={href}
          accessibilityRole="button"
          accessibilityState={{ selected: pathname === path }}
          onPress={() => navigate(href as Href)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            minHeight: 60,
            paddingHorizontal: 20,
            backgroundColor: pathname === path ? "#18181b" : "transparent",
          }}
        >
          <Icon size={26} color="#fafafa" />
          <Text
            style={{
              color: "#fafafa",
              fontSize: 19,
              fontWeight: "600",
              marginLeft: 20,
            }}
          >
            {t(label)}{path === "/notifications" && unread.notifications > 0 ? ` (${unread.notifications})` : path === "/messages" && unread.messages > 0 ? ` (${unread.messages})` : path === "/asks/inbox" && unread.pendingAsks > 0 ? ` (${unread.pendingAsks})` : ''}
          </Text>
        </TouchableOpacity>
      ))}
      {session && (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() =>
            Alert.alert(t("退出登录"), t("确定要退出当前账号吗？"), [
              { text: t("取消"), style: "cancel" },
              {
                text: t("退出登录"),
                style: "destructive",
                onPress: async () => {
                  const { error } = await signOutAccount();
                  if (error) Alert.alert(t("退出失败"), errorText(error));
                  else { props.navigation.closeDrawer(); router.replace('/login'); }
                },
              },
            ])
          }
          style={{
            flexDirection: "row",
            alignItems: "center",
            minHeight: 60,
            marginTop: "auto",
            paddingHorizontal: 20,
          }}
        >
          <LogOut size={24} color="#f43f5e" />
          <Text style={{ color: "#f43f5e", fontSize: 17, marginLeft: 20 }}>
            {t("退出登录")}</Text>
        </TouchableOpacity>
      )}
    </DrawerContentScrollView>
  );
}
