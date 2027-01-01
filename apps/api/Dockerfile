FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# Create dedicated non-root runtime user and group (ISO A.8.9 / A.8.31)
RUN groupadd --gid 10001 appuser \
    && useradd --uid 10001 --gid 10001 --create-home --home-dir /home/appuser --shell /usr/sbin/nologin appuser

# Install dependencies in a separate layer for better cache reuse
COPY packages/kts-core /app/packages/kts-core
COPY apps/api/requirements.txt /app/apps/api/requirements.txt
RUN pip install --no-cache-dir -r /app/apps/api/requirements.txt /app/packages/kts-core

# Copy application source, pipelines, and initial seed workbook
COPY apps/api /app/apps/api
COPY pipelines /app/pipelines
COPY ["data/raw/2012.KTS Vietnam.xlsx", "/app/data/raw/2012.KTS Vietnam.xlsx"]

WORKDIR /app/apps/api
RUN sed -i 's/\r$//' /app/apps/api/start.sh \
    && chmod 0755 /app/apps/api/start.sh \
    && chown -R appuser:appuser /app

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import os, urllib.request; port = os.environ.get('PORT', '8000'); urllib.request.urlopen(f'http://127.0.0.1:{port}/health', timeout=4).read()" || exit 1

CMD ["/app/apps/api/start.sh"]
