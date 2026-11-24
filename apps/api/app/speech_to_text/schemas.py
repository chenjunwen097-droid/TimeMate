from pydantic import BaseModel


class SpeechTranscriptResponse(BaseModel):
    transcript: str
    vocal_emotion: str | None = None
