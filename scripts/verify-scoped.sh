#!/usr/bin/env bash
# Pinned public V1 checkout only. Private socket and freshly initialized cluster, no network.
set -euo pipefail
root=$PWD
cd "${NOTICE_V1_DIR:-v1-reference}"
# V1 root has no package.json; the V2 parent is type:module. Scope legacy
# .js modules to CommonJS in a disposable checkout, not in the V1 repository.
if [ ! -f package.json ]; then
  printf '%s\n' '{"private":true,"type":"commonjs"}' > package.json
fi
export PATH="$(pg_config --bindir):$PATH"
run_suite() (
cluster=$(mktemp -d)
export PGHOST="$cluster" PGUSER=postgres PGDATABASE=oaktown_portfolio_ci PGPORT=5489
unset PGHOSTADDR PGOPTIONS PGSERVICE PGDATABASE_URL OAKTOWN_PSQL_BIN
initdb -U postgres -D "$cluster/data" -A trust --no-locale -E UTF8 >/dev/null
pg_ctl -D "$cluster/data" -o "-p 5489 -k $cluster -h ''" -l "$cluster/log" start
trap 'pg_ctl -D "$cluster/data" stop' EXIT
createdb oaktown_portfolio_ci
psql -X -q -v ON_ERROR_STOP=1 \
 -f tests/portfolio-schema-setup.sql \
 -f supabase/migrations/20261026171822_oaktown_portfolio_relational_core_v05.sql \
 -f supabase/migrations/20261026171941_oaktown_portfolio_foreign_key_indexes_v05.sql \
 -f tests/portfolio-schema-check.sql \
 -f supabase/migrations/20261027074200_oaktown_whole_property_renewal_cases_v05.sql \
 -f supabase/schema/task_intake_v1.sql \
 -f supabase/schema/task_cleanup_v1.sql \
 -f supabase/schema/today_task_editor_v1.sql \
 -f supabase/schema/task_delete_archived_v1.sql \
 -f supabase/migrations/20261103211729_lease_reference_document_library.sql \
 -f tests/portfolio-hardening-check.sql
if [[ $1 == compatibility ]]; then
  # Isolated compatibility cluster. Stop at the reviewed ledger boundary. Skip
  # the historical alias DML and unrelated Page 8 and performer migrations.
  sed '/^insert into public.property_aliases/,$d' supabase/migrations/20261027075637_*.sql > "$cluster/columns.sql"
  grep -q 'add column if not exists recorded_end' "$cluster/columns.sql"
  if grep -qi "insert into" "$cluster/columns.sql"; then exit 1; fi
  psql -X -q -v ON_ERROR_STOP=1 \
    -f supabase/migrations/20261027074540_*.sql -f "$cluster/columns.sql" \
    -f supabase/migrations/20261108050604_*.sql -f tests/master-backlog-import-check.sql \
    -f tests/task-agent-setup.sql -f supabase/migrations/20261108071838_*.sql \
    -f supabase/migrations/20261109221343_*.sql -f tests/bill-reminders-check.sql \
    -f supabase/migrations/20261116012926_*.sql -f supabase/migrations/20261122064143_*.sql \
    -f supabase/migrations/20261122070313_*.sql -f "$root/scripts/phase6b/fixtures.sql"
  cd "$root"
  sha256sum -c docs/sql/managed/SHA256SUMS
  node --import tsx scripts/managed/test.mjs
  node --import tsx scripts/managed/workday-test.mjs
  node --import tsx scripts/phase6b/check.ts
  node --import tsx scripts/phase6c/database.mjs
  exit
fi
psql -X -q -v ON_ERROR_STOP=1 \
 -f supabase/migrations/20261123030000_reviewed_activity_performer.sql \
 -f tests/task-intake-check.sql \
 -f tests/task-cleanup-check.sql \
 -f tests/today-task-editor-check.sql \
 -f tests/task-delete-archived-check.sql \
 -f tests/task-agent-setup.sql \
 -f supabase/migrations/20261108071838_authenticated_task_connection.sql \
 -f tests/task-agent-check.sql
node tests/task-agent-concurrency.cjs
node tests/plan-review-database.cjs
psql -X -q -v ON_ERROR_STOP=1 -f tests/task-agent-rollback-check.sql
)
run_suite compatibility
run_suite scoped
