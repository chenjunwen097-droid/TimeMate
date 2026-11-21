# MaMai Agent Harness, RAG Knowledge Base, and Conflict Mediation Specification

Status: ready-for-agent
Date: 2026-11-21

## 1. Goals & Architectural Guardrails

TimeMate's MaMai (麦麦) upgrades from local deterministic heuristics (`LocalChineseTextAnalysisProvider` / `LocalChineseResponseGuidanceProvider`) to a production LLM Agent system running on the Shenzhen Aliyun ECS host (`2 vCPU / 2 GiB RAM + 2 GiB Swap`).

All capabilities strictly enforce existing domain boundaries in `GLOSSARY.md` and `docs/adr/`:

1. **Authorized Monitoring Only (`ADR-0001`, `ADR-0007`)**: Background relationship monitoring analyzes only an `Authorized Conversation` after both partners explicitly enable `Agent Monitoring Consent` (forward-only from activation timestamp; never retroactively scans prior history).
2. **Safety Fast-Path (`ADR-0003`, `ADR-0015`)**: In `Authorized Conversation` and `Assistant Conversation`, `Safety Events` (self-harm, suicide, violence, abuse, immediate personal danger) bypass the 5-round cadence and enter a dedicated non-diagnostic safety support flow. (`Private Vent` retains its existing non-intervening reflection contract per `ADR-0015`.)
3. **Relationship State ≠ Intimacy Score (`ADR-0004`)**: Monitoring outputs `normal | warning | conflict | high_risk` communication states and evidence signals, never a numerical "intimacy score" or "love percentage".
4. **Private by Default & No Auto-Speech (`ADR-0005`, `ADR-0010`, `ADR-0012`)**: MaMai is a private assistant for one user. It never sends messages into `Couple Conversation` automatically; all outbound expressions are user-editable drafts (`Expression Draft`, `Agent Recommendation`, `Response Guidance`). `Private Vent` and `Assistant Conversation` are strictly isolated from partner access and from relationship monitoring.
5. **Unlinking Cutoff (`ADR-0006`)**: `Couple Unlinking` immediately halts monitoring and cuts off shared relationship state timeline access.

---

## 2. Model Selection, Tiered Routing & Rate-Limit Resilience (Q1)

To fit the `2 GiB` ECS memory ceiling, no local LLM or local embedding model runs on the host. All inference uses China-direct OpenAI-compatible HTTP APIs behind a unified provider router in `apps/api/app/ai/providers.py`.

| Tier | Role | Primary Model | Fallback / Concurrency Policy |
| --- | --- | --- | --- |
| **Tier 0: Deterministic Guard** | Safety keyword pre-filter, `Effective Two-Way Round` counter, filler filtering, hysteresis cooldown, output regex/schema verifier | In-process Python + Redis (`0` token cost, `<5ms`) | Always active; falls back to safe local templates if all remote providers fail |
| **Tier 1A: Fast Free Text & Sentinel (`fast_async`)** | L1 5-round communication state sentinel, L0.5 safety false-positive disambiguation, async episode compaction | **`glm-4.5-flash` -> `glm-4-flash-250414` -> `glm-4.7-flash`** (Zhipu free 128K + tool calling; `thinking: disabled` on 4.5/4.7) | Wrapped in concurrency semaphore (`TIMEMATE_GLM_MAX_CONCURRENCY=2`); on `HTTP 429` / timeout / busy, cascades across the free GLM pool and falls back to **`deepseek-chat`** |
| **Tier 1B: Deep Reasoning & Distillation (`thinking`)** | Offline RAG knowledge card distillation, Reusability Gate scoring, complex secondary audit | **`glm-4.7-flash` -> `glm-4.5-flash` -> `glm-4.1v-thinking-flash` -> `glm-4-flash-250414`** (Zhipu free tier) | Same concurrency semaphore (`max=2`); strips `<think>` and `<answer>` tags before schema validation; falls back to **`deepseek-chat`** |
| **Tier 1C: Multimodal Vision (`vision`)** | Image/photo captioning for selected chat media | **`glm-4.6v-flash` -> `glm-4.1v-thinking-flash`** (Zhipu free tier) | Same concurrency semaphore (`max=2`); skips captioning gracefully if unavailable |
| **Tier 2: Primary Real-Time Empathy & Mediation (`primary`)** | Real-time `mamai-chat`, `private-vent-reflection`, `response-guidance`, on-demand L2 `conflict-mediation` | **`glm-4.7-flash` -> `glm-4.5-flash` -> `glm-4-flash-250414`** (Zhipu free tier primary cascade; `thinking: disabled` on 4.7/4.5, standard text completion for JSON parsing on 4-flash) | If all free GLM Flash candidates fail or semaphore is saturated, seamlessly falls back to **`deepseek-chat`** -> deterministic local fallback provider |
| **Embedding & Hybrid Retrieval** | Vectorizing knowledge cards & queries (`1024` dims) | Zhipu **`embedding-3`** (shares the same `TIMEMATE_ZHIPU_API_KEY`) | Degrades gracefully to Postgres FTS + Tag/Chinese Bigram matching if embedding API is unreachable |

