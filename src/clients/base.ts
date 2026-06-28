import axios, { AxiosInstance, CreateAxiosDefaults } from 'axios';
import { wrapper } from 'axios-cookiejar-support';
import { CookieJar } from 'tough-cookie';
import * as qs from 'querystring';
import * as fs from 'fs';
import * as path from 'path';
import { JunoConfig, JunoClient } from '../types';
import { toAxiosProxy } from '../proxy';

/**
 * axios.create() options plus the `jar` field that axios-cookiejar-support's
 * `wrapper()` consumes. Declared explicitly so it does not depend on the
 * library's module augmentation being picked up by the resolver.
 */
type AxiosCreateOptions = CreateAxiosDefaults & { jar: CookieJar };

/**
 * Abstract base for every Juno ERP client.
 *
 * Owns everything that is identical across roles: the axios instance + cookie
 * jar, debug logging, session persistence (file and manual), the session
 * validity probe, and the multi-step login flow.
 *
 * Concrete clients ({@link StudentClient}, {@link EmployeeClient}) extend this
 * and supply two role-specific seams via {@link dashboardPath} and
 * {@link sessionProbePath}, then add their own data methods.
 */
export abstract class JunoBaseClient implements JunoClient {
    protected api: AxiosInstance;
    protected jar: CookieJar;
    protected debug: boolean;
    protected sessionPath?: string;
    protected autoSave: boolean;

    /**
     * Page fetched after login (step 4) to prime server-side session context.
     * Some `.json` endpoints return empty until the matching dashboard is visited.
     * Priming is best-effort — a failure here never fails the login.
     */
    protected abstract readonly dashboardPath: string;

    /**
     * Endpoint used by {@link isLoggedIn} to verify an active session. It must
     * return a positive numeric id (the role's internal id) when authenticated.
     */
    protected abstract readonly sessionProbePath: string;

    /**
     * Creates a new client instance.
     * @param config - Configuration options for the client.
     */
    constructor(config: JunoConfig = {}) {
        this.debug = config.debug ?? false;
        this.sessionPath = config.sessionPath;
        this.autoSave = config.autoSave ?? (!!this.sessionPath);
        this.jar = new CookieJar();

        if (this.debug) {
            console.log('[DEBUG] Initializing client with debug mode ON');
            console.log('[DEBUG] Base URL:', config.baseUrl || 'https://erp.mgmu.ac.in');
        }

        // axios-cookiejar-support owns the agent layer and rejects custom
        // httpAgent/httpsAgent. Use axios's built-in proxy config for HTTP/HTTPS;
        // SOCKS is not supported in cookie-jar mode.
        const axiosProxy = config.proxy ? toAxiosProxy(config.proxy) : undefined;
        if (config.proxy && this.debug) {
            if (axiosProxy) {
                console.log('[DEBUG] Using proxy:', `${config.proxy.protocol ?? 'http'}://${config.proxy.host}:${config.proxy.port}`);
            } else {
                console.warn('[DEBUG] SOCKS proxy not compatible with cookie jar; proxy disabled');
            }
        }

        this.api = wrapper(axios.create({
            baseURL: config.baseUrl || 'https://erp.mgmu.ac.in',
            jar: this.jar,
            withCredentials: true,
            ...(axiosProxy && { proxy: axiosProxy }),
            headers: {
                'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
                'Accept': 'application/json, text/javascript, */*; q=0.01',
                'X-Requested-With': 'XMLHttpRequest',
            },
        } as AxiosCreateOptions));

        // Load any persisted session *after* `this.api` exists, since
        // importSession() rebuilds the axios instance from its defaults.
        if (this.sessionPath) {
            this.loadSessionFromFile();
        }
    }

    /**
     * Internal utility for logging debug information.
     * @param method - The name of the method being logged.
     * @param data - The data to log.
     */
    protected logDebug(method: string, data: any) {
        if (this.debug) {
            console.log(`\n[DEBUG] ${method}:`);
            console.log('[DEBUG] Response type:', typeof data);
            console.log('[DEBUG] Is Array:', Array.isArray(data));
            if (typeof data === 'object') {
                const jsonStr = JSON.stringify(data, null, 2);
                console.log('[DEBUG] Data:', jsonStr.length > 2000 ? jsonStr.substring(0, 2000) + '...' : jsonStr);
            } else {
                console.log('[DEBUG] Data:', data);
            }
        }
    }

    /**
     * Saves the current session cookies to the configured sessionPath.
     */
    public saveSessionToFile() {
        if (!this.sessionPath) return;
        try {
            const dir = path.dirname(this.sessionPath);
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
            const cookies = this.jar.toJSON();
            fs.writeFileSync(this.sessionPath, JSON.stringify(cookies, null, 2));
            if (this.debug) console.log('[DEBUG] Session saved to:', this.sessionPath);
        } catch (error) {
            console.error('[DEBUG] Failed to save session:', error);
        }
    }

