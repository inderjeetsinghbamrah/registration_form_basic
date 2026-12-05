"use client";

import type { RegistrationFormData } from "@/types/registration";

interface PrintableFormProps {
  data: RegistrationFormData;
  referenceNo?: string | null;
  submittedAt?: string | null;
}

export function PrintableForm({
  data,
  referenceNo,
  submittedAt,
}: PrintableFormProps) {
  const boardVal =
    data.board === "Other"
      ? `Other (${data.otherBoardName.trim() || "—"})`
      : data.board || "—";

  const tuitionVal =
    data.tuitionFees === "nil"
      ? "nil"
      : data.tuitionFees
        ? `₹${Number(data.tuitionFees).toLocaleString("en-IN")}`
        : "—";

  const incomeVal = data.annualIncome
    ? `₹${Number(data.annualIncome).toLocaleString("en-IN")}`
    : "—";

  const formattedDate = submittedAt
    ? new Date(submittedAt).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : data.admissionDate || "—";

  return (
    <div className="print-sheet" aria-hidden="true">
      {/* Top Official Header + Photo Box */}
      <div className="print-top">
        <div className="print-brand-wrap">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/college-logo.png"
            alt="Government Polytechnic College, Bathinda Logo"
            className="print-logo"
          />
          <div className="print-top-text">
            <div className="print-college-name">
              GOVERNMENT POLYTECHNIC COLLEGE, BATHINDA
            </div>
            <div className="print-form-title">
              STUDENT REGISTRATION FORM ({data.academicYear || "—"})
            </div>
            <div className="print-course-line">
              Course: <strong>{data.courseName || "Architectural Assistantship"}</strong>
            </div>
            <div className="print-meta-row">
              <span>
                Ref. No: <strong>{referenceNo || "DRAFT (Not Yet Submitted)"}</strong>
              </span>
              <span>
                Date: <strong>{formattedDate}</strong>
              </span>
            </div>
          </div>
        </div>

        <div className="print-photo-box">
          {data.photoDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={data.photoDataUrl} alt="Student" />
          ) : (
            <span>
              Affix Passport
              <br />
              Size Photo
            </span>
          )}
        </div>
      </div>

      {/* Section 1: Admission Details */}
      <div className="print-section-title">1. Admission Details</div>
      <table className="print-table">
        <tbody>
          <tr>
            <td>
              <strong>1. Academic Year:</strong> {data.academicYear || "—"}
            </td>
            <td>
              <strong>Batch:</strong> {data.batch || "—"}
            </td>
          </tr>
          <tr>
            <td>
              <strong>2. Course Name:</strong> {data.courseName || "—"}
            </td>
            <td>
              <strong>3. Admission Type:</strong> {data.admissionType || "—"}
            </td>
          </tr>
          <tr>
            <td>
              <strong>Current Year:</strong> {data.currentYear || "—"}
            </td>
            <td>
              <strong>Semester:</strong>{" "}
              {data.courseName === "D-Pharmacy"
                ? "Not Applicable (Annual)"
                : data.semester
                  ? `Semester ${data.semester}`
                  : "—"}
            </td>
          </tr>
          <tr>
            <td>
              <strong>4. Class Roll No.:</strong> {data.classRollNumber || "—"}
            </td>
            <td>
              <strong>5. Board Roll No.:</strong> {data.boardRollNumber || "—"}
            </td>
          </tr>
          <tr>
            <td>
              <strong>6. Admission Date:</strong> {data.admissionDate || "—"}
            </td>
            <td>
              <strong>7. Counselling Round:</strong> {data.counsellingRound || "—"}
            </td>
          </tr>
          <tr>
            <td colSpan={2}>
              <strong>8. Fee Category:</strong> {data.feeCategory || "—"}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Section 2: Personal & Family Details */}
      <div className="print-section-title">2. Personal &amp; Family Details</div>
      <table className="print-table">
        <tbody>
          <tr>
            <td>
              <strong>9. Name of Student:</strong> {data.studentName || "—"}
            </td>
            <td>
              <strong>10. Date of Birth:</strong> {data.dob || "—"}
            </td>
          </tr>
          <tr>
            <td>
              <strong>11. Father&apos;s Name:</strong> {data.fatherName || "—"}
            </td>
            <td>
              <strong>12. Mother&apos;s Name:</strong> {data.motherName || "—"}
            </td>
          </tr>
          <tr>
            <td>
              <strong>13. Gender:</strong> {data.gender || "—"}
            </td>
            <td>
              <strong>14. Category:</strong> {data.category || "—"}
            </td>
          </tr>
          <tr>
            <td>
              <strong>15. Student Mobile:</strong>{" "}
              {data.studentMobile ? `+91 ${data.studentMobile}` : "—"}
            </td>
            <td>
              <strong>16. E-Mail ID:</strong> {data.email || "—"}
            </td>
          </tr>
          <tr>
            <td>
              <strong>17. Annual Income:</strong> {incomeVal}
            </td>
            <td>
              <strong>18. Parent Occupation:</strong> {data.occupation || "—"}
            </td>
          </tr>
          <tr>
            <td>
              <strong>19a. Father&apos;s Mobile:</strong>{" "}
              {data.fatherMobile ? `+91 ${data.fatherMobile}` : "—"}
            </td>
            <td>
              <strong>19b. Mother&apos;s Mobile:</strong>{" "}
              {data.motherMobile ? `+91 ${data.motherMobile}` : "—"}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Section 3: Address Details */}
      <div className="print-section-title">3. Address Details</div>
      <table className="print-table">
        <tbody>
          <tr>
            <td>
              <strong>20. Region:</strong> {data.region || "—"}
            </td>
            <td>
              <strong>21. Address Line 1:</strong> {data.addressLine1 || "—"}
            </td>
          </tr>
          <tr>
            <td>
              <strong>22. Village / Town:</strong> {data.villageTown || "—"}
            </td>
            <td>
              <strong>23. Tehsil:</strong> {data.tehsil || "—"}
            </td>
          </tr>
          <tr>
            <td colSpan={2}>
              <strong>24. District:</strong> {data.district || "—"} &nbsp;|&nbsp;{" "}
              <strong>25. State:</strong> {data.state || "—"} &nbsp;|&nbsp;{" "}
              <strong>26. PIN Code:</strong> {data.pinCode || "—"}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Section 4: Qualifications */}
      <div className="print-section-title">4. Academic Qualifications (10th &amp; Additional)</div>
      <table className="print-table">
        <tbody>
          <tr>
            <td>
              <strong>27. 10th School Type:</strong> {data.schoolType || "—"}
            </td>
            <td>
              <strong>28. 10th Board:</strong> {boardVal}
            </td>
          </tr>
          <tr>
            <td colSpan={2}>
              <strong>29. 10th School Name:</strong> {data.schoolName || "—"}
            </td>
          </tr>
          <tr>
            <td colSpan={2}>
              <strong>30. School Address:</strong> {data.schoolAddress || "—"} (
              <strong>31. Dist:</strong> {data.schoolDistrict || "—"},{" "}
              <strong>32. State:</strong> {data.schoolState || "—"},{" "}
              <strong>33. PIN:</strong> {data.schoolPinCode || "—"})
            </td>
          </tr>
          <tr>
            <td>
              <strong>34–36. 10th Marks:</strong> {data.obtainedMarks || "—"} /{" "}
              {data.totalMarks || "—"} ({data.percentage ? `${data.percentage}%` : "—"})
            </td>
            <td>
              <strong>37. Year of Passing:</strong> {data.passingYear || "—"}
            </td>
          </tr>
        </tbody>
      </table>

      {data.extraQualifications && data.extraQualifications.length > 0 && (
        <table className="print-table print-extra-table">
          <thead>
            <tr>
              <th>38. Extra Qualification</th>
              <th>Stream / Trade</th>
              <th>Board / Univ.</th>
              <th>Institute</th>
              <th>Year</th>
              <th>Marks / %</th>
            </tr>
          </thead>
          <tbody>
            {data.extraQualifications.map((q) => (
              <tr key={q.id}>
                <td>
                  {q.qualificationType === "Other"
                    ? q.customName || "Other"
                    : q.qualificationType}
                </td>
                <td>{q.streamOrTrade || "—"}</td>
                <td>{q.boardOrUniversity || "—"}</td>
                <td>{q.instituteName || "—"}</td>
                <td>{q.passingYear || "—"}</td>
                <td>
                  {q.obtainedMarks || "—"}/{q.totalMarks || "—"} (
                  {q.percentage ? `${q.percentage}%` : "—"})
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* Section 5: Fee & Other IDs */}
      <div className="print-section-title">5. Fee &amp; Identity Details</div>
      <table className="print-table">
        <tbody>
          <tr>
            <td>
              <strong>39. Tuition Fees:</strong> {tuitionVal}
            </td>
            <td>
              <strong>40. Aadhaar No.:</strong> {data.aadhaar || "—"}
            </td>
          </tr>
          <tr>
            <td>
              <strong>41. APAAR ID:</strong> {data.apaarId || "—"}
            </td>
            <td>
              <strong>42. Voter Card No.:</strong>{" "}
              {data.voterCard ? data.voterCard.toUpperCase() : "—"}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Declaration & Signature Block */}
      <div className="print-declaration">
        <div className="print-declaration-title">DECLARATION BY THE STUDENT</div>
        <p>
          I hereby solemnly declare that all the particulars, academic marks, category/fee
          details, and identity numbers provided by me in this registration form are true,
          complete, and correct to the best of my knowledge and belief. I understand that
          if any information is found to be false or concealed at any stage, my admission is
          liable to be cancelled, and I agree to abide by all rules and regulations of
          Government Polytechnic College, Bathinda.
        </p>

        <div className="print-sign-row">
          <div className="print-sign-left">
            <div>Date: ________________________</div>
            <div style={{ marginTop: "10px" }}>Place: _______________________</div>
          </div>
          <div className="print-sign-box">
            <div className="print-sign-line" />
            <div className="print-sign-label">Signature of Parent / Guardian</div>
          </div>
          <div className="print-sign-box">
            <div className="print-sign-line" />
            <div className="print-sign-label">Signature of Student</div>
          </div>
        </div>
      </div>
    </div>
  );
}
