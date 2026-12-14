# Brain SOP candidate · Property finance lookup

**Private review only.** Keep definitions and workflow guidance in Brain. The latest approved register is the sole source for financial answers. Never store balances, contact details, source workbooks, private URLs, account identifiers or secrets in SOPs, Git, prompts or long-lived assistant memory.

## Request and authority

A future authenticated gateway accepts one canonical property UUID. Resolve aliases through the authorized directory first. If a match is ambiguous, stop and ask for the exact property. Never accept an actor, grant, raw query or portfolio selector from the assistant.

Validate issuer, resource audience, signature, expiry, native session, active staff and the existing approved Brain workflow scope and freshness before dispatch. Require the additional expiring property grant and finance-specific Brain permission. Reject task OAuth, anonymous sessions, missing or expired grants, out-of-scope groups and stale knowledge. Recheck session and expiry before returning. Return a generic unavailable result on denial or uncertainty about authorization. Do not distinguish a missing record from denial.

The candidate `ops_finance.lookup(target uuid)` has no client grant. It checks the native subject, role, expiry, session, active staff, gate, target property, Brain window and every linked loan group. Any future execution must use a dedicated restricted gateway after review. No broad database connector or portfolio export through Brain.

## Answer contract

| Field | Meaning |
|---|---|
| `schema`, `property` | Version `ops.finance.property.v1` and the authorized UUID |
| `asset`, `lifecycle`, `marketing`, `operationalStatus` | Separate approved finance classifications and existing portfolio status. Marketing alone cannot establish occupancy or debt. |
| `mortgage`, `reviewDue`, `pending` | Explicit mortgage evidence and outstanding review. A missing link is inconclusive. |
| `loans[]` | Authorized facility and group labels, kind, status, outstanding decimal amount, documented allocation if known, as-of date, opaque source reference and pending flag |
| `accounting` | Unavailable. A scheduled obligation cannot verify a posted payment. |

Answer briefly with classification and lifecycle first. Give each obligation once with its as-of date and reference. State that amounts are for the facility and distinguish any documented allocation. Identify missing or stale evidence and avoid quoting a pending figure as confirmed. Never infer shares, tax treatment, payoff or current rent from a listing. Do not return related properties, names of occupants, account details, source documents, notes or unrestricted links. Use the native review workflow for corrections. No autonomous saves, imports, exports or synchronization.