    /**
     * Loads session cookies from the configured sessionPath and re-initializes the API instance.
     */
    public loadSessionFromFile() {
        if (!this.sessionPath || !fs.existsSync(this.sessionPath)) return;
        try {
            const data = fs.readFileSync(this.sessionPath, 'utf8');
            const jsonData = JSON.parse(data);
            this.importSession(jsonData);
            if (this.debug) console.log('[DEBUG] Session loaded from:', this.sessionPath);
        } catch (error) {
            console.error('[DEBUG] Failed to load session:', error);
        }
    }

    /**
     * Exports the current session data as a JSON-serializable object.
     * Use this for manual session management (e.g., storing in a database).
     * @returns The serialized session object.
     */
    public exportSession(): any {
        return this.jar.toJSON();
    }

    /**
     * Imports session data from a previously exported session object.
     * @param data - The serialized session object.
     */
    public importSession(data: any): void {
        this.jar = CookieJar.fromJSON(data);
        // Re-wrap axios after reloading jar so the new jar is the one attached.
        this.api = wrapper(axios.create({
            ...this.api.defaults,
            jar: this.jar
        } as AxiosCreateOptions));
    }

    /**
     * Checks if the client currently has a valid session by probing the server.
     * @returns A promise that resolves to true if logged in, false otherwise.
     */
    async isLoggedIn(): Promise<boolean> {
        try {
            const response = await this.api.get(this.sessionProbePath, {
                validateStatus: (status) => status === 200
            });
            const id = parseInt(response.data, 10);
            return !isNaN(id) && id > 0;
        } catch (error) {
            return false;
        }
    }

    /**
     * Performs the multi-step login against the Juno ERP system. The Spring
     * Security backend determines the role (student/employee) from the
     * credentials, so the flow is identical for every client:
     * 1. Acquire an initial JSESSIONID from the login page.
     * 2. POST credentials to the security-check endpoint.
     * 3. Follow the redirect to activate the session.
     * 4. Visit the role dashboard ({@link dashboardPath}) to prime context.
     *
     * @param username - The Juno ERP username.
     * @param password - The Juno ERP password.
     * @returns A promise that resolves to true if login was successful.
     */
    async login(username: string, password: string): Promise<boolean> {
        try {
            // Step 1: Get the login page to obtain initial JSESSIONID
            if (this.debug) console.log('[DEBUG] Step 1: Getting login page to acquire JSESSIONID...');

            const loginPageResponse = await this.api.get('/login.htm');

            if (this.debug) {
                console.log('[DEBUG] Login page response status:', loginPageResponse.status);
                const cookies = await this.jar.getCookies(this.api.defaults.baseURL || 'https://erp.mgmu.ac.in');
                console.log('[DEBUG] Cookies after login page:', cookies.map(c => `${c.key}=${c.value}`).join('; '));
            }

            // Step 2: POST credentials
            if (this.debug) console.log('[DEBUG] Step 2: Posting credentials for user:', username);

            const data = qs.stringify({
                j_username: username,
                j_password: password,
            });

            const response = await this.api.post('/j_spring_security_check', data, {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
                    'Referer': `${this.api.defaults.baseURL}/login.htm`,
                },
                maxRedirects: 0,
                validateStatus: (status) => status >= 200 && status < 400,
            });

            let success = response.status === 302 || response.status === 200;

            if (this.debug) {
                console.log('[DEBUG] Login POST response status:', response.status);
                console.log('[DEBUG] Login POST headers:', response.headers);
            }

            // Step 3: Follow redirect to activate session (home.htm)
            if (success && (response.status === 302 || response.headers.location)) {
                let redirectUrl = response.headers.location || '/home.htm';
                if (!redirectUrl.startsWith('http')) {
                    redirectUrl = redirectUrl.startsWith('/') ? redirectUrl : '/' + redirectUrl;
                }

                if (this.debug) console.log(`[DEBUG] Step 3: Following redirect to ${redirectUrl}...`);

                await this.api.get(redirectUrl, {
                    headers: {
                        'Referer': `${this.api.defaults.baseURL}/login.htm`,
                        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
                    }
                });

                // Step 4: Visit the role dashboard to prime session context.
                // Best-effort: a failure here must not invalidate a successful login.
                if (this.debug) console.log(`[DEBUG] Step 4: Visiting ${this.dashboardPath} to prime session context...`);
                try {
                    await this.api.get(this.dashboardPath, {
                        headers: {
                            'Referer': `${this.api.defaults.baseURL}/home.htm`,
                        }
                    });
                } catch (primeError) {
                    if (this.debug) console.warn('[DEBUG] Dashboard priming failed (non-fatal):', primeError);
                }
            }

            if (this.debug) {
                const cookiesAfterLogin = await this.jar.getCookies(this.api.defaults.baseURL || 'https://erp.mgmu.ac.in');
                console.log('[DEBUG] Cookies after session activation:', cookiesAfterLogin.map(c => `${c.key}=${c.value}`).join('; '));
                console.log('[DEBUG] Login process complete, success:', success);
            }

            if (success && this.autoSave) {
                this.saveSessionToFile();
            }

            return success;
        } catch (error) {
            console.error('Login failed:', error);
            if (this.debug && error instanceof Error) {
                console.error('[DEBUG] Error details:', error.message);
            }
            return false;
        }
    }
}
