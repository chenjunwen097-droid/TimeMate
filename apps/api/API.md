# TimeMate 后端接口契约补充

基础路径 /api/v1/，其余原始路由与步骤见 README。请求 JSON，时间均为 UTC Unix 整秒，空时间为 null。ID 为不透明字符串。除 auth 和 health 外带 Authorization 头，值为 Bearer 加空格再加 access_token。错误体为 {"detail":"说明"}。常见状态 400 参数错误，401 会话无效，403 无权访问，404 记录不存在，409 状态冲突，410 上传过期，422 字段或对象校验失败，423 冷静期冻结，429 限流，503 依赖不可用。只重试暂时性错误，重试沿用原幂等键。

## 账号和配对

| 请求 | 输入 | 成功结果 |
|---|---|---|
| POST auth/register、forgot | email，注册时另传 password（8–256 字符）、可选 nickname | accepted 布尔值。仅本机开发模式可能包含 dev_code。未验证邮箱重注册语义：若该邮箱已注册但尚未验证，再次 register 只重发验证码，不覆盖首次注册的 password/nickname（防止他人抢先改密预劫持账号）；忘记首次密码时先凭验证码完成验证，再走 forgot/reset 重置。已验证邮箱重注册同样不改变原密码、仅返回 accepted 且不发信 |
| POST auth/logout | refresh_token，可选 registration_id（同请求解绑该推送设备） | 空对象 {}，刷新令牌失效 |
| POST auth/verify、login、reset、refresh | verify 用 email 和 code；login 用 email 和 password；reset 用 email、code、password（未验证邮箱也可凭码重置并完成验证）；refresh 用 refresh_token | access_token、refresh_token、user_id 字符串。刷新并发时第二次请求 409 |
| GET 或 POST me | 可改 nickname（1–48 字符）、avatar_key（字符串或 null）、gender（female/male/other 或 null）、vocal_emotion_enabled、room_copresence_enabled（布尔值） | user 含 id、email、nickname、avatar_key、gender、两个开关 0/1。relationship 为关系对象或 null |
| GET me/export | 可选 limit（1–500，默认 100）、offset，应用于 messages、private_chat、media | user、messages（本人发送，未拆胶囊仍隐藏）、private_chat、preferences、status、media（对象键列表）。不包含原始文件 |
| POST me/delete | password、confirm 固定 DELETE | deleted 为 true。配对或冷静期内返回 409。注销删除私聊、偏好、认证记录并匿名化账号，媒体异步清理 |
| POST me/password | current_password、new_password（8–256 字符） | 新 access_token/refresh_token/user_id。当前密码错误 403；成功后旧会话全部失效 |
| POST couples/invite | 空对象 | code 六位字符串、expires_at（Unix 整秒，24 小时） |
| POST couples/invite/active | 空对象 | active 布尔、expires_at（无有效邀请码时为 null）。邀请码本身只存摘要、不可回查明文，客户端本地保存生成时的 code |
| GET me/preferences；POST me/preferences、me/preferences/{id}、me/preferences/{id}/delete、me/preferences/clear | 个人沟通偏好（仅本人、未配对可用）：category 三选一 communication_preference/emotional_trigger/soothing_style，summary 1–240 字；上限 15 条、60 天过期，重复 summary 返回 409。自动抽取的私人记忆（confidence=0.5）同样出现在列表中并带 source=auto（手动行为 source=manual），可单删、可 clear；修改（POST me/preferences/{id}）只作用于手动行 | 列表/单条含 id、category、summary、source、expires_at；delete 返回 deleted，clear 返回 cleared 条数（含自动行） |
| GET relationship-evaluations | 无参数。关系阶段评估只读列表，仅当双方都已开启沟通守护同意时返回本人当前情侣关系内的评估；任一方未同意/未配对/解绑冷静期/无数据返回空数组（不报错） | 数组含 id、state（normal/warning/conflict/high_risk 离散态）、summary（可为 null）、window_start_at、window_end_at、expires_at，按 window_end_at 倒序、最多 30 条；不含 confidence/signals 或任何数值分数。注：周期性阶段评估生成管线尚未接通，当前仅冲突提示路径会写入 state=conflict 且 summary 为 null 的行，空数组为多数情侣的预期状态，不要用示例数据冒充 |
| POST couples/join、unlink、restore、consent | join 传 code，可选 confirm_release 为旧关系 ID；consent 传 enabled 布尔值 | 统一顶层 couple_id、unlinked_at、purge_after_at、monitoring_consent_at（本人守护同意）、partner_monitoring_consent_at（伴侣守护同意）、undo（0/1），另含 partner（id、nickname、avatar_key、monitoring_consent_at；无伴侣时 null，头像 URL 需 media/presign download_avatar） |

