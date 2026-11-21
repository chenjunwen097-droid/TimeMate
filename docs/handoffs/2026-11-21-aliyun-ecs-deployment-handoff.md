# TimeMate Handoff: Plan A (Aliyun ECS IP Deployment & Android APK)

日期：2026-11-21

## 1. 任务背景与核心决策

用户决定执行 **方案 A (Plan A)**：
- **目标**：脱离开发电脑和数据线，让异地恋情侣两台安卓手机分别安装独立 APK，通过部署在公网服务器的后端服务实现真实网络下的账号注册、6 位邀请码情侣绑定、实时聊天、语音转文字以及状态卡片分享。
- **服务器资产**：
  - 云服务商：阿里云深圳节点（华南1 - 深圳 E）
  - 实例规格：`ecs.e-c1m1.large` (2 vCPU, 2 GiB 内存, 40 GiB ESSD 系统盘)
  - 操作系统：Ubuntu 22.04 64位
  - 公网 IP：`47.115.148.30`（带宽 100 Mbps 峰值，按使用流量计费）
  - 内网 IP：`172.25.112.204`
- **域名与备案状态**：
  - 用户已购买阿里云 `.com` 域名，**目前尚未备案**。
  - **合规与网络结论**：中国大陆节点（深圳）对未备案域名的 HTTP/HTTPS（80/443 端口）有严格的七层拦截。但**直接通过公网 IP 和业务端口（如 `http://47.115.148.30:8001`）访问完全不受域名备案限制**。
  - **演进路径**：先采用 IP 模式立即打通异地情侣联调和 APK 体验；同时用户可在阿里云提交个人 ICP 备案（预计 1~2 周）；备案通过后为 Caddy 挂载域名并开启 Let's Encrypt 证书，前端改一行配置即可平滑无缝切换到域名 HTTPS，无需任何数据迁移或重构。

---

## 2. 当前代码库与验证状态

- **Git 分支状态**：`master` 分支，Working tree clean（工作区干净，无未暂存修改）。
- **最新提交历史**：
  - `29d7aae`: `feat(mobile): lock non-chat viewports, refine home status card cancel flow, and resize voice bubble`
  - `f23ff3b`: `feat(api): allow cancelling own active status card without deleting common memory`
  - `fa87d9d`: `fix(mobile): enlarge home status photos, polish common memories media, sequential album upload, and composer spinner`
  - `67e8507`: `fix(api): sign common memory media URLs and omit raw object keys and image filenames`
- **自动化测试验证**：`.\scripts\verify.ps1` 全绿通过（Exit Code 0）：
  - 后端：103 个单元与集成测试通过，Ruff lint / format 0 警告 0 报错。
  - 移动端：36 个测试套件，132 个测试全部通过。
  - 类型与构建：TypeScript 检查通过、Expo lint 0 警告、Expo web 生产导出通过。
- **保护文件约束**：严格遵守 `prd.md`、`技术文档.md`、`ui参考图.png` 不得被修改或误提交；使用显式路径 `git add <files>`。

---

## 3. Plan A 实施蓝图与待办清单

下一对话的开发 Agent 应按照以下优先级依次实施并验证：

### 第一步：后端公网 S3 预签名支持 (`apps/api`)
1. **背景**：在 Docker 容器化环境中，MinIO 内部通信使用 `http://minio:9000`，但向手机客户端下发的预签名上传/下载 URL 必须是客户端可访问的公网地址（当前为 `http://47.115.148.30:9000`，未来为 `https://media.domain.com`）。
2. **改动点**：
   - `apps/api/app/settings.py`：新增配置项 `s3_public_endpoint: str | None = None`，环境变量映射为 `TIMEMATE_S3_PUBLIC_ENDPOINT`。
   - `apps/api/app/storage/shared_media.py` 和 `private_audio.py`：在生成 `PresignedUpload` 和签名下载 URL 时，若 `settings.s3_public_endpoint` 存在，则将 URL 的 host/endpoint 替换为公网端点，确保手机端网络可正常上传下载图片、语音与视频。
   - 编写 `apps/api/tests/test_storage_public_endpoint.py` 验证 endpoint 转换逻辑。
   - 同步更新 `apps/api/.env.example`。

