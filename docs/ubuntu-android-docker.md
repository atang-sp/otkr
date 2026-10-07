# Ubuntu 24.04 国内网络下构建 Expo Android APK

脚本：[`scripts/ubuntu-android-docker.sh`](../scripts/ubuntu-android-docker.sh)。
在 Ubuntu 24.04 项目根目录执行，默认先配置系统，再用 Docker 构建。宿主机无需安装 Android SDK、Java 或 Node；需要已有 Python 3、CA 证书和 sudo 权限。未安装 Docker 时使用 Ubuntu 的 `docker.io` 包，已有 Docker 保留。

```bash
# 普通 Expo 项目：APP_DIR 默认是当前目录
sudo bash scripts/ubuntu-android-docker.sh

# 本仓库的 Expo 应用在 mobile；安装依赖仍从仓库根目录进行
sudo env APP_DIR=mobile bash scripts/ubuntu-android-docker.sh
```

此工具按本次要求使用 npm 和本地 Gradle，执行时会修改挂载目录中的依赖、npm 锁文件、package.json 和 Android 原生工程。建议在独立副本中使用；OTKr 现有 Bun/EAS 云构建流程继续适用。

本仓库另提供独立构建入口，自动 fetch 最新 `origin/master`、创建构建 worktree、使用 Bun 1.3.14 冻结安装依赖，并加载 `preview` 的应用环境变量。它只运行构建，不修改 APT 或重启 Docker，不要求 Expo 登录：

```bash
EXPO_PUBLIC_API_URL='https://你的实际Web域名' bun run build:android:local
```

原生发帖、图片上传和资料编辑需要已部署的 Next.js API。构建入口优先使用当前 Bash 导出的 `EXPO_PUBLIC_API_URL`，否则读取最新 master 的 `preview.env`；缺少地址、使用占位符或非 HTTPS origin 时会在创建构建任务前退出。可以在自己的私有 Bash 配置中导出真实地址，之后直接运行 `bun run build:android:local`。服务器必须与 APK 使用同一个 Supabase 项目。

原有 `bash scripts/build-android-local.sh` 也转到同一入口，使用 Docker 中的 SDK，而不是 EAS 的宿主机 `--local` 构建。

这条命令默认生成包含 `arm64-v8a,x86_64` 的 APK，可供 ARM64 手机与 x86_64 模拟器安装。若仅用于手机，可设置 `ANDROID_ABIS=arm64-v8a` 减小文件。成功后复制到 `build/android/OTKr-<version>-local-<commit>.apk`，同时保存 `.json` 构建记录；日志与状态记录在 `~/.cache/otkr-android-local/`，`latest-run` 文件指向最近一次构建目录。下载缓存在该目录的 `download-cache` 中复用；成功后移除临时 worktree，失败时保留源码供排查。它会执行真实本地编译；GitHub Actions 与 EAS 的自动触发规则不受影响。

每个任务使用固定的容器构建脚本副本，避免运行途中修改构建脚本影响任务收尾。失败且源码仍对应最新 `master` 时，可用 `bun run build:android:local --resume <构建目录>` 复用已有工程进行重试。

通用脚本仍默认 npm，也可通过 `PACKAGE_MANAGER=bun` 使用主机 Bun 的只读挂载；sudo 时可设置 `BUN_BINARY` 为绝对路径。`ANDROID_ABIS` 可限制构建架构；`GRADLE_WORKERS` 默认 4。可通过 `ANDROID_CACHE_DIR` 将 Bun/npm/Gradle 缓存放在构建目录之外，供不同构建复用。SDK 使用按镜像 ID 区分的 `otkr-android-sdk-*` Docker volume 持久保存，自动继承镜像内 SDK。输出 APK 前执行 `apksigner verify` 验证签名。

## APT 和 Docker 镜像配置

脚本同时探测阿里云、清华、中科大镜像，通过 noble/noble-security 元数据及最多 1 MiB 包索引采样，选择本次采样最快的候选。识别 amd64/i386 与 ubuntu-ports 架构，修改 `/etc/apt/sources.list.d/ubuntu.sources` 的 `URIs`，保留 DEB822 的其他字段和签名校验。可通过 `APT_MIRROR` 指定完整 HTTPS 仓库 URL。