## 消息与媒体

- GET capsules/{id}/cancel-status 返回 `{"status":"pending"|"cancelled"|"delivered"}`。仅当前关系内的发送者可查，用于撤回回执丢失后的对账。响应只含状态。

- GET messages 或 common-memories 返回数组。limit 为 1–100，默认 100。下一页传 before 为上一页末项 id，按 delivered_at 和 id 倒序，直到返回空数组。每项有 id、couple_id、sender_id、message_type、created_at、delivered_at、scheduled_deliver_at、recalled_at、read_by（用户 ID 数组）、favorite 和 archived（本人的布尔值）。未撤回且已解封的消息还含 content、metadata_json（JSON 字符串）、reply_to_id、edited_at、capsule_opened_at 等。旧字段 favorite_at 和 capsule_archived_at 不再用于个人标记。
- POST messages 必须带 Idempotency-Key。传 content、可选 message_type、reply_to_id、scheduled_deliver_at（定时投递，Unix 整秒，≤3 天，胶囊用）。图片和音频使用下述 object_key。调解需 source 为 mediation 且 confirmed 为 true。安全命中返回 type 为 support，仅本人收到支持卡。
- 胶囊（message_type=capsule）另可传 emotion（12 心情枚举：joy/excited/missing/calm/expecting/cozy/tired/sad/heartbroken/anxious/angry/confused）、audio_object_key（kind=capsule 上传的 m4a）、audio_duration_sec（1–60）、transcript。纯语音胶囊 content 可为空（须有 audio_object_key）；正文与原声皆无返回 400。未拆封时收件人只见 capsule_emotion 与 has_voice，正文/转写/原声键剥离；发送方在 GET messages 与 GET capsules/pending（本人未投递定时胶囊全文列表）可见全文。拆封后 capsule_emotion、capsule_audio_object_key、capsule_audio_duration_sec、capsule_transcript 可读。
- 状态卡 GET status-cards 返回双方未过期、未被取代、未撤下的卡；POST status-cards 传 note（≤120），可选 emotion（同上枚举）、photo_object_key（kind=image 上传键）；POST 传 remove=true 撤下本人当前卡。relationship.state_card 事件带 id、user_id、note、emotion、photo_object_key、created_at、expires_at（撤卡事件为 user_id+removed=true）。照片下载传 status_card_id 给 media/presign。
- POST messages/{id}/open 拆封胶囊（仅收件人、已投递，否则 403），返回更新后消息并发 message.updated；recall 撤回：普通消息发送后 120 秒内，未投递定时胶囊可随时取消且不通知对方，已投递胶囊不可撤回；edit 编辑文本消息（900 秒内，content 1–8000 字）。
- POST messages/{id}/read 返回 id、user_id。favorite 或 archive 传 enabled 布尔值，archive 只用于已拆胶囊。feedback 传 feedback 为 helpful 或 unhelpful。后三者返回 id、updated。
- POST media/presign 上传参数 kind、filename、size（字节正整数）。image 支持 jpg/jpeg/png/webp，voice 与 capsule（胶囊原声）用 m4a，video 用 mp4，file 用 pdf/txt/docx。音视频与 capsule 另传 duration 秒（≤60）。头像传 avatar=true 和 kind=image。返回 object_key、url。5 分钟内按声明长度 PUT 到原始 URL，15 分钟内用返回的 object_key 发消息、上墙或更新头像。客户端不要自行拼接存储路径。首次使用时服务端检查上传记录、归属、HEAD 大小、文件头和 ETag，复制至正式键。
- POST media/transcribe 传 audio_base64、format（m4a/wav/mp3）、duration_sec（≤60），登录即可（未配对可用），60 次/小时/人；服务端用智谱 GLM-ASR-2512 转写（复用 ZHIPU_API_KEY，约 0.0002 元/秒），m4a 或超 30 秒先 ffmpeg 转码切分。未配密钥或服务不可用返回 503，客户端诚实降级不伪造转写。返回 text。
- 下载仍 POST media/presign，四选一传 message_id、wall_slot_index、status_card_id，或 download_avatar=true 加可选 user_id。消息媒体须同 couple、未撤回并已投递。胶囊原声在相同关系内由发送方查看，收件人还须等到已投递且已拆封。返回 url，2 分钟有效；消息媒体按文件类型签名，file 类型以附件下载。客户端在打开或播放时取签名，加载失败时可重新请求。撤回后禁止新签名，已签 URL 到期前仍可能有效。
- POST bilateral/invite 返回 invitation_id、user_id，邀请 24 小时内有效，每人每小时最多 30 次。由另一人 POST bilateral/accept 传 invitation_id。GET bilateral/invitations 返回近 30 项，含 id、couple_id、sender_id、created_at、accepted_at。

