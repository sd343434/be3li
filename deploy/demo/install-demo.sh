#!/usr/bin/env bash
# تشغيل النسخة التجريبية من بيعلي. من داخل مجلد المشروع، كـ root:
#   bash deploy/demo/install-demo.sh           الخدمات على 127.0.0.1 فقط (ورا خادم ويب موجود)
#   bash deploy/demo/install-demo.sh --proxy   مع Caddy خاص فيها على المنفذين 80/443
set -euo pipefail
cd "$(dirname "$0")"

PROFILE=()
[ "${1:-}" = "--proxy" ] && PROFILE=(--profile proxy)

command -v docker >/dev/null 2>&1 || { echo "==> تنصيب Docker"; curl -fsSL https://get.docker.com | sh; }

if [ ! -f .env ]; then
  read -rp "الدومين اللي عليه الواجهات (be3li-app.<الدومين> …) [kigofi.com]: " DEMO_DOMAIN; DEMO_DOMAIN=${DEMO_DOMAIN:-kigofi.com}
  read -rp "الموقع المسموح له يعرضها داخل iframe [https://app.$DEMO_DOMAIN]: " FRAME_PARENT; FRAME_PARENT=${FRAME_PARENT:-https://app.$DEMO_DOMAIN}
  DEMO_OTP_CODE=""
  while ! [[ "$DEMO_OTP_CODE" =~ ^[0-9]{6}$ ]]; do read -rp "رمز التحقق الثابت للحسابات التجريبية (6 أرقام) [123456]: " DEMO_OTP_CODE; DEMO_OTP_CODE=${DEMO_OTP_CODE:-123456}; done
  umask 077
  cat > .env <<EOF
DEMO_DOMAIN=$DEMO_DOMAIN
FRAME_PARENT=$FRAME_PARENT
DEMO_OTP_CODE=$DEMO_OTP_CODE
POSTGRES_PASSWORD=$(openssl rand -hex 32)
JWT_SECRET=$(openssl rand -hex 32)
OTP_PEPPER=$(openssl rand -hex 32)
DEMO_SEED_KEY=$(openssl rand -hex 32)
DEMO_PORT_BASE=42
EOF
  echo "==> انكتب deploy/demo/.env"
else
  echo "==> deploy/demo/.env موجود، رح أستعمله كما هو"
fi
# shellcheck disable=SC1091
. ./.env

echo "==> بناء وتشغيل النسخة التجريبية (أول مرة بتاخد 10–15 دقيقة)"
docker compose "${PROFILE[@]}" up -d --build

echo "==> بانتظار تعبئة البيانات التجريبية"
for _ in $(seq 1 90); do
  docker compose logs seed 2>/dev/null | grep -q "reset: done" && break
  sleep 5
done
docker compose "${PROFILE[@]}" ps

cat <<EOF

النسخة التجريبية شغّالة. الواجهات (رمز التحقق لكل الحسابات: $DEMO_OTP_CODE):
  https://be3li-app.$DEMO_DOMAIN       تطبيق بيعلي      مشتري +962790000033 · بائع +962790000201
  https://be3li-courier.$DEMO_DOMAIN   تطبيق المندوب    +962791112201
  https://be3li-web.$DEMO_DOMAIN       الموقع           مشتري +962790000033
  https://be3li-admin.$DEMO_DOMAIN     لوحة الإدارة     +962790000001
  https://be3li-api.$DEMO_DOMAIN       الخادم
سجلات DNS (A) لهالأسماء الخمسة لازم تأشّر على هذا الخادم. التفاصيل: deploy/demo/README.md
EOF
