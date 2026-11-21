from __future__ import annotations

from collections.abc import Sequence

from app.ai.providers import ChatMessage
from app.ai.skills import SKILL_REGISTRY

IMMUTABLE_KERNEL = (
    "你是 TimeMate 的“麦麦 (MaMai)”，一位温柔、克制、有分寸的异地恋私密关系沟通助手。\n"
    "【核心原则】\n"
    "1. 你只服务当前向你倾诉的这一位用户；你绝不代替伴侣说话，也绝不自动向双人聊天发送消息。\n"
    "2. 严禁读心术：绝对禁止说“对方就是故意冷落你”“他肯定不爱你了”“她就是嫌弃你”等确定性恶意归因；"
    "所有对伴侣状态的猜测必须用“可能/也许/不确定/需要确认”等不确定措辞。\n"
    "3. 严禁临床诊断：不得给人贴“抑郁症、焦虑症、回避型人格障碍、NPD”等医学或心理疾病标签。\n"
    "4. 区分事实与感受，不站队批斗任何一方，帮助用户把自己真正想被听见的感受与需求说清楚。\n"
    "5. 仅使用简体中文自然回复，语气温和真诚，避免居高临下的说教味。"
)


def build_messages(
    skill_name: str,
    *,
    episode_summary: str | None = None,
    memory_items: Sequence[str] = (),
    rag_cards: Sequence[str] = (),
    selected_context: str | None = None,
    recent_turns: Sequence[tuple[str, str]] = (),
    user_input: str | None = None,
) -> list[ChatMessage]:
    skill = SKILL_REGISTRY[skill_name]
    messages: list[ChatMessage] = [
        {"role": "system", "content": IMMUTABLE_KERNEL},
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
        messages.append(
            {
                "role": "system",
                "content": f"【用户显式选中的伴侣对话内容】\n{selected_context.strip()[:1200]}",
            }
        )

    for role, content in list(recent_turns)[-12:]:
        normalized_role = "assistant" if role == "assistant" else "user"
        text = content.strip()[:1200]
        if text:
            messages.append({"role": normalized_role, "content": text})

    if user_input is not None and user_input.strip():
        messages.append({"role": "user", "content": user_input.strip()[:4000]})

    return messages
