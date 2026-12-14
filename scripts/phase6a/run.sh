#!/usr/bin/env bash
# New disposable cluster, no network or managed credentials.
set -euo pipefail
sha256sum -c docs/sql/phase6a/SHA256SUMS
root=$(mktemp -d /tmp/ops-vault-XXXXXXXX)
mkdir -m 777 "$root/socket"
name="ops-vault-${root##*-}"
local_docker() { docker --host=unix:///var/run/docker.sock "$@"; }
cleanup() {
  local_docker rm -f "$name" >/dev/null 2>&1 || true
  rm -rf "$root"
}
trap cleanup EXIT
local_docker run -d --name "$name" --network none --mount "type=bind,src=$root/socket,dst=/socket" \
  -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=oaktown_disposable_ci postgres:16-alpine \
  -c unix_socket_directories=/socket,/var/run/postgresql -c listen_addresses='' >/dev/null
for attempt in {1..60}; do
  if local_docker exec "$name" grep -qx postgres /proc/1/comm &&
     local_docker exec "$name" pg_isready -q -U postgres -h /socket; then break; fi
  sleep 0.5
done
test -S "$root/socket/.s.PGSQL.5432"
export OPS_VAULT_SOCKET="$root/socket" OPS_VAULT_CONTAINER="$name"
unset OPS_VAULT_REHEARSE
if [[ $# == 0 ]]; then
  node --test scripts/phase6a/vault.test.mjs
elif [[ $# == 1 && $1 == --rehearse && -z ${CI:-} ]]; then
  OPS_VAULT_REHEARSE=1 node --test --test-name-pattern='two fictional operators' scripts/phase6a/vault.test.mjs
else
  exit 2
fi