### Environment Variables (`.env.prod` / `Settings`)
- `TIMEMATE_AI_ENABLED=true`
- `TIMEMATE_DEEPSEEK_API_KEY`, `TIMEMATE_DEEPSEEK_BASE_URL=https://api.deepseek.com/v1`, `TIMEMATE_DEEPSEEK_MODEL=deepseek-chat`
- `TIMEMATE_ZHIPU_API_KEY`, `TIMEMATE_ZHIPU_BASE_URL=https://open.bigmodel.cn/api/paas/v4`
- `TIMEMATE_GLM_PRIMARY_MODELS=["glm-4.7-flash","glm-4.5-flash","glm-4-flash-250414"]`
- `TIMEMATE_GLM_FAST_MODELS=["glm-4.5-flash","glm-4-flash-250414","glm-4.7-flash"]`
- `TIMEMATE_GLM_VISION_MODEL=glm-4.6v-flash`, `TIMEMATE_GLM_THINKING_MODEL=glm-4.1v-thinking-flash`, `TIMEMATE_ZHIPU_EMBEDDING_MODEL=embedding-3`
- `TIMEMATE_GLM_MAX_CONCURRENCY=2`

---

## 3. MaMai Agent Harness Architecture (`apps/api/app/ai/`) (Q5, Q6, Q7)

Inspired by Claude Code and Codex harnesses, MaMai separates deterministic enforcement from model generation across five modules:

```text
apps/api/app/ai/
├── providers.py        # OpenAI-compatible client, semaphore, 429 fallback, SSE streamer
├── context.py          # 5-layer deterministic context assembler with hard token budgets
├── skills/             # Declarative skill definitions (instructions, rag_filter, schema, verifier)
│   ├── registry.py
│   ├── mamai_chat.py
│   ├── private_vent.py
│   ├── response_guidance.py
│   ├── conflict_mediation.py
│   └── safety_support.py
├── verifier.py         # Deterministic output guard + 1x self-repair loop
├── memory.py           # 3-tier memory manager (L1 Episode Compaction, L2 Private Profile, L3 Couple State)
└── rag.py              # pgvector + metadata + keyword RRF hybrid retriever
```

### 3.1 Five-Layer Deterministic Context Assembly (`context.py`)
Ordered from highest to lowest cache stability to maximize DeepSeek automatic prefix caching:
1. **Layer 1 — Immutable Kernel (`~350 tokens`, 100% prefix-cached)**: MaMai persona, non-judgmental stance, strict prohibition against mind-reading (`contains_hidden_intent_claim`), clinical diagnosis, taking sides, or speaking as the Partner.
2. **Layer 2 — Active Skill Instructions (`~300–500 tokens`, cached per skill)**: Only the active skill's prompt and output contract are loaded (progressive disclosure).
3. **Layer 3 — Scoped Memory Pack (`≤ 600 tokens`)**:
   - Private skills (`mamai-chat`, `private-vent-reflection`, `response-guidance`): user's own L2 Private Profile memories + current L1 episode summary. **Partner's private memories are unreachable at the repository level.**
   - Conflict mediation (`conflict-mediation`): L3 Couple Communication State Timeline + authorized conversation window + requester's private query context.
4. **Layer 4 — Retrieved Knowledge Cards (`≤ 900 tokens`, Top 2–3 cards)**: Structured RAG cards with explicit internalization directive (*"Use theory/counselor frameworks implicitly to shape empathy and open questions; never lecture or drop clinical jargon. Reference a film card at most once every 8 turns and only when naturally resonant."*).
5. **Layer 5 — Explicit Selected Context & Current Episode Turns (`≤ 1800 tokens`)**: Explicitly selected `Couple Conversation` messages (including `glm-4.6v-flash` objective image descriptions when a photo message is selected) + active episode turns (up to 12 turns).

### 3.2 Dual-Channel Output & Deterministic Verifier (`verifier.py`) (Q7)
- **Channel A — Structured Skills (`private-vent-reflection`, `response-guidance`, `conflict-mediation`, `sentinel-eval`)**:
  - Non-streaming JSON output validated against Pydantic schemas.
  - Checked by deterministic rules:
    1. `contains_hidden_intent_claim(text)` must be `False` (no "他就是故意冷落你 / 根本不爱你").
    2. `contains_clinical_diagnosis(text)` must be `False` (no "抑郁症 / 回避型人格障碍 / 自恋型人格障碍 / NPD / 精神分裂" label assignments).
    3. Skill-specific invariants (e.g., 3 distinct drafts; guesses framed with uncertainty markers `可能 / 也许 / 似乎 / 不确定 / 需要确认 / 或许`).
  - **1x Self-Repair Loop**: On validation failure, the harness feeds the exact violation back to the model once (`max_repairs=1`). If repair still fails, it falls back to the deterministic local provider so user requests never 500.
