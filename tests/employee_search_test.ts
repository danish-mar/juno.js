/**
 * Exercises EmployeeClient.search against the live ERP.
 *
 *   npx ts-node tests/employee_search_test.ts [query]
 *
 * Pass a query as the first arg (defaults to "Tath").
 */
import { EmployeeClient } from '../src';
import { getCredentials, DEBUG, sessionPathFor, check, show, runTest } from './_helpers';

runTest('Employee global search', async () => {
    const { username, password } = getCredentials('employee');
    const query = process.argv[2] || 'Tath';

    const client = new EmployeeClient({ debug: DEBUG, sessionPath: sessionPathFor('employee') });
    if (!(await client.isLoggedIn())) {
        await client.login(username, password);
    }

    const results = await client.search(query);
    show(`search("${query}") results`, results);

    check('returned an array', Array.isArray(results));
    check('every hit has a resultType', results.every(r => r.resultType === 'Employee' || r.resultType === 'Student'));
    check('names are decoded (no %XX escapes)', results.every(r => !/%[0-9A-Fa-f]{2}/.test(r.name)),
        results.map(r => r.name));

    // Demonstrate narrowing on the discriminated union.
    for (const hit of results) {
        if (hit.resultType === 'Employee') {
            console.log(`  • Employee ${hit.employeeId} — ${hit.name} (${hit.postTypeName})`);
        } else {
            console.log(`  • Student ${hit.studentId} — ${hit.name}`);
        }
    }
});