### 第二步：生产容器化配置 (`compose.prod.yaml` & `apps/api/Dockerfile`)
1. **2 GiB 内存约束应对**：
   - 阿里云实例为 2 GiB 物理内存，同时运行 Postgres 16、Redis 7、MinIO、FastAPI (uvicorn) 及 FunASR 容易遇到内存紧绷。
   - 部署前需在 ECS 执行 Linux Swap 创建（配置 2GB 交换分区）：
     ```bash
     sudo fallocate -l 2G /swapfile
     sudo chmod 600 /swapfile
     sudo mkswap /swapfile
     sudo swapon /swapfile
     echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
     ```
2. **编写 `apps/api/Dockerfile`**：
   - 基于 `python:3.12-slim`，安装 `uv`，挂载代码并运行 FastAPI。
3. **编写 `compose.prod.yaml`**：
   - `postgres` (端口 5432，数据持久化到 volume)
   - `redis` (端口 6379)
   - `minio` (对外映射端口 9000, 9001，配置 root credentials，数据持久化到 volume)
   - `api` (对外映射端口 8001，依赖 db/redis/minio)
   - `funasr` (复用现有轻量 FunASR 容器服务，内网供 api 调用)
   - 预留 `caddy` 服务骨架（当前可注释，备案完成后一键开启 HTTPS）

### 第三步：移动端 APK 打包配置 (`apps/mobile`)
1. **配置 `apps/mobile/app.json`**：
   - `expo.android.package`: `"com.timemate.app"`
   - `expo.android.usesCleartextTraffic`: `true`（关键：Android 9+ 默认禁止明文 HTTP，过渡期访问 `http://47.115.148.30` 必须开启此项）。
2. **创建 `apps/mobile/eas.json`**：
   - 配置 `preview` profile：
     ```json
     {
       "build": {
         "preview": {
           "distribution": "internal",
           "android": {
             "buildType": "apk"
           },
           "env": {
             "EXPO_PUBLIC_API_BASE_URL": "http://47.115.148.30:8001"
           }
         }
       }
     }
     ```
3. **本地构建或 EAS 云打包指引**：
   - 提供一键构建命令（`npx eas-cli build -p android --profile preview --local` 或云端打包），生成可以直接分发安装的 `.apk` 文件。

### 第四步：服务器部署指引与验收流程
1. **阿里云安全组配置**：
   - 入方向开放端口：`22` (SSH), `8001` (FastAPI), `9000` (MinIO 媒体存储), `9001` (MinIO 控制台，可选)。
2. **部署执行命令**：
   - 拉取代码 / 传输配置。
   - `docker compose -f compose.prod.yaml up -d --build`。
   - 执行数据库迁移：`docker compose -f compose.prod.yaml exec api uv run alembic -c apps/api/alembic.ini upgrade head`。
3. **异地情侣真机验收步骤**：
   - 手机 A 安装 APK，注册用户 A，生成 6 位情侣配对邀请码。
   - 手机 B 安装 APK，注册用户 B，输入该 6 位邀请码完成绑定。
   - 验证双方互发文字、语音、状态卡片并查看共同回忆。

---

## 4. 关键文件与规范提醒
- 业务领域模型：`GLOSSARY.md`
- 架构决策记录：`docs/adr/0016-status-cards-are-temporary-shared-states.md`, `0017-common-memories-span-shared-emotional-artifacts.md`, `0018-chat-message-interactions-and-capsule-sharing.md`
- 验证脚本：`.\scripts\verify.ps1`
- 严禁篡改保护文件：`prd.md`、`技术文档.md`、`ui参考图.png`
