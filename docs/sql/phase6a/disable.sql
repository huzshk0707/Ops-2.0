-- Candidate containment after draining the isolated service. Retain grants, ciphertext and audit.
begin;
revoke execute on all functions in schema oaktown_secure from ops_secure_gateway;
revoke usage on schema oaktown_secure from ops_secure_gateway;
commit;
