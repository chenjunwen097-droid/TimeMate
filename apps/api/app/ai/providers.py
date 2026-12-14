from __future__ import annotations

import base64
import json
import logging
import re
import threading
import time
from collections.abc import Callable, Iterator, Sequence
from dataclasses import dataclass
from typing import Any, Literal
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from app.observability import log_event
from app.settings import Settings
from app.trace.recorder import record_span_if_tracing

logger = logging.getLogger(__name__)

ChatMessage = dict[str, Any]
ProviderRoute = Literal["primary", "fast_async", "thinking", "vision"]
SyncTransport = Callable[[Request, float], bytes]
StreamTransport = Callable[[Request, float], Iterator[bytes]]

_THINK_BLOCK_RE = re.compile(r"<think>.*?</think>", re.IGNORECASE | re.DOTALL)
_UNCLOSED_THINK_RE = re.compile(r"<think>.*$", re.IGNORECASE | re.DOTALL)
_ANSWER_TAG_RE = re.compile(r"</?answer>", re.IGNORECASE)


@dataclass(frozen=True)
class ProviderResponse:
    content: str
    model: str
    provider: str


@dataclass(frozen=True)
class _CandidateSpec:
    provider: str
    base_url: str
    api_key: str
    model: str
    disable_thinking: bool = False
    supports_json_mode: bool = True


class AICallError(RuntimeError):
    def __init__(
        self,
        message: str,
        *,
        provider: str,
        status_code: int | None = None,
        retryable: bool = True,
        concurrency_limited: bool = False,
    ) -> None:
        super().__init__(message)
        self.provider = provider
        self.status_code = status_code
        self.retryable = retryable
        self.concurrency_limited = concurrency_limited


def strip_thinking_tags(text: str) -> str:
    cleaned = _THINK_BLOCK_RE.sub("", text)
    cleaned = _UNCLOSED_THINK_RE.sub("", cleaned)
    cleaned = _ANSWER_TAG_RE.sub("", cleaned)
    return cleaned.strip()


def _supports_thinking_toggle(model: str) -> bool:
    """GLM 4.5/4.7 default to reasoning mode; toggle off so short outputs populate content."""
    return model.lower().startswith(("glm-4.5", "glm-4.7"))


def _supports_json_object_mode(provider: str, model: str) -> bool:
    """glm-4-flash-250414 stalls on response_format=json_object; verifier parses raw JSON text."""
    return not (provider == "zhipu" and model.lower().startswith("glm-4-flash"))


