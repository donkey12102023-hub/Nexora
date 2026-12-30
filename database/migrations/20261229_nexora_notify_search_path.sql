-- Nexora: harden the search path used by the admin notification trigger.
-- Safe to re-run; does not modify application data.
ALTER FUNCTION public.notify_nexora_admin_update()
  SET search_path = pg_catalog, public;
