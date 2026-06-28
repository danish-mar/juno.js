/**
 * Exercises EmployeeClient.getStudentPersonalInformation.
 *
 *   npx ts-node tests/employee_student_test.ts [studentId|searchQuery]
 *
 * Pass a numeric student id directly, or a search query to look one up
 * (defaults to the query "a" and picks the first Student hit).
 */
import { EmployeeClient } from '../src';
import { getCredentials, DEBUG, sessionPathFor, check, show, runTest } from './_helpers';

runTest('Employee → student personal information', async () => {
    const { username, password } = getCredentials('employee');
    const arg = process.argv[2] || 'a';

    const client = new EmployeeClient({ debug: DEBUG, sessionPath: sessionPathFor('employee') });
    if (!(await client.isLoggedIn())) {
        await client.login(username, password);
    }

    // Resolve a student id: either the numeric arg, or the first Student search hit.
    let studentId: number;
    if (/^\d+$/.test(arg)) {
        studentId = Number(arg);
    } else {
        const hit = (await client.search(arg)).find(r => r.resultType === 'Student');
        check('found a student via search to look up', !!hit, `query="${arg}"`);
        if (!hit || hit.resultType !== 'Student') return;
        studentId = Number(hit.studentId);
        console.log(`  using ${hit.name} (studentId=${studentId})`);
    }

    const info = await client.getStudentPersonalInformation(studentId);
    show('getStudentPersonalInformation', info);

    check('has PersonalInfo object', !!info.PersonalInfo);
    check('PersonalInfo.studentId matches request', info.PersonalInfo?.studentId === studentId,
        { got: info.PersonalInfo?.studentId, expected: studentId });
    check('has a fullName', !!info.PersonalInfo?.fullName);

    // Exercise the rest of the student-dashboard surface.
    const academic = await client.getStudentAcademicInfo(studentId);
    check('academic info is an array', Array.isArray(academic));
    check('academic studentId matches', academic[0]?.studentId === studentId, academic[0]?.studentId);

    const admission = await client.getStudentAdmissionDetails(studentId);
    check('admission has AdmissionInfo', !!admission.AdmissionInfo);

    const fees = await client.getStudentFeesDetails(studentId);
    check('fees has ApplicableFeeStructureAndInvoice', 'ApplicableFeeStructureAndInvoice' in fees);

    const feeStructure = await client.getStudentFeeStructure(studentId);
    check('fee structure is a 4-tuple', Array.isArray(feeStructure) && feeStructure.length === 4, feeStructure.length);

    const attendance = await client.getStudentAttendanceDetails(studentId);
    check('attendance has flag', typeof attendance.hasAttendanceDetails === 'boolean');

    const exam = await client.getStudentExamDetails(studentId);
    check('exam has flag', typeof exam.hasExamMarksDetails === 'boolean');

    const transfers = await client.getStudentTransferDetails(studentId);
    check('transfer requests has array', Array.isArray(transfers.studentTransferDetails));

    const transferHistory = await client.getStudentTransferHistory(studentId);
    check('transfer history is an array', Array.isArray(transferHistory));

    const receivable = await client.getStudentReceivable(studentId);
    check('receivable has totalAmount', typeof receivable.totalAmount === 'number');

    const attGraph = await client.getStudentAttendanceGraph(studentId);
    check('attendance graph is an array', Array.isArray(attGraph));

    const marksGraph = await client.getStudentMarksGraph(studentId);
    check('marks graph is an array', Array.isArray(marksGraph));

    // The remaining lookups — just confirm they resolve without throwing.
    await client.getStudentEventDetails(studentId);
    await client.getStudentGrievances(studentId);
    await client.getStudentLibraryDetails(studentId);
    await client.getStudentPlacementDetails(studentId);
    await client.getStudentHostelDetails(studentId);
    await client.getStudentCourseFileDetails(studentId);
    await client.getStudentLeaveHistory(studentId);
    await client.getStudentClinicalAttendanceAnalysis(studentId);
    check('all secondary lookups resolved', true);
});
