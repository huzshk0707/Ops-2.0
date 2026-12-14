# Brain publication locale correction

After the two optional migrations were installed, the first approved publication on PostgreSQL 17 staging (en_US.UTF-8) was rejected with SQLSTATE 22023. The prior disposable PostgreSQL tests used a different collation. Default sort order placed reviewedAt/reviewedBy before reviewStatus, while the strict expected key set used C order. Generation remained zero and no cache or history rows were saved.

This additive correction preserves the previous SQL files and hashes. It replaces only the exact installed publisher function, with bytewise C ordering for both field-set comparisons. The function's approval, exact fields, owner-only publication, expiry, generation, idempotency, revocation, immutable history, and security model are unchanged. No real content in this PR. Apply after the optional Brain migrations only. The previously installed atomic six-tool packet is not rerun. Existing public application code remains unchanged.

The disposable harness now applies the correction before exercising the publisher, asserts both explicit collations, and rejects extra top-level fields as well as the existing nested-field and permission cases. Managed publication and staff REST acceptance are distinct from CI results. No production activation or deployment.
