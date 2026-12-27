# syntax=docker/dockerfile:1.7
FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Install exact dependencies first for a cache-friendly layer.
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci

COPY . .
RUN npm run build
# The Pages bundle is a real interactive app: Vite + HashRouter + the same
# Next pages/Nest services running against a browser-local sql.js database.
RUN npm run build:pages

# ---- Stage: interactive GitHub Pages demo ----
# Kept in the same reproducible Docker build as the runnable image. Pages
# hosts static files only; the demo uses browser-local SQLite instead of Nest.
FROM scratch AS pages-artifact
COPY --from=build /app/frontend/dist-pages /
# The previous static product tour remains available at .../tour/.
COPY --from=build /app/pages /tour

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    API_PORT=8787 \
    API_HOST=0.0.0.0 \
    DB_PATH=/app/data/aarogya.db \
    SEED_DEMO=false \
    DEMO_MODE=false

# Only production dependencies are needed at runtime (Next, Nest, React, fonts, lucide).
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build --chown=node:node /app/backend/dist ./backend/dist
COPY --from=build --chown=node:node /app/frontend/.next ./frontend/.next
COPY --from=build --chown=node:node /app/frontend/public ./frontend/public
COPY --from=build --chown=node:node /app/frontend/next.config.mjs ./frontend/next.config.mjs
COPY --from=build --chown=node:node /app/scripts ./scripts
RUN mkdir -p /app/data && chown -R node:node /app/data

USER node
EXPOSE 3000
VOLUME ["/app/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "scripts/start-prod.mjs"]
