import axios, { AxiosInstance } from 'axios';
import { wrapper } from 'axios-cookiejar-support';
import { CookieJar } from 'tough-cookie';
import * as qs from 'querystring';
import * as fs from 'fs';
import * as path from 'path';
import {
    JunoConfig,
    StudentProfile,
    PersonalInfo,
    AcademicInfo,
    AdmissionDetail,
    Course,
    AttendanceDetails,
    AttendanceGraph,
    ResultDetail,
    ExamDetails,
    FeesDetails,
    FeeStructure,
    StudentReceivable,
    TodaySchedule,
    DetailedTimetableEntry,
    SearchResult,
    Caste,
    Country,
    TransferDetail,
    TransferDetailsOfStudent,
} from './types';

/**
 * JunoClient is a high-level API wrapper for the Juno ERP system.
 * It handles session management, cookie persistence, and provides
 * type-safe methods to access student data.
 */
export class JunoClient {
    private api: AxiosInstance;
    private jar: CookieJar;
    private debug: boolean;
    private sessionPath?: string;
    private autoSave: boolean;

    /**
     * Creates a new instance of the Juno API client.
     * @param config - Configuration options for the client.
     */
    constructor(config: JunoConfig = {}) {
        this.debug = config.debug ?? false;
        this.sessionPath = config.sessionPath;
        this.autoSave = config.autoSave ?? (!!this.sessionPath);
        this.jar = new CookieJar();

        if (this.sessionPath) {
            this.loadSessionFromFile();
        }

        if (this.debug) {
            console.log('[DEBUG] Initializing JunoClient with debug mode ON');
            console.log('[DEBUG] Base URL:', config.baseUrl || 'https://erp.mgmu.ac.in');
        }

        this.api = wrapper(axios.create({
            baseURL: config.baseUrl || 'https://erp.mgmu.ac.in',
            jar: this.jar,
            withCredentials: true,
            headers: {
                'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
                'Accept': 'application/json, text/javascript, */*; q=0.01',
                'X-Requested-With': 'XMLHttpRequest',
            },
        }));
    }

    /**
     * Internal utility for logging debug information.
     * @param method - The name of the method being logged.
     * @param data - The data to log.
     */
    private logDebug(method: string, data: any) {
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
        // Re-wrap axios after reloading jar
        this.api = wrapper(axios.create({
            ...this.api.defaults,
            jar: this.jar
        }));
    }

    /**
     * Checks if the client is currently logged in and has a valid session.
     * This method verifies the session by attempting to fetch the student ID.
     * @returns A promise that resolves to true if logged in, false otherwise.
     */
    async isLoggedIn(): Promise<boolean> {
        try {
            const response = await this.api.get('/stu_getStudentIdFromSession.json', {
                validateStatus: (status) => status === 200
            });
            const studentId = parseInt(response.data, 10);
            return !isNaN(studentId) && studentId > 0;
        } catch (error) {
            return false;
        }
    }

    // ============================================
    // Authentication
    // ============================================

