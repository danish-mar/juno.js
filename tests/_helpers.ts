/**
 * Shared helpers for the integration test scripts in this folder.
 *
 * These are NOT unit tests — they hit the real Juno ERP server, so they need
 * valid credentials. Provide them via environment variables or a local `.env`
 * file (gitignored) at the repo root.
 *
 * Credentials can be set per role, with a generic fallback:
 *
 *   JUNO_STUDENT_USERNAME=...     JUNO_STUDENT_PASSWORD=...
 *   JUNO_EMPLOYEE_USERNAME=...    JUNO_EMPLOYEE_PASSWORD=...
 *   JUNO_USERNAME=...             JUNO_PASSWORD=...        # fallback for any role
 *   JUNO_DEBUG=1                  # optional, verbose client logging
 *
 * Run a test file with:
 *   npx ts-node tests/employee_search_test.ts
 */
import * as fs from 'fs';
import * as path from 'path';

/** Minimal `.env` loader (no dependency). Lines are `KEY=VALUE`; `#` are comments. */
function loadDotEnv() {
    const envPath = path.resolve(__dirname, '..', '.env');
    if (!fs.existsSync(envPath)) return;
    for (const rawLine of fs.readFileSync(envPath, 'utf8').split('\n')) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eq = line.indexOf('=');
        if (eq === -1) continue;
        const key = line.slice(0, eq).trim();
        const value = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
        if (!(key in process.env)) process.env[key] = value;
    }
}
loadDotEnv();

export type Role = 'student' | 'employee';

/**
 * Reads credentials for the given role, exiting with a clear message if they
 * are missing. Looks up `JUNO_<ROLE>_USERNAME`/`_PASSWORD` first, then falls
 * back to the generic `JUNO_USERNAME`/`JUNO_PASSWORD`.
 */
export function getCredentials(role: Role): { username: string; password: string } {
    const prefix = `JUNO_${role.toUpperCase()}_`;
    const username = process.env[`${prefix}USERNAME`] || process.env.JUNO_USERNAME;
    const password = process.env[`${prefix}PASSWORD`] || process.env.JUNO_PASSWORD;
    if (!username || !password) {
        console.error(
            `Missing ${role} credentials. Set ${prefix}USERNAME/${prefix}PASSWORD ` +
            `(or the generic JUNO_USERNAME/JUNO_PASSWORD) via env or .env.`
        );
        process.exit(1);
    }
    return { username, password };
}

export const DEBUG = process.env.JUNO_DEBUG === '1' || process.env.JUNO_DEBUG === 'true';

/** Per-role session cache path, so student/employee sessions don't clobber each other. */
export function sessionPathFor(role: Role): string {
    return path.resolve(__dirname, '..', '.session', `test-session-${role}.json`);
}

let failures = 0;

/** Tiny assertion helper — logs a pass/fail line instead of throwing. */
export function check(label: string, condition: boolean, detail?: unknown) {
    if (condition) {
        console.log(`  ✓ ${label}`);
    } else {
        failures++;
        console.error(`  ✗ ${label}`, detail !== undefined ? detail : '');
    }
}

/** Pretty-prints a value, truncated so big responses stay readable. */
export function show(label: string, value: unknown) {
    const str = JSON.stringify(value, null, 2);
    console.log(`\n${label}:\n${str.length > 2000 ? str.slice(0, 2000) + '\n…(truncated)' : str}`);
}

/**
 * Wraps a test body: runs it, reports the failure count, and sets a non-zero
 * exit code if anything failed (so it's CI-friendly too).
 */
export async function runTest(name: string, body: () => Promise<void>) {
    console.log(`\n=== ${name} ===`);
    try {
        await body();
    } catch (err) {
        failures++;
        console.error('  ✗ threw:', err);
    }
    if (failures > 0) {
        console.error(`\n${name}: ${failures} check(s) failed.`);
        process.exitCode = 1;
    } else {
        console.log(`\n${name}: all checks passed.`);
    }
}
