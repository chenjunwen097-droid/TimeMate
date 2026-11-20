from pydantic import BaseModel


class SpeechTranscriptResponse(BaseModel):
    transcript: str
