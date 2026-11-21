# TimeMate Handoff: 生产部署与独立 APK 就绪 (Plan A 完成)

日期：2026-11-21

## 1. 当前状态与关键资产
- **项目目标**：Plan A（阿里云 ECS IP 部署与安卓 APK 打包）已全部落地。
- **ECS 服务器状态 (`47.115.148.30`)**：
  - 部署目录：`/opt/timemate`
  - 编排组件：`postgres` (16-alpine), `redis` (7-alpine), `minio` (S3 媒体存储), `api` (FastAPI), 并已网络直连现有轻量 `timemate-funasr` (SenseVoice GGUF)。
  - 健康检查：`/api/v1/health` 及 `/api/v1/health/dependencies`（db/redis/s3）内部实测全部 ready。
  - S3 公网端点：已适配 `TIMEMATE_S3_PUBLIC_ENDPOINT=http://47.115.148.30:9000`，实测 SigV4 预签名 PUT/GET 均通过。
  - 待用户在阿里云控制台操作：安全组入方向需开放 `8001`（API）与 `9000`（MinIO S3）。
- **安卓 APK 状态**：
  - 独立 Release APK 文件：`apps/mobile/dist/TimeMate-preview.apk` (约 39 MB, `arm64-v8a`)。
  - 配置验证：`com.timemate.app`，开启了 `usesCleartextTraffic=true`，API 地址已打入 `http://47.115.148.30:8001`。
  - 签名状态：已生成持久化 V2 签名证书（`apps/mobile/timemate-preview.jks`，已 gitignore），后续更新可直接无缝覆盖安装。
  - 用户设备：开发电脑插着的小米 14 已通过 ADB 安装完毕，同时 APK 复制到了手机 `Download/TimeMate-preview.apk`，USB 数据线已可彻底拔除。
- **本地编译工具链**：
  - `D:\tm-apk` 下保留了完整可复用的便携版 JDK 17、Android SDK 37.0 / 36、Build-Tools 37.0.0、NDK 27.1 与 Gradle 缓存，未来再次打包仅需 1~2 分钟。

## 2. 规则与保护文件约束
- 严禁篡改或提交保护文件：`prd.md`、`技术文档.md`、`ui参考图.png`。
- Git 提交必须使用显式路径 `git add <files>`。
- 自动化验证脚本：`.\scripts\verify.ps1`。