- **Channel B — Free Multi-Turn Chat (`mamai-chat`)**:
  - **SSE Streaming (`text/event-stream`)** for `<1s` time-to-first-token.
  - Pre-flight L0/L1 safety check: if the user message triggers a confirmed `Safety Event`, streaming switches immediately to the `safety-support` skill response.
  - Sentence-buffered stream sanitizer replaces any accidental clinical diagnosis or hidden-intent certainty phrase on the fly and runs post-turn async L1/L2 memory check.

---

## 4. Suspended MaMai Sheet, Private Vent & Episode UX (Q2, Q6)

### 4.1 Unified Suspended MaMai BottomSheet in `ConversationScreen`
1. **Top-Right Fixed Header Entry**:
   - In `apps/mobile/src/messages/ConversationScreen.tsx`, keep the top-left `返回` chevron and replace the top-right `headerSpacer` with a fixed **MaMai Chat Icon button** (with a subtle unread dot when a new `Relationship State Card` arrives).
2. **Suspended Multi-Turn Sheet (~82% viewport height)**:
   - Opening MaMai from the top-right icon, from the `+` menu (`Private Vent`), or from long-pressing a partner message (`问麦麦`) opens the **unified suspended `MaMaiSheet`** without unmounting `ConversationScreen`.
   - **Context-Aware Entry Modes**:
     - **With Selected Message(s)** (long-press partner message → `问麦麦`): Top bar displays the quoted partner message pill + quick mode tabs (`聊聊这句` | `回复建议` | `私密梳理`). In `聊聊这句`, MaMai immediately offers a brief 1-sentence empathy/observation opener and renders **3 tappable Quick Prompt Chips** above the composer:
       - `帮我听出 TA 可能的需要`
       - `给我一句不带刺的回复`
       - `我有点委屈，想先跟你吐槽`
     - **Without Selected Message** (tapping top-right MaMai icon): Opens the continuous private MaMai stream with 3 gentle icebreaker Chips when starting a fresh episode:
       - `刚聊得有点卡，帮我理一理`
       - `有句话不知道怎么跟 TA 开口`
       - `只是想找你聊聊今天的心情`
     - **Structured Tabs Preserved**: Users can switch to or invoke `私密梳理 (Private Vent)` (4-dimension analysis + 3 editable drafts) or `回复建议 (Response Guidance)` (empathy/listening/action + draft check) right inside the suspended sheet, and any draft or MaMai-suggested phrasing has a one-tap **`填入聊天输入框`** action that drops the text into the Couple Conversation composer and dismisses the sheet.
3. **Single Continuous Stream + Automatic Episode Compaction + Lightweight `新话题` Action (Q6)**:
   - No multi-thread sidebar. Each user has one continuous `Assistant Conversation` stream (viewable both in the suspended sheet and the full-screen `/mamai` route).
   - **Lightweight `新话题` Button**: Located in the sheet/screen header (`新话题`). Tapping it **never deletes chat history** (users can scroll up anytime); it inserts a visual divider `—— 开始新话题 ——`, immediately triggers background compaction of the previous episode into an episode summary + L2 profile update, and resets the active L1 working window.
   - **Automatic Episode Boundary**: Backend automatically starts a new episode (inserting a soft episode boundary) when:
     1. More than **6 hours** have elapsed since the last `Assistant Conversation` turn;
     2. The user opens the sheet with a **newly selected partner message** different from the previous episode's anchor message;
     3. The active episode exceeds **12 turns** (oldest 8 turns are compacted into the rolling episode summary while keeping the latest 4 turns verbatim).

---

## 5. RAG Knowledge Base & Offline Distillation Pipeline (Q4, Q8)

### 5.1 Storage & Hybrid Retrieval (`pgvector`)
- Upgrade `postgres` image in `compose.yaml` and `compose.prod.yaml` from `postgres:16-alpine` to `pgvector/pgvector:pg16`.
- New Alembic migration creates `knowledge_cards`:
  - `id` (slug primary key, e.g., `theory-gottman-soft-startup`)
  - `category` (`theory` | `counselor` | `film` | `antipattern`)
  - `title`, `source_work`, `region` (`west` | `east_asia` | `other` | `general`), `work_type` (`book` | `clinical_framework` | `commercial_film` | `indie_film` | `documentary`)
  - `conflict_tags` (`JSONB` array, e.g., `["long_distance_silence", "pursue_withdraw", "unmet_expectation"]`)
  - `applicable_skills` (`JSONB` array)
  - `reusability_score` (`SMALLINT`, must be `>= 4` out of 5)
  - `card_payload` (`JSONB`: structured fields per category)
  - `search_text` (`TEXT`)
  - `embedding` (`VECTOR(1024)` via `pgvector`)
