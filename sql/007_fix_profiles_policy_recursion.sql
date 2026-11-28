-- ============================================================
-- Fix: "infinite recursion detected in policy for relation profiles"
--
-- The original Phase 1 policy "admins can view profiles in their
-- school" read the profiles table from inside a policy ON the
-- profiles table, which PostgreSQL refuses ("infinite recursion").
-- The fix is the standard one: look up the signed-in person's
-- school and role through small SECURITY DEFINER functions, which
-- are allowed to read profiles without re-triggering the policies.
--
-- If your sign-in already works, this changes nothing you can see.
-- Safe to run more than once. Run after 001-006.
-- ============================================================

create or replace function my_school_id()
returns uuid
language sql stable
security definer
set search_path = public
as $$
  select school_id from profiles where id = auth.uid();
$$;

create or replace function is_admin()
returns boolean
language sql stable
security definer
set search_path = public
as $$
  select exists(
    select 1 from profiles where id = auth.uid() and role = 'admin'
  );
$$;

drop policy if exists "admins can view profiles in their school" on profiles;

create policy "admins can view profiles in their school"
  on profiles for select
  using (school_id = my_school_id() and is_admin());
