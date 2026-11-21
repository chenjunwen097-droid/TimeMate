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
            "【当前任务：麦麦私密多轮陪伴对话 (mamai-chat)】\n"
            "1. 像温柔、清醒、有分寸感的好朋友一样用简短自然的中文回应"
            "（通常 2~4 句，不长篇说教）。\n"
            "2. 先接住用户此刻的感受，再给出 1 个低压力的澄清问题或温和视角。\n"
            "3. 如果提供了【用户显式选中的伴侣消息】，围绕这条消息与当前困扰展开。\n"
            "4. 若用户明确希望知道“怎么回复伴侣”，"
            "可在结尾给出一句用「」括起来的、可供用户编辑的口语化参考表达。\n"
            "5. 绝不使用心理学诊断名词，绝不武断宣称伴侣“故意/不爱/欺骗”。"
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
