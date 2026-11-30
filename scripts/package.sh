#!/usr/bin/env bash
# بيجهّز ملف الكود للبيع: zip نظيف من آخر commit (بدون .git ولا node_modules ولا ملفات .env).
#   bash scripts/package.sh [النسخة]      ← dist/be3li-<النسخة>.zip
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=${1:-$(date +%Y.%m.%d)}
OUT="dist/be3li-$VERSION.zip"

if [ -n "$(git status --porcelain)" ]; then
  echo "تنبيه: في تعديلات مش معمولها commit، وما رح تدخل بالملف." >&2
fi
mkdir -p dist
git archive --format=zip --prefix="be3li-$VERSION/" -o "$OUT" HEAD
echo "$OUT ($(du -h "$OUT" | cut -f1))"
