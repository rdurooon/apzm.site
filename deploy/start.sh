#!/bin/sh
set -eu

# Atualiza as artes distribuídas com o código. Uploads têm nomes próprios.
cp -R /opt/apzm-partners/. /app/static/images/parceiros/
exec "$@"
