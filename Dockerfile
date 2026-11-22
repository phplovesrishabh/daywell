FROM node:22-bookworm-slim AS client
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY src/ ./src/
RUN npm run build

FROM python:3.12-slim-bookworm
COPY --from=ghcr.io/astral-sh/uv:0.12.12 /uv /usr/local/bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY server/ ./server/
COPY --from=client /app/dist/ ./dist/
ENV PATH="/app/.venv/bin:${PATH}" DAYWELL_SITES_MODE=1 PORT=8000
USER 65534:65534
EXPOSE 8000
CMD ["sh", "-c", "exec uvicorn server.main:app --host 0.0.0.0 --port \"$PORT\" --no-proxy-headers"]
