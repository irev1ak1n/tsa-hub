-- The parts of a Supabase project the CMS depends on, recreated on a plain local
-- PostgreSQL server for permission tests. Not for any hosted project.
-- It mirrors the roles, the auth.jwt()/auth.uid() helpers, Supabase's broad
-- default privileges (so the tests prove the migration takes them back), the
-- storage tables with row level security, and the live shape of public.events.
-- It does NOT reproduce the Storage service, which enforces file type and size.

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (id uuid primary key);
create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
    select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

create schema storage;
create table storage.buckets (
    id text primary key, name text not null, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (id serial primary key, bucket_id text references storage.buckets (id), name text not null);
alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant all on storage.buckets, storage.objects to anon, authenticated, service_role;
grant usage on sequence storage.objects_id_seq to anon, authenticated, service_role;

create table public.events (
    id text primary key, division text not null, name text not null, category text, eligibility_text text,
    team_size text, eligibility_per text, individual_ok boolean, season text, overview text, theme text,
    theme_url text, updated_at timestamptz not null default now(), project_type text, skills text, cost_band text,
    time_band text, difficulty text, materials text, careers text, interests text, build_type text,
    project_style text, archived boolean default false
);
alter table public.events enable row level security;
revoke all on public.events from anon, authenticated;
grant select on public.events to anon, authenticated;
create policy "Public read published events" on public.events for select to anon, authenticated using (archived is not true);

-- The legacy table, locked as in supabase/security/04_lock_profiles.sql.
create table public.profiles (id uuid primary key references auth.users (id), first_name text);
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;

insert into auth.users (id) values
    ('00000000-0000-0000-0000-00000000000a'),  -- the administrator
    ('00000000-0000-0000-0000-00000000000b');  -- a legacy student account
insert into public.profiles values ('00000000-0000-0000-0000-00000000000b', 'Synthetic');
insert into public.events (id, division, name) values ('hs-coding', 'HS', 'Coding'), ('hs-old', 'HS', 'Retired');
update public.events set archived = true where id = 'hs-old';
