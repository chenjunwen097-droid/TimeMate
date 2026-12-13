# TimeMate 运行手册（Runbook）

生产形态：单台阿里云 ECS，`compose.prod.yaml` 全栈（Postgres / Redis / MinIO /
API / 可选 FunASR）。本文只写代码仓能确定的流程；服务器现状（cron、快照、
embedding 开关）需运维在机器上核实后回填。

## 部署

```bash
# 部署前：备份 + 给旧镜像打回滚 tag（见「回滚」）
./scripts/backup.sh
docker tag timemate-api:prod timemate-api:rollback-$(date +%Y%m%d-%H%M%S)

docker compose --env-file .env.prod -f compose.prod.yaml up -d --build
curl -fsS http://127.0.0.1:8001/api/v1/health
```

- `.env.prod` 漏填任何必填密钥时 compose 直接报错（`${VAR:?}`），API 在
  `TIMEMATE_ENVIRONMENT=production` 下检测到默认/占位密钥也会拒绝启动。
- 生产关闭 `/docs`、`/redoc`、`/openapi.json`。
- 转发头只信任 `TIMEMATE_FORWARDED_ALLOW_IPS`（默认 `127.0.0.1`）。启用
  Caddy HTTPS 后改成 Caddy 容器地址/网段，否则限流按代理 IP 计数。
- HTTPS（域名/备案/证书）方案未定，见 compose.prod.yaml 末尾 Caddy 注释。

## 备份

```bash
./scripts/backup.sh   # Postgres pg_dump + MinIO mc mirror + SHA256SUMS
```

- 默认落 `/opt/timemate/backups/<时间戳>/`，本地保留 14 天
  （`BACKUP_KEEP_DAYS` 可调），目录权限 700。
- 建议 cron 每日一次，并保留部署前手动备份。
- **异地备份未落地**：选型（OSS / 另一台机器 / 对象存储同步）待拍板。
  定版后把同步命令设为 `BACKUP_REMOTE_CMD`（参数 `$1` 为本次备份目录），
  脚本会在本地备份完成后执行。未设置时脚本会打印 local-only 警告——
  单机全损即数据全损，这条风险在异地落地前一直存在。

## 恢复

在目标机器上起好 postgres/minio（空数据卷）后：

```bash
# 1. 校验备份完整性
cd /opt/timemate/backups/<时间戳> && sha256sum -c SHA256SUMS

# 2. 恢复 Postgres（custom format）
docker compose --env-file .env.prod -f compose.prod.yaml exec -T postgres \
  sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' \
  < postgres.dump

# 3. 恢复 MinIO 对象
docker compose --env-file .env.prod -f compose.prod.yaml run --rm --no-deps \
  -v "$PWD:/backup:ro" --entrypoint sh minio-init -c \
  'mc alias set local http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null \
   && mc mirror --overwrite /backup/minio "local/$MINIO_BUCKET"'

# 4. 起 API 并验健康
docker compose --env-file .env.prod -f compose.prod.yaml up -d api
curl -fsS http://127.0.0.1:8001/api/v1/health
```

恢复流程必须真演练一次（空卷恢复 + 登录 + 拉一条历史消息/媒体），
演练日期与结果回填到这里：_未演练_。

## 回滚

```bash
# 代码回滚：切回部署前 tag 的镜像（迁移已跑时先确认 downgrade 安全性）
docker tag timemate-api:rollback-<时间戳> timemate-api:prod
docker compose --env-file .env.prod -f compose.prod.yaml up -d api

# 数据回滚：按「恢复」用部署前备份覆盖（会丢备份点之后的数据）
```

含不可逆迁移的版本（如删表）回滚只能靠备份恢复，部署前备份不可省。

## 密钥轮换

轮换对象：`TIMEMATE_JWT_SECRET`、`TIMEMATE_INVITATION_SECRET`、Postgres /
Redis / MinIO 密码（都在服务器 `.env.prod`，永不入库、永不贴对话）。

1. 生成新值：`openssl rand -hex 32`（密码用十六进制/字母数字，因要嵌进 URL）。
2. JWT secret 轮换会使全部 access/refresh token 失效（全员重登），
   邀请码 secret 轮换会使未用邀请码失效——挑低峰并提前告知。
3. 改 `.env.prod` 后 `up -d` 重建相关服务；Postgres/MinIO 密码需先在
   服务内改（`ALTER USER` / mc admin），只改 env 不会改已初始化的库。
4. 验证健康端点 + 一次真实登录。

## 限流

Redis 固定窗口计数（`ratelimit:*` key），Redis 不可用时自动降级为进程内
计数（单 worker，限额不变），日志出现
`Rate limiter: Redis unavailable` 即在降级。

| 桶 | 默认限额 | 环境变量 |
| --- | --- | --- |
| 登录（IP+邮箱 / IP） | 10 / 30 次每 5 分钟 | `TIMEMATE_RATE_LIMIT_LOGIN_MAX` |
| 注册（IP / IP+邮箱） | 20 / 5 次每小时 | `TIMEMATE_RATE_LIMIT_REGISTER_MAX` 等 |
| 邀请码 redeem 失败 | 5 次每 15 分钟锁定 | `TIMEMATE_RATE_LIMIT_INVITE_FAILURE_MAX` |
| AI（每用户） | 90 次每小时 | `TIMEMATE_RATE_LIMIT_AI_MAX` |
| STT（每用户） | 60 次每小时 | `TIMEMATE_RATE_LIMIT_STT_MAX` |
| 想念发送（每用户） | 60 次每小时 | `TIMEMATE_RATE_LIMIT_MISS_MAX` |

超限返回 429 + `Retry-After`。误伤排查：`redis-cli --scan --pattern 'ratelimit:*'`，
删除对应 key 即解锁。

## 日志与可观测性

- 后端结构化 JSON 日志（stdout，docker json-file 轮转 10m×3）。
- 每请求 `event=http_request`：`request_id`（响应头 `X-Request-ID` 回传）、
  method、path（不含 query）、status、duration_ms。
- AI 调用 `event=ai_call`：provider、model、route、outcome、latency_ms、
  token 用量（provider 返回时）。**不记 prompt/回复/私密内容。**
- 排查：`docker compose logs api | grep <request_id>`。
- 尚缺：metrics、外部探活告警、移动端崩溃上报（待选型）。

## RAG seed

知识卡在 `knowledge/cards/`（随镜像打包）。seed 是 upsert + 删除已下线旧卡：

```bash
docker compose --env-file .env.prod -f compose.prod.yaml --profile seed run --rm api-seed
# 只同步文本不调 embedding：追加 --skip-embeddings
# 保留旧卡不删：追加 --no-prune
```

- `TIMEMATE_RAG_USE_REMOTE_EMBEDDING` 默认关：关时走本地 tag/bigram 匹配；
  开时需智谱 key 且卡片已 embed。生产实际开关需运维核实后回填：_未核实_。
- 相关性阈值：`TIMEMATE_RAG_MIN_KEYWORD_SCORE`（默认 2.0）、
  `TIMEMATE_RAG_MIN_VECTOR_SIMILARITY`（默认 0.30），低于阈值不召回。
