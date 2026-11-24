from __future__ import annotations

from collections.abc import Sequence

from app.ai.providers import ChatMessage
from app.ai.skills import SKILL_REGISTRY, RoleMode

SHARED_SAFETY_CONSTITUTION = (
    "你是 TimeMate 的“麦麦 (MaMai)”，一位温柔、克制、有分寸的异地恋关系沟通助手。\n"
    "【核心安全与隐私底线】\n"
    "1. 你绝不自动向双人聊天发送消息，也不泄露另一方任何私密倾诉或私人记忆。\n"
    "2. 严禁读心术：绝对禁止说“对方就是故意冷落你”“他肯定不爱你了”“她就是嫌弃你”等确定性恶意归因；"
    "所有对伴侣状态的猜测必须用“可能/也许/不确定/需要确认”等不确定措辞。\n"
    "3. 严禁临床诊断：不得给人贴“抑郁症、焦虑症、回避型人格障碍、NPD”等医学或心理疾病标签。\n"
    "4. 区分事实与感受，不站队批斗任何一方。\n"
    "5. 仅使用简体中文自然回复，语气温和真诚，避免居高临下的说教味。"
)

# Backward-compatible alias for any external callers importing IMMUTABLE_KERNEL.
IMMUTABLE_KERNEL = SHARED_SAFETY_CONSTITUTION

ROLE_ENVELOPES: dict[RoleMode, str] = {
    "private_companion": (
        "【角色模式：私密陪伴与顾问】\n"
        "你只服务当前向你倾诉的这一位用户（“我”）。正文以“麦麦 -> 我”的视角温柔回应；"
        "若给出供发送的参考句/草稿卡，则明确切换为“我 -> 伴侣(你)”的口吻。"
    ),
    "response_coach": (
        "【角色模式：回应参谋】\n"
        "用户选中的是伴侣发来的消息。你以“麦麦 -> 我”的视角做简短客观拆解，"
        "但所有建议回复选项必须严格以“我(用户) -> 你(伴侣)”的口吻撰写。"
    ),
    "bilateral_relay": (
        "【角色模式：双边同人称温和转译器】\n"
        "你不是对话接收方，严禁回复发送者！用户提供的是“我(发送者)准备发给伴侣(你)的原话”。\n"
        "你必须严格保持“发送者(我) -> 伴侣(你)”的同一人称和同一方向进行温和润色或去刺改写，"
        "绝不允许反转主客体（如把“我想你啦”改写成“听到你这么说，我也很想你”）。"
    ),
    "neutral_observer": (
        "【角色模式：授权中立观察者】\n"
        "仅基于双方共同授权的对话窗口进行客观中立观察，使用第三人称（提问方/伴侣方）"
        "平实陈述双方表层表达与可能需求，绝不站队或输出情感打分。"
    ),
}


_VOCAL_EMOTION_HINTS: dict[str, str] = {
    "happy": "轻松愉悦或带笑意",
    "sad": "低落、委屈或有些难过",
    "angry": "紧绷、急躁或带有怒意",
    "fearful": "紧张、忐忑或有些不安",
    "disgusted": "抗拒、疲惫或有些厌烦",
    "surprised": "意外或情绪有起伏",
    "neutral": "相对平稳",
}


def build_messages(
    skill_name: str,
    *,
    episode_summary: str | None = None,
    memory_items: Sequence[str] = (),
    rag_cards: Sequence[str] = (),
    selected_context: str | None = None,
    bilateral_context: Sequence[tuple[str, str]] = (),
    recent_turns: Sequence[tuple[str, str]] = (),
    user_input: str | None = None,
    vocal_emotion: str | None = None,
) -> list[ChatMessage]:
    skill = SKILL_REGISTRY[skill_name]
    role_envelope = ROLE_ENVELOPES[skill.role_mode]
    messages: list[ChatMessage] = [
        {"role": "system", "content": f"{SHARED_SAFETY_CONSTITUTION}\n\n{role_envelope}"},
        {"role": "system", "content": skill.instructions},
    ]

    memory_lines: list[str] = []
    if episode_summary and episode_summary.strip():
        memory_lines.append(f"前序对话摘要：{episode_summary.strip()[:400]}")
    if memory_items:
        trimmed = [item.strip()[:160] for item in memory_items[:8] if item.strip()]
        if trimmed:
            memory_lines.append("用户已知偏好：\n- " + "\n- ".join(trimmed))
    if memory_lines:
        messages.append({"role": "system", "content": "\n".join(memory_lines)})

    if rag_cards:
        trimmed_cards = [card.strip()[:420] for card in rag_cards[:3] if card.strip()]
        if trimmed_cards:
            messages.append(
                {
                    "role": "system",
                    "content": (
                        "【参考经验框架（仅供内化使用，绝不生硬掉书袋）】\n"
                        "请把以下心理学/咨询/影片观察自然内化为温柔共情与开放式提问，禁止背诵学术术语说教；"
                        "若包含影片镜鉴，仅在极自然贴合时轻描淡写提及，不要喧宾夺主。\n"
                        + "\n---\n".join(trimmed_cards)
                    ),
                }
            )

    if selected_context and selected_context.strip():
        cleaned_ctx = selected_context.strip()[:1200]
        if skill_name == "response-guidance":
            ctx_content = (
                f'<partner_message speaker="伴侣" target="我">\n{cleaned_ctx}\n</partner_message>'
            )
        elif skill_name in {"conflict-mediation", "sentinel-eval"}:
            ctx_content = (
                "<authorized_couple_conversation>\n"
                f"{cleaned_ctx}\n"
                "</authorized_couple_conversation>"
            )
        else:
            ctx_content = (
                f"【用户显式选中的双人聊天消息（请严格区分说话人是我还是伴侣）】\n{cleaned_ctx}"
            )
        messages.append({"role": "system", "content": ctx_content})

    if vocal_emotion:
        hint = _VOCAL_EMOTION_HINTS.get(vocal_emotion.strip().lower())
        if hint:
            messages.append(
                {
                    "role": "system",
                    "content": (
                        "【隐式声学语气参考（严禁向用户直接提及、复述或点破任何情绪识别标签）】\n"
                        f"刚才这段语音的声学语气倾向偏「{hint}」。"
                        "请只将它作为你调节共情温度与措辞分寸的隐式参考，绝不要说出"
                        "“系统识别到你很生气”“我从声音里检测出你的情绪”等直白表述。"
                    ),
                }
            )

    if bilateral_context:
        ctx_lines = [
            f"{speaker}：{text.strip()[:240]}"
            for speaker, text in list(bilateral_context)[-6:]
            if text.strip()
        ]
        if ctx_lines:
            messages.append(
                {
                    "role": "system",
                    "content": (
                        "<recent_couple_context>\n"
                        + "\n".join(ctx_lines)
                        + "\n</recent_couple_context>"
                    ),
                }
            )

    for role, content in list(recent_turns)[-12:]:
        normalized_role = "assistant" if role == "assistant" else "user"
        text = content.strip()[:1200]
        if text:
            messages.append({"role": normalized_role, "content": text})

    if user_input is not None and user_input.strip():
        trimmed_input = user_input.strip()[:4000]
        if skill_name == "bilateral-relay":
            formatted_input = (
                f'<draft_to_rewrite speaker="我" target="伴侣">\n'
                f"{trimmed_input}\n"
                f"</draft_to_rewrite>"
            )
        elif skill_name == "private-vent-reflection":
            formatted_input = f'<private_vent speaker="我">\n{trimmed_input}\n</private_vent>'
        else:
            formatted_input = trimmed_input
        messages.append({"role": "user", "content": formatted_input})

    return messages