## WebSocket

原生客户端以 Authorization 头连接。浏览器使用以下子协议，服务端只回选 timemate。必须使用 TLS 并关闭代理对子协议头的记录。

```js
const url = new URL('/api/v1/messages/live/' + coupleId, wssOrigin)
url.searchParams.set('since_seq', String(lastSeq))
const ws = new WebSocket(url, ['timemate', accessToken])
ws.onmessage = ({data}) => {
  const event = JSON.parse(data)
  lastSeq = event.seq
  if (event.type === 'resync') reloadSnapshot()
  else applyEvent(event)
}
```

room/live 完整路径 /api/v1/room/live/{couple_id}，使用独立序号。事件格式为 type、seq、data，resync 只有 type、seq。空环遇旧序号返回 seq=0。每次重连建议同时刷新快照，避免服务重启后新旧序号碰巧相同。浏览器不可将令牌写入 URL。

## 硬件桥接（冲突语音节点）

- POST doll/bind 传 device_id（[A-Za-z0-9._-]，1–64 字符）、device_label（必须可解析为 A/B，如 A、B、doll-a、conflict-node-b、玩偶A）。返回 binding（couple_id、user_id、device_id、device_label、slot、online、breathing、dnd、last_seen_at、bound_at）。同一 slot 重新绑定会替换旧持有者。
- GET doll/device 返回本人 binding 或 {"binding":null}。
- POST doll/breathing 传 active 布尔值，向本关系已绑定的 A/B 两个 slot 发布 breathing 命令，返回 active、published（实际已发布 topic 数组）与 degraded/reason。桥启用但 paho 缺失、初始化失败、断连或发布被拒时 published 为空、degraded=true 并带 reason，不假报已发布；桥未启用时 published 为空、degraded=false。
- POST doll/recording 传 active 布尔值，只向本人 slot 发布 recording 命令；未绑定返回 409。返回字段同 breathing。
- GET doll/conflict-alerts 返回本人未忽略的设备预警数组（id、event_id、device_id、slot、occurred_at、duration_ms、confidence、created_at；不存音频/转写，前端不展示 confidence）。
- POST doll/conflict-alerts/{id}/dismiss 只能忽略自己的预警，非本人返回 404。
- WebSocket /api/v1/users/live/{user_id}：user 级通道，仅 sub 等于该 user_id 可连；推送 device.state 与 device.tentative_alert，绝不进入 couple 通道。帧格式与 messages/live 相同。

### 调试期访客直连（DOLL_GUEST_DEBUG=1）

仅当后端设置环境变量 `DOLL_GUEST_DEBUG=1`（或 true/yes/on）时启用，默认关闭；用于开发阶段不登录直接对已绑定节点做 ESP32 联合调试。调试对象是当前数据库中第一条 `doll_bindings` 记录（按 bound_at、rowid 排序），与正式账号接口共用同一套 MQTT 命令与入站事件处理。

- GET doll/guest/device → `{binding}`；未绑定返回 `{binding:null}`。
- POST doll/guest/breathing `{active:bool}` → 向该关系已绑定的 A/B slot 下发 breathing 命令。
- POST doll/guest/recording `{active:bool}` → 仅向调试节点 slot 下发 recording 命令。
- GET doll/guest/conflict-alerts → 调试节点所属账号未忽略的预警（不返回音频字段）。
- POST doll/guest/conflict-alerts/{id}/dismiss → 忽略调试节点预警。
- WebSocket /api/v1/doll/guest/live → 无需令牌，镜像 device.state 与 device.tentative_alert；帧格式与 users/live 相同。

以上接口均无需 Authorization；关闭环境变量后全部返回 404（WS 关闭 4403）。正式环境必须保持关闭，避免未授权方读取设备预警或下发控制命令；`ENVIRONMENT=production` 时开启 `DOLL_GUEST_DEBUG` 或 `TIMEMATE_CORS_DEV` 会被配置校验拒绝启动。
## 房间事件 payload

