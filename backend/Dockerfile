# Optional Dockerfile for Foresight Backend WITH cppcheck & clang static analyzers.
# Note: Render's native Python runtime (render.yaml) is lighter and faster for the
# free tier when CLI analyzers (cppcheck/clang++) are not required.

FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

# Optional C++ CLI static analysis tooling (cppcheck & clang)
RUN apt-get update && apt-get install -y --no-install-recommends \
    cppcheck \
    clang \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt ./
RUN pip install --upgrade pip && pip install -r requirements.txt

COPY . .

# Build-time staticfiles collection uses safe dummy env vars (never real secrets).
RUN DJANGO_ENV=development \
    DJANGO_DEBUG=False \
    DJANGO_SECRET_KEY=build-time-collectstatic-placeholder \
    python manage.py collectstatic --noinput

# Run as non-root user in production
RUN useradd --create-home appuser && chown -R appuser:appuser /app
USER appuser

EXPOSE 8000

CMD ["gunicorn", "config.wsgi:application", "-c", "gunicorn.conf.py"]
