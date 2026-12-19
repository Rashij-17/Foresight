#!/usr/bin/env bash
set -euo pipefail

pip install --upgrade pip
pip install -r requirements.txt

# Collect static assets for WhiteNoise serving.
python manage.py collectstatic --noinput

# Run database migrations using direct (non-pooled) Neon URL when provided.
if [ -n "${DIRECT_DATABASE_URL:-}" ]; then
  DATABASE_URL="${DIRECT_DATABASE_URL}" python manage.py migrate --noinput
elif [ -n "${DATABASE_URL:-}" ]; then
  python manage.py migrate --noinput
else
  echo "WARNING: DATABASE_URL is not set; skipping automatic migrate during build."
fi
