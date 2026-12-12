FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
COPY demo_dbs ./demo_dbs
COPY scripts ./scripts
RUN useradd --create-home nexora && chown -R nexora /app
USER nexora
EXPOSE 8000
# Render/Railway/Fly set $PORT; default 8000 locally. --proxy-headers so https URLs are seen correctly.
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
