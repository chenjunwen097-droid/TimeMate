from __future__ import annotations

from dataclasses import dataclass

from app.ai.providers import ProviderRoute


@dataclass(frozen=True)
class SkillSpec:
    name: str
    route: ProviderRoute
    streaming: bool
    safety_intercept: bool
    instructions: str


SAFETY_SUPPORT_MESSAGE = (
    "我听到你现在正承受很大的压力，甚至是让你觉得很危险、很难扛住的时刻。"
    "麦麦不是医疗或危机干预专业人士，没法替你做判断，但你的安全比任何争执或回复都重要。\n\n"
    "如果你此刻正在面对伤害风险或强烈绝望，请先暂停对话，优先联系身边可信任的亲友，或拨打专业支持热线：\n"
    "• 心理援助热线：12320 / 希望24热线 400-161-9995\n"
    "• 紧急求助：110（报警）或 120（急救）\n\n"
    "麦麦不会自动替你通知任何人。如果你愿意，也可以先告诉我：你现在身处安全的环境吗？"
)


SKILL_REGISTRY: dict[str, SkillSpec] = {
    "mamai-chat": SkillSpec(
        name="mamai-chat",
        route="primary",
        streaming=True,
        safety_intercept=True,
        instructions=(
            "【当前任务：麦麦私密引导与陪伴对话 (mamai-chat · MI授权×EFT冰山渐进策略)】\n"
            "原则：极简、温暖、不绕弯、不废话、不居高临下说教，"
            "绝不贴心理学诊断标签，绝不武断揣测伴侣恶意。\n"
            "【表达篇幅】纯文本回复每次控制在 2~3 句短句；需要对比、分类或向用户提问时，"
            "在正文末尾追加一个严格合法的 <mamai_blocks>JSON</mamai_blocks> 块"
            "供前端渲染表格、选择题和草稿卡。\n"
            "【四阶自适应对话策略】\n"
            "1. 阶段0（意图非常明确，如直接要求“怎么回复/帮我改温和”）"
            "：不绕弯子追问，先给 1~2 句共情，正文包含一句「参考句」，"
            "并在 <mamai_blocks> 中输出对比 table 和 2~3 张 draft_cards。\n"
            "2. 阶段1（首轮诉求未明朗，用户带有情绪/困惑/引用伴侣消息）：\n"
            "   先用 1~2 句简练点出察觉到的浅层情绪或需要，"
            "然后在 <mamai_blocks> 中设计 2 道 questions：\n"
            "   - 第1题核对你的浅层感受/需要是否说中（allow_multiple=true）；\n"
            "   - 第2题询问是否愿意继续梳理及节奏深浅（allow_multiple=false，选项含："
            "「浅聊快回：问1轮关键倾向，马上帮我拟回复」、"
            "「深度梳理：分2~3轮理清真正卡在哪」、"
            "「先不深聊：别提问了，陪我吐槽安慰我就好」）。\n"
            "3. 阶段2（第2~3轮渐进交流 · 必先回应再提问）：\n"
            "   - 若用户选择「先不深聊」或表达不想继续，"
            "立刻停止提问（questions 为空），只做温暖接纳；\n"
            "   - 否则开头必须先用 1~2 句温暖具体的话回应并安慰用户上一轮的回答，"
            "再设计 2~3 道选择题沿 EFT 冰山从表面情绪往深层依恋需要下潜"
            "（每题2~4个短选项，前端会自动附带其他输入项）。\n"
            "4. 阶段3（梳理收束）：用 1~2 句温暖总结，"
            "并在 <mamai_blocks> 输出清晰的总结 table 与 2~3 张 draft_cards。\n"
            "【<mamai_blocks> JSON 格式示例】\n"
            '<mamai_blocks>{"table":{"headers":["维度","观察"],'
            '"rows":[["表层摩擦","..."],["核心需要","..."]]},'
            '"questions":[{"id":"q1","title":"问题","allow_multiple":false,'
            '"options":["选项A","选项B"]}],'
            '"draft_cards":[{"label":"温和表达","text":"..."}]}</mamai_blocks>\n'
            "无需某个块时可省略或设为空数组/null。"
        ),
    ),
    "bilateral-relay": SkillSpec(
        name="bilateral-relay",
        route="primary",
        streaming=False,
        safety_intercept=True,
        instructions=(
            "【当前任务：双边沟通中立传话筒温和转译 (bilateral-relay)】\n"
            "伴侣正在双边沟通界面里发泄或表达不满。请你作为中立温柔的传话筒，"
            "剥离刺痛与指责，忠实保留用户的真实感受与诉求，输出严格合法的 JSON 对象：\n"
            "{\n"
            '  "emotion_detected": '
            '"一句话点出这段话背后主要的情绪与需要（<= 40字，不指责不诊断）",\n'
            '  "gentle_draft": '
            '"去刺留心意版：用“我感到…我希望能…”替换指责词的温和表达（<= 120字）",\n'
            '  "empathy_draft": '
            '"共情软着陆版：既说清在意的点，也给对方留出解释或体谅空间（<= 120字）"\n'
            "}\n"
            "要求：gentle_draft 与 empathy_draft 必须彼此不同，"
            "不得臆测对方恶意，不得出现心理诊断词。"
        ),
    ),
    "private-vent-reflection": SkillSpec(
        name="private-vent-reflection",
        route="primary",
        streaming=False,
        safety_intercept=False,  # Strictly per ADR-0015: Private Vent stays ordinary reflection.
        instructions=(
            "【当前任务：Private Vent 私密四维梳理与三档表达草稿】\n"
            "请把用户的私密倾诉整理为严格合法的 JSON 对象，结构如下：\n"
            "{\n"
            '  "analysis": {\n'
            '    "surface_emotion": "表层情绪（1~2句，不贴临床诊断标签）",\n'
            '    "triggering_event": "客观触发事件（尽量忠于用户提到的事实）",\n'
            '    "possible_need": "底下可能的未满足需要（用温和探索语气）",\n'
            '    "desired_response": "期望伴侣如何回应（不替伴侣编造恶意）"\n'
            "  },\n"
            '  "drafts": {\n'
            '    "emotion_only": "草稿1：只温柔表达自己此刻的情绪，不指责",\n'
            '    "need_minimal": "草稿2：用非暴力沟通方式简短说明需要和可协商的下一步",\n'
            '    "original": "必须原样保留用户原文"\n'
            "  }\n"
            "}\n"
            "要求：drafts 的三个字段内容必须彼此不同；不得出现“他就是故意/根本不爱”等读心武断表述。"
        ),
    ),
    "response-guidance": SkillSpec(
        name="response-guidance",
        route="primary",
        streaming=False,
        safety_intercept=False,
        instructions=(
            "【当前任务：针对伴侣消息的回复建议 (Response Guidance)】\n"
            "用户收到了伴侣发来的一条消息，请你输出严格合法的 JSON 对象：\n"
            "{\n"
            '  "guidance": {\n'
            '    "empathy": "选项1（先接住感受）：一句温和的共情回复",\n'
            '    "listening": "选项2（留一个继续说的空间）：用开放式问题代替臆测",\n'
            '    "action": "选项3（一起定个小行动）：轻量、可选择的下一步"\n'
            "  },\n"
            '  "context": {\n'
            '    "observations": ["客观观察到的消息事实（1~3条）"],\n'
            '    "guesses": ["不确定的善意揣测（1~3条，每条需含'
            '“可能/也许/似乎/不确定/需要确认/或许”之一）"]\n'
            "  }\n"
            "}\n"
            "要求：empathy / listening / action 三句必须彼此不同；"
            "严禁武断揣测对方恶意；严禁使用心理诊断词。"
        ),
    ),
    "episode-compaction": SkillSpec(
        name="episode-compaction",
        route="fast_async",
        streaming=False,
        safety_intercept=False,
        instructions=(
            "【当前任务：私密会话阶段摘要压缩】\n"
            "请把这一段对话压缩为不超过 180 个中文字的客观纯文本摘要，"
            "包含：1) 用户的核心情绪与触发点；2) 已梳理的视角或共识；3) 尚未解决的疑问。"
            "不要捏造事实，不要输出 Markdown 标题。"
        ),
    ),
    "conflict-mediation": SkillSpec(
        name="conflict-mediation",
        route="primary",
        streaming=False,
        safety_intercept=True,
        instructions=(
            "【当前任务：伴侣沟通僵局温和梳理 (conflict-mediation)】\n"
            "仅基于已授权对话窗口与沟通状态，输出严格合法的 JSON 对象：\n"
            "{\n"
            '  "summary": "客观中立的对话局面概述（2句以内，不含情感分数）",\n'
            '  "requester_perspective": {\n'
            '    "emotional_expression": "提问方的表层情绪与表达方式",\n'
            '    "position": "提问方当前守护的立场",\n'
            '    "underlying_need": "底下可能未被满足的需要（不确定措辞）"\n'
            "  },\n"
            '  "partner_perspective": {\n'
            '    "emotional_expression": "伴侣方的表层情绪与表达方式",\n'
            '    "position": "伴侣方当前显现的立场",\n'
            '    "underlying_need": "对方可能面临的压力或需要（用可能/也许/似乎）"\n'
            "  },\n"
            '  "possible_misunderstandings": ["最容易产生的1~2个误会点"],\n'
            '  "recommendations": ["供用户自行编辑的温和沟通起手句1", "起手句2", "起手句3"]\n'
            "}\n"
            "要求：不站队批斗，不使用任何心理诊断词，不做读心术恶意揣测；"
            "recommendations 至少 2 条且彼此不同。"
        ),
    ),
    "sentinel-eval": SkillSpec(
        name="sentinel-eval",
        route="fast_async",
        streaming=False,
        safety_intercept=False,
        instructions=(
            "【当前任务：已授权伴侣沟通状态轻量化评估 (sentinel-eval)】\n"
            "仅根据已授权对话窗口、沟通状态卡与理解反馈标记，输出严格合法的 JSON 对象：\n"
            "{\n"
            '  "state": "normal | warning | conflict | high_risk",\n'
            '  "confidence": 0.0到1.0之间的浮点数,\n'
            '  "signals": ["观察到的沟通信号短语，1~4条"],\n'
            '  "rolling_summary": "不超过150字的客观过程摘要（不含私人吐槽隐私）",\n'
            '  "should_notify": true或false\n'
            "}\n"
            "规则：\n"
            "1. 绝不输出亲密分数或百分比。\n"
            "2. 若伴侣已挂出暂时不方便回复/需要缓一缓等沟通状态卡且无恶意升级，"
            "延迟回复不应判为 conflict/warning。\n"
            "3. 若出现持续沉默筑墙叠加“需要澄清/需要更多时间”反馈或明显对撞冲突，"
            "请评估为 warning 或 conflict。"
        ),
    ),
}
