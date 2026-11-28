#!/usr/bin/env bash
# تحديث لآخر نسخة: نسخة احتياطية، سحب الكود، إعادة البناء والتشغيل. جداول قاعدة البيانات بتتحدّث لحالها.
set -euo pipefail
cd "$(dirname "$0")"
bash ./backup.sh
git -C .. pull --ff-only
docker compose up -d --build
docker image prune -f >/dev/null
docker compose ps