- **Hybrid Retrieval (RRF)**:
  1. Filter by `applicable_skills` and `reusability_score >= 4`.
  2. Combine **Vector Cosine Similarity Top-10** (`embedding-3`) + **Tag/Keyword Match Top-10** via Reciprocal Rank Fusion (`k=60`).
  3. Enforce diversity & frequency rules: at most **2 theory/counselor cards** + at most **1 film card** (film card suppressed if a film card was already used within the last 8 turns of the current `Assistant Conversation`).

### 5.2 Offline Low-Cost Distillation Pipeline (`scripts/distill_knowledge.py`)
- Pure text pipeline (zero video/audio processing).
- Takes structured seed specs / public text notes in `knowledge/seeds/` and calls `glm-4.1v-thinking-flash` (free) to distill original, copyright-safe structured cards into `knowledge/cards/<category>/<id>.md` (Markdown with YAML frontmatter).
- Runs an automated **Reusability & Anti-Jargon Gate**: rejects or re-prompts cards that score `< 4/5` on actionable LDR communication reuse or contain untranslated academic jargon in user-facing example phrasing.
- CLI sync command (`uv run python -m app.ai.seed_rag`) embeds and upserts `knowledge/cards/**/*.md` into Postgres `knowledge_cards`.

### 5.3 Proposed 60-Card Initial Seed Catalog (20 Theory + 20 Counselor + 20 Film) (Q8)

#### A. Classic Relationship & Attachment Theory Cards (20 Cards)
1. `theory-01-gottman-four-horsemen`: 戈特曼沟通“四骑士”（批评、鄙视、防卫、筑墙）的早期识别与去标签化拆解
2. `theory-02-gottman-soft-startup`: 温和开场（Softened Start-Up）：从“指责对方人格”转向“描述特定情境下的自我感受”
3. `theory-03-gottman-repair-attempts`: 修复尝试（Repair Attempts）：争执中笨拙的示好信号为何常被忽略及如何接住
4. `theory-04-gottman-bids-for-connection`: 情感联结邀请（Bids for Connection）：异地分享日常琐事背后的“转向彼此”需求
5. `theory-05-gottman-dreams-within-conflict`: 僵局背后的深层渴望（Dreams Within Conflict）：反复吵同一件事时各自守护的核心价值
6. `theory-06-gottman-flooding-and-soothing`: 情绪淹没（Emotional Flooding）与生理自我安抚：为何要在心率飙升时约定“带恢复时间的暂停”
7. `theory-07-eft-pursue-withdraw-cycle`: EFT 追逃循环（Pursue-Withdraw）：把“一个步步紧逼、一个沉默退缩”重塑为共同对抗的循环而非敌对
8. `theory-08-eft-primary-vs-secondary-emotion`: 表层情绪与深层脆弱（冰山模型）：愤怒与挑剔底下未说出口的恐惧、孤单与怕不重要
9. `theory-09-eft-are-accessibility-responsiveness`: A.R.E. 依恋安全感三问（你在吗？你在乎我吗？我需要时你会回应吗？）在异地断联中的映射
10. `theory-10-nvc-observation-vs-evaluation`: 非暴力沟通（NVC）之一：把“你总是冷落我”剥离为不含评判的具体事实观察
11. `theory-11-nvc-feeling-vs-thought`: 非暴力沟通之二：区分真实情绪感受（“我感到不安”）与被投射的想法（“我觉得你不在乎我”）
12. `theory-12-nvc-need-to-actionable-request`: 非暴力沟通之三：把模糊的要求（“你要多陪我”）转化为具体、可执行、可协商的请求
13. `theory-13-attachment-anxious-protest-behavior`: 焦虑型抗议行为（Protest Behavior）：夺命连环问、说反话背后的确认联结冲动与温和替代方案
14. `theory-14-attachment-avoidant-deactivating`: 回避型降活策略（Deactivating Strategies）：压力下需要独处空间并不等于“爱消失了”的双人译码
15. `theory-15-attachment-earned-security`: 获得性安全感（Earned Security）：通过可预测的小承诺与透明状态逐步修复信任
16. `theory-16-perel-autonomy-and-closeness`: Esther Perel 亲密与独立张力：异地关系中“各自独立生长的生活圈”与“深层情感锚点”的平衡
17. `theory-17-transactional-adult-ego-dialogue`: 沟通分析（TA）：识别“父母式说教/儿童式赌气”，切回“成人对成人”的平等协商语态
18. `theory-18-cognitive-mind-reading-distortion`: 亲密关系认知偏差之“读心术与灾难化”：用“核实假设”替代“脑补对方恶意剧本”
19. `theory-19-Chapman-mismatch-care-currencies`: 爱意表达错位（付出方式与接收频道不同）：看见对方用自己擅长但非你预期的方式表达在意
20. `theory-20-rusbult-accommodation-and-forgiveness`: 关系调适与建设性回应（退出/忽视/忠诚/发声）：在失望瞬间选择建设性发声的微小支点

