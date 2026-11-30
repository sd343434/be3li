#!/usr/bin/env bash
# بيجهّز ملف الكود للبيع: zip نظيف من آخر commit (بدون .git ولا node_modules ولا ملفات .env ولا خادم التراخيص).
#   bash scripts/package.sh [النسخة]      ← dist/be3li-<النسخة>.zip
# إذا خادم التراخيص شغّال، النسخة بتطلع مقفولة بكود تفعيل. عنوانه من LICENSE_URL أو من license-server/.env:
#   LICENSE_URL=https://be3li-license.example.com bash scripts/package.sh
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=${1:-$(date +%Y.%m.%d)}
NAME="be3li-$VERSION"
OUT="$PWD/dist/$NAME.zip"

if [ -z "${LICENSE_URL:-}" ] && [ -f license-server/.env ]; then
  LICENSE_URL=$(grep -s '^PUBLIC_URL=' license-server/.env | cut -d= -f2- || true)
fi
if [ -n "$(git status --porcelain)" ]; then
  echo "تنبيه: في تعديلات مش معمولها commit، وما رح تدخل بالملف." >&2
fi

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
git archive --format=tar --prefix="$NAME/" HEAD | tar -x -C "$WORK"

if [ -n "${LICENSE_URL:-}" ]; then
  LICENSE_URL=${LICENSE_URL%/}
  # المفتاح العام وعنوان الخادم بينكتبوا داخل النسخة المباعة: بدونهم ما بتطلب تفعيل.
  ISSUER=$(curl -fsS --max-time 15 "$LICENSE_URL/issuer") || { echo "ما قدرت أوصل لخادم التراخيص: $LICENSE_URL" >&2; exit 1; }
  # بدون node: الخادم اللي بنجهّز عليه الملف ممكن يكون عليه Docker بس.
  PUBLIC_KEY=$(printf '%s' "$ISSUER" | sed -n 's/.*"publicKey":"\([^"]*\)".*/\1/p')
  ISSUER_URL=$(printf '%s' "$ISSUER" | sed -n 's/.*"url":"\([^"]*\)".*/\1/p')
  [[ $PUBLIC_KEY =~ ^[A-Za-z0-9+/=]{40,}$ && $ISSUER_URL =~ ^https?://[A-Za-z0-9.:/_-]+$ ]] || { echo "جواب خادم التراخيص مش مفهوم." >&2; exit 1; }
  FILE="$WORK/$NAME/apps/api/src/license/issuer.ts"
  SOURCE=$(cat "$FILE")
  EMPTY="{ publicKey: '', url: '' }"
  NEXT=${SOURCE/"$EMPTY"/"{ publicKey: '$PUBLIC_KEY', url: '$ISSUER_URL' }"}
  [ "$NEXT" != "$SOURCE" ] || { echo "issuer.ts تغيّر شكله." >&2; exit 1; }
  printf '%s\n' "$NEXT" > "$FILE"
  echo "النسخة مقفولة بكود تفعيل (خادم التراخيص: $LICENSE_URL)"
else
  echo "تنبيه: ما في خادم تراخيص (LICENSE_URL)، فالنسخة بتشتغل بدون كود تفعيل." >&2
fi

mkdir -p dist
rm -f "$OUT"
if command -v zip >/dev/null 2>&1; then
  (cd "$WORK" && zip -qr "$OUT" "$NAME")
else
  (cd "$WORK" && python3 -m zipfile -c "$OUT" "$NAME")
fi
echo "dist/$NAME.zip ($(du -h "$OUT" | cut -f1))"
