/**
 * Verifies proxy support against a proxy you provide. If no proxy is
 * configured, the test skips (it never picks one on its own).
 *
 *   JUNO_TEST_PROXY=http://user:pass@host:8080 npx ts-node tests/proxy_test.ts
 *
 * Configure via env / .env:
 *   JUNO_TEST_PROXY=http://user:pass@host:8080   # the proxy to test (http|https|socks4|socks5)
 *   JUNO_TEST_PROXY_TIMEOUT=15000                # per-request timeout in ms (default 15000)
 *
 * Behaviour: probes that the proxy can reach the ERP, then — if employee
 * credentials are set — runs a full login + search through it.
 */
import axios from 'axios';
import { EmployeeClient, buildProxyAgent, parseProxyUrl } from '../src';
import type { ProxyOptions } from '../src/types';
import { DEBUG, check, runTest } from './_helpers';

const TARGET = 'https://erp.mgmu.ac.in/login.htm';

/** Attempts to reach the ERP through `proxy`, returning whether it tunnelled. */
async function probe(proxy: ProxyOptions, timeout: number): Promise<{ ok: boolean; status?: number; error?: string }> {
    const agent = buildProxyAgent(proxy);
    try {
        const res = await axios.get(TARGET, {
            httpAgent: agent,
            httpsAgent: agent,
            proxy: false,
            timeout,
            validateStatus: () => true,
        });
        return { ok: res.status > 0 && res.status < 500, status: res.status };
    } catch (e) {
        return { ok: false, error: (e as Error).message };
    }
}

const label = (p: ProxyOptions) => `${p.protocol ?? 'http'}://${p.host}:${p.port}`;

runTest('Proxy connectivity', async () => {
    const explicit = process.env.JUNO_TEST_PROXY;
    if (!explicit) {
        console.log('  (skipped — set JUNO_TEST_PROXY=<url> to test a proxy)');
        return;
    }

    const timeout = Number(process.env.JUNO_TEST_PROXY_TIMEOUT || 15000);
    const proxy = parseProxyUrl(explicit);
    console.log(`Testing proxy: ${label(proxy)}`);

    const r = await probe(proxy, timeout);
    if (r.ok) {
        console.log(`  ✓ reachable (status ${r.status})`);
    } else {
        console.log(`  ✗ unreachable (${r.error || 'status ' + r.status})`);
    }
    check('proxy reached the ERP', r.ok);

    // Drive the real client (login + search) through the proxy if creds exist.
    const username = process.env.JUNO_EMPLOYEE_USERNAME || process.env.JUNO_USERNAME;
    const password = process.env.JUNO_EMPLOYEE_PASSWORD || process.env.JUNO_PASSWORD;
    if (r.ok && username && password) {
        const client = new EmployeeClient({ debug: DEBUG, proxy });

        const ok = await client.login(username, password);
        check('login() through proxy succeeded', ok);

        const results = await client.search('a');
        check('search() through proxy returned an array', Array.isArray(results));
        console.log(`  search() returned ${results.length} hit(s) via ${label(proxy)}`);
    } else if (r.ok) {
        console.log('  (skipping login test — no employee credentials set)');
    }
});
