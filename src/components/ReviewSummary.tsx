"use client";

import type { RegistrationFormData } from "@/types/registration";

interface ReviewSummaryProps {
  data: RegistrationFormData;
  onEditTab?: (tabIndex: number) => void;
}

interface SummaryItem {
  label: string;
  value: string;
  required?: boolean;
}

interface SummarySection {
  title: string;
  tab: number;
  hasPhoto?: boolean;
  items: SummaryItem[];
}

export function getMissingRequiredCount(data: RegistrationFormData): number {
  const sections = buildSections(data);
  let missing = 0;
  for (const sec of sections) {
    for (const item of sec.items) {
      if (item.required && !item.value.trim()) missing += 1;
    }
  }
  return missing;
}

function buildSections(data: RegistrationFormData): SummarySection[] {
  const boardVal =
    data.board === "Other"
      ? `Other (${data.otherBoardName.trim() || "Not specified"})`
      : data.board;

  const isLateralMissingExtra =
    data.admissionType === "Lateral Entry" &&
    (!data.extraQualifications || data.extraQualifications.length === 0);

  const extraQualSummary =
    data.extraQualifications && data.extraQualifications.length > 0
      ? data.extraQualifications
          .map((q) => {
            const name =
              q.qualificationType === "Other"
                ? q.customName.trim() || "Other"
                : q.qualificationType;
            const parts = [
              name,
              q.streamOrTrade ? `(${q.streamOrTrade})` : "",
              q.boardOrUniversity ? `· ${q.boardOrUniversity}` : "",
              q.passingYear ? `· ${q.passingYear}` : "",
              q.percentage ? `· ${q.percentage}%` : "",
            ].filter(Boolean);
            return parts.join(" ");
          })
          .join(" | ")
      : isLateralMissingExtra
        ? ""
        : data.otherQualification === "Other"
          ? `Other (${data.otherQualificationDetail.trim() || "Not specified"})`
          : data.otherQualification || "None";

  const incomeVal = data.annualIncome
    ? `₹${Number(data.annualIncome).toLocaleString("en-IN")}`
    : "";

  const tuitionVal =
    data.tuitionFees === "nil"
      ? "nil"
      : data.tuitionFees
        ? `₹${Number(data.tuitionFees).toLocaleString("en-IN")}`
        : "";

  return [
    {
      title: "Admission Details",
      tab: 0,
      hasPhoto: true,
      items: [
        {
          label: "Passport Photo",
          value: data.photoDataUrl ? "Uploaded" : "",
          required: true,
        },
        { label: "1. Academic Year", value: data.academicYear, required: true },
        { label: "Batch", value: data.batch, required: true },
        { label: "2. Course Name", value: data.courseName, required: true },
        { label: "3. Admission Type", value: data.admissionType, required: true },
        { label: "Current Year", value: data.currentYear, required: true },
        {
          label: "Semester",
          value:
            data.courseName === "D-Pharmacy"
              ? "Not Applicable (Annual System)"
              : data.semester
                ? `Semester ${data.semester}`
                : "",
          required: data.courseName !== "D-Pharmacy",
        },
        { label: "4. Class Roll Number", value: data.classRollNumber, required: true },
        { label: "5. Board Roll Number", value: data.boardRollNumber, required: true },
        { label: "6. Admission Date", value: data.admissionDate, required: true },
        { label: "7. Counselling Round", value: data.counsellingRound, required: true },
        { label: "8. Fee Category", value: data.feeCategory, required: true },
      ],
    },
    {
      title: "Personal & Family Details",
      tab: 1,
      items: [
        { label: "9. Name of Student", value: data.studentName, required: true },
        { label: "10. Date of Birth", value: data.dob, required: true },
        { label: "11. Father's Name", value: data.fatherName, required: true },
        { label: "12. Mother's Name", value: data.motherName, required: true },
        { label: "13. Gender", value: data.gender, required: true },
        { label: "14. Category", value: data.category, required: true },
        {
          label: "15. Mobile Number",
          value: data.studentMobile ? `+91 ${data.studentMobile}` : "",
          required: true,
        },
        { label: "16. E-Mail ID", value: data.email, required: true },
        { label: "17. Annual Income", value: incomeVal, required: true },
        { label: "18. Occupation", value: data.occupation, required: true },
        {
          label: "19a. Father's Mobile",
          value: data.fatherMobile ? `+91 ${data.fatherMobile}` : "",
          required: true,
        },
        {
          label: "19b. Mother's Mobile",
          value: data.motherMobile ? `+91 ${data.motherMobile}` : "Not provided",
        },
      ],
    },
    {
      title: "Address Details",
      tab: 2,
      items: [
        { label: "20. Region", value: data.region, required: true },
        { label: "21. Address Line 1", value: data.addressLine1, required: true },
        { label: "22. Village / Town", value: data.villageTown, required: true },
        { label: "23. Tehsil", value: data.tehsil, required: true },
        { label: "24. District", value: data.district, required: true },
        { label: "25. State", value: data.state, required: true },
        { label: "26. PIN Code", value: data.pinCode, required: true },
      ],
    },
    {
      title: "Qualifications & Fee Details",
      tab: 3,
      items: [
        { label: "27. 10th School Type", value: data.schoolType, required: true },
        { label: "28. Board", value: boardVal, required: true },
        { label: "29. 10th School Name", value: data.schoolName, required: true },
        { label: "30. School Address", value: data.schoolAddress, required: true },
        { label: "31. School District", value: data.schoolDistrict, required: true },
        { label: "32. School State", value: data.schoolState, required: true },
        { label: "33. School PIN Code", value: data.schoolPinCode, required: true },
        { label: "34. Obtained Marks", value: data.obtainedMarks, required: true },
        { label: "35. Total Marks", value: data.totalMarks, required: true },
        {
          label: "36. Percentage",
          value: data.percentage ? `${data.percentage}%` : "",
          required: true,
        },
        { label: "37. Year of Passing", value: data.passingYear, required: true },
        {
          label: "38. Additional Qualifications",
          value: extraQualSummary,
          required: isLateralMissingExtra,
        },
        { label: "39. Tuition Fees", value: tuitionVal, required: true },
      ],
    },
    {
      title: "Other Details & IDs",
      tab: 4,
      items: [
        { label: "40. Aadhaar Number", value: data.aadhaar, required: true },
        { label: "41. APAAR ID", value: data.apaarId || "Not provided" },
        {
          label: "42. Voter Card Number",
          value: data.voterCard.trim().toUpperCase() || "Not provided",
        },
      ],
    },
  ];
}

export function ReviewSummary({ data, onEditTab }: ReviewSummaryProps) {
  const sections = buildSections(data);

  return (
    <div className="review-summary">
      {sections.map((sec) => (
        <div key={sec.title} className="review-card">
          <div className="review-card-head">
            <h3>{sec.title}</h3>
            {onEditTab && (
              <button
                type="button"
                className="edit-jump-btn"
                onClick={() => onEditTab(sec.tab)}
              >
                Edit
              </button>
            )}
          </div>

          {sec.hasPhoto && data.photoDataUrl && (
            <div className="review-photo-row">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={data.photoDataUrl}
                alt="Student passport photo"
                className="review-photo-thumb"
              />
              <span className="field-hint">Passport photo attached</span>
            </div>
          )}

          <div className="review-grid">
            {sec.items.map((item) => {
              const isMissing = Boolean(item.required && !item.value.trim());
              return (
                <div key={item.label} className="review-item">
                  <span className="review-label">{item.label}</span>
                  <span className={`review-value ${isMissing ? "missing" : ""}`}>
                    {isMissing ? "Missing — please fill" : item.value}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
