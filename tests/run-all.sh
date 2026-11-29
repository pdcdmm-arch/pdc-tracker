#!/bin/sh
# تشغيل كل الاختبارات. يتوقف النشر إن فشل أي فحص.
set -e
cd "$(dirname "$0")/.."
node tests/backend.test.js
node tests/frontend.test.js
echo "نجحت كل الاختبارات"
