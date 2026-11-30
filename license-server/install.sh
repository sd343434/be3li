#!/usr/bin/env bash
# تشغيل خادم التراخيص ورا Caddy تبع موقع الأعمال (allapp). كـ root:
#   bash license-server/install.sh
set -euo pipefail
cd "$(dirname "$0")"

ALLAPP=${ALLAPP_DIR:-/root/allapp}
docker network inspect showcase_edge >/dev/null 2>&1 || { echo "الشبكة showcase_edge مش موجودة. شغّل موقع الأعمال أول."; exit 1; }

if [ ! -f .env ]; then
  DEFAULT_DOMAIN=$(grep -s '^DOMAIN=' "$ALLAPP/deploy/.env" | cut -d= -f2- || true)
  read -rp "دومين موقع الأعمال${DEFAULT_DOMAIN:+ [$DEFAULT_DOMAIN]}: " DOMAIN; DOMAIN=${DOMAIN:-$DEFAULT_DOMAIN}
  [ -n "$DOMAIN" ] || { echo "الدومين مطلوب."; exit 1; }
  umask 077
  cat > .env <<ENV
PUBLIC_URL=https://be3li-license.$DOMAIN
ADMIN_KEY=$(openssl rand -hex 24)
ENV
  echo "==> انكتب license-server/.env"
fi
# shellcheck disable=SC1091
. ./.env

# مجلد البيانات (الأكواد والمفتاح الخاص) للمستخدم node داخل الحاوية.
mkdir -p data && chown -R 1000:1000 data && chmod 700 data
docker compose up -d

if [ -d "$ALLAPP/deploy/sites" ]; then
  cp be3li-license.caddy "$ALLAPP/deploy/sites/be3li-license.caddy"
  docker compose -f "$ALLAPP/deploy/docker-compose.yml" restart caddy
else
  echo "==> ما لقيت $ALLAPP/deploy/sites. انسخ be3li-license.caddy لمجلد sites عند موقع الأعمال وأعد تشغيل Caddy."
fi

cat <<DONE

خادم التراخيص شغّال:
  صفحة الأكواد:   $PUBLIC_URL
  مفتاح الإدارة:   $ADMIN_KEY
سجل DNS (A) للاسم be3li-license لازم يأشّر على هذا الخادم.
احتفظ بنسخة من license-server/data و license-server/.env: إذا ضاع المفتاح، النسخ المباعة ما بتعود تتفعّل.
بعدها جهّز ملف البيع:  bash scripts/package.sh
DONE
