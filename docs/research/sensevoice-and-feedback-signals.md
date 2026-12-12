# SenseVoice STT 集成与用户反馈/记忆持久化信号调研

日期：2026-12-08

## 摘要与核心结论

1. **宿主机 `timemate-funasr` / SenseVoice STT 集成**：
   - 生产环境（阿里云 ECS `47.115.148.30`，2 vCPU / 2 GiB）未启用 `compose.prod.yaml` 中重型 PyTorch 版 `funasr` profile（`--profile bundled-stt`），而是将宿主机独立运行的轻量 GGUF 容器 `timemate-funasr`（`llama-funasr-sensevoice` + `sensevoice-small-q8.gguf` + `fsmn-vad.gguf` + `server/funasr_gguf_server.py`）接入 `timemate-prod` 网络，由 API 通过 `http://timemate-funasr:8000/v1/audio/transcriptions` 调用。
   - **情绪/音频事件标签（如 `<|HAPPY|>`、`<|SAD|>`、`<|ANGRY|>`、`<|NEUTRAL|>`、`<|Speech|>`）当前既不采集也不消费**：FunASR `llama.cpp` 运行时（`llama-funasr-sensevoice`）默认过滤掉丰富文本控制标签（除非显式传入 `--keep-tags`）；TimeMate API 侧 `FunAsrSpeechToTextProvider` 仅发送 `response_format="json"` 并读取 `payload.get("text")`，无标签解析逻辑，也**未做防御性正则清洗**（如果未来服务端误开启 `--keep-tags`，原始标签会直接透传进转写文本）。
   - **转写文本流向完全按入口隔离**：
     - 独立 STT 接口（`/api/v1/speech-to-text/...`）只存 `PrivateVentAudioAttempt.transcript` 并删除音频对象，返回纯文本给移动端输入框、情感胶囊或麦麦语音直发文本轮次；
     - 双人聊天语音消息按需懒转写，缓存于 `Message.metadata_json["transcript"]`，在常规消息列表/详情/WS 推送中被 `_message_response` 主动剥离屏蔽，仅对「转文字」按钮、麦麦语音锚点静默上下文（`AssistantEpisode.anchor_image_caption`）、回应参谋（`ResponseGuidanceService`）以及哨兵窗口（若已缓存）可见；
     - Private Vent 语音入口在转写并分析后删除源音频，把转写写入 `PrivateVentSession.transcript` / `source_text` / `draft_original`（30 天 TTL），严禁进入哨兵与伴侣视角。
2. **反馈、草稿采纳与记忆持久化信号现状**：
   - **`draft_cards` 复制/发送/采纳**：**完全缺失反馈闭环**。移动端 `MaMaiDraftCardsView` 仅提供「填入聊天输入框」按钮（无复制按钮，无采纳/编辑/丢弃埋点），且 `SendMessageRequest` 与 `Message.metadata_json` 不记录任何草稿来源；唯一部分采集了采纳模式的是双边温和沟通弹窗 `BilateralCommunicationModal`（`metadata.bilateral_kind="relay"`、`metadata.relay_mode: "recommended" | "edited" | "original"`），但该信号未回流至麦麦、L2 记忆或 L3 评估。
   - **`UnderstandingFeedback`**：**后端完整、移动端未接入**。后端数据库（`understanding_feedback`）、API（`PUT/DELETE /api/v1/messages/{message_id}/understanding-feedback`）、消息返回字段及哨兵规则融合（`need_clarification` / `need_more_time`）均已实现；但移动端 `createUnderstandingFeedbackTransport` 仅存在独立模块中，未接入 `ConversationRoute` / `ConversationScreen`，且移动端单测 `understandingFeedback.test.tsx` 明确断言当前不在长按菜单或气泡上暴露反馈操作与标签。同时，设置反馈本身不会触发哨兵重评估或 WS 推送，也不进入麦麦上下文。
   - **L2 `UserPrivateMemory`**：**纯硬编码子串规则抽取**。仅在 `MaMaiService.finalize_stream_message`（未触发安全拦截时）对用户文本匹配 `_EXTRACTION_RULES` 中的 6 条固定中文规则（`confidence=0.85`、`TTL=60天`、单用户上限 `15` 条、Prompt 注入前 `8` 条），不消费 Private Vent、Response Guidance、结构化选择题结果或草稿采纳行为，也无定期清理 Job（依赖写入时惰性清理）。
   - **Sentinel 证据窗口指标**：当前仅计算 7 天滚动窗口（且不早于双方均开启授权的时间 `active_since` 和上次消费截止 `last_consumed_at`）内的交替发言轮次（`effective_rounds >= 5`）、双方各 ≥ 2 条可分析消息、去标点去填充词且长度 ≥ 3 字的实质性消息数（`total_substantive >= 3`），以及拼接最近 14 轮截断文本；**缺失**消息级时间戳、回复延迟/沉默时长、已读未回（未读取 `MessageRead.read_at`）、单条/双方消息长度分布与不对称度，以及伴侣状态卡的发送者归属与到期时间上下文。

