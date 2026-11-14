# pn51 Android 本地构建验证记录

验证日期：2026-10-25 至 2026-10-26，Asia/Shanghai。真实 Gradle APK 构建与交付文件复验均已通过。

## 产物

- APK：`/home/atang/workspace/otkr/build/android/OTKr-0.13.6-local-79912951.apk`，76,071,182 bytes（72.55 MiB）。
- 包名：`com.otkr.app`；版本：`0.13.6`；versionCode：`6`。
- minSdk 24，target/compile SDK 36；包含 `arm64-v8a`、`x86_64`。
- 源码提交：`79912951e3e69bb202362e37e6483bf792e6d6e8`（本次 fetch 的 origin/master）。生成原生工程后，跟踪文件与该提交一致；锁文件、app.json、eas.json 的 Git 对象已逐项核对。
- APK SHA-256：`57279990ae9c57052af519833eeb2672b3d468ffaa1a2eba041cc44cadabc3c3`。
- 签名：`debug/test`，RSA 2048，APK Signature Scheme v2。证书与本次 Expo 生成工程的公开 debug.keystore 导出证书一致；未使用正式发布密钥。
- 签名证书 SHA-256：`fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`。
- worker SHA-256：`7358f4b7f27c79c55ab30b46b90cd36793ad3e0b4889c6c57c7a2d44b4d54e48`。worker 来自当前仓库的构建脚本，应用源码来自上述提交；本地脚本修改有单独摘要记录。

同目录的 `.json` 保存源码、镜像、签名和 APK 哈希，`.apk.signing.txt` 保存证书验证输出，`.apk.badging.txt` 保存从 APK 读取的包信息。

## 已执行的命令

本次成功命令（复用第一次任务及编译缓存，最终入口退出码 0）：

```bash
cd /home/atang/workspace/otkr
EXPO_PUBLIC_API_URL=https://otkr.vercel.app HTTP_PROXY=http://127.0.0.1:10808 HTTPS_PROXY=http://127.0.0.1:10808 sg docker -c 'bun run build:android:local --resume /home/atang/.cache/otkr-android-local/20261025-234816-79912951.Rswz'
```

以后创建新任务的日常命令：

```bash
cd /home/atang/workspace/otkr
EXPO_PUBLIC_API_URL=https://otkr.vercel.app HTTP_PROXY=http://127.0.0.1:10808 HTTPS_PROXY=http://127.0.0.1:10808 sg docker -c 'bun run build:android:local'
```

新登录终端已加载 docker 组时，可以直接使用 `bun run build:android:local`。首次配置、代理、失败重试与签名限制见 [使用说明](ubuntu-android-docker.md)。默认 fetch 最新 master，因此未来任务可能使用不同提交。

## 主机与工具

- ASUS MINIPC PN51-E1，Ubuntu 26.04 LTS / resolute，x86_64，约 64 GB 内存；开始时磁盘可用约 1.7 TB。
- 保留主机 Node v22.22.1 和已有 ADB；安装 Bun 1.3.14、Ubuntu docker.io 29.1.3、containerd 2.2.2、runc 1.4.0，更新 CA 包。
- docker 服务已启用开机启动，atang 已加入 docker 组；`sg docker` 下的 Docker API、真实构建容器和产物写入均验证通过。
- APT 使用中科大 HTTPS 镜像，所有 Ubuntu Suites 保持 resolute 系列；24.04 的 noble 改写回归检查也通过。系统配置备份：`/var/backups/ubuntu-android.Tnhffyh8`。
- 保留常在线设置：`/etc/systemd/sleep.conf.d/90-always-on.conf` 与 `~/.config/powerdevilrc` 中关闭自动睡眠的配置。
- 本仓库的 Git 凭据辅助程序使用已登录的 atang-sp 账号；其他仓库的默认 GitHub 账号未切换。没有把 GitHub token 写入仓库。
- 构建镜像：`reactnativecommunity/react-native-android:v21.0`，上游摘要 `sha256:24ca7ab5a70ec0b78a81bdc5eeea5924c2531531d53971b6f2321aff08446c36`；容器内 Java 17.0.19、Node 22.14.0、Bun 1.3.14、Gradle 9.3.1。
- SDK volume：`otkr-android-sdk-24ca7ab5a70e`。包含 SDK 36/37.0，Build Tools 35.0.0/36.0.0/37.0.0，NDK 27.0.12077973/27.1.12297006，CMake 3.22.1/3.30.5。
- SDK 额外包来自校验后的官方版本归档：按 Google 仓库 XML 的大小及 SHA-1 核对，另存 SHA-256；sdkmanager 已识别，Clang 与 CMake 实际执行通过。已有可用组件保留，未完成安装目录另存备份。
- 下载代理复用 pn51 已有 `http://127.0.0.1:10808`。镜像缺失层从 Google 缓存并行下载，全部与 Docker Hub 上游摘要匹配后导入；Gradle 国内镜像包与官方 SHA-256 匹配。缓存中的准备脚本和日志保留供审查。

