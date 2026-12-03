# Stage 1: build
FROM python:3.15-slim AS builder
WORKDIR /app

COPY requirements.txt .
# Install into an isolated prefix so we can copy everything (libs + scripts) in one go
RUN pip install --no-cache-dir --prefix=/install -r requirements.txt

# Stage 2: runtime
FROM python:3.15-slim
WORKDIR /app

COPY --from=builder /install /usr/local
COPY ./app /app/app
COPY ./app.py .

ENV PYTHON_ENV=prod
EXPOSE 8000

# CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
CMD ["python", "app.py"]