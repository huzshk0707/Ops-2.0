-- Emergency rollback for the three 3C candidates. Retain the audit trail and task hierarchy.
begin;
revoke execute on function
 public.ops_master_backlog_import(text,jsonb,text,boolean),
 ops_intake_private.master_backlog_import(text,jsonb,text,boolean),
 public.ops_bill_reminders(), ops_bill_private.snapshot(),
 public.ops_bill_reminder_record(uuid,date,text,integer,text), ops_bill_private.record(uuid,date,text,integer,text),
 public.ops_lease_references()
 from authenticated,anon,public;
commit;
