/**
 * Verifies that an employee can log in and that the session persists.
 *
 *   npx ts-node tests/login_test.ts
 *
 * Note: employee `isLoggedIn()` depends on `sessionProbePath`, which is still a
 * placeholder until the real "employee id from session" endpoint is wired up.
 */
import { EmployeeClient } from '../src';
import { getCredentials, DEBUG, sessionPathFor, check, runTest } from './_helpers';

runTest('Employee login + session', async () => {
    const { username, password } = getCredentials('employee');
    const client = new EmployeeClient({ debug: DEBUG, sessionPath: sessionPathFor('employee') });

    // Reuse a cached session if one is still valid; otherwise log in fresh.
    let loggedIn = await client.isLoggedIn();
    if (!loggedIn) {
        const ok = await client.login(username, password);
        check('login() returned true', ok);
        loggedIn = await client.isLoggedIn();
    }

    check('isLoggedIn() is true after login', loggedIn,
        '(expected — if this fails, sessionProbePath is likely still the placeholder)');
});