    /**
     * Performs a multi-step login process to authenticate with the Juno ERP system.
     * The process involves:
     * 1. Acquiring an initial JSESSIONID from the login page.
     * 2. Posting credentials to the security check endpoint.
     * 3. Following redirects to activate the session.
     * 4. Visiting the dashboard to prime the server-side context.
     * 
     * @param username - The Juno ERP username.
     * @param password - The Juno ERP password.
     * @returns A promise that resolves to true if login was successful, false otherwise.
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

                // Step 4: Visit dashboard page to prime session context
                if (this.debug) console.log('[DEBUG] Step 4: Visiting stu_myDashBoard.htm to prime session context...');
                await this.api.get('/stu_myDashBoard.htm', {
                    headers: {
                        'Referer': `${this.api.defaults.baseURL}/home.htm`,
                    }
                });
            }

            if (this.debug) {
                const cookiesAfterLogin = await this.jar.getCookies(this.api.defaults.baseURL || 'https://erp.mgmu.ac.in');
                console.log('[DEBUG] Cookies after session activation:', cookiesAfterLogin.map(c => `${c.key}=${c.value}`).join('; '));
                console.log('[DEBUG] Login process complete, success:', success);

                if (success && this.autoSave) {
                    this.saveSessionToFile();
                }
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

    // ============================================
    // Student & Profile
    // ============================================

    /**
     * Fetches the student's basic profile information.
     * @returns A promise that resolves to an array containing the student profile.
     */
    async getStudentProfile(): Promise<StudentProfile[]> {
        const response = await this.api.get('/stu_getStudentPersonalinfo.json', {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_studentProfile.htm`,
            }
        });
        const responseData = response.data as any;
        this.logDebug('getStudentProfile', responseData);
        return responseData;
    }

    /**
     * Fetches detailed personal contact and address information.
     * @returns A promise resolving to an object containing PersonalInfo.
     */
    async getPersonalInformation(): Promise<{ hasUserLogin: boolean; PersonalInfo: PersonalInfo; hasPersonalInfo: boolean }> {
        const response = await this.api.get<string>('/stu_getPersonalInformation.json', {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_myDashBoard.htm`,
            }
        });
        const data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
        this.logDebug('getPersonalInformation', data);
        return data;
    }

    /**
     * Fetches academic enrollment details like course, department, and semester.
     * @returns A promise resolving to an array of AcademicInfo objects.
     */
    async getAcademicInfo(): Promise<AcademicInfo[]> {
        const response = await this.api.get<string>('/stu_getAcademicInformationForBothCources.json', {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_myDashBoard.htm`,
            }
        });
        const data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
        this.logDebug('getAcademicInfo', data);
        return data.map((item: any) => item.AcademicInfo);
    }

    /**
     * Fetches admission-related details and document submission status.
     * @returns A promise resolving to an object containing AdmissionDetail.
     */
    async getAdmissionDetails(): Promise<{ hasAdmissionDetail: boolean; AdmissionInfo: AdmissionDetail }> {
        const response = await this.api.get<string>('/stu_getAdmissionDetails.json', {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_myDashBoard.htm`,
            }
        });
        const data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
        this.logDebug('getAdmissionDetails', data);
        return data;
    }

    /**
     * Fetches a list of all available castes from the system.
     * @returns A promise resolving to an array of Caste objects.
     */
    async getAllCastes(): Promise<Caste[]> {
        const response = await this.api.get<Caste[]>('/stu_getAllCaste.json', {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_studentProfile.htm`,
            }
        });
        this.logDebug('getAllCastes', response.data);
        return response.data;
    }

    /**
     * Fetches a list of all countries for nationality selection.
     * @returns A promise resolving to an array of Country objects.
     */
    async getCountryList(): Promise<Country[]> {
        const response = await this.api.get<Country[]>('/stu_getStudentCountrylist.json', {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_studentProfile.htm`,
            }
        });
        this.logDebug('getCountryList', response.data);
        return response.data;
    }

    // ============================================
    // Courses & Attendance
    // ============================================

    /**
     * Fetches the list of courses for a given term (semester).
     * @param termId - The internal ID for the term.
     * @param params - Optional search and filtering parameters.
     * @returns A promise resolving to an array of Course objects.
     */
    async getCourses(termId: number, params?: {
        refreshData?: number;
        subjectwisestudentids?: string;
        subejctwiseBatchIds?: string;
        batchsemestercapacity?: number;
    }): Promise<Course[]> {
        const queryParams = new URLSearchParams({
            termId: termId.toString(),
            refreshData: (params?.refreshData ?? 0).toString(),
            ...(params?.subjectwisestudentids && { subjectwisestudentids: params.subjectwisestudentids }),
            ...(params?.subejctwiseBatchIds && { subejctwiseBatchIds: params.subejctwiseBatchIds }),
            ...(params?.batchsemestercapacity && { batchsemestercapacity: params.batchsemestercapacity.toString() }),
        });

        const response = await this.api.get<Course[]>(`/stu_getSubjectOnChangeWithSemId1.json?${queryParams}`, {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/studentCourseFileNew.htm`,
            }
        });
        this.logDebug('getCourses', response.data);
        return response.data;
    }

    /**
     * Fetches high-level attendance summary statistics.
     * @returns A promise resolving to AttendanceDetails.
     */
    async getAttendanceDetails(): Promise<AttendanceDetails> {
        const response = await this.api.get<string>('/stu_getAttendanceDetails.json', {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_myDashBoard.htm`,
            }
        });
        const data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
        this.logDebug('getAttendanceDetails', data);
        return data;
    }

    /**
     * Fetches attendance distribution data for visualization/graphing.
     * @param termId - The term to filter by. Defaults to 'All'.
     * @returns A promise resolving to an array of AttendanceGraph data points.
     */
    async getAttendanceGraph(termId: string = 'All'): Promise<AttendanceGraph[]> {
        const response = await this.api.post<AttendanceGraph[]>(
            '/stu_getGraphForStudentAttendence.json',
            qs.stringify({ termId }),
            {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                    'Referer': `${this.api.defaults.baseURL}/stu_myDashBoard.htm`,
                },
            }
        );
        this.logDebug('getAttendanceGraph', response.data);
        return response.data;
    }

    // ============================================
    // Results & Exams
    // ============================================

    /**
     * Fetches detailed marks and results for a specific examination.
     * @param params - Parameters defining the specific exam schedule and syllabus.
     * @returns A promise resolving to an array of ResultDetail objects.
     */
    async getStudentResults(params: {
        examScheduleId: string;
        examSemesterId: string;
        universitySyllabusId: number;
    }): Promise<ResultDetail[]> {
        const queryParams = new URLSearchParams({
            examScheduleId: params.examScheduleId,
            examSemesterId: params.examSemesterId,
            universitySyllabusId: params.universitySyllabusId.toString(),
        });

        const response = await this.api.get<ResultDetail[]>(`/stu_getStudentSideResult.json?${queryParams}`, {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_studentSideResult.htm`,
            }
        });
        this.logDebug('getStudentResults', response.data);
        return response.data;
    }

    /**
     * Fetches overall examination performance and marks statistics.
     * @returns A promise resolving to ExamDetails.
     */
    async getExamDetails(): Promise<ExamDetails> {
        const response = await this.api.get<string>('/stu_getExamDetails.json', {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_myDashBoard.htm`,
            }
        });
        const data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
        this.logDebug('getExamDetails', data);
        return data;
    }

    // ============================================
    // Finance & Fees
    // ============================================

    /**
     * Fetches the current fee invoice and structure summary.
     * @returns A promise resolving to FeesDetails.
     */
    async getFeesDetails(): Promise<FeesDetails> {
        const response = await this.api.get<string>('/stu_getFeesDetails.json', {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_myDashBoard.htm`,
            }
        });
        const data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
        this.logDebug('getFeesDetails', data);
        return data;
    }

    /**
     * Fetches the detailed fee break-up for the current student.
     * @returns A promise resolving to an array of fee items.
     */
    async getFeeStructureByStudentId(): Promise<any[]> {
        const response = await this.api.get('/stu_getfeestructureDetailsbyStudentId.json', {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_getfeestructureDetailsbyStudentId.htm`,
            }
        });
        this.logDebug('getFeeStructureByStudentId', response.data);
        return response.data;
    }

    /**
     * Alternative method to fetch fee structure from the student-side view.
     * @returns A promise resolving to an array of fee items.
     */
    async getFeeStructureByStudentIdOfStudentSide(): Promise<any[]> {
        const response = await this.api.get('/stu_getfeestructureDetailsbyStudentIdofstudentSide.json', {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_getfeestructureDetailsbyStudentIdofstudentSide.htm`,
            }
        });
        this.logDebug('getFeeStructureByStudentIdOfStudentSide', response.data);
        return response.data;
    }

    /**
     * Fetches the total receivables, including academic, hostel, and miscellaneous fees.
     * @returns A promise resolving to StudentReceivable details.
     */
    async getStudentReceivable(): Promise<StudentReceivable> {
        const response = await this.api.get<StudentReceivable>('/stu_getStudentReceivableDetailsNew.json', {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_myDashBoard.htm`,
            }
        });
        this.logDebug('getStudentReceivable', response.data);
        return response.data;
    }

    // ============================================
    // Timetable
    // ============================================

    /**
     * Fetches the student's schedule for a specific date.
     * @param date - The date to fetch for (standard format).
     * @returns A promise resolving to an array of TodaySchedule objects.
     */
    async getTodaySchedule(date: string): Promise<TodaySchedule[]> {
        const response = await this.api.get<TodaySchedule[]>(`/stu_getTodaysScheduleForStudentLoggedIn.json?date=${encodeURIComponent(date)}`, {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_myDashBoard.htm`,
            }
        });
        this.logDebug('getTodaySchedule', response.data);
        return response.data;
    }

    /**
     * Fetches the timetable entries between two dates.
     * @param params - Date range and optional term filter.
     * @returns A promise resolving to an array of DetailedTimetableEntry objects.
     */
    async getTimetableBetweenDates(params: {
        startDate: string;
        endDate: string;
        termId?: number;
    }): Promise<DetailedTimetableEntry[]> {
        const queryParams = new URLSearchParams({
            startDate: params.startDate,
            endDate: params.endDate,
            termId: (params.termId ?? 0).toString(),
        });

        const response = await this.api.get<DetailedTimetableEntry[]>(`/stu_getBetweenDatesTimetableForStudentSP.json?${queryParams}`, {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_getBetweenDatesTimetableForStudentSP.htm`,
            }
        });
        this.logDebug('getTimetableBetweenDates', response.data);
        return response.data;
    }

    // ============================================
    // Search
    // ============================================

    /**
     * Performs a global search across student and faculty records.
     * @param query - The search string (e.g., name or ID).
     * @returns A promise resolving to an array of SearchResult objects.
     */
    async search(query: string): Promise<SearchResult[]> {
        const response = await this.api.get<SearchResult[]>(`/populateAllforStudentPost.json?q=${encodeURIComponent(query)}`, {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/home.htm`,
            }
        });
        this.logDebug('search', response.data);
        return response.data;
    }

    // ============================================
    // Utility Methods
    // ============================================

    /**
     * Retrieves the internal student ID from the current active session.
     * @returns A promise resolving to the student ID.
     */
    async getStudentIdFromSession(): Promise<number> {
        const response = await this.api.get<string>('/stu_getStudentIdFromSession.json', {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_myDashBoard.htm`,
            }
        });
        this.logDebug('getStudentIdFromSession', response.data);
        return parseInt(response.data, 10);
    }

    /**
     * Fetches details of any course transfer requests made by the student.
     * @returns A promise resolving to an object with transfer details.
     */
    async getTransferDetails(): Promise<{ hasTransferRequest: boolean; studentTransferDetails: TransferDetail[] }> {
        const response = await this.api.get<string>('/stu_getTransferDetails.json', {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_myDashBoard.htm`,
            }
        });
        const data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
        this.logDebug('getTransferDetails', data);
        return data;
    }

    /**
     * Fetches the historical transfer record of the student.
     * @returns A promise resolving to an array of TransferDetailsOfStudent objects.
     */
    async getTransferDetailsOfStudent(): Promise<TransferDetailsOfStudent[]> {
        const response = await this.api.get<TransferDetailsOfStudent[]>('/stu_getTransferDetailsOfStudent.json', {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_myDashBoard.htm`,
            }
        });
        this.logDebug('getTransferDetailsOfStudent', response.data);
        return response.data;
    }

    /**
     * Constructs a URL for fetching profile pictures of the logged in student
     * @returns the URL for fetching profile picture
     * **/
    public getProfilePictureUrl(): string {
        return `${this.api.defaults.baseURL}/getStudentProfileImage.json`;
    }

    /**
     * Fetches the profile picture of the logged in student
     * @returns the profile picture of the logged in student
     * **/
    public async getProfilePicture(): Promise<string> {
        const response = await this.api.get<string>('/restApi/getStudentProfileImageById.png', {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/stu_myDashBoard.htm`,
            }
        });
        this.logDebug('getProfilePicture', response.data);
        return response.data;
    }
}

// Export types for convenience
export * from './types';
