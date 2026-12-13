#!/usr/bin/env bash
set -euo pipefail
umask 077
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

if [[ "$(git branch --show-current)" != main || -n "$(git status --porcelain)" ]]; then
    echo "A atualização requer a branch main e uma árvore de trabalho limpa." >&2
    exit 1
fi

state_dir=$(docker compose config --environment | sed -n 's/^APZM_STATE_DIR=//p')
state_dir=${state_dir:-../runtime}
state_dir=$(cd -- "$state_dir" && pwd -P)
backup_dir="${APZM_BACKUP_DIR:-${state_dir}-backups}"
mkdir -p -- "$backup_dir"

if [[ ! -f "$state_dir/data/apzm_database.db" ]]; then
    echo "Banco ausente em $state_dir/data. Verifique APZM_STATE_DIR e a migração." >&2
    exit 1
fi

compose=(docker compose -p apzm-site -f docker-compose.yml)
previous_commit=$(git rev-parse HEAD)
git pull --ff-only origin main
"${compose[@]}" build app

backup=$(mktemp -- "$backup_dir/apzm-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
"${compose[@]}" stop app
if ! tar -C "$state_dir" -czf "$backup" data images; then
    "${compose[@]}" start app || true
    echo "Falha no backup. O deploy foi interrompido." >&2
    exit 1
fi

printf 'Backup: %s\nCommit anterior: %s\n' "$backup" "$previous_commit"
"${compose[@]}" up -d --force-recreate --wait --wait-timeout 120
printf 'Site atualizado para %s.\n' "$(git rev-parse --short HEAD)"
