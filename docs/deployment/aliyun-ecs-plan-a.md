# 部署手册：Plan A（阿里云 ECS 公网 IP + 安卓 APK）

适用环境：阿里云深圳 ECS，Ubuntu 22.04，2 vCPU / 2 GiB / 40 GiB，公网 IP `47.115.148.30`。
域名未备案期间全部走 IP + 业务端口：API `:8001`，媒体存储 MinIO `:9000`。

## 1. 阿里云安全组（入方向）

控制台 → ECS → 实例 → 安全组 → 配置规则 → 入方向 → 手动添加：

| 端口 | 协议 | 授权对象 | 用途 |
| --- | --- | --- | --- |
| 22 | TCP | 你的出口 IP（或临时 `0.0.0.0/0`） | SSH |
| 8001 | TCP | `0.0.0.0/0` | TimeMate API（HTTP + WebSocket） |
| 9000 | TCP | `0.0.0.0/0` | MinIO S3（手机直传/下载预签名 URL） |

不要开放 5432 / 6379 / 9001：`compose.prod.yaml` 已把 Postgres、Redis、MinIO 控制台绑定到 `127.0.0.1`，
FunASR 只在 compose 内网可见。需要 MinIO 控制台时用 SSH 隧道：

```bash
ssh -L 9001:127.0.0.1:9001 root@47.115.148.30   # 然后本机浏览器打开 http://127.0.0.1:9001
```

## 2. 开启 2 GiB Swap（首次登录执行一次）

2 GiB 内存同时跑 Postgres、Redis、MinIO、API、FunASR（SenseVoice 模型加载约 1 GiB）会很紧张：

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
# 尽量少用 swap，只在内存吃紧时兜底
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-timemate-swap.conf
sudo sysctl --system
free -h   # 确认 Swap: 2.0Gi
```

## 3. 安装 Docker

```bash
curl -fsSL https://mirrors.aliyun.com/docker-ce/linux/ubuntu/gpg | sudo gpg --dearmor -o /usr/share/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/docker.gpg] https://mirrors.aliyun.com/docker-ce/linux/ubuntu $(lsb_release -cs) stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list
sudo apt-get update && sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
docker compose version
```

Docker Hub 在国内拉取慢时，可在 `/etc/docker/daemon.json` 配置阿里云容器镜像服务控制台提供的个人加速地址。

## 4. 部署

```bash
git clone <repo-url> /opt/timemate && cd /opt/timemate   # 或 scp/rsync 上传代码
cp .env.prod.example .env.prod
# 用 openssl rand -hex 32 生成的值替换所有 change-me（只用十六进制/字母数字，密码会拼进连接 URL）
nano .env.prod
chmod 600 .env.prod

# 如果 ECS 无法直连 Docker Hub，可在有网机器构建/拉取 linux/amd64 镜像后通过 SSH 管道离线导入：
# docker save timemate-api:prod postgres:16-alpine redis:7-alpine elestio/minio:latest | gzip | ssh root@47.115.148.30 'gunzip | docker load'
# 并确保 .env.prod 中取消注释 TIMEMATE_MINIO_IMAGE=elestio/minio:latest，然后使用 --no-build 启动。
docker compose --env-file .env.prod -f compose.prod.yaml up -d --build
docker compose --env-file .env.prod -f compose.prod.yaml ps

# 若宿主机已在运行轻量 GGUF 版 timemate-funasr 容器，将其接入 timemate-prod 内网即可（无需重跑重型 PyTorch FunASR）：
docker network connect timemate-prod timemate-funasr || true

# 若开启了 UFW 防火墙，放行公网业务端口（不动既有 22/80/443 等规则）：
sudo ufw allow 8001/tcp
sudo ufw allow 9000/tcp
```

- `api-migrate` 会在 `api` 启动前自动执行 `alembic upgrade head`；如需手动执行：
  `docker compose --env-file .env.prod -f compose.prod.yaml run --rm api-migrate`
- `minio-init` 自动创建私有桶 `timemate-private`（禁止匿名访问，只能通过预签名 URL 访问）。
- 默认复用已有的轻量 `timemate-funasr` 容器；如需要在新主机上随 compose 一并构建重型 FunASR 容器，可加 `--profile bundled-stt`（首次启动会下载 SenseVoice 模型，healthcheck 预留 10 分钟）。在此期间 API 照常可用，只有语音转文字暂不可用。

验证：

```bash
curl http://47.115.148.30:8001/api/v1/health
curl http://47.115.148.30:8001/api/v1/health/dependencies   # database/redis/object_storage 均为 ready
```

更新版本：`git pull && docker compose --env-file .env.prod -f compose.prod.yaml up -d --build`。

### 公网媒体端点

API 在容器内通过 `http://minio:9000` 访问 MinIO，但返回给手机的预签名上传/下载 URL 必须是手机可达的地址。
`TIMEMATE_S3_PUBLIC_ENDPOINT=http://47.115.148.30:9000` 让 API 用公网地址**直接签名**（SigV4 会签入 Host，
事后替换 host 会导致签名失效）；服务端 head/get/delete 仍走内网。

## 5. 打包安卓 APK

`apps/mobile/app.json` 已配置 `android.package = com.timemate.app` 与 `android.usesCleartextTraffic = true`
（由 `plugins/withCleartextTraffic.js` 写入 AndroidManifest，Android 9+ release 包默认禁止明文 HTTP）。
`apps/mobile/eas.json` 的 `preview` profile 产出 APK，并在构建时注入
`EXPO_PUBLIC_API_BASE_URL=http://47.115.148.30:8001`（WebSocket 自动推导为 `ws://47.115.148.30:8001`）。

### 方式 A：EAS 云构建（推荐，Windows 可直接用）

```powershell
cd apps/mobile
npx eas-cli@latest login            # 需要 Expo 账号
npx eas-cli@latest init             # 首次：创建 EAS 项目并把 extra.eas.projectId 写入 app.json（请提交）
npx eas-cli@latest build -p android --profile preview
```

构建完成后终端会给出下载链接/二维码，两台手机直接下载安装 `.apk` 即可（需允许“安装未知来源应用”）。

### 方式 B：本地构建

`eas build --local` 仅支持 macOS/Linux（Windows 下可在 WSL2 中执行，需安装 JDK 17 与 Android SDK）：

```bash
cd apps/mobile
npx eas-cli@latest build -p android --profile preview --local --output ./timemate-preview.apk
```

## 6. 异地情侣真机验收

1. 手机 A 安装 APK → 注册用户 A → 生成 6 位情侣邀请码。
2. 手机 B 安装 APK → 注册用户 B → 输入邀请码完成绑定。
3. 双方互发文字、语音（含转文字）、图片/视频，发布状态卡片，并查看共同回忆。

## 7. 备案完成后切换 HTTPS 域名

1. 解析 `api.<domain>`、`media.<domain>` 到 `47.115.148.30`，安全组开放 80/443。
2. 按 `compose.prod.yaml` 末尾注释创建 `infra/caddy/Caddyfile` 并取消 `caddy` 服务注释。
3. `.env.prod` 中设 `TIMEMATE_S3_PUBLIC_ENDPOINT=https://media.<domain>`，重启 `api`。
4. `eas.json` 中改 `EXPO_PUBLIC_API_BASE_URL=https://api.<domain>`、`app.json` 中把 `usesCleartextTraffic` 改为 `false`，重新打包。
5. 确认新 APK 普及后，从安全组移除 8001/9000。数据无需迁移。
