# syntax=docker/dockerfile:1.7
FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Install exact dependencies first for a cache-friendly layer.
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci

COPY . .
RUN npm run build

# ---- Stage: static GitHub Pages product tour ----
# Kept in the same reproducible Docker build as the runnable image. GitHub
# Pages hosts static files only; it cannot execute the NestJS API/SQLite app.
FROM scratch AS pages-artifact
COPY --from=build /app/pages /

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
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=build --chown=node:node /app/apps/web/.next ./apps/web/.next
COPY --from=build --chown=node:node /app/apps/web/public ./apps/web/public
COPY --from=build --chown=node:node /app/apps/web/next.config.mjs ./apps/web/next.config.mjs
COPY --from=build --chown=node:node /app/scripts ./scripts
RUN mkdir -p /app/data && chown -R node:node /app/data

USER node
EXPOSE 3000
VOLUME ["/app/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "scripts/start-prod.mjs"]
