-- Removes the content system. This DELETES all CMS drafts, history and
-- published content; export them first. Competition rows in public.events stay.
-- Uploaded files must be emptied from the cms-media bucket in the dashboard
-- before the bucket can be removed.

begin;
drop policy if exists "cms admin uploads media" on storage.objects;
drop policy if exists "cms admin lists media" on storage.objects;
drop policy if exists "cms admin removes media" on storage.objects;
drop policy if exists "cms admin reads all events" on public.events;
drop function if exists public.cms_withdraw(text, text);
drop function if exists public.cms_restore(text, integer);
drop function if exists public.cms_publish(text, integer, text, date, text);
drop function if exists public.cms_apply_competition(text, jsonb);
drop function if exists public.cms_discard_draft(text);
drop function if exists public.cms_save_draft(text, jsonb, integer);
drop function if exists public.cms_check_body(text, jsonb);
drop table if exists public.cms_published, public.cms_versions, public.cms_drafts;
drop function if exists public.cms_require_admin();
drop function if exists public.cms_is_admin();
drop table if exists public.cms_admins;
commit;
