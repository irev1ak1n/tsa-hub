-- TSA Hub content management. Applied to the live TSA Portal project on
-- 2026-11-30 (see docs/CMS_ARCHITECTURE.md, section 8). Being in the repository
-- does not apply it anywhere else.
--
-- Adds new objects only. It does not read, change or delete any existing row,
-- and does not touch Auth settings or public.profiles.
--
-- Model:
--   cms_published  what the public app reads
--   cms_drafts     unpublished edits                       (admin only)
--   cms_versions   every published or withdrawn version    (admin only, append only)
--   cms_admins     who may edit                            (no API access at all)
-- All writes go through functions that check the administrator, so there are no
-- table write grants for anyone using the public API.

begin;

create table public.cms_admins (
    user_id uuid primary key references auth.users (id) on delete cascade,
    created_at timestamptz not null default now()
);

create table public.cms_drafts (
    key text primary key check (key ~ '^(ui|data|legal|media|competition)/[a-z0-9-]+$'),
    body jsonb not null check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 1000000),
    revision integer not null default 1,
    updated_at timestamptz not null default now(),
    updated_by uuid not null
);

create table public.cms_versions (
    key text not null check (key ~ '^(ui|data|legal|media|competition)/[a-z0-9-]+$'),
    version integer not null,
    action text not null check (action in ('published', 'withdrawn')),
    body jsonb not null,
    note text check (char_length(note) <= 500),
    effective_date date,
    published_at timestamptz not null default now(),
    published_by uuid not null,
    primary key (key, version)
);

create table public.cms_published (
    key text primary key check (key ~ '^(ui|data|legal|media)/[a-z0-9-]+$'),
    version integer not null,
    body jsonb not null,
    effective_date date,
    published_at timestamptz not null default now()
);

alter table public.cms_admins enable row level security;
alter table public.cms_drafts enable row level security;
alter table public.cms_versions enable row level security;
alter table public.cms_published enable row level security;

-- Supabase grants broad default privileges on new tables. Take them all back,
-- then give only what is needed.
revoke all on table public.cms_admins, public.cms_drafts, public.cms_versions, public.cms_published from public, anon, authenticated;
grant select on table public.cms_published to anon, authenticated;
grant select on table public.cms_drafts, public.cms_versions to authenticated;
grant all on table public.cms_admins, public.cms_drafts, public.cms_versions, public.cms_published to service_role;

-- The administrator is a user listed in cms_admins who has passed a second
-- factor in this session (aal2). Nothing in the user's own metadata counts.
create function public.cms_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
    select coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
       and exists (select 1 from public.cms_admins a where a.user_id = (select auth.uid()));
$$;

create policy "anyone reads published content" on public.cms_published
    for select to anon, authenticated using (true);
create policy "admin reads drafts" on public.cms_drafts
    for select to authenticated using ((select public.cms_is_admin()));
create policy "admin reads history" on public.cms_versions
    for select to authenticated using ((select public.cms_is_admin()));

-- The editor needs to see archived competitions too.
create policy "cms admin reads all events" on public.events
    for select to authenticated using ((select public.cms_is_admin()));

create function public.cms_require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
    if not public.cms_is_admin() then
        raise exception 'not authorized' using errcode = '42501';
    end if;
end;
$$;

-- A second line of defence behind the validation in the app: refuse script links.
create function public.cms_check_body(p_key text, p_body jsonb) returns void
language plpgsql immutable set search_path = '' as $$
begin
    if p_body is null or jsonb_typeof(p_body) <> 'object' then
        raise exception 'content must be an object' using errcode = '22023';
    end if;
    if p_body::text ~* '"[[:space:]]*(javascript|vbscript|data)[[:space:]]*:' then
        raise exception 'script links are not allowed' using errcode = '22023';
    end if;
end;
$$;

