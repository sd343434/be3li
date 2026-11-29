#!/usr/bin/env bash
# تشغيل النسخة التجريبية من بيعلي ورا Caddy تبع موقع الأعمال (allapp). من داخل مجلد المشروع، كـ root:
#   bash deploy/demo/install-demo.sh
# لازم موقع الأعمال يكون منصّب وشغّال أول (هو اللي بينشئ الشبكة showcase_edge وبيمسك المنفذين 80/443).
set -euo pipefail
cd "$(dirname "$0")"

ALLAPP=${ALLAPP_DIR:-/root/allapp}

command -v docker >/dev/null 2>&1 || { echo "Docker مش منصّب. نصّب موقع الأعمال أول (allapp/deploy/install.sh)."; exit 1; }
docker network inspect showcase_edge >/dev/null 2>&1 || { echo "الشبكة showcase_edge مش موجودة. شغّل موقع الأعمال أول (allapp/deploy/install.sh)."; exit 1; }

if [ ! -f .env ]; then
  # نفس دومين موقع الأعمال: الواجهات بتصير be3li-app.<الدومين> … be3li-api.<الدومين>
  DEFAULT_DOMAIN=$(grep -s '^DOMAIN=' "$ALLAPP/deploy/.env" | cut -d= -f2- || true)
  read -rp "دومين موقع الأعمال${DEFAULT_DOMAIN:+ [$DEFAULT_DOMAIN]}: " DEMO_DOMAIN; DEMO_DOMAIN=${DEMO_DOMAIN:-$DEFAULT_DOMAIN}
  [ -n "$DEMO_DOMAIN" ] || { echo "الدومين مطلوب."; exit 1; }
  DEMO_OTP_CODE=""
  while ! [[ "$DEMO_OTP_CODE" =~ ^[0-9]{6}$ ]]; do read -rp "رمز التحقق الثابت للحسابات التجريبية (6 أرقام) [123456]: " DEMO_OTP_CODE; DEMO_OTP_CODE=${DEMO_OTP_CODE:-123456}; done
  umask 077
  cat > .env <<EOF
DEMO_DOMAIN=$DEMO_DOMAIN
FRAME_PARENT=https://$DEMO_DOMAIN
DEMO_OTP_CODE=$DEMO_OTP_CODE
POSTGRES_PASSWORD=$(openssl rand -hex 32)
JWT_SECRET=$(openssl rand -hex 32)
OTP_PEPPER=$(openssl rand -hex 32)
DEMO_SEED_KEY=$(openssl rand -hex 32)
EOF
  echo "==> انكتب deploy/demo/.env"
else
  echo "==> deploy/demo/.env موجود، رح أستعمله كما هو"
fi
# shellcheck disable=SC1091
. ./.env

echo "==> بناء وتشغيل النسخة التجريبية (أول مرة بتاخد 10–15 دقيقة)"
docker compose up -d --build

echo "==> بانتظار تعبئة البيانات التجريبية"
for _ in $(seq 1 90); do
  docker compose logs seed 2>/dev/null | grep -q "reset: done" && break
  sleep 5
done
docker compose ps

# ملف العناوين عند Caddy موقع الأعمال.
if [ -d "$ALLAPP/deploy/sites" ]; then
  cp be3li.caddy "$ALLAPP/deploy/sites/be3li.caddy"
  docker compose -f "$ALLAPP/deploy/docker-compose.yml" restart caddy
  echo "==> انحط be3li.caddy بـ $ALLAPP/deploy/sites/ وانعاد تشغيل Caddy"
else
  echo "==> ما لقيت $ALLAPP/deploy/sites. انسخ deploy/demo/be3li.caddy لمجلد sites عند موقع الأعمال وأعد تشغيل Caddy تبعه."
fi

cat <<EOF

النسخة التجريبية شغّالة. الواجهات (رمز التحقق لكل الحسابات: $DEMO_OTP_CODE):
  https://be3li-app.$DEMO_DOMAIN       تطبيق بيعلي      مشتري +962790000033 · بائع +962790000201
  https://be3li-courier.$DEMO_DOMAIN   تطبيق المندوب    +962791112201
  https://be3li-web.$DEMO_DOMAIN       الموقع           مشتري +962790000033
  https://be3li-admin.$DEMO_DOMAIN     لوحة الإدارة     +962790000001
  https://be3li-api.$DEMO_DOMAIN       الخادم
سجلات DNS (A) لهالأسماء الخمسة لازم تأشّر على هذا الخادم. التفاصيل: deploy/demo/README.md
EOF