---

## 一、宿主机 `timemate-funasr` / SenseVoice STT 集成调研

### 1.1 服务编排与部署配置

仓库内存在两套 FunASR 容器配置与实际生产运行模式，需要注意区分：

| 场景 | 配置文件 / 文档 | 服务与引擎形态 | API 访问端点与配置 |
| --- | --- | --- | --- |
| 本地开发（Docker Compose `stt` profile） | `compose.yaml`（第 94-111 行）、`infra/funasr/Dockerfile`（第 1-28 行） | `python:3.11-slim` + CPU PyTorch + `funasr>=1.4.27,<2`，启动 `funasr-server --host 0.0.0.0 --port 8000 --model sensevoice --device cpu`，宿主机映射 `8002:8000` | `TIMEMATE_STT_BASE_URL=http://127.0.0.1:8002`（见 `docs/verification/chat-composer-media-stt.md` 第 74-78 行） |
| 生产编排可选内置服务（`bundled-stt` profile） | `compose.prod.yaml`（第 108-133、151 行） | 同 `./infra/funasr` 构建，网络别名 `timemate-funasr`，仅暴露内网 `8000` 端口 | 默认回落 `TIMEMATE_STT_BASE_URL=${TIMEMATE_STT_BASE_URL:-http://timemate-funasr:8000}` |
| 阿里云 ECS 生产实际部署（2 vCPU / 2 GiB） | `docs/deployment/aliyun-ecs-plan-a.md`（第 66-67、77 行）、`docs/verification/chat-composer-media-stt.md`（第 39-61 行）、`docs/handoffs/2026-11-23-v2.2-voice-diary-memories-handoff.md`（第 10 行） | **未启用 `bundled-stt` 重型 PyTorch 容器**，而是将宿主机既有轻量 GGUF 容器 `timemate-funasr` 接入 `timemate-prod` 内网（`docker network connect timemate-prod timemate-funasr`）；运行 `llama-funasr-sensevoice` + `sensevoice-small-q8.gguf` + `fsmn-vad.gguf` + `server/funasr_gguf_server.py`（基于 Debian trixie） | `.env.prod.example`（第 22-25 行）：`TIMEMATE_STT_BASE_URL=http://timemate-funasr:8000`、`TIMEMATE_STT_MODEL=sensevoice`、`TIMEMATE_STT_LANGUAGE=zh`、`TIMEMATE_STT_TIMEOUT_SECONDS=90` |

在应用初始化阶段（`apps/api/app/settings.py` 第 41-45 行、`apps/api/app/main.py` 第 90-96 行），`create_speech_to_text_provider(...)` 根据 `settings.stt_base_url` 决定创建 `FunAsrSpeechToTextProvider` 还是 `UnavailableSpeechToTextProvider`（当 `stt_base_url` 为空时直接抛 `RuntimeError`，绝不返回模拟文本）。

### 1.2 SenseVoice GGUF / `/v1/audio/transcriptions` 返回内容与情绪/事件标签处理

1. **API 客户端请求与响应解析**（`apps/api/app/providers/speech_to_text.py`）：
   - **音频预处理**（第 53-54、130-160 行）：`_normalize_audio_for_funasr` 检测若非 WAV/RIFF 输入（移动端通常录为 `audio/m4a` 或 `audio/webm`），调用本地 `ffmpeg` 转为 `16000 Hz`、单声道、`pcm_s16le` WAV。
   - **HTTP 请求格式**（第 44、55-67、163-191 行）：向 `{base_url}/v1/audio/transcriptions` 发送 `multipart/form-data`，字段固定包含：
     - `model`: `"sensevoice"`（来自 `TIMEMATE_STT_MODEL`）
     - `language`: `"zh"`（来自 `TIMEMATE_STT_LANGUAGE`）
     - `response_format`: `"json"`
     - `file`: 音频字节
   - **响应解析**（第 68-75、15-18 行）：只解析 JSON 中的 `payload.get("text")`，校验非空后返回 `TranscriptResult(text=text)`（Pydantic `str_strip_whitespace=True`，长度 `1..10000`）。**代码层没有任何情绪标签、语言标签或音频事件标签的解析字段，也没有正则过滤/剥离控制标签的逻辑。**

