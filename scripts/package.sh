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
  ISSUER="$ISSUER" node -e '
    const { publicKey, url } = JSON.parse(process.env.ISSUER);
    if (!/^[A-Za-z0-9+\/=]{40,}$/.test(publicKey) || !/^https?:\/\/[^\s"\x27]+$/.test(url)) throw new Error("bad issuer answer");
    const file = process.argv[1];
    const fs = require("fs");
    const source = fs.readFileSync(file, "utf8");
    const next = source.replace("{ publicKey: \x27\x27, url: \x27\x27 }", `{ publicKey: \x27${publicKey}\x27, url: \x27${url}\x27 }`);
    if (next === source) throw new Error("issuer.ts changed shape");
    fs.writeFileSync(file, next);
  ' "$WORK/$NAME/apps/api/src/license/issuer.ts"
  echo "النسخة مقفولة بكود تفعيل (خادم التراخيص: $LICENSE_URL)"
else
  echo "تنبيه: ما في خادم تراخيص (LICENSE_URL)، فالنسخة بتشتغل بدون كود تفعيل." >&2
fi

mkdir -p dist
rm -f "$OUT"
(cd "$WORK" && zip -qr "$OUT" "$NAME")
echo "dist/$NAME.zip ($(du -h "$OUT" | cut -f1))"
