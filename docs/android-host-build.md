# OTKr 宿主机 APK 构建

在仓库根目录运行：

```bash
source ~/.config/expo-android/env.sh
bun run build:android:host
# 无需 Bun 启动器时等价：
python3 scripts/android-host/build.py
```

入口使用本机 JDK、Android SDK/NDK、Expo prebuild 和 Gradle `:app:assembleRelease`。不使用 Docker、EAS 云编译或 Expo 身份查询，不自增远端版本、不发布。版本取自当前 `mobile/app.json`。Docker 构建入口另有 `bun run build:android:local`，见 [Ubuntu Docker 构建](ubuntu-android-docker.md)。

## 一次性配置

先在当前 shell 加载 `~/.config/expo-android/env.sh`（或显式导出 `JAVA_HOME`、`ANDROID_HOME`、`ANDROID_SDK_ROOT` 和 PATH）。Node/npm/Python 3/Git 需已安装。本次生成工程要求 platform `android-36`、Build Tools `36.0.0`、NDK `27.1.12297006` 和 Gradle `9.3.1`。生成工程决定实际版本；缺失时查看日志并用本机 sdkmanager 补装，例如 `sdkmanager "platforms;android-36"`。构建入口不修改系统安装或用户全局 Bun。

在 `~/.config/otkr/android-build.json` 保存本机配置，权限必须是 0600：

```json
{
  "apiOrigin": "https://你的实际Web域名"
}
```

该地址须实际可达，并与 `mobile/eas.json` 的 preview Supabase 项目匹配。环境变量 `EXPO_PUBLIC_API_URL` 优先，其次私有 JSON 的 `apiOrigin`，再其次 preview.env。私有 JSON 可通过 `env` 对象提供三个 `EXPO_PUBLIC_*` 客户端配置。`EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` 的环境变量同样优先。只允许公开 anon 客户端密钥，拒绝 service role；不要把服务端密钥放入客户端配置。不会加载工作区的 .env 文件。

可用 `OTKR_ANDROID_CONFIG` 或 `--config /absolute/file.json` 指定其他私有配置。配置中的 `credentialsPath` 可指向项目自己的 EAS 格式 `credentials.json`，其 `android.keystore` 包含 `keystorePath`、`keystorePassword`、`keyAlias`、`keyPassword`；相对 keystorePath 按 credentials.json 所在目录解析。凭据 JSON 必须 0600。应核对目标设备上已有 APK 的证书后再安装更新。

未指定正式凭据时，入口生成并复用 **OTKr 专用本地测试签名**，保存在 `~/.local/share/otkr/android-signing/`，权限私有。它与独立 Expo 测试项目无关，不能冒充正式签名，通常无法更新正式签名的已安装 OTKr。不要为解决签名冲突卸载用户 App 或清数据；应使用获授权的空白设备/模拟器或正式凭据。

## 源码、依赖和缓存

构建当前工作区的所有 Git 已跟踪文件及未忽略的新文件，排除已删除文件；不会 fetch、checkout、commit 或改动主工作区。基准 HEAD、是否有修改、每个输入文件哈希、完整快照哈希和 tracked patch SHA-256 写入证据。包含未提交修改时明确记录 `source_dirty=true`。需要构建特定提交时，在独立 checkout 中运行该入口。

快照位于 `~/.cache/otkr-android-host/sources/<source hash>/`。依赖、生成原生工程及编译中间物均在隔离快照中。使用 preview 指定的 Bun 版本，必要时以 npm 的平台二进制包隔离安装到构建缓存；执行 `bun install --frozen-lockfile`，不更改项目依赖版本和主工作区锁文件。相同源码可复用依赖及原生编译缓存。构建会先生成 Next.js 路由类型，再自动执行根 lint/typecheck 和 mobile lint/typecheck；任一失败即停止。

默认 ABI 为 `arm64-v8a,x86_64`；可设置 `ANDROID_ABIS=arm64-v8a` 或 `x86_64`。`GRADLE_WORKERS` 默认 4；可用 `OTKR_ANDROID_BUILD_CACHE` 改变缓存目录。同一缓存有并发锁。

```bash
# 只在隔离源码内执行依赖安装和四项检查，不生成 APK
python3 scripts/android-host/build.py --checks-only
```

首次需要下载 npm/Maven/Gradle 依赖。此入口不声称 OTKr 可离线构建。私有 JSON 可设置 `nodeBin`（Node 可执行文件所在目录）和 `javaToolOptions`（例如 `-DsocksProxyHost=127.0.0.1 -DsocksProxyPort=10808`），让新终端复用已核实的 Node/Java 网络配置。未配置 javaToolOptions 时继承本次进程的 `JAVA_TOOL_OPTIONS`。不要将带密码的代理写进命令行或日志。

## 产物和失败记录

每次执行创建 `build/android/<时间-随机标识>/`，内含脱敏 `build.log`、`build-info.json`、`source-manifest.json`；成功构建另有 APK 和 `SHA256SUMS`。APK 验证包括 ZIP CRC、Manifest/DEX/resources/嵌入 JS、实际包名/版本/ABI、apksigner 签名与所选 keystore 证书一致、16KB ZIP 及原生 ELF LOAD 段对齐。构建记录保存命令、耗时、退出码、工具版本、源标识、API origin、APK 大小/哈希和证书摘要。失败返回非零，保留同目录日志，修复后重新运行入口。

`build/` 被 Git 忽略；不会归档 keystore、密码、完整配置或原始未脱敏日志。快照差异补丁和签名状态只保留在权限私有的本机缓存中。APK 自身包含公开客户端配置，分享前确认目标环境。

## 安装启动人工验证

先运行 `adb devices -l`。仅选择已获授权测试的设备；不要覆盖个人设备上的 App。当前包名为 `com.otkr.app`。

```bash
# SERIAL、APK 换为获授权设备和本次产物；已有 App 时先核对证书和升级授权
adb -s SERIAL install /absolute/path/to/OTKr-<version>-host-local.apk
adb -s SERIAL shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -p com.otkr.app
adb -s SERIAL shell pidof com.otkr.app
adb -s SERIAL logcat -d -s AndroidRuntime ReactNativeJS
```

观察首屏、启动状态、崩溃及网络配置错误，记录设备型号/API/包版本。不进行发帖、上传、删除等真实业务写入。没有合适设备时报告“未执行安装启动”，构建与签名验证不能代替设备验收。

依据：[Expo SDK 57](https://docs.expo.dev/versions/v57.0.0/)、[CNG](https://docs.expo.dev/workflow/continuous-native-generation/)、[本地 release 构建](https://docs.expo.dev/guides/local-app-production/)、[客户端环境变量](https://docs.expo.dev/guides/environment-variables/)。