- room.copresence：partner_in_room 与 together（同值布尔，双方开启同在提示且都在房时为 true）。
- room.atmosphere_updated：房间状态行（couple_id、atmosphere、lamp_lit_by_user_id、lamp_lit_at）。
- room.lamp_resonance：房间状态行另加 by_user_id、at（Unix 整秒，与 lamp_lit_at 同值）。
- room.print_added：wall_slot_index、photo_object_key，另加 print（id、slot_index、source_type、source_id、photo_object_key、photo_url=null 需按 wall_slot_index 预签名、thumbnail_width=512、thumbnail_height=384、note、author_id、created_at）。POST room/prints 可传 note（≤120）与 source_type（upload/status_card/memory，默认 upload）。
- room.print_removed：slot_index 与 wall_slot_index（同值）。

## 冲突复盘（reviews）

严格遵守 `ADR-0005` 离散分档模式（`calm` / `fluctuating` / `heated`），**绝不返回任何数值关系分数或百分比**。被邀请方在接受共享（`accepted`）前只能看到邀请元信息（`share.status/role/inviter_nickname/invited_at`、时间与触发来源），读不到序列、摘要、效能与视角卡，`feedback`/`archive`/`delete` 同样 403；拒绝后详情与列表均不可见。引导计数无真实追踪管线，恒为 `0/0`，`what_worked`/`missed_items` 恒为空数组；视角与误解点文案明确标注为通用建议、非本次分析。

| 请求 | 输入 | 成功结果 |
|---|---|---|
| GET reviews | 可选 `before`（上页末项 ID）、`limit` | 复盘列表（按 `created_at` 倒序）；pending 被邀请方仅得邀请元信息 |
| POST reviews/generate | 需 `Idempotency-Key`；可选 `trigger_source`（`manual`/`doll_tap_pause`/`guard_prompt`）与窗口参数 | 生成或幂等返回复盘 DTO；证据不足返回 `sufficient_evidence=false` 与 `evidence_gap_reasons` |
| GET reviews/{id} | 无 | 复盘详情（含时间线节点、个人/双边序列，按同意状态裁剪；pending 仅邀请元信息） |
| POST reviews/{id}/share | `action` 四选一：`invite` / `accept` / `decline` / `revoke` | 发起或响应双边共享邀请；同意后双方解锁双视角曲线 |
| POST reviews/{id}/feedback | `rating` 枚举：`helpful` / `neutral` / `intrusive` | 更新反馈投票（被邀请方需已接受共享） |
| POST reviews/{id}/archive | 需 `Idempotency-Key`；`target`（`capsule` / `memory`） | 真落库：`capsule` 生成仅发送者可见的未投递胶囊草稿（可在 `capsules/pending` 查到、不会自动投递）；`memory` 要求双方已同意共享（否则 403），把该胶囊投递并拆封，可在 `common-memories` 查到，首次落库才发 `relationship.archive_updated`。重复调用幂等返回同一 `archived_memory_id`（即该胶囊消息 id） |
| POST reviews/{id}/delete | 空对象 | 删除复盘记录（未共享时发起方真删；已共享时仅隐藏本人副本；pending 被邀请方 403） |

## 房间与照片墙

- GET room 返回 state（房间状态行或 null）、photos（照片墙冲印行数组）、lights（双方灯语行）。照片 URL 不在行内，按 wall_slot_index 走 media/presign 下载签名（2 分钟）。
- POST room/atmosphere 传 atmosphere（服务端截断至 40 字符，无枚举校验；客户端五档手动氛围），返回房间状态行并发 room.atmosphere_updated。房间/灯语/硬件端点均须已配对，未配对 403，解绑冷静期写操作 423。
- POST room/lamp 空对象，记录暖灯共鸣（lamp_lit_by_user_id/lamp_lit_at），返回状态行加 by_user_id、at，发 room.lamp_resonance。
- POST room/prints 传 wall_slot_index（1–30）、photo_object_key（kind=image 上传键，须属本人）或 source_type（upload/status_card/memory）+ source_id（memory 来源指共同回忆中的状态卡照片、source_id 为状态卡 id，可省略 photo_object_key，服务端复用状态卡原图；无图来源不可冲印）、可选 note（≤120）、replace（true 时覆盖已占用槽位，否则占用返回 409）。返回 {wall_slot_index, photo_object_key, print:{...DTO}} 并发 room.print_added。传 remove=true 只需 wall_slot_index，取下该槽位并发 room.print_removed。
- POST room/prints/note 传 wall_slot_index、note（≤120，可为空串清除），槽位无冲印返回 404；返回 slot_index、wall_slot_index、note，发 room.print_note_updated。

