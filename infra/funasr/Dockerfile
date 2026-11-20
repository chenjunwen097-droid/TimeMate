FROM python:3.11-slim

ARG PIP_INDEX_URL=https://pypi.org/simple

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    MODELSCOPE_CACHE=/models

RUN sed -i 's|deb.debian.org|mirrors.aliyun.com|g' /etc/apt/sources.list.d/debian.sources \
    && apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg libsndfile1 \
    && rm -rf /var/lib/apt/lists/*

RUN python -m pip install --no-cache-dir --upgrade pip \
    && python -m pip install --no-cache-dir \
        torch torchaudio \
        --index-url https://download.pytorch.org/whl/cpu \
        --extra-index-url ${PIP_INDEX_URL} \
    && python -m pip install --no-cache-dir \
        "funasr>=1.4.27,<2" \
        "fastapi>=0.116,<1" \
        "uvicorn>=0.35,<1" \
        "python-multipart>=0.0.20,<1" \
        --index-url ${PIP_INDEX_URL}

EXPOSE 8000

CMD ["funasr-server", "--host", "0.0.0.0", "--port", "8000", "--model", "sensevoice", "--device", "cpu"]