这里也将 security 条目改为国内源。镜像同步有延迟，需要最快安全更新的服务器可保留官方 security 源。[清华 Ubuntu 镜像说明](https://mirrors.tuna.tsinghua.edu.cn/help/ubuntu/)

Docker 默认添加 `https://docker.m.daocloud.io`，合并原有 `daemon.json` 配置和镜像列表，校验成功后重启 Docker。支持 `DOCKER_MIRRORS` 传入逗号分隔的多个 HTTPS Docker Hub 加速器地址。公开加速器的可用性、限流及镜像覆盖随时间变化，不能保证公共服务高可用；自有代理可用于访问源站。[DaoCloud 官方说明](https://github.com/DaoCloud/public-image-mirror)

腾讯云的 `https://mirror.ccs.tencentyun.com` **仅支持腾讯云内网**，所以默认不添加。若虚拟机确实位于其网络内：

```bash
sudo env DOCKER_MIRRORS=https://mirror.ccs.tencentyun.com,https://docker.m.daocloud.io \
  bash scripts/ubuntu-android-docker.sh --setup-only
```

[腾讯云官方限制说明](https://cloud.tencent.com/document/product/1207/45596)

配置备份保存在 `/var/backups/ubuntu-android.*`，目录仅 root 可访问；系统配置阶段失败时恢复修改前的源与 Docker JSON。新安装的软件包保留。构建失败不撤销已成功完成的系统配置。重启 Docker 可能中断运行中的容器。

## Bash 与 Docker daemon 的 HTTP 代理

先在当前 Bash 中导出代理。`HTTPS_PROXY` 常同样是 **http://** URL，HTTPS 通过 HTTP CONNECT 隧道传输。地址必须从 Ubuntu 虚拟机可达；`127.0.0.1` 指虚拟机自身，代理在物理宿主机时需改为宿主机可达的 IP。

```bash
export HTTP_PROXY='http://127.0.0.1:7890'
export HTTPS_PROXY="$HTTP_PROXY"
export NO_PROXY='localhost,127.0.0.1,::1,mirrors.aliyun.com,mirrors.tuna.tsinghua.edu.cn,mirrors.ustc.edu.cn,docker.m.daocloud.io,m.daocloud.io,mirror.ccs.tencentyun.com'
export http_proxy="$HTTP_PROXY" https_proxy="$HTTPS_PROXY" no_proxy="$NO_PROXY"

sudo --preserve-env=HTTP_PROXY,HTTPS_PROXY,NO_PROXY \
  env APP_DIR=mobile bash scripts/ubuntu-android-docker.sh
```

这些变量适用于当前 Bash 及其子进程。需要每次开启 Bash 都生效时，将相同 export 行写入 `~/.bashrc`，再执行 `source ~/.bashrc`。若使用带用户名、密码的代理，应从权限为 600 的私有文件读取变量，避免将凭据写入仓库或命令历史。

仅在 Bash 导出变量不会修改由 systemd 启动的 Docker daemon。脚本读取这些变量，并在 Engine 23+ 的 `/etc/docker/daemon.json` 中合并如下内容，文件权限设为 600，随后重启 daemon：

```json
{
  "registry-mirrors": ["https://docker.m.daocloud.io"],
  "proxies": {
    "http-proxy": "http://127.0.0.1:7890",
    "https-proxy": "http://127.0.0.1:7890",
    "no-proxy": "localhost,127.0.0.1,docker.m.daocloud.io,m.daocloud.io"
  }
}
```

未传入代理时保留 Docker 已有代理；停止使用代理时需主动删除自己配置的 `proxies` 字段并重启 Docker。已有 systemd 代理需在其原配置位置取消。[Docker daemon 代理文档](https://docs.docker.com/engine/daemon/proxy/)

## 单独运行 Docker 构建

系统配置一次即可；以后可以使用下面的命令重复构建。脚本内的 `docker run` 同时传递代理，并将其转为 Gradle 的 Java 代理属性、缓存下载、使用调用者 UID/GID 写入文件，并暂时替换宿主机 SDK 路径。Linux `--network host` 让容器能够连接虚拟机本地代理。[Gradle 代理文档](https://docs.gradle.org/current/userguide/networking.html)

```bash
sudo --preserve-env=HTTP_PROXY,HTTPS_PROXY,NO_PROXY \
  env APP_DIR=mobile bash scripts/ubuntu-android-docker.sh --build-only
```

下面是无代理时可单独使用的简版 `docker run`，在 Expo 应用根目录执行；需要代理时使用上面的完整脚本：

```bash
docker run --rm --init --network host \
  --user "$(id -u):$(id -g)" \
  -v "$PWD:/workspace" -w /workspace \
  -e CI=1 -e HOME=/tmp/android-build-home \
  -e GRADLE_USER_HOME=/tmp/android-build-gradle \
  -e npm_config_registry=https://registry.npmmirror.com \
  reactnativecommunity/react-native-android:v21.0 \
  bash -euc '
    mkdir -p "$HOME" "$GRADLE_USER_HOME"
    npm install --no-audit --no-fund
    npx --no-install expo prebuild --platform android --no-install --skip-dependency-update react-native,react
    cd android
    bash ./gradlew assembleRelease --no-daemon --console=plain
  '
```

APK 保留在宿主机 `<APP_DIR>/android/app/build/outputs/apk/release/`，带 flavor 的工程在 `apk/<flavor>/release/`。缓存位于项目根目录 `.android-docker-cache/`，请将其加入你使用的项目的忽略规则；不要提交缓存或代理配置。

镜像预装 SDK、NDK、Java 和 Node，但项目要求的具体版本仍可能需要额外下载。默认固定 `v21.0`，可用 `ANDROID_IMAGE` 指定兼容版本或 digest；若拉取被拒绝，换用可访问的 Docker Hub 镜像源或自有代理。[构建镜像源码](https://github.com/react-native-community/docker-android)

Expo 使用 `CI=1` 禁用交互，应用仍需具备可无交互解析的 app 配置及 Android 包名。缺失必要配置时失败退出，不会自动登录 Expo。Release APK 的签名取决于项目 Gradle 配置：正式分发前需配置自己的 release keystore；文件名包含 release 不代表正式发布签名。[Expo CLI](https://docs.expo.dev/more/expo-cli/)
