FROM python:3.12-slim@sha256:d348349087e79cfc52b4a3eda389c62ff9cee8f71f01cafb9e0f4e3e7eb70c14
RUN sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources \
    && apt-get -o Acquire::Retries=3 update \
    && apt-get -o Acquire::Retries=3 install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.lock ./
RUN pip install --no-cache-dir --require-hashes -r requirements.lock
COPY editear ./editear
RUN useradd --uid 10001 --create-home editear
USER editear
ENV PYTHONUNBUFFERED=1 EDIT_EAR_MODE=cloud PORT=8080
CMD ["sh", "-c", "exec uvicorn editear.api:app --host 0.0.0.0 --port ${PORT}"]
