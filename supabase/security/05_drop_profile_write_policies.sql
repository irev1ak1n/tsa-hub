-- NOT APPLIED. Optional defense in depth; needs the project owner's approval.
--
-- public.profiles still has "insert own profile" and "update own profile"
-- policies. They are inert today because 04 revoked every table privilege from
-- anon and authenticated. If INSERT or UPDATE were ever granted again, they
-- would let a signed-in user set any column on their own row, including "role".
-- Nothing in the app reads or writes this table.
--
-- No rows are changed.

begin;
drop policy if exists "insert own profile" on public.profiles;
drop policy if exists "update own profile" on public.profiles;
commit;

-- Rollback:
-- create policy "insert own profile" on public.profiles for insert to authenticated
--     with check ((select auth.uid()) = id);
-- create policy "update own profile" on public.profiles for update to authenticated
--     using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
