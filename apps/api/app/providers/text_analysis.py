import re
from typing import Annotated, Protocol

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ReflectionAnalysis(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    surface_emotion: str = Field(min_length=1, max_length=1000)
    triggering_event: str = Field(min_length=1, max_length=2000)
    possible_need: str = Field(min_length=1, max_length=1000)
    desired_response: str = Field(min_length=1, max_length=1000)


class ExpressionDrafts(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    emotion_only: str = Field(min_length=1, max_length=5000)
    need_minimal: str = Field(min_length=1, max_length=5000)
    original: str = Field(min_length=1, max_length=5000)

    @model_validator(mode="after")
    def drafts_must_be_distinct(self) -> "ExpressionDrafts":
        if len({self.emotion_only, self.need_minimal, self.original}) != 3:
            raise ValueError("Expression drafts must be distinct")
        return self


class TextAnalysisResult(BaseModel):
    analysis: ReflectionAnalysis
    drafts: ExpressionDrafts


class TextAnalysisProvider(Protocol):
    def analyze(self, text: str) -> TextAnalysisResult: ...


class ResponseGuidanceTips(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    empathy: str = Field(min_length=1, max_length=5000)
    listening: str = Field(min_length=1, max_length=5000)
    action: str = Field(min_length=1, max_length=5000)

    @model_validator(mode="after")
    def tips_must_be_distinct(self) -> "ResponseGuidanceTips":
        if len({self.empathy, self.listening, self.action}) != 3:
            raise ValueError("Response guidance tips must be distinct")
        if any(
            contains_hidden_intent_claim(text)
            for text in (self.empathy, self.listening, self.action)
        ):
            raise ValueError("Response guidance must not claim hidden intent")
        return self


class ResponseGuidanceContext(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    observations: list[Annotated[str, Field(min_length=1, max_length=2000)]] = Field(
        min_length=1,
        max_length=5,
    )
    guesses: list[Annotated[str, Field(min_length=1, max_length=2000)]] = Field(
        min_length=1,
        max_length=5,
    )

    @model_validator(mode="after")
    def guesses_must_be_uncertain(self) -> "ResponseGuidanceContext":
        uncertainty = ("可能", "也许", "似乎", "不确定", "需要确认", "或许")
        if not all(any(marker in guess for marker in uncertainty) for guess in self.guesses):
            raise ValueError("Guesses must be framed as uncertain")
        if any(contains_hidden_intent_claim(text) for text in (*self.observations, *self.guesses)):
            raise ValueError("Response guidance must not claim hidden intent")
        return self


class ResponseGuidanceResult(BaseModel):
    guidance: ResponseGuidanceTips
    context: ResponseGuidanceContext


class ResponseDraftCheck(BaseModel):
    emotion_acknowledged: bool
    facts_and_guesses_distinguished: bool
    clear_next_step: bool


class ResponseGuidanceProvider(Protocol):
    def build_response_guidance(self, received_text: str) -> ResponseGuidanceResult: ...

    def check_response_draft(self, draft: str) -> ResponseDraftCheck: ...


def contains_hidden_intent_claim(text: str) -> bool:
    patterns = (
        r"我(?:已经)?(?:知道|清楚|确定).{0,8}(?:想法|意图|故意|不爱|冷落|嫌弃)",
        r"(?:他|她|对方)(?:就是|一定|肯定|根本).{0,10}"
        r"(?:故意|不爱|冷落|嫌弃|骗)",
        r"(?:他|她|对方).{0,4}(?:故意冷落|根本不爱|就是嫌弃)",
    )
    return any(re.search(pattern, text) for pattern in patterns)


class LocalChineseTextAnalysisProvider:
    def analyze(self, text: str) -> TextAnalysisResult:
        emotion = (
            "可能夹杂着失落、想念，以及等待回应时的不安。"
            if any(word in text for word in ("等", "消息", "失落", "不安"))
            else "你可能正在经历一种需要被认真听见的情绪。"
        )
        trigger = f"你提到的这件事是：{text[:80]}"
        need = "你可能需要被回应、被理解，也需要知道对方何时方便继续交流。"
        desired = "你或许希望对方先接住感受，再一起找一个不会增加压力的沟通方式。"
        emotion_drafts = (
            "我现在有点失落，也有点想你。",
            "我现在心里有些复杂，也有一点失落。",
            "我现在需要先照顾一下自己的感受。",
        )
        emotion_only = next(draft for draft in emotion_drafts if draft != text)
        need_drafts = (
            "我刚才有些不安。如果你忙，能不能告诉我大概什么时候方便回？",
            "我想先被听见，也想知道你什么时候方便继续聊。",
            "我有些不安，想确认我们还能好好说话。",
        )
        need_minimal = next(draft for draft in need_drafts if draft not in {text, emotion_only})
        return TextAnalysisResult(
            analysis=ReflectionAnalysis(
                surface_emotion=emotion,
                triggering_event=trigger,
                possible_need=need,
                desired_response=desired,
            ),
            drafts=ExpressionDrafts(
                emotion_only=emotion_only,
                need_minimal=need_minimal,
                original=text,
            ),
        )


class LocalChineseResponseGuidanceProvider:
    def build_response_guidance(self, received_text: str) -> ResponseGuidanceResult:
        tired = any(word in received_text for word in ("累", "会议", "忙", "晚一点"))
        empathy = (
            "听起来你今天真的很累。谢谢你愿意把现在的状态告诉我。"
            if tired
            else "我听到你现在不太好受。谢谢你愿意把这件事告诉我。"
        )
        listening = "我想更懂你一点：现在你更需要我先听你说，还是先给你一点空间？"
        action = "如果你愿意，晚一点再告诉我什么时候方便继续聊，我们可以按你的节奏来。"
        return ResponseGuidanceResult(
            guidance=ResponseGuidanceTips(
                empathy=empathy,
                listening=listening,
                action=action,
            ),
            context=ResponseGuidanceContext(
                observations=[f"对方的消息明确提到：{received_text[:120]}"],
                guesses=["我不确定对方此刻更需要陪伴还是独处，这需要直接询问后确认。"],
            ),
        )

    def check_response_draft(self, draft: str) -> ResponseDraftCheck:
        emotion_words = r"累|感受|听起来|辛苦|理解|不好受|难过|担心|开心|需要"
        guess_words = r"不确定|可能|也许|似乎|或许|需要确认"
        certainty_claims = r"你就是|你总是|你根本|你一定|一定是因为|我知道你"
        next_step_words = r"[？?]|一起|方便|晚一点|明天|今晚|告诉我|可以吗"
        return ResponseDraftCheck(
            emotion_acknowledged=bool(re.search(emotion_words, draft)),
            facts_and_guesses_distinguished=(
                bool(re.search(guess_words, draft)) and not bool(re.search(certainty_claims, draft))
            ),
            clear_next_step=bool(re.search(next_step_words, draft)),
        )
