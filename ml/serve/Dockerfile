# v2 WP7 follow-up (D-046) — gateway image for operator-hosted serving.
# Build from the repository root:
#   docker build -f ml/serve/Dockerfile -t seo-studio-serve .
# Run with a key (the entrypoint fails closed without one):
#   docker run --rm -p 8000:8000 \
#     -e SERVE_API_KEY -e SERVE_UPSTREAM=https://inference.example.com/v1 \
#     seo-studio-serve
# Keep weights OUT of the image; mount them at /models or use an upstream.
FROM python:3.11-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

WORKDIR /app

COPY ml/requirements-serve.txt ./ml/requirements-serve.txt
RUN pip install --no-cache-dir -r ./ml/requirements-serve.txt

# Explicit copies only: no data/build, no crawled HTML, no .env files,
# no weights, no client data (see .dockerignore).
COPY ml ./ml
COPY data/models/model_registry.json ./data/models/model_registry.json

RUN useradd --create-home --uid 10001 serve \
    && chown -R serve:serve /app
USER serve

EXPOSE 8000

ENTRYPOINT ["python3", "-m", "ml.serve.server"]
CMD ["--host", "0.0.0.0", "--port", "8000"]
