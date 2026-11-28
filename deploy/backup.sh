#!/usr/bin/env bash
# نسخة احتياطية لقاعدة البيانات والملفات المرفوعة إلى deploy/backups (بيحتفظ بآخر 14 نسخة).
# للتشغيل اليومي:  (crontab -e)   15 3 * * * bash /root/be3li/deploy/backup.sh
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p backups
stamp=$(date +%Y%m%d-%H%M%S)
docker compose exec -T db pg_dump -U be3li be3li | gzip > "backups/db-$stamp.sql.gz"
docker compose exec -T api tar -C /data -czf - uploads > "backups/uploads-$stamp.tar.gz"
ls -1t backups/db-*.sql.gz | tail -n +15 | xargs -r rm -f
ls -1t backups/uploads-*.tar.gz | tail -n +15 | xargs -r rm -f
echo "تم: backups/db-$stamp.sql.gz و backups/uploads-$stamp.tar.gz"