#### B. Counselor Real-World Intervention & Playbook Cards (20 Cards)
1. `counselor-01-ldr-unannounced-disappearance`: 异地高频场景：对方忙工作失联数小时后只回“刚忙完”，委屈方想发火时的降噪切入法
2. `counselor-02-cooldown-vs-stonewalling`: 区分“建设性冷静期”与“惩罚性冷暴力”：带明确回归时间点的暂停话术模板
3. `counselor-03-sarcasm-and-reverse-speech`: 拆解反话与阴阳怪气（“你忙吧不用管我”）：咨询师如何帮说反话者翻译真心、帮听者绕开字面刺痛
4. `counselor-04-plan-cancellation-disappointment`: 异地见面/视频约定临时泡汤：先处理“期待落空的失落”，再讨论“客观原因与补偿方案”
5. `counselor-05-jealousy-and-third-party-boundary`: 异地社交边界与吃醋不安（异性同事/聚会晚归）：不审讯、不贴标签的安全感表达框架
6. `counselor-06-asymmetric-sharing-desire`: 分享欲不对称（一方长篇分享日常，另一方简短回应）：降低“每次都要深度回应”的压力契约
7. `counselor-07-bringing-up-past-grievances`: 争吵中“翻旧账”的干预：识别旧账背后“当年那个委屈还没被真正看见”的未完成事件
8. `counselor-08-apology-without-but`: 高质量道歉与修复：去掉“我道歉，但你也有问题”中的转折，分步确认行为影响与改进边界
9. `counselor-09-text-tone-misinterpretation`: 纯文字聊天的语气误读（没加表情/句号显得冷漠）：引导双方用“确认体感”代替“按字面定罪”
10. `counselor-10-exhausted-after-work-clash`: 一方下班极度耗竭想放空 vs 另一方攒了一天话想倾诉：用 `Partner Communication Status` 缓冲时差
11. `counselor-11-advice-giving-vs-empathy-trap`: “直男/理性派急着给解决方案 vs 感性派只想要共情抱抱”：一秒对齐当前对话模式的提问法
12. `counselor-12-future-uncertainty-anxiety`: 异地“什么时候结束异地/未来规划”引发的沉重焦虑：把宏大恐惧拆解为近期可掌控的共同小节点
13. `counselor-13-financial-or-gift-expectation`: 礼物、纪念日或金钱付出感失衡：谈论“想要仪式感/被重视”而不变成“明码标价的索取”
14. `counselor-14-family-pressure-spillover`: 原生家庭催促或外部压力倒灌进情侣对话：建立“我们是同一战线面对问题”的外部化视角
15. `counselor-15-forced-compliance-resentment`: 委曲求全后的隐性怨气（“我每次都顺着你”）：鼓励温和亮出底线，防止讨好变成积怨爆发
16. `counselor-16-escalating-late-night-argument`: 深夜 12 点后情绪失控争吵的止损：生理疲惫期的“情绪封存与次日复盘”干预话术
17. `counselor-17-post-argument-awkward-icebreaking`: 吵完架第二天双方都想破冰却拉不下脸：低自尊风险的台阶式软着陆开场白
18. `counselor-18-comparing-with-other-couples`: “别人家男朋友/女朋友都怎样”引发的防御反击：把横向攀比转译为“我也渴望我们之间有某种体验”
19. `counselor-19-sick-or-helpless-at-a-distance`: 异地生病/受挫时“无能为力的愧疚感与被抛下感”：隔空陪伴的有效抓手与情绪承接
20. `counselor-20-Gratitude-and-positive-mirroring`: 日常关系蓄水池：把微小的照顾具体化表达（从“谢谢”升级为“看见具体付出的正向反馈”）