2. **SenseVoice 原生输出与 GGUF 服务端的标签行为（结合上游一手文档与仓库决策）**：
   - SenseVoiceSmall 模型原始输出包含 4 类控制前缀/标签：语言（如 `<|zh|>`、`<|en|>`）、语音情绪识别 SER（`<|HAPPY|>`、`<|SAD|>`、`<|ANGRY|>`、`<|NEUTRAL|>` 等）、音频事件检测 AED（`<|Speech|>`、`<|Laughter|>`、`<|BGM|>` 等）以及 ITN 标记（`<|withitn|>`）（见 [SenseVoice 官方文档](https://github.com/FunAudioLLM/SenseVoice) 与 [FunASR `rich_transcription_postprocess`](https://github.com/modelscope/FunASR)）。
   - 在 FunASR `runtime/llama.cpp` 体系中，`server/funasr_gguf_server.py` 通过标准库 HTTP 服务封装 `POST /v1/audio/transcriptions`，以子进程方式调用 C++ 二进制 `llama-funasr-sensevoice` 并读取 `stdout`（[FunASR `runtime/llama.cpp`](https://github.com/modelscope/FunASR)）。
   - **`llama-funasr-sensevoice` 默认会过滤/去除上述丰富文本标签，仅在显式传入 `--keep-tags`（或经由 `funasr_gguf_server.py --extra-arg --keep-tags`）时才保留 `<|zh|><|NEUTRAL|><|Speech|>` 等原始标签**（见 [FunASR `llama-funasr-sensevoice` 参数说明](https://github.com/modelscope/FunASR)）。
   - 与此对应，`docs/research/chinese-open-source-stt.md` 第 18、116-119 行明确约定首版产品策略：**丢弃情绪和音频事件标签，仅返回纯文本**。
   - **当前风险点**：`apps/api/app/providers/speech_to_text.py` 未做 `<\|[^|]+\|>` 防御性剥离，默认信任服务端不带 `--keep-tags`。如未来在 `timemate-funasr` 宿主机容器开启 `--keep-tags` 用于提取声学情绪，必须同时在 `FunAsrSpeechToTextProvider`（或服务层）完成标签解析与纯文本剥离，否则控制标签会直接进入用户可见转写文本及 LLM Prompt。（注：宿主机 `47.115.148.30` 上正在运行的 `timemate-funasr` 容器启动参数未在 Git 仓库内固化，需以线上容器实际启动命令为准。）

### 1.3 转写文本在系统各链路中的流向

仓库中共有四条 STT 消费路径，数据持久化与隔离边界如下：

1. **通用语音转文字接口 -> 仅返回纯文本（不创建 `Message` 或 `PrivateVentSession`）**
   - 路由与服务：`apps/api/app/speech_to_text/router.py`（`POST /api/v1/speech-to-text/uploads`、`POST /api/v1/speech-to-text/{attempt_id}/transcribe`）、`apps/api/app/speech_to_text/service.py`（第 25-100 行）。
   - 持久化与清理：记录写入 `private_vent_audio_attempts` 表（`object_key` 前缀为 `speech-to-text/{user_id}/{attempt_id}.{ext}`，`reflection_id=None`），调用 `speech_to_text_provider.transcribe(...)` 后**立即删除 MinIO/S3 源音频对象**，记录 `attempt.transcript = result.text`、`state = "succeeded"`、`source_deleted_at`，仅返回 `{"transcript": "..."}`。
   - 移动端消费方：
     - **聊天输入框右上滑转文字**：`apps/mobile/src/messages/ConversationScreen.tsx` 第 1128-1147 行 -> 直接写入输入框草稿 `setComposerDraft(result.transcript)`；
     - **情感胶囊录音**：`apps/mobile/src/app/emotion/capsule.tsx` 第 180-197 行 & `apps/mobile/src/privateVent/VoiceScreen.tsx` 第 85-93、104-106 行 -> 写入胶囊预览文本并要求发送时作为 `Message(message_type="capsule", content=transcript, metadata={"source": "voice", "duration_ms": ...})`（见 `apps/api/app/messages/schemas.py` 第 24-31 行）；
     - **麦麦独立页语音输入**：`apps/mobile/src/app/mamai/index.tsx` 第 394-401 行 -> 拿到 `result.transcript` 后立即丢弃本地录音，直接作为普通用户文本消息调用 `sendTextMessage(text)` 发给麦麦。

2. **双人聊天语音消息 -> `Message.message_metadata["transcript"]`（懒转写 + 对消息流脱敏）**
   - 发送阶段：`POST /api/v1/messages`（`message_type="voice"`）仅存储 `object_key`、`content_type`、`duration_ms` 到 `Message.metadata_json`（`content=""`），**发送时不触发 STT**。
   - 三处懒转写与缓存入口：
     1. **用户主动点击「转文字」**：`POST /api/v1/messages/{message_id}/transcribe` -> `MessageService.transcribe_voice_message`（`apps/api/app/messages/service.py` 第 247-309 行）。若 `meta.get("transcript")` 已存在则直接返回缓存；否则从 `private_audio_storage` 下载、调用 `speech_provider.transcribe`、**回写 `meta["transcript"] = text` 到 `Message.metadata_json`** 并提交。**注意**：聊天语音源音频对象不会被删除（需支持双方在聊天气泡和共同回忆中播放）。
     2. **麦麦语音消息锚点静默注入**：当用户围绕某条语音消息开启或发送麦麦对话（`selected_message_id`）时，`MaMaiService._resolve_selected_anchor` -> `_transcribe_message_voice`（`apps/api/app/mamai/service.py` 第 662-681、683-708 行）检查或执行转写并回写 `meta["transcript"] = text`；同时在 `AssistantEpisode` 上：
        - `anchor_preview` 严格保留脱敏时长标签 `f"语音 {max(1, round(duration_ms / 1000))}″"`（第 648-653 行）；
        - `anchor_image_caption` 写入 `f"语音转写内容：{voice_transcript}"`（第 664-665 行）；
        - 对话拼装时 `_episode_selected_context`（第 727-745 行）输出 `[语音转写内容：...]` 作为 `selected_context` 传入 `build_messages("mamai-chat", ...)`（`apps/api/app/ai/context.py` 第 90-106 行）。
     3. **回应参谋（Response Guidance）**：`ResponseGuidanceService.generate`（`apps/api/app/response_guidance/service.py` 第 38-49 行）对未带文本的伴侣语音消息调用 `MessageService.transcribe_voice_message`，将 `[伴侣发来了一条语音消息，转写内容：{transcript}]` 传入 `MaMaiHarness.build_response_guidance`（`apps/api/app/ai/harness.py` 第 165-197 行）。
   - **消息流屏蔽与下游可见性**：
     - `apps/api/app/messages/router.py` 第 44-55 行的 `_message_response` 主动 `pop("transcript", None)`（以及 `object_key`），确保 `GET /messages`、`POST /messages`、`GET /messages/{id}`、`GET /messages/summary` 和 WS `message.new` **永远不自动暴露** `transcript` 字段。
     - **Sentinel 哨兵窗口**：`compute_evidence_window`（`apps/api/app/monitoring/sentinel.py` 第 105-107、117、197 行）在判断 `voice`/`capsule` 消息可分析性与提取文本片段时，会读取 `meta.get("transcript")`，**但前提是该语音消息已被其他路径提前转写并缓存**；哨兵本身不会主动调用 STT。
     - **双边温和沟通（Bilateral Relay）上下文**：`MaMaiService.translate_bilateral_message`（`apps/api/app/mamai/service.py` 第 427-436 行）仅读取 `msg.content`，对 `voice` 消息直接占位为 `"[语音消息]"`，**未读取** `meta.get("transcript")`。

3. **Private Vent 语音输入 -> `PrivateVentSession`（30 天私有过期，绝不入共享/哨兵）**
   - 路由与服务：`apps/api/app/private_vent/router.py`（第 46-101 行）与 `apps/api/app/private_vent/audio.py`（`PrivateVentAudioService.transcribe`，第 75-161 行）。
   - 流程：`PrivateVentAudioAttempt`（`object_key` 前缀 `private-vent-audio/{user_id}/{attempt_id}.{ext}`）-> 下载音频 -> STT 转写写入 `attempt.transcript` -> 调用 `PrivateVentService.build_result(attempt.transcript)` 生成四维解析与三档表达草稿 -> 删除 S3/MinIO 音频并记录 `source_deleted_at` -> 持久化 `PrivateVentSession`（`input_mode="audio"`、`source_text=attempt.transcript`、`transcript=attempt.transcript`、`draft_original=attempt.transcript`、`expires_at=now + 30d`）。
   - 过期清理：`apps/api/app/private_vent/retention.py` 与 `apps/api/app/jobs.py` 清理过期会话与失败音频尝试；失败重试窗口为 1 小时（`FAILED_RETRY_LIFETIME`）。

---

## 二、当前反馈、草稿采纳与记忆持久化信号调研

### 2.1 `draft_cards` 复制 / 发送 / 采纳信号

| 环节 | 现状（已实现） | 缺失 / 断点 | 代码定位 |
| --- | --- | --- | --- |
| **生成与存储** | `MaMaiHarness`（`reply_mamai_chat` / `stream_mamai_chat`）从 `<mamai_blocks>` JSON 解析 `draft_cards: list[MaMaiDraftCard]`（含 `label`、`text`），若无则由 `suggested_draft` 兜底生成单张 `"温和表达"` 卡，持久化于 `AssistantMessage.metadata_json["draft_cards"]` 与 `["suggested_draft"]` | 卡片没有唯一 `draft_id` 或风格/策略标签元数据（仅展示用 `label`） | `apps/api/app/ai/harness.py`（第 49-53、275-292、397-402 行）；`apps/api/app/mamai/service.py`（第 311-351、788-808 行） |
| **移动端渲染与交互** | `MaMaiDraftCardsView` 渲染每张草稿卡并提供单个「填入聊天输入框」按钮（`onFill(card.text)`）。在 `MaMaiSheet` 中写入 `ConversationScreen` 输入框并关闭弹窗；在独立 `/mamai` 页通过 `PrototypeContext.transferDraft(trimmed)` 写入并在跳转 `/conversation` 后回填输入框（旧 `suggested_draft` callout、ConflictAnalysis `recommendations` 和 Private Vent 三档草稿同理） | 1. **无复制按钮 / 复制事件**（`MaMaiDraftCardsView` 无复制按钮）；<br>2. **无本地或服务端交互埋点**：点击「填入聊天输入框」不会记录选中了哪张卡（`label`/索引）；<br>3. **无法判断最终是否发送或被用户改写了多少** | `apps/mobile/src/mamai/MaMaiRichBlocks.tsx`（第 265-302 行）；`apps/mobile/src/mamai/MaMaiSheet.tsx`（第 698-726 行）；`apps/mobile/src/app/mamai/index.tsx`（第 323-328、709-801 行）；`apps/mobile/src/messages/ConversationScreen.tsx`（第 2557-2562 行） |
| **发送接口与消息存储** | 普通聊天发送接口 `POST /api/v1/messages`（`SendMessageRequest`）接收 `content`、`message_type`、`metadata`、`reply_to_id` | 没有 `source_draft_id`、`source_assistant_message_id`、`adoption_mode` 等字段；回填草稿后发出的消息与普通手打消息在数据库 `messages` 表中完全无法区分 | `apps/api/app/messages/schemas.py`（第 11-16 行）；`apps/api/app/messages/service.py`（第 18-62 行） |
| **例外对照：双边温和沟通 (`BilateralCommunicationModal`)** | 双边模式发送时通过 `onSendMessage(trimmed, mode)` 在 `Message.metadata_json` 写入 `bilateral_kind: "relay"` 和 `relay_mode: "recommended" | "edited" | "original"` | 该 `relay_mode` 仅保存在聊天消息 JSON 中，目前既未做统计聚合，也未回流给麦麦对话、L2 记忆或 Sentinel | `apps/mobile/src/messages/components/BilateralCommunicationModal.tsx`（第 93、158-174、346-355 行）；`apps/mobile/src/messages/ConversationScreen.tsx`（第 1403-1414 行） |

### 2.2 `UnderstandingFeedback` 状态与闭环

1. **后端模型与 API（已完整实现）**：
   - 模型 `UnderstandingFeedback`（`apps/api/app/models/understanding_feedback.py` 第 15-36 行）：主键 `(message_id, receiver_id)`，状态枚举 `Literal["understood", "need_clarification", "need_more_time"]`（`apps/api/app/understanding_feedback/schemas.py` 第 11-15 行），附带 `updated_at`。
   - 端点（`apps/api/app/understanding_feedback/router.py` 第 13-44 行、`service.py` 第 13-67 行）：仅消息接收方可通过 `PUT /api/v1/messages/{message_id}/understanding-feedback` 设置/更新，或 `DELETE` 撤回；发送方操作会返回 `422 feedback_requires_received_message`。
   - 读取返回：`MessageResponse.understanding_feedback` 在 `GET /api/v1/messages` 与 `GET /api/v1/messages/{message_id}` 中返回（`apps/api/app/messages/router.py` 第 47、77-81 行），但在 `POST /messages`、`PATCH` 和 WS `message.new` 中被设为 `None`（`include_feedback=False`）；**更新/撤回反馈时不会广播 WebSocket 事件**。
2. **Sentinel 与 AI 消费情况**：
   - **Sentinel 已接入**：`MonitoringService.on_authorized_message_saved`（`apps/api/app/monitoring/service.py` 第 140-148、159 行）查询窗口内所有 `eligible_message_ids` 对应的 `UnderstandingFeedback`，传入 `evaluate_window_sentinel`（`apps/api/app/monitoring/sentinel.py` 第 278、288-290 行）与确定性规则 `_deterministic_sentinel_eval`（第 330-368 行）。当存在 `need_clarification` 或 `need_more_time` 时，即使伴侣挂有保护性状态卡（如 `unavailable`、`cool_down`），也会取消免冲突豁免，并将触发 `warning`/`conflict` 的张力词阈值降低。
   - **触发断点**：Sentinel 仅在 `POST /api/v1/messages` 保存新消息的后台任务中被触发（`apps/api/app/messages/router.py` 第 206-213 行）；`PUT /understanding-feedback` 本身**不会**重新触发 Sentinel 评估。
   - **其他未接入处**：`MaMaiService`（私密对话）、`MemoryManager`（L2 记忆）和 `ResponseGuidanceService` 均**不读取** `UnderstandingFeedback`。
3. **移动端状态（关键缺口：API 层存在，UI 刻意未暴露）**：
   - 客户端传输层 `apps/mobile/src/api/understandingFeedback.ts`（`createUnderstandingFeedbackTransport`）和类型 `apps/mobile/src/understandingFeedback/types.ts` 已存在并有传输单测（`understandingFeedbackTransport.test.ts`）。
   - 然而 `apps/mobile/src/app/conversation/index.tsx` 与 `ConversationScreen.tsx` **并未引入或挂载** `createUnderstandingFeedbackTransport`，长按菜单和气泡 UI 上均无理解反馈入口与状态徽章。
   - `apps/mobile/src/__tests__/understandingFeedback.test.tsx`（第 83-125 行）更以单元测试显式锁定了当前 UI 行为：**接收方长按伴侣消息不展示「我听懂了 / 想再确认一下 / 需要一点时间」，发送方也不展示反馈标签**。因此在真实手机端目前无法产生新的 `UnderstandingFeedback` 数据。

### 2.3 L2 `UserPrivateMemory` 抽取、容量与保留机制

1. **存储与保留策略**（`apps/api/app/models/monitoring.py` 第 91-122 行、`apps/api/app/ai/memory.py` 第 12-27、72-192 行）：
   - 表结构：`user_private_memories`（`id`, `user_id`, `category`, `summary` ≤ 240 字, `confidence`, `last_confirmed_at`, `expires_at`, `created_at`, `updated_at`）。
   - 类别严格限定为 3 类：`communication_preference`（沟通偏好）、`emotional_trigger`（情绪触发点）、`soothing_style`（安抚方式）。
   - 保留与上限：`PRIVATE_MEMORY_TTL = 60天`，单用户最多 `MAX_PRIVATE_MEMORIES = 15` 条；超出时按 `(last_confirmed_at desc, created_at desc, id desc)` 保留最新 15 条并删除溢出记录。
   - 去重与续期：`upsert_private_memory` 仅做 `existing.summary.strip() == cleaned` 的**完全字符串相等匹配**，命中后将 `expires_at` 续期 60 天并更新 `last_confirmed_at` 与 `confidence = max(...)`。
   - **过期清理方式**：`list_private_memories` 通过 `expires_at > current_time` 过滤，`upsert_private_memory` 在写入时顺带删除该用户已过期行；`apps/api/app/jobs.py` 中**没有**针对 `user_private_memories` 的独立定时清理任务。
2. **抽取机制（极度受限）**（`apps/api/app/ai/memory.py` 第 29-60、195-219 行；`apps/api/app/mamai/service.py` 第 357-363 行）：
   - 仅通过 `_EXTRACTION_RULES` 中 **6 条硬编码子串规则**抽取，例如包含 `"提前说"` / `"报备"` 则写入固定摘要 `"希望伴侣忙碌前提前打招呼或报备"`，包含 `"先抱抱"` / `"不要讲道理"` 则写入 `"难受时更希望先被共情拥抱，暂时不急着听道理"`，置信度固定 `0.85`。
   - **触发时机唯一**：仅在 `MaMaiService.finalize_stream_message`（`not safety_triggered` 时）对 `user_message.content` 执行一次规则扫描；且由于 `prepare_stream_message` 在发送前就已读取 `memory_items`，本轮新抽取的记忆从下一轮开始生效。
   - **未被利用的信号源**：无 LLM 结构化抽取，也完全不读取 `PrivateVentSession`（四维解析中的 `possible_need` / `desired_response`）、`MaMaiQuestionGroupView` 的用户多轮选择回答（除非选项文本恰好命中 6 条关键字）、`draft_cards` 采纳偏好、或 `ResponseGuidance` 选定方向。
3. **使用与用户管理**：
   - Prompt 注入：`MemoryManager.format_l2_prompt_items` 取最新前 `8` 条格式化为 `"[类别] summary"`（`apps/api/app/ai/context.py` 第 68-73 行每条截断 160 字），仅注入 `mamai-chat`（`apps/api/app/mamai/service.py` 第 223-227 行）与 `conflict-mediation`（`apps/api/app/monitoring/service.py` 第 313-327 行）。**不注入** `private-vent-reflection`、`response-guidance`、`bilateral-relay` 或 `sentinel-eval`。
   - 用户控制面：`GET/DELETE /api/v1/mamai/memories` 支持查看、单条删除与一键清空（`apps/api/app/mamai/router.py` 第 206-234 行、`apps/mobile/src/mamai/MaMaiPreferencesPanel.tsx` 第 238-295 行），不支持用户手动新增或编辑单条记忆。

### 2.4 Sentinel 证据窗口指标（时间戳、轮次、消息长度、伴侣状态）

证据窗口计算逻辑位于 `apps/api/app/monitoring/sentinel.py`（第 20-91、100-242 行）和 `apps/api/app/monitoring/service.py`（第 64-225、253-342、390-416 行）：

| 维度 | 当前已实现指标/行为 | 缺失指标 / 当前局限 |
| --- | --- | --- |
| **时间戳 (`timestamps`)** | 1. 严格前向边界：`floor_time = max(active_since, now - 7天)`（`active_since` 为双方 `monitoring_consent_at` 的较晚值）；<br>2. 增量消费：`msg_time <= last_consumed_at`（上一条 `RelationshipEvaluation.window_end_at`）跳过；<br>3. 输出窗口首尾时间 `window_start_at`、`window_end_at` 并用于 12h/6h 冷却判断（`WARNING_COOLDOWN=12h`、`CONFLICT_COOLDOWN=6h`）。 | 1. 喂给 LLM（`sentinel-eval`）的 `transcript_lines` 格式为 `"伴侣A：{文本}"`，**完全不含单条消息时间戳**；<br>2. **不计算**回复延迟（latency）、连续沉默时长（silence gap）或深夜时段特征；<br>3. **未查询 `MessageRead.read_at`**，无法基于真实已读时间判断「已读不回」。 |
| **发送者轮次 (`sender turns`)** | 1. 将连续同一发送者的多条消息折叠为同一轮 `collapsed_turns`；<br>2. `effective_rounds = len(collapsed_turns) // 2`（需双方均至少发过 1 条）；<br>3. 门槛：`effective_rounds >= 5` 且 `member_a_analyzable >= 2` 且 `member_b_analyzable >= 2`；<br>4. 上下文窗口取最近 `14` 个折叠轮次，同轮多句以 `"；"` 拼接并截断 240 字。 | 1. 未统计单轮连续刷屏条数（burst count）或追问-回避比例；<br>2. 固定每累计 5 轮才触发一次评估，低频但长周期僵持（如 3 天仅 2 轮但句句冷淡）无法过门槛；<br>3. `request_conflict_analysis` 在未传 `evaluation_id` 时使用 `last_consumed_at=None` 重新扫描近 7 天窗口，与自动哨兵的增量消费口径不同。 |
| **消息长度 (`message lengths`)** | 1. 可分析性过滤（`is_analyzable_contribution`）：`text` 需非空；`capsule`/`voice`/`image`/`video` 需有 `content`、`transcript` 或 `caption`；`file`/`sticker` 直接忽略；<br>2. 实质性过滤（`is_substantive_contribution`）：去空白和标点后，排除 `_FILLER_TOKENS`（`嗯/好/哦/ok/晚安` 等），且长度须 `>= 3` 字符；<br>3. 门槛：`total_substantive >= 3`；单条文本截断 180 字。 | 1. **未向模型或规则层输出消息长度指标**（如字数均值、一方长篇倾诉 vs 另一方 1~2 字敷衍的长度落差）；<br>2. 短敷衍词（如 `"哦"`、`"嗯"`）虽被计入可分析轮次并保留在 `transcript_lines` 中，但因为长度 `< 3` 且在填充词表中，不计入 `total_substantive`，在低消息量时反而可能阻止触发风险提醒。 |
| **伴侣状态 (`partner statuses`)** | 1. 自动哨兵查询 `PartnerCommunicationStatus` 中 `expires_at > now` 的记录，传 `[item.kind for item in active_statuses]` 给 `evaluate_window_sentinel`；<br>2. 当存在 `unavailable` / `reply_by` / `cool_down` 且无 `need_clarification`/`need_more_time`、且 `_TENSION_CUES` 命中 `< 2` 时，确定性降噪直接判为 `normal`。 | 1. 仅传入无归属的 `kind` 列表，**未区分是哪一方设置的状态**，也未传递 `created_at`、`expires_at`（如 `reply_by` 约定截止时间是否已超时）；<br>2. 仅查当前活跃状态，不记录窗口历史内曾经生效或过期的状态卡；<br>3. **按需冲突分析遗漏**：`MonitoringService.request_conflict_analysis`（`apps/api/app/monitoring/service.py` 第 253-342 行）**未查询也未向 `conflict-mediation` 传递** `active_statuses` 和 `understanding_feedbacks`。 |

> **补充观察（RAG 知识库检索信号）**：`AssistantMessage.metadata_json` 保存了当轮检索命中的 `rag_card_ids` 与 `rag_film_used`（`apps/api/app/mamai/service.py` 第 348-349 行），`_can_use_film_card`（第 453-465 行）用其执行 `FILM_COOLDOWN_TURNS = 8` 冷却；但 `KnowledgeCard` 表及检索器（`apps/api/app/ai/rag.py`、`apps/api/app/models/knowledge_card.py`）目前没有记录任何卡片点击、采用或有效性反馈，检索排序（pgvector + 关键词/标签 RRF）不随用户行为动态调整。

---

## 三、主要参考来源索引

### 仓库内一手源码与文档

- STT Provider 与配置：`apps/api/app/providers/speech_to_text.py`、`apps/api/app/settings.py`、`apps/api/app/main.py`、`apps/api/tests/test_funasr_speech_to_text_provider.py`
- 容器与部署：`compose.yaml`、`compose.prod.yaml`、`infra/funasr/Dockerfile`、`.env.prod.example`、`docs/deployment/aliyun-ecs-plan-a.md`、`docs/verification/chat-composer-media-stt.md`、`docs/research/chinese-open-source-stt.md`、`docs/handoffs/2026-11-23-v2.2-voice-diary-memories-handoff.md`
- 语音转写服务与消息链路：`apps/api/app/speech_to_text/router.py`、`apps/api/app/speech_to_text/service.py`、`apps/api/app/private_vent/audio.py`、`apps/api/app/private_vent/service.py`、`apps/api/app/private_vent/retention.py`、`apps/api/app/jobs.py`、`apps/api/app/messages/router.py`、`apps/api/app/messages/service.py`、`apps/api/app/messages/schemas.py`、`apps/api/app/response_guidance/service.py`
- MaMai 对话、草稿、记忆与 RAG：`apps/api/app/mamai/router.py`、`apps/api/app/mamai/service.py`、`apps/api/app/mamai/schemas.py`、`apps/api/app/ai/harness.py`、`apps/api/app/ai/context.py`、`apps/api/app/ai/skills.py`、`apps/api/app/ai/memory.py`、`apps/api/app/ai/rag.py`、`apps/api/app/models/mamai.py`、`apps/api/app/models/monitoring.py`、`apps/api/app/models/knowledge_card.py`
- 理解反馈与 Sentinel 监护：`apps/api/app/understanding_feedback/router.py`、`apps/api/app/understanding_feedback/service.py`、`apps/api/app/understanding_feedback/schemas.py`、`apps/api/app/models/understanding_feedback.py`、`apps/api/app/monitoring/sentinel.py`、`apps/api/app/monitoring/service.py`、`apps/api/app/monitoring/schemas.py`、`apps/api/app/partner_status/service.py`、`apps/api/tests/test_monitoring_and_memory.py`、`apps/api/tests/test_understanding_feedback.py`
- 移动端实现与测试：`apps/mobile/src/mamai/MaMaiRichBlocks.tsx`、`apps/mobile/src/mamai/MaMaiSheet.tsx`、`apps/mobile/src/mamai/MaMaiPreferencesPanel.tsx`、`apps/mobile/src/app/mamai/index.tsx`、`apps/mobile/src/app/conversation/index.tsx`、`apps/mobile/src/messages/ConversationScreen.tsx`、`apps/mobile/src/messages/components/BilateralCommunicationModal.tsx`、`apps/mobile/src/api/understandingFeedback.ts`、`apps/mobile/src/understandingFeedback/types.ts`、`apps/mobile/src/__tests__/understandingFeedback.test.tsx`、`apps/mobile/src/privateVent/VoiceScreen.tsx`、`apps/mobile/src/app/emotion/capsule.tsx`

### 官方上游参考文档

- [FunASR 官方 GitHub 仓库（含 `funasr-server` 与 `runtime/llama.cpp/server/funasr_gguf_server.py`）](https://github.com/modelscope/FunASR)
- [SenseVoice 官方 GitHub 仓库（情绪/事件标签与 `rich_transcription_postprocess`）](https://github.com/FunAudioLLM/SenseVoice)