class AIProviderRouter:
    """Routes LLM calls across DeepSeek and Zhipu GLM with concurrency limits and fallbacks."""

    def __init__(
        self,
        settings: Settings,
        *,
        transport: SyncTransport | None = None,
        stream_transport: StreamTransport | None = None,
    ) -> None:
        self.settings = settings
        self._transport = transport or self._default_transport
        self._stream_transport = stream_transport or self._default_stream_transport
        self._glm_semaphore = threading.BoundedSemaphore(max(1, settings.glm_max_concurrency))

    @staticmethod
    def _log_ai_call(
        *,
        provider: str,
        model: str,
        route: str,
        outcome: str,
        started: float,
        usage: dict | None = None,
        ttft_ms: float | None = None,
    ) -> None:
        # Metadata only (I26): never log prompts, replies or private text.
        fields: dict[str, object] = {
            "provider": provider,
            "model": model,
            "route": route,
            "outcome": outcome,
            "latency_ms": round((time.perf_counter() - started) * 1000, 1),
        }
        if isinstance(usage, dict):
            for key in ("prompt_tokens", "completion_tokens", "total_tokens"):
                if isinstance(usage.get(key), int):
                    fields[key] = usage[key]
        log_event(logger, "ai_call", **fields)
        record_span_if_tracing(
            kind="llm",
            name=f"chat:{route}",
            provider=provider,
            model=model,
            status=outcome,
            latency_ms=fields["latency_ms"],
            ttft_ms=ttft_ms,
            prompt_tokens=int(fields.get("prompt_tokens") or 0),
            completion_tokens=int(fields.get("completion_tokens") or 0),
        )

    def _deadline(self) -> float:
        return time.monotonic() + max(0.1, self.settings.ai_total_deadline_seconds)

    def _remaining_timeout(self, deadline: float) -> float | None:
        remaining = deadline - time.monotonic()
        if remaining <= 0.05:
            return None
        return min(self.settings.ai_timeout_seconds, remaining)

    @property
    def has_live_provider(self) -> bool:
        return bool(self.settings.ai_enabled and (self._key("deepseek") or self._key("zhipu")))

    @property
    def has_vision_provider(self) -> bool:
        return bool(self.settings.ai_enabled and self._key("zhipu"))

    @property
    def has_embedding_provider(self) -> bool:
        return bool(self.settings.ai_enabled and self._key("zhipu"))

    def chat(
        self,
        route: ProviderRoute,
        messages: list[ChatMessage],
        *,
        json_mode: bool = False,
        temperature: float = 0.7,
        max_tokens: int = 1200,
        deadline_at: float | None = None,
    ) -> ProviderResponse:
        candidates = self._route_candidates(route)
        if not candidates:
            raise AICallError(
                "No live AI provider is configured",
                provider="none",
                retryable=False,
            )

        last_error: AICallError | None = None
        saturated_providers: set[str] = set()
        deadline = deadline_at if deadline_at is not None else self._deadline()
        for candidate in candidates:
            if candidate.provider in saturated_providers:
                continue
            started = time.perf_counter()
            timeout = self._remaining_timeout(deadline)
            if timeout is None:
                logger.warning("AI chat total deadline exceeded before %s", candidate.provider)
                break
            try:
                content, usage = self._call_candidate(
                    candidate,
                    messages,
                    json_mode=json_mode,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    timeout=timeout,
                )
                self._log_ai_call(
                    provider=candidate.provider,
                    model=candidate.model,
                    route=route,
                    outcome="ok",
                    started=started,
                    usage=usage,
                )
                return ProviderResponse(
                    content=content,
                    model=candidate.model,
                    provider=candidate.provider,
                )
            except AICallError as error:
                self._log_ai_call(
                    provider=candidate.provider,
                    model=candidate.model,
                    route=route,
                    outcome="error",
                    started=started,
                )
                logger.warning(
                    "AI candidate failed provider=%s model=%s: %s",
                    candidate.provider,
                    candidate.model,
                    error,
                )
                if error.concurrency_limited:
                    saturated_providers.add(candidate.provider)
                last_error = error
                continue

        if last_error is None:
            last_error = AICallError("AI total deadline exceeded", provider="none", retryable=True)
        raise last_error

    def stream_chat(
        self,
        route: ProviderRoute,
        messages: list[ChatMessage],
        *,
        temperature: float = 0.7,
        max_tokens: int = 1200,
    ) -> Iterator[str]:
        candidates = self._route_candidates(route)
        if not candidates:
            raise AICallError(
                "No live AI provider is configured",
                provider="none",
                retryable=False,
            )

        last_error: AICallError | None = None
        saturated_providers: set[str] = set()
        deadline = self._deadline()
        for candidate in candidates:
            if candidate.provider in saturated_providers:
                continue
            timeout = self._remaining_timeout(deadline)
            if timeout is None:
                logger.warning("AI stream total deadline exceeded before %s", candidate.provider)
                break
            emitted_any = False
            ttft_ms: float | None = None
            started = time.perf_counter()
            try:
                for chunk in self._stream_candidate(
                    candidate,
                    messages,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    timeout=timeout,
                ):
                    if chunk:
                        if not emitted_any:
                            ttft_ms = round((time.perf_counter() - started) * 1000, 1)
                        emitted_any = True
                        yield chunk
                if emitted_any:
                    self._log_ai_call(
                        provider=candidate.provider,
                        model=candidate.model,
                        route=route,
                        outcome="ok",
                        started=started,
                        ttft_ms=ttft_ms,
                    )
                    return
                last_error = AICallError(
                    "Stream completed without text output",
                    provider=candidate.provider,
                )
            except AICallError as error:
                if emitted_any:
                    raise error
                if error.concurrency_limited:
                    saturated_providers.add(candidate.provider)
                last_error = error
                continue

        if last_error is not None:
            raise last_error

    def describe_image(self, image_bytes: bytes, content_type: str) -> str | None:
        if not self.has_vision_provider or not image_bytes:
            return None
        safe_type = content_type if content_type.startswith("image/") else "image/jpeg"
        encoded = base64.b64encode(image_bytes).decode("ascii")
        messages: list[ChatMessage] = [
            {
                "role": "system",
                "content": (
                    "你是一个客观图片描述器。请用1到2句中文客观描述图片里的主要场景、物体或文字，"
                    "不要揣测拍摄者的心理动机或评价感情状态。"
                ),
            },
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": "请客观描述这张聊天图片的内容。"},
                    {
                        "type": "image_url",
                        "image_url": {"url": f"data:{safe_type};base64,{encoded}"},
                    },
                ],
            },
        ]
        try:
            result = self.chat("vision", messages, temperature=0.2, max_tokens=200)
        except Exception:
            logger.warning("AI vision describe_image fallback to None", exc_info=True)
            return None
        description = result.content.strip()
        return description or None

    def embed_texts(
        self,
        texts: Sequence[str],
        *,
        dimensions: int = 1024,
    ) -> list[list[float]] | None:
        if not self.has_embedding_provider or not texts:
            return None
        zhipu_key = self._key("zhipu")
        cleaned = [item.strip()[:2000] or " " for item in texts]
        body = {
            "model": self.settings.zhipu_embedding_model,
            "input": cleaned,
            "dimensions": dimensions,
        }
        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Authorization": f"Bearer {zhipu_key}",
        }
        request = Request(
            f"{self.settings.zhipu_base_url.rstrip('/')}/embeddings",
            data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
            headers=headers,
            method="POST",
        )
        started = time.perf_counter()
        try:
            acquired = self._acquire_provider_slot("zhipu")
            try:
                raw = self._execute_sync("zhipu", request)
            finally:
                if acquired:
                    self._glm_semaphore.release()
            payload = json.loads(raw.decode("utf-8"))
        except Exception:
            self._log_ai_call(
                provider="zhipu",
                model=self.settings.zhipu_embedding_model,
                route="embedding",
                outcome="error",
                started=started,
            )
            logger.warning("AI embedding fallback to None", exc_info=True)
            return None
        usage = payload.get("usage") if isinstance(payload, dict) else None
        self._log_ai_call(
            provider="zhipu",
            model=self.settings.zhipu_embedding_model,
            route="embedding",
            outcome="ok",
            started=started,
            usage=usage if isinstance(usage, dict) else None,
        )

        data = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(data, list) or len(data) != len(cleaned):
            return None

        indexed: list[tuple[int, list[float]]] = []
        for pos, item in enumerate(data):
            if not isinstance(item, dict):
                return None
            raw_vec = item.get("embedding")
            if not isinstance(raw_vec, list) or len(raw_vec) != dimensions:
                return None
            idx = item.get("index", pos)
            if not isinstance(idx, int):
                idx = pos
            try:
                vector = [float(val) for val in raw_vec]
            except (TypeError, ValueError):
                return None
            indexed.append((idx, vector))

        indexed.sort(key=lambda pair: pair[0])
        return [vec for _, vec in indexed]

    def embed_text(self, text: str, *, dimensions: int = 1024) -> list[float] | None:
        if not text.strip():
            return None
        vectors = self.embed_texts([text], dimensions=dimensions)
        if not vectors:
            return None
        return vectors[0]

    def _key(self, provider: Literal["deepseek", "zhipu"]) -> str:
        raw = (
            self.settings.deepseek_api_key
            if provider == "deepseek"
            else self.settings.zhipu_api_key
        )
        return (raw or "").strip()

    def _zhipu_candidate(
        self,
        zhipu_key: str,
        model: str,
        *,
        disable_thinking: bool,
    ) -> _CandidateSpec:
        return _CandidateSpec(
            provider="zhipu",
            base_url=self.settings.zhipu_base_url.rstrip("/"),
            api_key=zhipu_key,
            model=model,
            disable_thinking=disable_thinking and _supports_thinking_toggle(model),
            supports_json_mode=_supports_json_object_mode("zhipu", model),
        )

    def _route_candidates(self, route: ProviderRoute) -> list[_CandidateSpec]:
        if not self.settings.ai_enabled:
            return []

        deepseek_key = self._key("deepseek")
        zhipu_key = self._key("zhipu")

        deepseek = (
            _CandidateSpec(
                provider="deepseek",
                base_url=self.settings.deepseek_base_url.rstrip("/"),
                api_key=deepseek_key,
                model=self.settings.deepseek_model,
                disable_thinking=False,
                supports_json_mode=True,
            )
            if deepseek_key
            else None
        )

        ordered: list[_CandidateSpec | None] = []
        if route == "primary":
            ordered.append(deepseek)
            if zhipu_key:
                for model in self.settings.glm_primary_models:
                    ordered.append(self._zhipu_candidate(zhipu_key, model, disable_thinking=True))
        elif route == "fast_async":
            if zhipu_key:
                for model in self.settings.glm_fast_models:
                    ordered.append(self._zhipu_candidate(zhipu_key, model, disable_thinking=True))
            ordered.append(deepseek)
        elif route == "thinking":
            if zhipu_key:
                for model in (
                    "glm-4.7-flash",
                    "glm-4.5-flash",
                    self.settings.glm_thinking_model,
                    "glm-4-flash-250414",
                ):
                    ordered.append(self._zhipu_candidate(zhipu_key, model, disable_thinking=False))
            ordered.append(deepseek)
        else:
            if zhipu_key:
                for model in (self.settings.glm_vision_model, self.settings.glm_thinking_model):
                    ordered.append(self._zhipu_candidate(zhipu_key, model, disable_thinking=False))

        seen: set[tuple[str, str]] = set()
        deduped: list[_CandidateSpec] = []
        for spec in ordered:
            if spec is None or not spec.model.strip():
                continue
            key = (spec.provider, spec.model)
            if key in seen:
                continue
            seen.add(key)
            deduped.append(spec)
        return deduped

    def _build_request(
        self,
        candidate: _CandidateSpec,
        messages: list[ChatMessage],
        *,
        stream: bool,
        json_mode: bool,
        temperature: float,
        max_tokens: int,
    ) -> Request:
        body: dict[str, Any] = {
            "model": candidate.model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": stream,
        }
        if json_mode and not stream and candidate.supports_json_mode:
            body["response_format"] = {"type": "json_object"}
        if candidate.disable_thinking:
            body["thinking"] = {"type": "disabled"}

        headers = {
            "Content-Type": "application/json",
            "Accept": "text/event-stream" if stream else "application/json",
            "Authorization": f"Bearer {candidate.api_key}",
        }
        return Request(
            f"{candidate.base_url}/chat/completions",
            data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
            headers=headers,
            method="POST",
        )

    def _acquire_provider_slot(self, provider: str) -> bool:
        if provider != "zhipu":
            return False
        acquired = self._glm_semaphore.acquire(timeout=0.5)
        if not acquired:
            raise AICallError(
                "Zhipu concurrency limit reached",
                provider="zhipu",
                status_code=429,
                retryable=True,
                concurrency_limited=True,
            )
        return True

    def _call_candidate(
        self,
        candidate: _CandidateSpec,
        messages: list[ChatMessage],
        *,
        json_mode: bool,
        temperature: float,
        max_tokens: int,
        timeout: float | None = None,
    ) -> tuple[str, dict | None]:
        acquired = self._acquire_provider_slot(candidate.provider)
        try:
            request = self._build_request(
                candidate,
                messages,
                stream=False,
                json_mode=json_mode,
                temperature=temperature,
                max_tokens=max_tokens,
            )
            raw = self._execute_sync(candidate.provider, request, timeout=timeout)
        finally:
            if acquired:
                self._glm_semaphore.release()

        try:
            payload = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise AICallError(
                "Provider returned invalid JSON",
                provider=candidate.provider,
            ) from exc

        content = self._extract_message_content(payload)
        cleaned = strip_thinking_tags(content)
        if not cleaned:
            raise AICallError(
                "Provider returned empty content",
                provider=candidate.provider,
            )
        usage = payload.get("usage") if isinstance(payload, dict) else None
        return cleaned, usage if isinstance(usage, dict) else None

    def _stream_candidate(
        self,
        candidate: _CandidateSpec,
        messages: list[ChatMessage],
        *,
        temperature: float,
        max_tokens: int,
        timeout: float | None = None,
    ) -> Iterator[str]:
        acquired = self._acquire_provider_slot(candidate.provider)
        try:
            request = self._build_request(
                candidate,
                messages,
                stream=True,
                json_mode=False,
                temperature=temperature,
                max_tokens=max_tokens,
            )
            raw_lines = self._execute_stream(candidate.provider, request, timeout=timeout)
            yield from self._iter_visible_sse_deltas(candidate.provider, raw_lines)
        finally:
            if acquired:
                self._glm_semaphore.release()

    def _execute_sync(
        self, provider: str, request: Request, *, timeout: float | None = None
    ) -> bytes:
        try:
            return self._transport(
                request, timeout if timeout is not None else self.settings.ai_timeout_seconds
            )
        except HTTPError as exc:
            raise AICallError(
                f"Provider returned HTTP {exc.code}",
                provider=provider,
                status_code=exc.code,
                retryable=True,
            ) from exc
        except (URLError, TimeoutError, OSError) as exc:
            raise AICallError(
                f"Provider transport failed: {exc}",
                provider=provider,
                retryable=True,
            ) from exc

    def _execute_stream(
        self, provider: str, request: Request, *, timeout: float | None = None
    ) -> Iterator[bytes]:
        try:
            return self._stream_transport(
                request, timeout if timeout is not None else self.settings.ai_timeout_seconds
            )
        except HTTPError as exc:
            raise AICallError(
                f"Provider stream returned HTTP {exc.code}",
                provider=provider,
                status_code=exc.code,
                retryable=True,
            ) from exc
        except (URLError, TimeoutError, OSError) as exc:
            raise AICallError(
                f"Provider stream failed: {exc}",
                provider=provider,
                retryable=True,
            ) from exc

    def _iter_visible_sse_deltas(
        self,
        provider: str,
        raw_lines: Iterator[bytes],
    ) -> Iterator[str]:
        in_think = False
        buffer = ""
        try:
            for raw_line in raw_lines:
                line = raw_line.decode("utf-8", errors="replace").strip()
                if not line or not line.startswith("data:"):
                    continue
                data_part = line[5:].strip()
                if data_part == "[DONE]":
                    break
                try:
                    payload = json.loads(data_part)
                except json.JSONDecodeError:
                    continue
                delta = self._extract_delta_content(payload)
                if not delta:
                    continue
                buffer += delta
                while buffer:
                    if in_think:
                        end_idx = buffer.lower().find("</think>")
                        if end_idx == -1:
                            # Keep tail in case `</think>` spans chunks.
                            buffer = buffer[-8:]
                            break
                        buffer = buffer[end_idx + 8 :]
                        in_think = False
                        continue
                    start_idx = buffer.lower().find("<think>")
                    if start_idx != -1:
                        visible = buffer[:start_idx]
                        if visible:
                            yield visible
                        buffer = buffer[start_idx + 7 :]
                        in_think = True
                        continue
                    # Hold back possible partial `<think>` prefix at chunk end.
                    partial_idx = buffer.rfind("<")
                    if partial_idx != -1 and "<think>".startswith(buffer[partial_idx:].lower()):
                        visible = buffer[:partial_idx]
                        if visible:
                            yield visible
                        buffer = buffer[partial_idx:]
                        break
                    yield buffer
                    buffer = ""
        except HTTPError as exc:
            raise AICallError(
                f"Provider stream interrupted with HTTP {exc.code}",
                provider=provider,
                status_code=exc.code,
            ) from exc
        except (URLError, TimeoutError, OSError) as exc:
            raise AICallError(
                f"Provider stream interrupted: {exc}",
                provider=provider,
            ) from exc

        if buffer and not in_think and not buffer.lower().startswith("<think"):
            yield buffer

    @staticmethod
    def _extract_message_content(payload: Any) -> str:
        if not isinstance(payload, dict):
            return ""
        choices = payload.get("choices")
        if not isinstance(choices, list) or not choices:
            return ""
        first = choices[0]
        if not isinstance(first, dict):
            return ""
        message = first.get("message")
        if not isinstance(message, dict):
            return ""
        content = message.get("content")
        return content if isinstance(content, str) else ""

    @staticmethod
    def _extract_delta_content(payload: Any) -> str:
        if not isinstance(payload, dict):
            return ""
        choices = payload.get("choices")
        if not isinstance(choices, list) or not choices:
            return ""
        first = choices[0]
        if not isinstance(first, dict):
            return ""
        delta = first.get("delta")
        if not isinstance(delta, dict):
            return ""
        content = delta.get("content")
        return content if isinstance(content, str) else ""

    @staticmethod
    def _default_transport(request: Request, timeout: float) -> bytes:
        with urlopen(request, timeout=timeout) as response:
            return response.read()

    @staticmethod
    def _default_stream_transport(request: Request, timeout: float) -> Iterator[bytes]:
        response = urlopen(request, timeout=timeout)
        try:
            yield from response
        finally:
            response.close()
