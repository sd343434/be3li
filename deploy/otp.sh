#!/usr/bin/env bash
# بيعرض آخر رموز التحقق المطبوعة بسجل الخادم (لأرقام الإدارة، قبل ربط مزوّد الـSMS).
cd "$(dirname "$0")" && docker compose logs --no-log-prefix --since 15m api | grep "SMS" | tail -5