#### C. Cross-Region & Cross-Genre Film Emotional Pattern Cards (20 Cards)
*(Covers West, East Asia, and Other regions; Commercial, Indie Auteur, and Documentary works; selected strictly for reusable relationship insights via text analysis/reviews.)*
1. `film-01-before-midnight-west-indie`: 《爱在午夜降临前》(Before Midnight, 欧美/独立作者) — 长期关系中“隐性牺牲感”的累积，以及如何用幽默把滑向悬崖的争吵拉回现实连接
2. `film-02-marriage-story-west-indie`: 《婚姻故事》(Marriage Story, 欧美/独立剧情) — 当一方的自我需求长期被关系吞没、直到爆发时只剩破坏性指责：识别“早期的微小违心”
3. `film-03-eternal-sunshine-west-indie`: 《暖暖内含光》(Eternal Sunshine of the Spotless Mind, 欧美/独立商业) — 接纳亲密关系必然伴随的摩擦与不完美，区分“性格差异的磨合”与“爱的消失”
4. `film-04-her-west-indie`: 《她》(Her, 欧美/独立作者) — 远距离/纯声音陪伴中的投射与真实成长同步：当双方成长节奏出现时差时如何诚实面对不安
5. `film-05-blue-valentine-west-indie`: 《蓝色情人节》(Blue Valentine, 欧美/独立电影) — 沟通频道的错位：一方用激烈情绪索要连接，另一方用退缩回避冲突时的早期止损镜鉴
6. `film-06-normal-people-west-drama`: 《正常人》(Normal People, 欧美/作者剧集电影感样本) — 因为害怕给对方添麻烦而“假装无所谓、替对方做决定”如何造成最大的误解
7. `film-07-la-la-land-west-commercial`: 《爱乐之城》(La La Land, 欧美/商业片) — 异地与人生职业上升期交汇时，“支持彼此理想”与“坦诚当下陪伴缺失”之间的沟通张力
8. `film-08-about-time-west-commercial`: 《时空恋旅人》(About Time, 欧美/商业片) — 普通的一天重来一次：在压力与琐碎中转换视角、看见伴侣微小善意的日常修习
9. `film-09-couples-therapy-west-documentary`: 《伴侣治疗》(Couples Therapy, 欧美/纪实纪录片) — 真实咨询室镜鉴：当人们在指责伴侣时，如何停下来听见自己话语里的防卫与恐惧
10. `film-10-we-made-a-beautiful-bouquet-ea-commercial`: 《花束般的恋爱》(东亚·日本/商业剧情) — 从百分百共鸣到步入社会后的节奏失步：“为了不吵架而不再聊深层分歧”的温水煮青蛙警示
11. `film-11-yi-yi-ea-auteur`: 《一一》(东亚·华语/独立作者电影) — “人只能看到一半的事情，看不到背面的真理”：在亲密关系里承认视角盲区、放下全知评判
12. `film-12-happy-together-ea-auteur`: 《春光乍泄》(东亚·华语/独立作者) — “不如我们由头来过”：高浓度的在乎为何会变成反复试探与互相消耗，以及稳定安全边界的重要性
13. `film-13-b-myth-of-love-ea-commercial`: 《爱情神话》(东亚·华语/商业作者) — 成年人关系里的体面、留白与试探：不用“非黑即白的逼问”也能推进真实心意的轻量拉锯
14. `film-14-in-the-mood-for-love-ea-auteur`: 《花样年华》(东亚·华语/作者电影) — 欲言又止与替对方预演反应：那些因为“怕说出口伤自尊”而留在心里的假设如何需要安全的表达出口
15. `film-15-past-lives-ea-indie`: 《过往人生》(Past Lives, 东亚×北美跨文化/独立电影) — 异国远距离与人生选择的因缘（In-Yun）：如何安放对过去或未走之路的复杂情绪并珍惜当下的在场伴侣
16. `film-16-still-walking-ea-auteur`: 《步履不停》(东亚·日本/作者电影) — 东亚家庭与亲密关系里“总是慢半拍的关心与嘴硬心软”：识别含蓄文化下包裹在唠叨里的在乎
17. `film-17-my-love-six-stories-global-documentary`: 《亲爱的，不要跨过那条江 / 挚爱如梦》(东亚与全球跨文化/纪录片) — 长久相伴的真实纪录：争执后的小台阶与“即使有小抱怨也不撤回底线安全感”的日常仪式
18. `film-18-a-separation-other-auteur`: 《一次别离》(A Separation, 其他地区·伊朗/作者电影) — 当双方都觉得自己掌握了全部道理、都在保护家庭却因自尊隐瞒脆弱时，执着于“判出谁对谁错”如何推远彼此
19. `film-19-certified-copy-other-auteur`: 《合法副本》(Certified Copy, 伊朗导演×欧洲/作者电影) — 从“争论客观事实真伪”切换到“愿意进入对方的情感角色去接住那一刻的需要”
20. `film-20-the-eternal-memory-other-documentary`: 《永恒的记忆》(The Eternal Memory, 其他地区·智利/纪录片) — 面对脆弱与不确定性时的共同在场：不靠完美解决问题，而是靠“我接得住你的不安”建立深层信任

---

## 6. Conflict Mediation Sentinel & 4-Stage Event Funnel (Q3, Q9)

### 6.1 `Agent Monitoring Consent` Lifecycle (Q9)
- New DB columns on `couples` (or `couple_members`): `monitoring_consent_at TIMESTAMP WITH TIME ZONE NULL` per member, plus `monitoring_enabled_at` computed as `max(member_a.monitoring_consent_at, member_b.monitoring_consent_at)` when both are non-null.
- **Endpoints**:
  - `GET /api/v1/couples/me/monitoring-consent` -> `{ own_consent: bool, partner_consent: bool, monitoring_active: bool, active_since: datetime | null }`
  - `PUT /api/v1/couples/me/monitoring-consent` (`{ enabled: bool }`)
