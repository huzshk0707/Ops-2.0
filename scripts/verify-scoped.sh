#!/usr/bin/env bash
# Pinned public V1 checkout only. Private socket and freshly initialized cluster, no network.
set -euo pipefail
cd "${NOTICE_V1_DIR:-v1-reference}"
# V1 root has no package.json; the V2 parent is type:module. Scope legacy
# .js modules to CommonJS in a disposable checkout, not in the V1 repository.
if [ ! -f package.json ]; then
  printf '%s\n' '{"private":true,"type":"commonjs"}' > package.json
fi
export PATH="$(pg_config --bindir):$PATH"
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
 -f tests/portfolio-hardening-check.sql \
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
