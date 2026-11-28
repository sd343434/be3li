#!/usr/bin/env bash
# تنصيب بيعلي على VPS جديد (Ubuntu). شغّله كـ root من داخل مجلد المشروع:  bash deploy/install.sh
set -euo pipefail
cd "$(dirname "$0")"

if [ "$(id -u)" -ne 0 ]; then echo "شغّل السكربت كـ root (أو مع sudo)."; exit 1; fi

if ! command -v docker >/dev/null 2>&1; then
  echo "==> تنصيب Docker"
  curl -fsSL https://get.docker.com | sh
fi
docker compose version >/dev/null 2>&1 || { echo "Docker Compose مش موجود. نصّب docker-compose-plugin وأعد المحاولة."; exit 1; }

if [ ! -f .env ]; then
  read -rp "الدومين [be3li.net]: " DOMAIN; DOMAIN=${DOMAIN:-be3li.net}
  ADMIN_PHONES=""
  while ! [[ "$ADMIN_PHONES" =~ ^\+[0-9]{8,15}(,\+[0-9]{8,15})*$ ]]; do
    read -rp "رقم هاتف المسؤول الأول بالصيغة الدولية (مثال +962790000000): " ADMIN_PHONES
  done
  umask 077
  cat > .env <<EOF
DOMAIN=$DOMAIN
ADMIN_PHONES=$ADMIN_PHONES
POSTGRES_PASSWORD=$(openssl rand -hex 32)
JWT_SECRET=$(openssl rand -hex 32)
OTP_PEPPER=$(openssl rand -hex 32)
EOF
  echo "==> انكتب deploy/.env (فيه المفاتيح السرية: احتفظ بنسخة منه بمكان آمن)"
else
  echo "==> deploy/.env موجود، رح أستعمله كما هو"
fi
# shellcheck disable=SC1091
. ./.env

echo "==> بناء وتشغيل الخدمات (أول مرة بتاخد عدة دقائق)"
docker compose up -d --build

echo "==> بانتظار الخادم"
for _ in $(seq 1 60); do
  if [ "$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q api)" 2>/dev/null)" = "healthy" ]; then break; fi
  sleep 5
done
docker compose ps

cat <<EOF

تم. الخطوات الباقية:
  1) بلوحة الدومين (DNS) لازم هالسجلات تأشّر على IP هذا الخادم:
       $DOMAIN   www.$DOMAIN   admin.$DOMAIN   api.$DOMAIN      (سجلات A)
     بعدها الشهادات (HTTPS) بتطلع لحالها خلال دقيقة أو دقيقتين.
  2) افتح https://admin.$DOMAIN وسجّل دخول بالرقم $ADMIN_PHONES
     لسا ما في مزوّد SMS، فرمز التحقق بتقرأه من سجل الخادم:
       bash deploy/otp.sh
  3) من اللوحة ← «الربط والخدمات»: اربط مزوّد الـSMS (وبعدها الكل بيقدر يسجّل)، Firebase، و Wasabi.
  4) التطبيقين بينبنوا مع:  EXPO_PUBLIC_API_URL=https://api.$DOMAIN
EOF
