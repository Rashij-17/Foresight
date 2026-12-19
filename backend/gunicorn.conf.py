"""Gunicorn configuration tuned for Render Free tier (512 MB RAM, < 1 vCPU)."""

import os

bind = f"0.0.0.0:{os.getenv('PORT', '8000')}"

# Single worker + 4 threads stays safely under 512 MB RAM while handling concurrent I/O.
workers = int(os.getenv("WEB_CONCURRENCY", "1"))
threads = int(os.getenv("GUNICORN_THREADS", "4"))
worker_class = "gthread"

timeout = int(os.getenv("GUNICORN_TIMEOUT", "60"))
graceful_timeout = 20
keepalive = 5

# Recycle worker periodically to guard against slow Python/NumPy memory fragmentation.
max_requests = int(os.getenv("GUNICORN_MAX_REQUESTS", "500"))
max_requests_jitter = 50

preload_app = False
accesslog = "-"
errorlog = "-"
loglevel = os.getenv("GUNICORN_LOG_LEVEL", "info")