## 检查结果与证据

- 原始完整编译：`BUILD SUCCESSFUL in 20m 47s`，721 tasks；收尾发现 apksigner 37 的 `V2 Signer:` 输出格式与旧解析器不同，已兼容并加入两种格式回归测试。
- 修复后完整入口：`BUILD SUCCESSFUL in 5m 53s`，721 tasks（424 executed、269 from cache、28 up-to-date），签名与交付阶段成功。
- `bun test packages/api tests`：56 pass、0 fail、4246 assertions；包含 noble/resolute、混合源拒写和两种证书输出格式回归。
- 根目录与 mobile lint 均退出 0，分别有 14 / 7 条非阻断警告；两端类型检查均退出 0。
- Bash 语法、内嵌 Python 语法、ShellCheck、git diff --check 通过。
- 交付文件重新执行 apksigner、zipalign 与 aapt，退出 0；ZIP CRC 通过，包含 5 个 DEX、52 个原生库。每个原生库 ELF64 的 machine 与 ABI 一致，16 KiB ZIP 对齐通过。
- 已从最终 APK 的 bundle 确认真实 Web/API origin 与仓库 Supabase origin 被嵌入，没有用测试占位地址替代配置。

主要证据均位于 `~/.cache/otkr-android-local/`：

- 最终构建日志：`/home/atang/.cache/otkr-android-local/20261025-234816-79912951.Rswz/build.log`。
- 本次任务目录的 `previous-*` 保存前几轮日志、状态及 worker；成功后任务源码 worktree 已按入口设计移除。
- `environment-verification.json`、`checks.json`、`source-verification.json`、`network-evidence.json`。
- `delivered-apk-verification.json`、`delivered-apk-tools-verification.log`。
- `sdk-offline-install.log`、`sdk-offline-verification.log`、`sdk-downloads/` 下的官方 XML、归档、校验记录及准备脚本。

## 配置与未验证事项

`https://otkr.vercel.app` 来自生产部署校验脚本及 GitHub 成功部署记录，线上客户端 Supabase 项目与 mobile/eas.json 一致；只读 GET `/api/posts` 返回预期 405。最终 APK 也确实嵌入该配置。

但 Supabase 域名 `tgxvpgnxfztvtyqnxjvt.supabase.co` 在 Google / Cloudflare 公共 DNS 均返回 NXDOMAIN，构建完成前再次查询仍为同一结果。因此此 APK 复现现有部署配置，**不能视为登录或业务后端可用**。已向用户询问有效环境；未使用占位地址冒充可用环境，也未执行生产数据库或业务写入。

最终 `adb devices` 无设备，**未验证真机安装和运行**。这不影响本地构建环境与 APK 产物的验收。

此包是 debug 测试签名的 release variant，供内部试装；正式发布需另行配置受保护的发布 keystore。相同包名与正式签名应用不兼容时，不应擅自卸载已有应用。未下载或覆盖既有发布密钥，未推送、打标签、发布 Release、提交商店或触发 EAS 云构建。
