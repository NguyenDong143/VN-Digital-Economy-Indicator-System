FROM python:3.11-slim

WORKDIR /app

COPY packages/kts-core /app/packages/kts-core
COPY apps/api/requirements.txt /app/apps/api/requirements.txt
RUN pip install --no-cache-dir -r /app/apps/api/requirements.txt /app/packages/kts-core

COPY apps/api /app/apps/api
COPY pipelines /app/pipelines
COPY ["data/raw/0210.KTS Vietnam.xlsx", "/app/data/raw/0210.KTS Vietnam.xlsx"]

WORKDIR /app/apps/api
RUN sed -i 's/\r$//' /app/apps/api/start.sh && chmod +x /app/apps/api/start.sh

EXPOSE 8000
CMD ["/app/apps/api/start.sh"]