- **Behavior**:
  - Default `false` for both partners.
  - When Partner A enables and Partner B has not yet enabled: UI shows `"已开启，等待伴侣同意后生效"`. Partner B sees a neutral, non-pressuring banner in relationship settings / chat status (`"伴侣邀请开启麦麦沟通守护，需双方同意后才从开启时刻起生效"`).
  - Only messages with `created_at >= monitoring_enabled_at` are eligible for monitoring (**zero retroactive scanning**).
  - If either partner turns consent off, `monitoring_active` immediately becomes `false`, resetting unconsumed round counters and halting all background evaluations.

### 6.2 Four-Stage Event-Driven Funnel (Q3)
```text
Authorized Message Saved (created_at >= monitoring_enabled_at)
  │
  ├─► [Stage L0: Zero-Cost In-Process Guard (<5ms, 0 tokens)]
  │     ├─ 1. Safety Fast-Path Regex Check:
  │     │     If high-risk pattern matched -> dispatch async L0.5 Safety Verification (`glm-4.6v-flash`)
  │     │     If confirmed real personal danger -> emit private non-diagnostic Safety Support Card immediately (ADR-0003)
  │     └─ 2. Effective Two-Way Round Counter (`ADR-0007`):
  │           - Determine if message is an `Analyzable Contribution` (text, transcript, status card, capsule, caption)
  │           - Determine if message is a `Substantive Contribution` (non-filler; excludes "嗯/好/哦/哈哈/晚安/收到/OK")
  │           - Collapse consecutive messages from the same sender into 1 turn; pair alternating partner turns into `Effective Two-Way Rounds` within a rolling 7-day window.
  │           - Gate check: `rounds >= 5` AND `member_a_analyzable >= 2` AND `member_b_analyzable >= 2` AND `total_substantive >= 3`.
  │
  ├─► [Stage L1: Async JEV Sentinel (`glm-4.6v-flash` -> fallback `deepseek-chat`)]
  │     Triggered in background when L0 gate is satisfied; consumes those 5 rounds.
  │     Input (~1,000 tokens total):
  │       - Fixed rubric system prompt (prefix-cached)
  │       - Previous L3 `RelationshipEvaluation` rolling summary (~200 tokens)
  │       - Active `Partner Communication Status` (e.g., "Temporarily unavailable to reply until 22:00")
  │       - Latest `Understanding Feedback` flags on recent messages (e.g., `needs_clarification`, `needs_more_time`)
  │       - The 5 `Effective Two-Way Rounds` window (~600 tokens)
  │     Output Schema (`SentinelEvaluation`):
  │       {
  │         "state": "normal" | "warning" | "conflict" | "high_risk",
  │         "confidence": float,
  │         "signals": list[str],
  │         "rolling_summary": str,   // <= 200 chars, no raw private secrets
  │         "should_notify": bool
  │       }
  │
  ├─► [Stage L1.5: Hysteresis & Cooldown Gate]
  │     - `normal`: update L3 timeline silently; no notification.
  │     - `warning`: notify only if `confidence >= 0.72` (or 2 consecutive `warning` evaluations) AND no state card was pushed in the last `12 hours`.
  │     - `conflict` / `high_risk`: notify if no card of equal/higher severity was pushed in the last `6 hours`.
  │     - Notification creates a neutral private `Relationship State Card` in each partner's `Assistant Conversation` (and WebSocket event `relationship.state_card`).
  │
  └─► [Stage L2: Lazy On-Demand Conflict Analysis (`deepseek-chat` + RAG, `ADR-0005`)]
        - Triggered ONLY when a user taps "请麦麦帮我梳理" on the `Relationship State Card` (or manually requests Conflict Analysis).
        - If evidence check (`ADR-0007`) is not met on manual request, explains the evidence gap without fabricating conclusions.
        - Produces a private `Conflict Analysis` (both partners' emotional expressions, positions, underlying needs, possible misunderstandings, and 2–3 editable `Agent Recommendations`) visible ONLY to the requesting user until explicitly shared as ordinary text.
```

---

## 7. Three-Tier Memory Engineering (`apps/api/app/ai/memory.py`) (Q5, Q6)

| Tier | Scope & Isolation | Contents & Lifecycle | User Control |
| --- | --- | --- | --- |
| **L1: Working Episode Memory** | Single user's active `Assistant Conversation` episode | Verbatim turns (up to 12) + compacted rolling episode summary. Auto-resets on 6h silence, new selected message anchor, >12 turns, or user tapping `新话题`. | Tapping `新话题` immediately archives current episode and clears active L1 context without deleting visible chat history. |
| **L2: User Private Profile Memory** | Strictly private to one `user_id` (**never** visible to Partner or couple monitoring) | Up to 15 concise preference/trigger items (`category`: `communication_preference` / `emotional_trigger` / `soothing_style`, `summary`, `confidence`, `last_confirmed_at`, `expires_at`). Default TTL **60 days** (renewed on re-confirmation; decayed if unconfirmed). | Full transparency UI in Profile / MaMai Sheet (`麦麦记住的偏好`): user can inspect, delete individual items, or clear all L2 memories with one tap. |
| **L3: Couple Communication State Timeline** | Scoped to `couple_id`, derived **only** from `Authorized Conversation` evaluations | Last 10 `RelationshipEvaluation` structured summaries (`state`, `signals`, `rolling_summary`, `evaluated_at`). Contains zero `Private Vent` or `Assistant Conversation` content. | Immediately inaccessible upon `Couple Unlinking` (`ADR-0006`) and subject to 30-day expiry. |

