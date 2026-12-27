# TimeMate 备份与隔离恢复

目标是每天运行一次，最多丢失 24 小时数据，4 小时内恢复。异地目标为北京私有桶 `timemate-backup-20261226-a7f3k9`，Endpoint 为 `oss-cn-beijing.aliyuncs.com`。`daily/` 的当前版本保留 14 天，`rehearsal/` 的当前版本保留 1 天，历史版本继续保留 14 天。开启版本控制后，正式密文从上传到物理清理可能合计占用约 28 天。首次生产迁移前，在隔离环境演练并记录快照时间、恢复耗时、核对结果和告警接收人。

## 备份

1. 使用 PostgreSQL 16 兼容的 `pg_dump`、MinIO Client 和 `age`。OSS 目标使用原生 `ossutil` 和 `flock`；生产上传显式使用 `--mode EcsRamRole`，从 ECS 实例角色取得并自动刷新临时凭证，不配置 AccessKey。角色权限限于目标桶 `daily/` 的上传与本次上传所需的分片操作。源数据库只读，源媒体桶只读。解密私钥由 Williams 持有，恢复读取权限仅配给他的身份。
2. 在隔离管理员环境生成 `age` 密钥。备份机只需要公钥。私钥、数据库和对象存储凭据由管理员单独保管，通过环境或工具的受限配置传入。
3. 设置 PostgreSQL 的标准环境变量、`TM_BACKUP_SOURCE`（源别名及桶）、`TM_BACKUP_RECIPIENT`（公钥）、`TM_BACKUP_MAX_ARCHIVE_BYTES` 和 `TM_BACKUP_DESTINATION=oss://timemate-backup-20261226-a7f3k9/daily`。直传 OSS 时再设置 `TM_BACKUP_OSS_REGION=cn-beijing` 和 `TM_BACKUP_STATE_DIRECTORY`（同一备份任务独占的持久、受限目录）。用 `bash infra/backup/backup-once.sh` 单次执行。先核对临时盘有空间容纳数据库、对象和加密归档。
4. 脚本生成数据库自定义格式转储、正式媒体副本和校验清单，使用 `age` 加密后才上传。数据库转储保留 Trace 表结构，并跳过派生 Trace 行。临时上传前缀 `pending/` 不属于恢复数据。
5. 以 `1073741824` 字节（1 GiB）为单份密文的首轮上限。脚本用持久状态目录和锁限制同一任务每 UTC 日上传一次。遇到 `.pending` 时，由 Williams 核对记录中的对象是否完成上传，再按实际结果确认或解除待确认状态。1 GiB × 约 30 份按 0.12 元/GB/月估算，存储约 3.60 元，另计请求、下载和服务器出站流量。实际费用或预测将超过 10 元时先停传并通知 Williams。启用定时任务前，在费用中心为这个桶配置 10 元月预算，仅使用 Williams 的已验证接收方式。任务失败或最近一次成功超过 24 小时也使用同一接收人。
6. 如果负责导出的环境没有 OSS 凭证，可设置 `TM_BACKUP_EXPORT_DIRECTORY` 来代替 `TM_BACKUP_DESTINATION`，先向受限目录输出密文，再由已授权的宿主机上传。真实 OSS 演练仅使用 `rehearsal/` 的合成数据。首轮检查生产快照与媒体同步期间的删除竞态。若恢复发现缺失已确认媒体，将该快照标记为不可用并检查上一个快照。

## 隔离恢复

1. 准备全新、隔离的 PostgreSQL 和 MinIO，确认服务地址与生产不同，开启计时。下载目标快照密文，在受限目录使用 `age --decrypt -i <identity>` 解开，检查归档成员仅有 `database.dump`、`SHA256SUMS` 和 `objects/`，再解包并执行 `sha256sum --check SHA256SUMS`。
2. 在空目标库安装 `vector` 扩展，然后用 `pg_restore --exit-on-error --no-owner --no-privileges -d <isolated-db> database.dump` 恢复。运行单线迁移检查和 `alembic upgrade head`。用 `mc mirror objects/ <isolated-alias/bucket>` 恢复媒体。
3. 隔离 App 核对登录、配对、双人消息、胶囊的封存与拆封、图片和音频。确认旧 Trace 私聊正文没有随归档回来，私聊正常业务历史仍按现有权限可读。对正式媒体抽样校验内容，并对照数据库中的已确认媒体引用检查对象是否存在。
4. 记录恢复到的快照时间和耗时。恢复失败要保留错误和上一份可用快照。生产切换、RAM 角色绑定和定时任务均待单独批准。
