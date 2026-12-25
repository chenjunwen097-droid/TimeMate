# TimeMate 备份与隔离恢复

目标是每天运行一次，最多丢失 24 小时数据，4 小时内恢复。密文放在独立的对象存储，滚动保留 14 天。首次生产迁移前，用合成数据把下列恢复步骤完整走一遍，并记录恢复时间、快照时间、数据核对结果和告警接收人。

## 备份

1. 使用 PostgreSQL 16 兼容的 `pg_dump`、MinIO Client 和 `age`。阿里云目标使用原生 `ossutil`。通过受限的运行账号配置 PostgreSQL 只读权限、源桶读取权限和目标前缀的分片写入权限。将 OSS 的恢复读取权限和解密私钥单独交给 Williams。隔离环境可用另一套 MinIO 模拟目标。
2. 在隔离管理员环境生成 `age` 密钥。备份机只需要公钥。私钥、数据库和对象存储凭据由管理员单独保管，通过环境或工具的受限配置传入。
3. 设置 PostgreSQL 的标准环境变量，以及 `TM_BACKUP_SOURCE`（源别名及桶）、`TM_BACKUP_DESTINATION`（`oss://<bucket>/<prefix>`，隔离演练可用独立 MinIO 别名）、`TM_BACKUP_RECIPIENT`（公钥）、`TM_BACKUP_MAX_ARCHIVE_BYTES`（按月预算反推的单份密文上限）。以 `bash infra/backup/backup-once.sh` 单次执行。先确认受限临时盘有空间容纳数据库、对象和加密归档。
4. 脚本生成数据库自定义格式转储、正式媒体副本和校验清单，使用 `age` 加密后才上传。数据库转储保留 Trace 表结构，并跳过派生 Trace 行。临时上传前缀 `pending/` 不属于恢复数据。
5. 部署定时任务时，捕获失败退出码并对最近一次成功备份超过 24 小时告警。目标专用前缀设置 14 天生命周期。目标为同账号的私有阿里云 OSS，恢复权限和告警接收人只给 Williams。月预算 10 元，估计会超过时先停传并报告。单份大小限制只能限制上传规模，仍须配置费用告警并核对存储、请求与流量账单。首轮先观察快照与媒体同步期间的删除竞态。恢复发现已确认媒体缺失时，应将该快照标记为不可用并检查上一个快照。

## 隔离恢复

1. 准备全新、隔离的 PostgreSQL 和 MinIO，确认服务地址与生产不同，开启计时。下载目标快照密文，在受限目录使用 `age --decrypt -i <identity>` 解开，检查归档成员仅有 `database.dump`、`SHA256SUMS` 和 `objects/`，再解包并执行 `sha256sum --check SHA256SUMS`。
2. 在空目标库安装 `vector` 扩展，然后用 `pg_restore --exit-on-error --no-owner --no-privileges -d <isolated-db> database.dump` 恢复。运行单线迁移检查和 `alembic upgrade head`。用 `mc mirror objects/ <isolated-alias/bucket>` 恢复媒体。
3. 隔离 App 核对登录、配对、双人消息、胶囊的封存与拆封、图片和音频。确认旧 Trace 私聊正文没有随归档回来，私聊正常业务历史仍按现有权限可读。对正式媒体抽样校验内容，并对照数据库中的已确认媒体引用检查对象是否存在。
4. 记录恢复到的快照时间和耗时。恢复失败要保留错误和上一份可用快照。生产切换、定时任务、目标桶和权限均待单独批准。
