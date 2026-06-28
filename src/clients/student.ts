import * as qs from 'querystring';
import { JunoBaseClient } from './base';
import {
    JunoClient,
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
    StudentReceivable,
    TodaySchedule,
    DetailedTimetableEntry,
    SearchResult,
    Caste,
    Country,
    TransferDetail,
    TransferDetailsOfStudent,
} from '../types';

/**
 * Client for the student-facing side of the Juno ERP system.
 *
 * Inherits authentication and session management from {@link JunoBaseClient}
 * and adds type-safe methods for student data (profile, attendance, results,
 * fees, timetable, ...).
 */
export class StudentClient extends JunoBaseClient implements JunoClient {
    protected readonly dashboardPath = '/stu_myDashBoard.htm';
    protected readonly sessionProbePath = '/stu_getStudentIdFromSession.json';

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
