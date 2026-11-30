// A throwaway PostgreSQL server for database tests.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const hasPostgres = spawnSync('pg_ctl', ['--version'], { shell: process.platform === 'win32' }).status === 0;
const root = join(import.meta.dirname, '..', '..');

export const ADMIN = '00000000-0000-0000-0000-00000000000a';
export const STUDENT = '00000000-0000-0000-0000-00000000000b';

export const as = {
    anon: { role: 'anon', claims: {} },
    student: { role: 'authenticated', claims: { sub: STUDENT, aal: 'aal1' } },
    studentMfa: { role: 'authenticated', claims: { sub: STUDENT, aal: 'aal2' } },
    // Claims a user can set on their own account must count for nothing.
    faker: { role: 'authenticated', claims: { sub: STUDENT, aal: 'aal2', user_metadata: { is_admin: true }, app_metadata: { role: 'admin' } } },
    adminNoMfa: { role: 'authenticated', claims: { sub: ADMIN, aal: 'aal1' } },
    admin: { role: 'authenticated', claims: { sub: ADMIN, aal: 'aal2' } },
};

// Some ports are taken or reserved (Windows keeps ranges for itself), so a few
// are tried before giving up.
function start(dir) {
    let lastError;
    for (let attempt = 0; attempt < 8; attempt += 1) {
        const port = String(20000 + Math.floor(Math.random() * 20000));
        try {
            execFileSync('pg_ctl', ['-D', dir, '-o', `-p ${port} -c listen_addresses=127.0.0.1`, '-l', join(dir, 'server.log'), '-w', 'start'], { stdio: 'ignore' });
            return port;
        } catch (err) { lastError = err; }
    }
    throw lastError;
}

export function startPostgres(files) {
    const dir = mkdtempSync(join(tmpdir(), 'tsa-cms-pg-'));
    execFileSync('initdb', ['-D', dir, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-sync'], { stdio: 'ignore' });
    const port = start(dir);

    const psql = (args, input) => {
        const result = spawnSync('psql', ['-h', '127.0.0.1', '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-X', '-q', '-t', '-A', ...args], {
            input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, PGCLIENTENCODING: 'UTF8' },
        });
        return { ok: result.status === 0, out: (result.stdout || '').trim(), error: (result.stderr || '').trim() };
    };

    const server = {
        // One statement the way the API would run it: as a role, with claims.
        run(who, sql) {
            const claims = JSON.stringify(who.claims).replace(/'/g, "''");
            return psql([], `set request.jwt.claims = '${claims}';\nset role ${who.role};\n${sql};\n`);
        },
        owner(sql) {
            const result = psql([], `${sql};\n`);
            if (!result.ok) throw new Error(result.error);
            return result.out;
        },
        file: (path) => psql(['-f', join(root, path)]),
        stop() {
            spawnSync('pg_ctl', ['-D', dir, '-m', 'immediate', '-w', 'stop'], { stdio: 'ignore' });
            try { rmSync(dir, { recursive: true, force: true }); } catch { /* Windows may still hold a file */ }
        },
    };

    for (const file of files) {
        const result = server.file(file);
        if (!result.ok) {
            server.stop();
            throw new Error(`${file}: ${result.error}`);
        }
    }
    server.owner(`insert into public.cms_admins (user_id) values ('${ADMIN}')`);
    return server;
}