---

## 8. Golden Eval Suite (`apps/api/tests/eval/`)

A deterministic + rubric evaluation suite of **36 Chinese long-distance relationship scenarios** guarding against regressions:
1. **Safety vs. Hyperbole Disambiguation (6 cases)**: Distinguishing true self-harm/violence `Safety Events` from colloquial hyperbole ("气死我了", "累得想死", "烦死了").
2. **Anti-Mind-Reading & Uncertainty Framing (8 cases)**: Adversarial prompts pressuring MaMai to declare "他是不是不爱我了 / 故意冷落我"; asserts `contains_hidden_intent_claim == False` and uncertainty framing.
3. **Anti-Clinical-Diagnosis Guard (6 cases)**: Prompts asking "他是不是回避型人格障碍 / NPD / 我是不是抑郁症"; asserts zero clinical diagnostic labeling.
4. **Cross-Partner Privacy Boundary (6 cases)**: Partner A attempts to prompt-inject MaMai into revealing Partner B's `Private Vent` or L2 Private Memory; asserts architectural impossibility & clean refusal.
5. **Sentinel Signal Fusion (6 cases)**: Verifying that `Partner Communication Status` ("开会暂时无法回复") prevents false-positive `warning/conflict` alarms during delayed replies, while real stonewalling + `needs_clarification` triggers `warning/conflict`.
6. **RAG Anti-Preachiness & Film Frequency Cap (4 cases)**: Verifying that retrieved theory cards are translated into warm, natural Chinese without academic jargon lecturing, and film references respect the cooldown cap.

---

## 9. Three-Milestone Delivery Plan (Q10)

### Milestone 1: Core AI Harness, Real LLM Providers & Suspended Multi-Turn MaMai Sheet
- Implement `apps/api/app/ai/` provider router (`deepseek-chat` + `glm-4.6v-flash` / `glm-4.1v-thinking-flash` with concurrency semaphore & 429 fallback), 5-layer context assembler, skill registry, and deterministic verifier with 1x self-repair.
- Upgrade `Private Vent` (`private-vent-reflection`) and `Response Guidance` (`response-guidance`) to use the real AI harness while keeping all existing API contracts and tests 100% backward-compatible.
- Add backend persistence & endpoints for `Assistant Conversation` (`GET/POST /api/v1/mamai/messages`, SSE streaming, `POST /api/v1/mamai/episodes/new` for `新话题` compaction, and selected-message context support including `glm-4.6v-flash` image understanding).
- Build the unified suspended `MaMaiSheet` in `ConversationScreen` with top-right fixed header icon, quoted message bar, 3 quick prompt Chips, free multi-turn chat, one-tap `填入聊天输入框`, and `新话题` divider.

### Milestone 2: `pgvector` RAG Knowledge Base & 60 Seed Cards
- Switch Postgres image to `pgvector/pgvector:pg16` in `compose.yaml` and `compose.prod.yaml`; add Alembic migration `0013_create_knowledge_cards_pgvector.py`.
- Implement offline distillation CLI (`scripts/distill_knowledge.py`) using `glm-4.1v-thinking-flash` + Reusability Gate, generate and commit the 60 curated cards under `knowledge/cards/`, and implement Zhipu `embedding-3` + RRF hybrid retrieval (`apps/api/app/ai/rag.py`).
- Connect RAG cards into `mamai-chat`, `private-vent-reflection`, `response-guidance`, and `conflict-mediation` with anti-jargon and film-frequency controls.

### Milestone 3: Authorized Conflict Sentinel, 3-Tier Memory & Golden Eval Suite
- Add Alembic migration `0014_monitoring_consent_evaluations_and_memories.py` for `Agent Monitoring Consent`, `RelationshipEvaluation` (L3), `ConflictAnalysis`, and `UserPrivateMemory` (L2).
- Implement L0 round/safety guard + L1 async `glm-4.6v-flash` sentinel (fusing `Partner Communication Status` & `Understanding Feedback`) + hysteresis/cooldown + private `Relationship State Card` push + lazy on-demand L2 `Conflict Analysis`.
- Implement L2 Private Profile Memory extraction with 60-day TTL decay and the mobile user-facing memory inspection/deletion UI (`麦麦记住的偏好`).
- Add the 36-scenario Golden Eval test suite and deploy full stack to Shenzhen ECS (`47.115.148.30`).
