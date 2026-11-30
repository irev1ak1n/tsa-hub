// Permission tests for the CMS migration on a real, throwaway PostgreSQL server.
// Skipped when PostgreSQL's tools are not installed. Everything here is
// synthetic; no hosted project is contacted.
//
// Run with: npm run test:db
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const hasPostgres = spawnSync('pg_ctl', ['--version'], { shell: process.platform === 'win32' }).status === 0;
const root = join(import.meta.dirname, '..', '..');
const PORT = String(55400 + Math.floor(Math.random() * 500));

const ADMIN = '00000000-0000-0000-0000-00000000000a';
const STUDENT = '00000000-0000-0000-0000-00000000000b';

const as = {
    anon: { role: 'anon', claims: {} },
    student: { role: 'authenticated', claims: { sub: STUDENT, aal: 'aal1' } },
    studentMfa: { role: 'authenticated', claims: { sub: STUDENT, aal: 'aal2' } },
    // Claims a user can set on their own account must count for nothing.
    faker: { role: 'authenticated', claims: { sub: STUDENT, aal: 'aal2', user_metadata: { is_admin: true }, app_metadata: { role: 'admin' } } },
    adminNoMfa: { role: 'authenticated', claims: { sub: ADMIN, aal: 'aal1' } },
    admin: { role: 'authenticated', claims: { sub: ADMIN, aal: 'aal2' } },
};

let dir;