-- Saving checks the revision the editor started from, so two open windows
-- cannot silently overwrite each other. Use 0 for a new draft.
create function public.cms_save_draft(p_key text, p_body jsonb, p_expected_revision integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
    current_revision integer;
    next_revision integer;
begin
    perform public.cms_require_admin();
    perform public.cms_check_body(p_key, p_body);
    perform pg_advisory_xact_lock(hashtext(p_key));
    select revision into current_revision from public.cms_drafts where key = p_key;
    if coalesce(current_revision, 0) <> coalesce(p_expected_revision, 0) then
        raise exception 'conflict: this draft was changed somewhere else' using errcode = '40001';
    end if;
    next_revision := coalesce(current_revision, 0) + 1;
    insert into public.cms_drafts (key, body, revision, updated_at, updated_by)
    values (p_key, p_body, next_revision, now(), (select auth.uid()))
    on conflict (key) do update
        set body = excluded.body, revision = excluded.revision, updated_at = now(), updated_by = excluded.updated_by;
    return next_revision;
end;
$$;

create function public.cms_discard_draft(p_key text) returns void
language plpgsql security definer set search_path = '' as $$
begin
    perform public.cms_require_admin();
    delete from public.cms_drafts where key = p_key;
end;
$$;

-- Writes one competition into the events table the app already reads, so there
-- is a single copy of the catalogue.
create function public.cms_apply_competition(p_key text, p_body jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
    item public.events;
begin
    item := jsonb_populate_record(null::public.events, p_body);
    if item.id is null or 'competition/' || item.id <> p_key then
        raise exception 'the competition id cannot be changed' using errcode = '22023';
    end if;
    if item.division is null or item.division not in ('HS', 'MS') then
        raise exception 'division must be HS or MS' using errcode = '22023';
    end if;
    if coalesce(btrim(item.name), '') = '' then
        raise exception 'a competition needs a name' using errcode = '22023';
    end if;
    item.updated_at := now();
    item.archived := coalesce(item.archived, false);
    insert into public.events select (item).*
    on conflict (id) do update set
        division = excluded.division, name = excluded.name, category = excluded.category,
        eligibility_text = excluded.eligibility_text, team_size = excluded.team_size,
        eligibility_per = excluded.eligibility_per, individual_ok = excluded.individual_ok,
        season = excluded.season, overview = excluded.overview, theme = excluded.theme,
        theme_url = excluded.theme_url, updated_at = excluded.updated_at, project_type = excluded.project_type,
        skills = excluded.skills, cost_band = excluded.cost_band, time_band = excluded.time_band,
        difficulty = excluded.difficulty, materials = excluded.materials, careers = excluded.careers,
        interests = excluded.interests, build_type = excluded.build_type, project_style = excluded.project_style,
        archived = excluded.archived;
end;
$$;

-- Publishing is atomic. Legal documents also need an effective date and the
-- document name typed back, so they cannot be published by accident.
create function public.cms_publish(
    p_key text, p_expected_revision integer, p_note text default null,
    p_effective_date date default null, p_confirm text default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
    draft public.cms_drafts;
    next_version integer;
begin
    perform public.cms_require_admin();
    perform pg_advisory_xact_lock(hashtext(p_key));
    select * into draft from public.cms_drafts where key = p_key for update;
    if draft.key is null then
        raise exception 'there is no draft to publish' using errcode = 'P0002';
    end if;
    if draft.revision <> p_expected_revision then
        raise exception 'conflict: this draft was changed somewhere else' using errcode = '40001';
    end if;
    perform public.cms_check_body(p_key, draft.body);
    if p_key like 'legal/%' and (p_effective_date is null or p_confirm is distinct from p_key) then
        raise exception 'legal documents need an effective date and confirmation' using errcode = '22023';
    end if;

    select coalesce(max(version), 0) + 1 into next_version from public.cms_versions where key = p_key;
    insert into public.cms_versions (key, version, action, body, note, effective_date, published_by)
    values (p_key, next_version, 'published', draft.body, p_note, p_effective_date, (select auth.uid()));

    if p_key like 'competition/%' then
        perform public.cms_apply_competition(p_key, draft.body);
    else
        insert into public.cms_published (key, version, body, effective_date, published_at)
        values (p_key, next_version, draft.body, p_effective_date, now())
        on conflict (key) do update
            set version = excluded.version, body = excluded.body,
                effective_date = excluded.effective_date, published_at = excluded.published_at;
    end if;

    delete from public.cms_drafts where key = p_key;
    return next_version;
end;
$$;

-- Restoring only creates a draft, so it is previewed and published on purpose.
create function public.cms_restore(p_key text, p_version integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
    old_body jsonb;
    current_revision integer;
begin
    perform public.cms_require_admin();
    perform pg_advisory_xact_lock(hashtext(p_key));
    select body into old_body from public.cms_versions where key = p_key and version = p_version;
    if old_body is null then
        raise exception 'version not found' using errcode = 'P0002';
    end if;
    select revision into current_revision from public.cms_drafts where key = p_key;
    return public.cms_save_draft(p_key, old_body, coalesce(current_revision, 0));
end;
$$;

-- Withdrawing sends the app back to the content built into it. A competition is
-- hidden by publishing it with "archived" instead.
create function public.cms_withdraw(p_key text, p_note text default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
    live public.cms_published;
    next_version integer;
begin
    perform public.cms_require_admin();
    perform pg_advisory_xact_lock(hashtext(p_key));
    if p_key like 'legal/%' then
        raise exception 'legal documents cannot be withdrawn, publish a corrected version' using errcode = '22023';
    end if;
    select * into live from public.cms_published where key = p_key for update;
    if live.key is null then
        raise exception 'nothing is published' using errcode = 'P0002';
    end if;
    select coalesce(max(version), 0) + 1 into next_version from public.cms_versions where key = p_key;
    insert into public.cms_versions (key, version, action, body, note, published_by)
    values (p_key, next_version, 'withdrawn', live.body, p_note, (select auth.uid()));
    delete from public.cms_published where key = p_key;
    return next_version;
end;
$$;

-- Functions are executable by everyone unless revoked.
revoke all on function public.cms_is_admin() from public, anon, authenticated;
revoke all on function public.cms_require_admin() from public, anon, authenticated;
revoke all on function public.cms_check_body(text, jsonb) from public, anon, authenticated;
revoke all on function public.cms_apply_competition(text, jsonb) from public, anon, authenticated;
revoke all on function public.cms_save_draft(text, jsonb, integer) from public, anon, authenticated;
revoke all on function public.cms_discard_draft(text) from public, anon, authenticated;
revoke all on function public.cms_publish(text, integer, text, date, text) from public, anon, authenticated;
revoke all on function public.cms_restore(text, integer) from public, anon, authenticated;
revoke all on function public.cms_withdraw(text, text) from public, anon, authenticated;
-- cms_is_admin is needed by the row policies above.
grant execute on function public.cms_is_admin() to authenticated;
grant execute on function public.cms_save_draft(text, jsonb, integer) to authenticated;
grant execute on function public.cms_discard_draft(text) to authenticated;
grant execute on function public.cms_publish(text, integer, text, date, text) to authenticated;
grant execute on function public.cms_restore(text, integer) to authenticated;
grant execute on function public.cms_withdraw(text, text) to authenticated;

-- Pictures. The bucket is public for reading by address, which is how the app
-- shows them. SVG is left out because it can carry script.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cms-media', 'cms-media', true, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

-- No update policy: a file is never overwritten, so a new picture always has a
-- new address and cannot be served stale.
create policy "cms admin uploads media" on storage.objects for insert to authenticated
    with check (bucket_id = 'cms-media' and (select public.cms_is_admin())
        and name ~ '^[a-z0-9][a-z0-9_-]*\.(png|jpg|webp|gif)$');
create policy "cms admin lists media" on storage.objects for select to authenticated
    using (bucket_id = 'cms-media' and (select public.cms_is_admin()));
create policy "cms admin removes media" on storage.objects for delete to authenticated
    using (bucket_id = 'cms-media' and (select public.cms_is_admin()));

commit;
