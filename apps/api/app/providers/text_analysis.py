from typing import Protocol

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