function psql(args, input) {
    const result = spawnSync('psql', ['-h', '127.0.0.1', '-p', PORT, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-X', '-q', '-t', '-A', ...args], { input, encoding: 'utf8' });
    return { ok: result.status === 0, out: (result.stdout || '').trim(), error: (result.stderr || '').trim() };
}

// Runs one statement the way the API would: as a role, with that user's claims.
function run(who, sql) {
    const claims = JSON.stringify(who.claims).replace(/'/g, "''");
    return psql([], `set request.jwt.claims = '${claims}';\nset role ${who.role};\n${sql};\n`);
}

const owner = (sql) => {
    const result = psql([], `${sql};\n`);
    if (!result.ok) throw new Error(result.error);
    return result.out;
};

const json = (value) => `'${JSON.stringify(value).replace(/'/g, "''")}'::jsonb`;

describe.skipIf(!hasPostgres)('CMS database permissions', () => {
    beforeAll(() => {
        dir = mkdtempSync(join(tmpdir(), 'tsa-cms-pg-'));
        execFileSync('initdb', ['-D', dir, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-sync'], { stdio: 'ignore' });
        execFileSync('pg_ctl', ['-D', dir, '-o', `-p ${PORT} -c listen_addresses=127.0.0.1`, '-l', join(dir, 'server.log'), '-w', 'start'], { stdio: 'ignore' });
        for (const file of ['supabase/tests/supabase_stub.sql', 'supabase/cms/01_cms_schema.sql']) {
            const result = psql(['-f', join(root, file)]);
            if (!result.ok) throw new Error(`${file}: ${result.error}`);
        }
        owner(`insert into public.cms_admins (user_id) values ('${ADMIN}')`);
    }, 120000);

    afterAll(() => {
        if (!dir) return;
        spawnSync('pg_ctl', ['-D', dir, '-m', 'immediate', '-w', 'stop'], { stdio: 'ignore' });
        try { rmSync(dir, { recursive: true, force: true }); } catch { /* Windows may still hold a file */ }
    });

    const outsiders = ['anon', 'student', 'studentMfa', 'faker', 'adminNoMfa'];

    describe('people who are not the signed-in administrator', () => {
        it.each(outsiders)('%s cannot call any editing function', (name) => {
            for (const call of [
                `select public.cms_save_draft('ui/dashboard', ${json({ copy: {} })}, 0)`,
                "select public.cms_publish('ui/dashboard', 1)",
                "select public.cms_restore('ui/dashboard', 1)",
                "select public.cms_withdraw('ui/dashboard')",
                "select public.cms_discard_draft('ui/dashboard')",
            ]) {
                const result = run(as[name], call);
                expect(result.ok, `${name} ${call}`).toBe(false);
                expect(result.error).toMatch(/permission denied|not authorized/);
            }
        });

        it.each(outsiders)('%s cannot write any content table directly', (name) => {
            for (const table of ['cms_published', 'cms_drafts', 'cms_versions', 'cms_admins']) {
                for (const statement of [`delete from public.${table}`, `truncate public.${table}`]) {
                    const result = run(as[name], statement);
                    expect(result.ok, `${name} ${statement}`).toBe(false);
                    expect(result.error).toMatch(/permission denied/);
                }
            }
            expect(run(as[name], `insert into public.cms_published (key, version, body) values ('ui/x', 1, '{}')`).error).toMatch(/permission denied/);
            expect(run(as[name], "update public.events set name = 'changed'").error).toMatch(/permission denied/);
        });

        it('cannot make themselves an administrator', () => {
            for (const name of outsiders) {
                expect(run(as[name], `insert into public.cms_admins (user_id) values ('${STUDENT}')`).error, name).toMatch(/permission denied/);
                expect(run(as[name], 'select * from public.cms_admins').error, name).toMatch(/permission denied/);
            }
        });

        it('cannot use the internal functions', () => {
            expect(run(as.admin, `select public.cms_apply_competition('competition/x', '{}')`).error).toMatch(/permission denied/);
            expect(run(as.anon, 'select public.cms_is_admin()').error).toMatch(/permission denied/);
        });

        it('cannot reach the legacy student table, even as the administrator', () => {
            for (const name of [...outsiders, 'admin']) expect(run(as[name], 'select * from public.profiles').error, name).toMatch(/permission denied/);
        });
    });

    describe('drafts and publishing', () => {
        it('keeps a draft invisible to everyone but the administrator', () => {
            expect(run(as.admin, `select public.cms_save_draft('ui/dashboard', ${json({ copy: { a: 'draft' } })}, 0)`)).toMatchObject({ ok: true, out: '1' });
            expect(run(as.admin, 'select count(*) from public.cms_drafts').out).toBe('1');
            expect(run(as.anon, 'select * from public.cms_drafts').error).toMatch(/permission denied/);
            for (const name of ['student', 'faker', 'adminNoMfa']) expect(run(as[name], 'select count(*) from public.cms_drafts').out, name).toBe('0');
            expect(run(as.anon, 'select count(*) from public.cms_published').out).toBe('0');
        });

        it('refuses to overwrite a draft changed elsewhere', () => {
            expect(run(as.admin, `select public.cms_save_draft('ui/dashboard', ${json({ copy: {} })}, 0)`).error).toMatch(/conflict/);
            expect(run(as.admin, "select public.cms_publish('ui/dashboard', 99)").error).toMatch(/conflict/);
        });

        it('publishes for the public and removes the draft', () => {
            expect(run(as.admin, "select public.cms_publish('ui/dashboard', 1, 'first')")).toMatchObject({ ok: true, out: '1' });
            expect(run(as.anon, "select body->'copy'->>'a' from public.cms_published where key = 'ui/dashboard'").out).toBe('draft');
            expect(run(as.admin, 'select count(*) from public.cms_drafts').out).toBe('0');
        });

        it('keeps history private and unchangeable, and restores it as a draft only', () => {
            run(as.admin, `select public.cms_save_draft('ui/dashboard', ${json({ copy: { a: 'second' } })}, 0)`);
            run(as.admin, "select public.cms_publish('ui/dashboard', 1)");
            expect(run(as.anon, 'select * from public.cms_versions').error).toMatch(/permission denied/);
            expect(run(as.student, 'select count(*) from public.cms_versions').out).toBe('0');
            expect(run(as.admin, 'delete from public.cms_versions').error).toMatch(/permission denied/);
            expect(run(as.admin, "update public.cms_versions set body = '{}'").error).toMatch(/permission denied/);

            expect(run(as.admin, "select public.cms_restore('ui/dashboard', 1)").ok).toBe(true);
            expect(run(as.anon, "select body->'copy'->>'a' from public.cms_published").out).toBe('second');
            run(as.admin, "select public.cms_publish('ui/dashboard', 1, 'rolled back')");
            expect(run(as.anon, "select version || ':' || (body->'copy'->>'a') from public.cms_published").out).toBe('3:draft');
        });

        it('withdraws, and numbers keep rising so devices notice a later publish', () => {
            expect(run(as.admin, "select public.cms_withdraw('ui/dashboard')").out).toBe('4');
            expect(run(as.anon, 'select count(*) from public.cms_published').out).toBe('0');
            run(as.admin, "select public.cms_restore('ui/dashboard', 2)");
            expect(run(as.admin, "select public.cms_publish('ui/dashboard', 1)").out).toBe('5');
        });

        it.each(['javascript:alert(1)', ' JavaScript :alert(1)', 'data:text/html,x', 'vbscript:x'])('rejects the script link %s', (url) => {
            expect(run(as.admin, `select public.cms_save_draft('data/links', ${json({ LINKS: { a: url } })}, 0)`).error).toMatch(/script links/);
        });

        it('rejects bad keys and content that is not an object', () => {
            expect(run(as.admin, `select public.cms_save_draft('../etc', ${json({})}, 0)`).ok).toBe(false);
            expect(run(as.admin, `select public.cms_save_draft('ui/x', ${json([1])}, 0)`).error).toMatch(/must be an object/);
        });

        it('requires an effective date and confirmation for legal documents', () => {
            run(as.admin, `select public.cms_save_draft('legal/privacy', ${json({ doc: {} })}, 0)`);
            expect(run(as.admin, "select public.cms_publish('legal/privacy', 1)").error).toMatch(/effective date and confirmation/);
            expect(run(as.admin, "select public.cms_publish('legal/privacy', 1, null, date '2027-01-01', 'yes')").error).toMatch(/confirmation/);
            expect(run(as.admin, "select public.cms_publish('legal/privacy', 1, 'update', date '2027-01-01', 'legal/privacy')").ok).toBe(true);
            expect(run(as.anon, "select effective_date from public.cms_published where key = 'legal/privacy'").out).toBe('2027-01-01');
            expect(run(as.admin, "select public.cms_withdraw('legal/privacy')").error).toMatch(/cannot be withdrawn/);
        });
    });

    describe('competitions', () => {
        const row = { id: 'hs-coding', division: 'HS', name: 'Coding (updated)', overview: 'New overview', archived: false };

        it('stay unchanged until published, then update the one events table', () => {
            run(as.admin, `select public.cms_save_draft('competition/hs-coding', ${json(row)}, 0)`);
            expect(run(as.anon, "select name from public.events where id = 'hs-coding'").out).toBe('Coding');
            expect(run(as.admin, "select public.cms_publish('competition/hs-coding', 1)").ok).toBe(true);
            expect(run(as.anon, "select name from public.events where id = 'hs-coding'").out).toBe('Coding (updated)');
            expect(run(as.anon, "select count(*) from public.cms_published where key like 'competition/%'").out).toBe('0');
        });

        it('cannot change another row or skip required fields', () => {
            for (const [bad, message] of [[{ ...row, id: 'hs-old' }, /id cannot be changed/], [{ ...row, division: 'XX' }, /division/], [{ ...row, name: ' ' }, /needs a name/]]) {
                run(as.admin, "select public.cms_discard_draft('competition/hs-coding')");
                run(as.admin, `select public.cms_save_draft('competition/hs-coding', ${json(bad)}, 0)`);
                expect(run(as.admin, "select public.cms_publish('competition/hs-coding', 1)").error).toMatch(message);
            }
        });

        it('shows archived competitions to the administrator only', () => {
            expect(run(as.anon, "select count(*) from public.events where id = 'hs-old'").out).toBe('0');
            expect(run(as.student, "select count(*) from public.events where id = 'hs-old'").out).toBe('0');
            expect(run(as.admin, "select count(*) from public.events where id = 'hs-old'").out).toBe('1');
        });
    });

    describe('media storage', () => {
        const upload = (name, bucket = 'cms-media') => `insert into storage.objects (bucket_id, name) values ('${bucket}', '${name}')`;

        it('creates a bucket limited to safe picture types and 5 MB', () => {
            expect(owner("select public || ' ' || file_size_limit || ' ' || array_to_string(allowed_mime_types, ',') from storage.buckets where id = 'cms-media'"))
                .toBe('true 5242880 image/png,image/jpeg,image/webp,image/gif');
        });

        it.each(outsiders)('%s cannot upload, list or delete', (name) => {
            run(as.admin, upload('a1b2c3.webp'));
            expect(run(as[name], upload('evil.png')).ok).toBe(false);
            expect(run(as[name], "select count(*) from storage.objects where bucket_id = 'cms-media'").out).toBe('0');
            run(as[name], "delete from storage.objects where bucket_id = 'cms-media'");
            expect(owner("select count(*) from storage.objects where name = 'a1b2c3.webp'")).not.toBe('0');
        });

        it('lets the administrator upload only plain picture file names, and never overwrite', () => {
            expect(run(as.admin, upload('officer-photo-9f8e.png')).ok).toBe(true);
            for (const name of ['x.svg', 'x.html', '../x.png', 'a/b.png', 'X.PNG', 'x.png.exe']) expect(run(as.admin, upload(name)).ok, name).toBe(false);
            expect(run(as.admin, upload('x.png', 'other-bucket')).ok).toBe(false);
            run(as.admin, "update storage.objects set name = 'renamed.png' where name = 'officer-photo-9f8e.png'");
            expect(owner("select count(*) from storage.objects where name = 'renamed.png'")).toBe('0');
        });
    });
});
