import { JunoBaseClient } from './base';
import {
    JunoClient,
    UniversitySearchResult,
    StudentPersonalInfoResponse,
    AcademicInfo,
    StudentAdmissionResponse,
    StudentFeesResponse,
    StudentFeeStructure,
    StudentAttendanceResponse,
    StudentExamResponse,
    StudentTransferRequests,
    TransferDetailsOfStudent,
    StudentEventDetails,
    StudentGrievanceDetails,
    StudentLibraryDetails,
    StudentPlacementDetails,
    StudentHostelDetails,
    StudentCourseFileDetails,
    StudentReceivable,
    StudentGraphPoint,
    StudentClinicalAttendanceAnalysis,
} from '../types';

/**
 * Decodes a URL-encoded string, returning the original value unchanged if it
 * contains a malformed escape sequence (which would otherwise throw).
 */
function safeDecode(value: string): string {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

/**
 * Client for the employee/faculty side of the Juno ERP system.
 *
 * Authentication and session management are fully inherited from
 * {@link JunoBaseClient} — the Spring Security backend resolves the role from
 * the credentials, so `login()` / `isLoggedIn()` work exactly as they do for
 * students.
 *
 * Data methods are intentionally not implemented yet: the real employee
 * endpoint paths, params, and response shapes still need to be supplied. Add
 * typed methods here following the same convention used in StudentClient —
 * hit an `emp_*.json` endpoint with a matching `.htm` Referer header, guard
 * stringified-JSON responses, and call `this.logDebug(name, data)`.
 */
export class EmployeeClient extends JunoBaseClient implements JunoClient {
    // Confirmed: employees land on the same role-agnostic landing page as the
    // post-login redirect, so priming here is effectively a no-op but harmless.
    protected readonly dashboardPath = '/home.htm';

    // TODO: replace with the employee session-probe endpoint (must return a
    // positive numeric employee id when authenticated). Until then,
    // isLoggedIn() will not reliably detect an employee session.
    protected readonly sessionProbePath = '/emp_getEmployeeIdFromSession.json';

    // ============================================
    // Search
    // ============================================

    /**
     * Performs the university-wide global search available to employees,
     * matching across both staff and student records.
     *
     * Each hit is a discriminated union — narrow on `resultType` (`'Employee'`
     * or `'Student'`) to access role-specific fields. The `name` field is
     * returned URL-decoded for convenience.
     *
     * @param query - The search string (name, id, etc.).
     * @param options - Optional toggles.
     * @param options.showAll - Include all record types, not just employees. Defaults to true.
     * @param options.type - The searcher context sent to the backend. Defaults to 'employee'.
     * @returns A promise resolving to an array of search results.
     */
    async search(query: string, options?: {
        showAll?: boolean;
        type?: string;
    }): Promise<UniversitySearchResult[]> {
        const queryParams = new URLSearchParams({
            type: options?.type ?? 'employee',
            showAll: (options?.showAll ?? true).toString(),
            q: query,
        });

        const response = await this.api.get<UniversitySearchResult[]>(`/populateSearchList.json?${queryParams}`, {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/search.htm?q=${encodeURIComponent(query)}`,
            }
        });
        this.logDebug('search', response.data);
        return response.data.map((hit) => ({ ...hit, name: safeDecode(hit.name) }));
    }

    // ============================================
    // Student management
    // ============================================

    /**
     * Shared fetch for the employee-side student-dashboard endpoints. They all
     * take a `studentId` query param, carry a `studentDashBoard.htm` Referer,
     * and return JSON (often as `text/plain`, hence the parse guard).
     *
     * @param endpoint - The endpoint path without leading slash or query.
     * @param studentId - The internal student id.
     * @param method - Label used for debug logging.
     */
    private async fetchStudentResource<T>(endpoint: string, studentId: number, method: string): Promise<T> {
        const response = await this.api.get<string>(`/${endpoint}?studentId=${studentId}`, {
            headers: {
                'Referer': `${this.api.defaults.baseURL}/studentDashBoard.htm?studId=${studentId}`,
            }
        });
        const data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
        this.logDebug(method, data);
        return data as T;
    }

    /**
     * Like {@link fetchStudentResource} but for the student-dashboard endpoints
     * that are POSTed with a form body (e.g. the attendance/marks graphs, which
     * take a `termId`).
     *
     * @param endpoint - The endpoint path without leading slash or query.
     * @param studentId - The internal student id (sent as a query param).
     * @param body - Form fields to send in the request body.
     * @param method - Label used for debug logging.
     */
    private async postStudentResource<T>(endpoint: string, studentId: number, body: Record<string, string>, method: string): Promise<T> {
        const response = await this.api.post<string>(
            `/${endpoint}?studentId=${studentId}`,
            new URLSearchParams(body).toString(),
            {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                    'Referer': `${this.api.defaults.baseURL}/studentDashBoard.htm?studId=${studentId}`,
                }
            }
        );
        const data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
        this.logDebug(method, data);
        return data as T;
    }

    /**
     * Fetches a student's personal information by id, from the employee/
     * management view. This is the richer superset of the student's own
     * personal info (includes guardian details and extra identifiers).
     *
     * @param studentId - The internal student id (e.g. from a search hit's `studentId`).
     */
    getStudentPersonalInformation(studentId: number): Promise<StudentPersonalInfoResponse> {
        return this.fetchStudentResource('getPersonalInformation.json', studentId, 'getStudentPersonalInformation');
    }

    /**
     * Fetches a student's academic enrollment information (course, division,
     * roll number, semester). Returns the unwrapped `AcademicInfo` entries.
     *
     * @param studentId - The internal student id.
     */
    async getStudentAcademicInfo(studentId: number): Promise<AcademicInfo[]> {
        const data = await this.fetchStudentResource<{ AcademicInfo: AcademicInfo }[]>(
            'getAcademicInformationForBothCources.json', studentId, 'getStudentAcademicInfo');
        return data.map((item) => item.AcademicInfo);
    }

    /**
     * Fetches a student's admission details and document-submission status.
     *
     * @param studentId - The internal student id.
     */
    getStudentAdmissionDetails(studentId: number): Promise<StudentAdmissionResponse> {
        return this.fetchStudentResource('getAdmissionDetails.json', studentId, 'getStudentAdmissionDetails');
    }

    /**
     * Fetches a student's current fee invoice and structure summary.
     *
     * @param studentId - The internal student id.
     */
    getStudentFeesDetails(studentId: number): Promise<StudentFeesResponse> {
        return this.fetchStudentResource('getFeesDetails.json', studentId, 'getStudentFeesDetails');
    }

    /**
     * Fetches a student's detailed fee-structure breakdown — a 4-tuple of
     * `[admission/course rows, fee-item rows, …, …]`.
     *
     * @param studentId - The internal student id.
     */
    getStudentFeeStructure(studentId: number): Promise<StudentFeeStructure> {
        return this.fetchStudentResource('getfeestructureDetailsbyStudentId.json', studentId, 'getStudentFeeStructure');
    }

    /**
     * Fetches a student's attendance summary statistics.
     *
     * @param studentId - The internal student id.
     */
    getStudentAttendanceDetails(studentId: number): Promise<StudentAttendanceResponse> {
        return this.fetchStudentResource('getAttendanceDetails.json', studentId, 'getStudentAttendanceDetails');
    }

    /**
     * Fetches a student's examination performance summary.
     *
     * @param studentId - The internal student id.
     */
    getStudentExamDetails(studentId: number): Promise<StudentExamResponse> {
        return this.fetchStudentResource('getExamDetails.json', studentId, 'getStudentExamDetails');
    }

    /**
     * Fetches a student's pending/approved transfer requests.
     *
     * @param studentId - The internal student id.
     */
    getStudentTransferDetails(studentId: number): Promise<StudentTransferRequests> {
        return this.fetchStudentResource('getTransferDetails.json', studentId, 'getStudentTransferDetails');
    }

    /**
     * Fetches a student's historical transfer record.
     *
     * @param studentId - The internal student id.
     */
    getStudentTransferHistory(studentId: number): Promise<TransferDetailsOfStudent[]> {
        return this.fetchStudentResource('getTransferDetailsOfStudent.json', studentId, 'getStudentTransferHistory');
    }

    /**
     * Fetches a student's event-participation records.
     *
     * @param studentId - The internal student id.
     */
    getStudentEventDetails(studentId: number): Promise<StudentEventDetails> {
        return this.fetchStudentResource('getEventDetails.json', studentId, 'getStudentEventDetails');
    }

    /**
     * Fetches a student's grievance records.
     *
     * @param studentId - The internal student id.
     */
    getStudentGrievances(studentId: number): Promise<StudentGrievanceDetails> {
        return this.fetchStudentResource('getGrievancesDetails.json', studentId, 'getStudentGrievances');
    }

    /**
     * Fetches a student's library-membership details.
     *
     * @param studentId - The internal student id.
     */
    getStudentLibraryDetails(studentId: number): Promise<StudentLibraryDetails> {
        return this.fetchStudentResource('getLibraryDetails.json', studentId, 'getStudentLibraryDetails');
    }

    /**
     * Fetches a student's placement details.
     *
     * @param studentId - The internal student id.
     */
    getStudentPlacementDetails(studentId: number): Promise<StudentPlacementDetails> {
        return this.fetchStudentResource('getPlacementDetails.json', studentId, 'getStudentPlacementDetails');
    }

    /**
     * Fetches a student's hostel accommodation, fees, and night-out records.
     *
     * @param studentId - The internal student id.
     */
    getStudentHostelDetails(studentId: number): Promise<StudentHostelDetails> {
        return this.fetchStudentResource('hostelDetailToStudentDashboard.json', studentId, 'getStudentHostelDetails');
    }

    /**
     * Fetches a student's course-file data.
     *
     * @param studentId - The internal student id.
     */
    getStudentCourseFileDetails(studentId: number): Promise<StudentCourseFileDetails> {
        return this.fetchStudentResource('getCourseFileDetails.json', studentId, 'getStudentCourseFileDetails');
    }

    /**
     * Fetches a student's leave history.
     *
     * @param studentId - The internal student id.
     */
    getStudentLeaveHistory(studentId: number): Promise<any[]> {
        return this.fetchStudentResource('viewLeaveHistoryofPerticularStudent.json', studentId, 'getStudentLeaveHistory');
    }

    /**
     * Fetches a student's total financial receivables (academic, hostel, misc).
     *
     * @param studentId - The internal student id.
     */
    getStudentReceivable(studentId: number): Promise<StudentReceivable> {
        return this.fetchStudentResource('getStudentReceivableDetailsNew.json', studentId, 'getStudentReceivable');
    }

    /**
     * Fetches a student's per-semester attendance graph data points.
     *
     * @param studentId - The internal student id.
     * @param termId - The term to filter by. Defaults to 'All'.
     */
    getStudentAttendanceGraph(studentId: number, termId: string = 'All'): Promise<StudentGraphPoint[]> {
        return this.postStudentResource('getGraphForStudentAttendence.json', studentId, { termId }, 'getStudentAttendanceGraph');
    }

    /**
     * Fetches a student's per-subject marks graph data points.
     *
     * @param studentId - The internal student id.
     * @param termId - The term to filter by. Defaults to 'All'.
     */
    getStudentMarksGraph(studentId: number, termId: string = 'All'): Promise<StudentGraphPoint[]> {
        return this.postStudentResource('getGraphForStudentMarks.json', studentId, { termId }, 'getStudentMarksGraph');
    }

    /**
     * Fetches a student's clinical/overall attendance analysis (populated only
     * for clinical programmes).
     *
     * @param studentId - The internal student id.
     * @param termId - The term to filter by. Defaults to 'All'.
     */
    getStudentClinicalAttendanceAnalysis(studentId: number, termId: string = 'All'): Promise<StudentClinicalAttendanceAnalysis[]> {
        return this.postStudentResource('getOverAllAttendanceAnalysisForClinicalBystudentId.json', studentId, { termId }, 'getStudentClinicalAttendanceAnalysis');
    }
}
