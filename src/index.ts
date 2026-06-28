import { StudentClient } from './clients/student';

export { JunoBaseClient } from './clients/base';
export { StudentClient } from './clients/student';
export { EmployeeClient } from './clients/employee';
export { buildProxyAgent, parseProxyUrl } from './proxy';

/**
 * @deprecated Use {@link StudentClient} instead. `JunoClient` is kept as an
 * alias of the student client for backward compatibility with existing imports
 * and will be removed in a future major release.
 *
 * Note: the `JunoClient` *type* (exported from `./types`) is the shared client
 * interface; this value is the concrete student client.
 */
export const JunoClient = StudentClient;

// Export types (including the JunoClient interface) for convenience.
export * from './types';
