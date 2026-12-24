FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build && node scripts/prepare-standalone.mjs

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3847
ENV QUEUE_SLOTS=4
ENV QUEUE_MAX=40
ENV QUEUE_PER_IP=1
ENV TRUST_PROXY=1
RUN addgroup -S crop && adduser -S crop -G crop && mkdir -p /data && chown crop:crop /data
COPY --from=build --chown=crop:crop /app/.next/standalone ./
USER crop
ENV FEEDBACK_DB=/data/feedback.sqlite
ENV TELEGRAM_CREDENTIALS=/data/telegram.json
EXPOSE 3847
CMD ["node", "server.js"]
