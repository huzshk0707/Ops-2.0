# Staging Dedicated Editor Account Provisioning Plan (Phase 1C-B Gate)

> **STOP GATE — DO NOT PROVISION OR MODIFY ACCOUNTS IN PHASE 1C-A**  
> **Target Environment:** Dedicated Staging ONLY (`plfzlbuoqqxfckslfrev.supabase.co`)  
> **Production (`wjdzaexhhjsjtdgxivyw.supabase.co`):** **STRICTLY UNTOUCHED**

---

## 1. Purpose & Least-Privilege Principle

Staging currently has **2 active `Viewer` memberships** and **0 active `Editor` memberships**.

To test reviewed task execution in Phase 1C-B without weakening negative-permission testing:
- **DO NOT** promote either existing `Viewer` account to `Editor` or `Admin`. Both existing `Viewer` accounts must remain active `Viewer` accounts so read-only enforcement (`42501` denial on all write RPCs) stays continuously testable.
- Provision **one dedicated fictional-test `Editor` account** (`role = 'editor'`, `is_active = true`) strictly on Staging (`plfzlbuoqqxfckslfrev.supabase.co`).
- **DO NOT** grant `admin` role unless a later phase explicitly requires admin-only flows (not needed for Phase 1C task intake, editing, work recording, archive/restore, or native SOD approval).

---

## 2. Owner-Operated Provisioning Steps (Phase 1C-B Only)

1. **Create Dedicated Auth User in Staging Supabase Dashboard** (`Authentication → Users → Add User` on project `plfzlbuoqqxfckslfrev`):
   - Suggested address: `staging-editor-test@oaktown-ops.local` (or owner-chosen Staging test mailbox).
   - Set a strong random password stored strictly in the owner's password manager.
   - **Never share passwords in chat, commits, `.env.example`, or test fixtures.**
   - Copy the created Auth User UUID (`<STAGING_EDITOR_USER_UUID>`).

2. **Insert Least-Privilege `staff_memberships` Row in Staging SQL Editor** (after owner approval):
```sql
-- Run ONLY against plfzlbuoqqxfckslfrev.supabase.co in Phase 1C-B
begin;

insert into public.staff_memberships (user_id, role, is_active)
values ('<STAGING_EDITOR_USER_UUID>'::uuid, 'editor', true)
on conflict (user_id) do nothing;

-- Verify: 2 existing Viewer accounts unchanged + 1 new active Editor account
select user_id, role, is_active
from public.staff_memberships
order by role, user_id;

commit;
```

3. **Verify Role Matrix Before Any Browser Write Test:**

| Account / State | `ops_tasks` / `ops_events` Read | `ops_morning_plan('head')` | `ops_task_intake` / `ops_task_update_v1` / `ops_task_set_archived` | `ops_morning_plan('prepare'/'review'/'approve')` | Direct `ops_events` SOD insert |
|---|---|---|---|---|---|
| Anonymous (`anon`) | Denied | Denied | Denied | Denied | Denied |
| Inactive Staff (`is_active = false`) | Denied | Denied | Denied | Denied | Denied |
| Existing Viewer #1 & #2 (unchanged) | Allowed | Allowed | Denied (`42501`) | Denied (`42501`) | Denied (`42501`) |
| Dedicated Staging Editor (`role = 'editor'`) | Allowed | Allowed | Allowed (version/validation checked) | Allowed (native staff review checked) | Denied (`42501` by trigger) |

---

## 3. Credential Hygiene & Deactivation Plan

- Browser tests in Phase 1C-B are **operator-entered** in the Staging Write-Test sign-in form; tokens stay strictly in JavaScript memory (`never` written to `localStorage` or `sessionStorage`).
- Hosted CI and GitHub Pages builds must keep `VITE_SUPABASE_STAGING_URL=""`, `VITE_SUPABASE_STAGING_ANON_KEY=""`, `VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED="false"`, and `VITE_SUPABASE_LIVE_ENABLED="false"`.
- To revoke the Staging test Editor account at any time without deleting audit history:
```sql
update public.staff_memberships
set is_active = false
where user_id = '<STAGING_EDITOR_USER_UUID>'::uuid
  and role = 'editor';
```
