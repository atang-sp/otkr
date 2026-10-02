import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Alert, Image, Text, TouchableOpacity, View } from "react-native";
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
  Home,
  LogOut,
  Mail,
  MessageCircle,
  Settings,
  Sparkles,
  User,
  X,
} from "lucide-react-native";
import type { Session } from "@supabase/supabase-js";
import type { Database } from "@otkr/types";
import { supabase } from "../utils/supabase";

type Profile = Pick<
  Database["public"]["Tables"]["profiles"]["Row"],
  "id" | "username" | "avatar_url"
>;
const AccountContext = createContext<{
  session: Session | null;
  profile: Profile | null;
}>({ session: null, profile: null });

export function AccountNavigationProvider({
  session,
  children,
}: {
  session: Session | null;
  children: ReactNode;
}) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const pathname = usePathname();
  const userId = session?.user.id;
  useEffect(() => {
    let active = true;
    if (!userId) return;
    supabase
      .from("profiles")
      .select("id, username, avatar_url")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data }) => {
        if (active) setProfile(data);
      });
    return () => {
      active = false;
    };
  }, [userId, pathname]);
  return (
    <AccountContext.Provider
      value={{ session, profile: profile?.id === userId ? profile : null }}
    >
      {children}
    </AccountContext.Provider>
  );
}

export function useAccountNavigation() {
  return useContext(AccountContext);
}

export function AccountAvatar({ size = 32 }: { size?: number }) {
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
        {(profile?.username || "U")[0].toUpperCase()}
      </Text>
    </View>
  );
}

const titles: Record<string, string> = {
  "/": "OTKr",
  "/bottles": "SP 喜好瓶子",
  "/notifications": "通知",
  "/messages": "私信",
  "/my-profile": "个人主页",
  "/settings": "设置",
  "/settings/edit-profile": "编辑个人资料",
  "/settings/blocks": "已屏蔽用户",
  "/settings/muted-tags": "屏蔽标签",
  "/settings/invites": "邀请好友",
  "/settings/reset-password": "修改密码",
  "/asks/inbox": "提问箱",
  "/create": "发布动态",
  "/bottles/templates": "选择喜好模板",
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
  const router = useRouter();
  const navigation = useNavigation("/");
  const pathname = usePathname();
  const { session } = useAccountNavigation();
  const insets = useSafeAreaInsets();
  const label = titles[pathname] || title || "OTKr";
  const isTabRoot = ["/", "/bottles", "/notifications", "/messages"].includes(
    pathname,
  );
  const buttonStyle = {
    width: 48,
    height: 48,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  };
  const backButton = (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel="返回上一页"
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
      accessibilityLabel="打开导航菜单"
      onPress={() => navigation.dispatch(DrawerActions.openDrawer())}
      style={buttonStyle}
    >
      <AccountAvatar />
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
        {isTabRoot ? menuButton : backButton}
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
        {isTabRoot ? backButton : menuButton}
      </View>
    </View>
  );
}

const menuItems = [
  { href: "/(drawer)/(tabs)", label: "首页", Icon: Home, path: "/" },
  { href: "/my-profile", label: "个人主页", Icon: User, path: "/my-profile" },
  { href: "/bottles", label: "SP 喜好瓶子", Icon: Sparkles, path: "/bottles" },
  { href: "/notifications", label: "通知", Icon: Bell, path: "/notifications" },
  { href: "/messages", label: "私信", Icon: MessageCircle, path: "/messages" },
  { href: "/asks/inbox", label: "提问箱", Icon: Mail, path: "/asks/inbox" },
  { href: "/settings", label: "设置", Icon: Settings, path: "/settings" },
] as const;

export function AccountDrawerContent(props: DrawerContentComponentProps) {
  const { session, profile } = useAccountNavigation();
  const router = useRouter();
  const pathname = usePathname();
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
            accessibilityLabel={session ? "打开个人主页" : "登录"}
            onPress={() => navigate(session ? "/my-profile" : "/login")}
          >
            <AccountAvatar size={56} />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="关闭导航菜单"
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
          {profile?.username || "欢迎来到 OTKr"}
        </Text>
        {profile?.username && (
          <Text
            numberOfLines={1}
            style={{ color: "#a1a1aa", fontSize: 15, marginTop: 4 }}
          >
            @{profile.username}
          </Text>
        )}
      </View>
      {(session
        ? menuItems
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
            {label}
          </Text>
        </TouchableOpacity>
      ))}
      {session && (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() =>
            Alert.alert("退出登录", "确定要退出当前账号吗？", [
              { text: "取消", style: "cancel" },
              {
                text: "退出登录",
                style: "destructive",
                onPress: async () => {
                  const { error } = await supabase.auth.signOut();
                  if (error) Alert.alert("退出失败", error.message);
                  else props.navigation.closeDrawer();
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
            退出登录
          </Text>
        </TouchableOpacity>
      )}
    </DrawerContentScrollView>
  );
}