## 灯语

- GET doll/light 返回 lights（双方灯语行：user_id、state、dnd_enabled、brightness_percent、rev、heartbeat_at），登录/配对后恢复本人与伴侣状态用。
- POST doll/light 传 state（home/out/presleep/sleep/idle/lost/dnd/miss，另兼容 bedtime/night/waiting/offline 别名）、dnd_enabled 布尔、brightness_percent（10–100 整数）。miss 是事件不是状态：服务端保留底层真状态，事件 state=miss、underlying_state 为真状态；状态真变化才触发推送。返回本人行加 state_changed，发 doll_light 事件。

## 推送设备

- POST push/devices 传 registration_id（1–256 字符）、platform（可省略，默认且仅接受 android），登录即可（未配对可注册）；同设备换账号登录时绑定转移到新账号。返回 {registration_id, platform, enabled:true}。
- POST push/devices/unregister 传 registration_id，只解绑本人名下的该设备，返回 {registration_id, enabled:false}；登出请求也可带 registration_id 在同一请求内解绑（令牌失效前完成）。

## 麦麦

- GET mamai/messages 返回本人麦麦历史（最近 100 条，含 role、content、conversation_id、created_at、安全卡字段）；按 conversation_id 区分话题。
- POST mamai/messages 传 content、client_request_id（幂等），可选 conversation_id（话题 ID，新话题换新 ID，服务端只取同话题最近 12 条作上下文；不传为旧客户端兼容的最近 12 条）、anchor_message_id（长按「跟麦麦聊这句」的文本消息 ID，服务端校验同 couple、文本、已投递、未撤回、未解绑、本人未删除，否则不带锚点上下文）、screen_context。返回回复 blocks 与 conversation_id。
- POST mamai/messages/stream 同上，SSE 流式返回（event 行 + data JSON 信封）。
- POST mamai/bilateral-relay 传草稿文本，返回温和/共情两版改写与 emotion_detected（仅发送者可见）；模型不可用返回 503，不回退模板。

## 共同回忆移除与消息删除

- GET me/memory-removals 返回本人已移除的共同回忆数组 [{memory_key, removed_at}]；POST me/memory-removals 传 memory_key（status_card:/capsule:/favorite_message: 前缀，≤200 字符），幂等落库，重启/换设备不恢复；未配对可用。移除只影响本人视图。
- POST messages/{id}/delete 删除本人视图中的该消息（delete-for-me）：本人多设备一致消失，对方不受影响；幂等，未投递/不存在返回 404。GET messages 与 common-memories 不再返回本人已删行。

## 内部 Trace（管理）

- GET internal/traces 与 GET internal/traces/{id} 需请求头 X-Trace-Admin-Token 与服务端 TRACE_ADMIN_TOKEN 一致；未配置/无令牌/错令牌一律 404（不泄露端点存在）。列表支持 scene/role 过滤、limit（默认 50，钳制 1–100）、offset，返回 {traces, limit, offset, scanned, source} 按时间倒序；详情含 created_at、expires_at、metrics 与 spans。只返回脱敏指标，不含原始 user_id 与私密倾诉内容。

## 健康检查

- GET health 返回 {status, storage}；GET health/dependencies 返回 {database, object_storage}（ready/unavailable，未就绪 503）。两者无需登录。

## 依赖锁定

- 前端 apps/mobile/package-lock.json 与 package.json 同步，CI 用 npm ci；改依赖须同步提交 lockfile。
- 后端锁定文件 requirements.lock.txt（生产）与 requirements-dev.lock.txt（含 dev），由 uv pip compile 生成带哈希的 requirements 格式而非 uv.lock：部署镜像与 CI 只有 pip、无需装 uv，pip 可直接按哈希强制安装；代价是无 uv 的工作区/增量解析。重新生成：`uv pip compile pyproject.toml --python-version 3.12 --generate-hashes -o requirements.lock.txt` 与 `uv pip compile pyproject.toml --extra dev --python-version 3.12 --generate-hashes -o requirements-dev.lock.txt`（注意 -o 输出名不同，勿覆盖生产锁）。Dockerfile 与 API CI 按锁定文件安装，改 pyproject 依赖后须重新生成两份锁定。

## 冲突证据评估（review 单数）

- GET 或 POST review 返回当前情侣的冲突证据评估：sufficient_evidence 布尔、证据摘要字段；证据充足时另带 prompts（两条反思问题）。与 reviews 复数系列（复盘记录）是不同端点。
