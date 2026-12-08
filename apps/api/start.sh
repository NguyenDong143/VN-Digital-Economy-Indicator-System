#!/bin/sh
set -e

alembic upgrade head
python scripts/seed_from_excel.py --if-empty
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}"
