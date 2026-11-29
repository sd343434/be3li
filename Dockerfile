# صور الإنتاج: الخادم (api)، الموقع (web)، لوحة الإدارة (admin).
# البناء من جذر المشروع؛ deploy/docker-compose.yml بيستعمل هذا الملف.
ARG BASE_IMAGE=node:22-bookworm
FROM ${BASE_IMAGE} AS deps
ENV CI=1
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY packages packages
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/admin/package.json apps/admin/
RUN pnpm install --frozen-lockfile --filter "@be3li/api..." --filter "@be3li/web..." --filter "@be3li/admin..."

# ---- الخادم ----
FROM deps AS api
COPY apps/api apps/api
RUN pnpm --filter @be3li/api build
ENV NODE_ENV=production
WORKDIR /app/apps/api
EXPOSE 4000
# عند كل تشغيل: تحديث جداول قاعدة البيانات، التصنيفات والإعدادات الأساسية (ما بتنكتب فوق الموجود)، ثم الخادم.
CMD ["sh", "-c", "npx prisma migrate deploy && npx ts-node prisma/seed.ts && node dist/main.js"]

# ---- مهمة النسخة التجريبية: تعبئة البيانات وإعادة ضبطها كل ليلة ----
FROM api AS demo-seed
COPY deploy/demo/seed /app/demo-seed
CMD ["node", "/app/demo-seed/reset.mjs"]

# ---- الموقع ----
FROM deps AS web
# عناوين عامة بتدخل بالبناء نفسه (المتصفح بيستعملها).
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_SITE_URL
# للنسخة التجريبية فقط: الموقع المسموح له يعرض هالصفحات داخل iframe.
ARG FRAME_ANCESTORS
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL} FRAME_ANCESTORS=${FRAME_ANCESTORS} NEXT_TELEMETRY_DISABLED=1
COPY apps/web apps/web
RUN pnpm --filter @be3li/web build
ENV NODE_ENV=production
WORKDIR /app/apps/web
EXPOSE 3000
CMD ["npx", "next", "start", "-p", "3000"]

# ---- لوحة الإدارة ----
FROM deps AS admin
ARG NEXT_PUBLIC_API_URL
ARG FRAME_ANCESTORS
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} FRAME_ANCESTORS=${FRAME_ANCESTORS} NEXT_TELEMETRY_DISABLED=1
COPY apps/admin apps/admin
RUN pnpm --filter @be3li/admin build
ENV NODE_ENV=production
WORKDIR /app/apps/admin
EXPOSE 3001
CMD ["npx", "next", "start", "-p", "3001"]

# ---- نسخة الويب من التطبيقين (للنسخة التجريبية): بناء Expo ثم ملفات ثابتة ورا Caddy ----
FROM ${BASE_IMAGE} AS expo-build
ENV CI=1 EXPO_NO_TELEMETRY=1
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY packages packages
COPY apps/mobile/package.json apps/mobile/
COPY apps/courier/package.json apps/courier/
RUN pnpm install --frozen-lockfile --filter "@be3li/mobile..." --filter "@be3li/courier..."
COPY apps/mobile apps/mobile
COPY apps/courier apps/courier
ARG EXPO_PUBLIC_API_URL
ENV EXPO_PUBLIC_API_URL=${EXPO_PUBLIC_API_URL}
RUN cd apps/mobile && npx expo export --platform web && cd ../courier && npx expo export --platform web

FROM caddy:2 AS app-web
COPY deploy/demo/static.Caddyfile /etc/caddy/Caddyfile
COPY --from=expo-build /app/apps/mobile/dist /srv

FROM caddy:2 AS courier-web
COPY deploy/demo/static.Caddyfile /etc/caddy/Caddyfile
COPY --from=expo-build /app/apps/courier/dist /srv
