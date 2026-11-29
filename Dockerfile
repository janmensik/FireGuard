# Stage 1: Build client bundle
FROM node:22-slim AS builder

WORKDIR /workspace

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# Stage 2: Lean production runtime running as non-root user
FROM node:22-slim AS runner

WORKDIR /workspace

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /workspace/dist ./dist
COPY --from=builder /workspace/server.ts ./server.ts
COPY --from=builder /workspace/src ./src
COPY --from=builder /workspace/firebase-applet-config.json ./firebase-applet-config.json

RUN chown -R node:node /workspace

USER node

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "start"]
