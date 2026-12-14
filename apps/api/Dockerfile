# syntax=docker/dockerfile:1
# TimeMate API production image. Build context must be the repository root:
#   docker build -f apps/api/Dockerfile .
FROM python:3.12-slim

# Aliyun mirrors keep builds fast and reliable on the Shenzhen ECS host.
# Override elsewhere (e.g. GitHub-hosted CI runners, where the Aliyun
# mirrors are slow) with:
#   --build-arg PIP_INDEX_URL=https://pypi.org/simple
#   --build-arg APT_MIRROR=deb.debian.org
ARG PIP_INDEX_URL=https://mirrors.aliyun.com/pypi/simple/
ARG APT_MIRROR=mirrors.aliyun.com

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# Install ffmpeg so _normalize_audio_for_funasr can transcode mobile .m4a recordings
# to 16kHz mono .wav before calling the GGUF FunASR service.
RUN if [ -f /etc/apt/sources.list.d/debian.sources ]; then \
        sed -i "s|deb.debian.org|${APT_MIRROR}|g" /etc/apt/sources.list.d/debian.sources; \
    fi \
    && apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

RUN python -m pip install --index-url "${PIP_INDEX_URL}" "uv>=0.8,<1"

WORKDIR /app

# Install the exact production dependency set pinned in uv.lock (with hashes).
COPY pyproject.toml uv.lock ./
RUN uv export --frozen --no-dev --no-emit-project --format requirements-txt -o /tmp/requirements.txt \
    && uv pip install --system --index-url "${PIP_INDEX_URL}" -r /tmp/requirements.txt \
    && rm /tmp/requirements.txt

COPY apps/api/app ./apps/api/app
COPY apps/api/alembic ./apps/api/alembic
COPY apps/api/alembic.ini ./apps/api/alembic.ini
COPY knowledge ./knowledge

RUN useradd --system --uid 10001 --home-dir /app timemate \
    && chown -R timemate:timemate /app
USER timemate

WORKDIR /app/apps/api
EXPOSE 8001

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8001/api/v1/health', timeout=3)"

# A single worker is required: realtime chat fan-out (CoupleEventBroker) is in-process.
# Forwarded headers are only trusted from loopback by default (B5): direct
# clients must not spoof X-Forwarded-For. When the Caddy HTTPS reverse proxy
# is enabled, set TIMEMATE_FORWARDED_ALLOW_IPS to the proxy's address/subnet.
ENV TIMEMATE_FORWARDED_ALLOW_IPS=127.0.0.1
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port 8001 --workers 1 --proxy-headers --forwarded-allow-ips \"$TIMEMATE_FORWARDED_ALLOW_IPS\""]
