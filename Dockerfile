FROM node:22-bookworm-slim AS node
FROM python:3.12-slim-bookworm
COPY --from=node /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && node -v
COPY feed.py credentials.py runner.cjs ./
COPY dist/engine.js dist/
COPY cloud/bridge.cjs cloud/model.cjs cloud/
USER 65534
CMD ["node","cloud/bridge.cjs"]
