"use client";

import { useRef, useState } from "react";
import { PhotoCropModal } from "@/components/PhotoCropModal";
import { useToast } from "@/components/ToastProvider";
import {
  COURSE_OPTIONS,
  type ExtraQualificationErrors,
  formatDigits4x3,
  getAllowedTuitionFees,
  getBatchOptions,
  getSemesterOptions,
  getYearOptions,
  isLateralEntryAllowed,
  normalizeTuitionFeeForCategory,
  validateExtraQualificationItem,
  validateField,
  validateRegistration,
} from "@/lib/validation";
import type {
  ExtraQualification,
  RegistrationField,
  RegistrationFormData,
  RegistrationRecord,
} from "@/types/registration";

interface AdminEditModalProps {
  student: RegistrationRecord;
  onClose: () => void;
  onSaved: (updated: RegistrationRecord) => void;
}

export function AdminEditModal({
  student,
  onClose,
  onSaved,
}: AdminEditModalProps) {
  const [data, setData] = useState<RegistrationFormData>(() => ({
    ...student,
    tuitionFees: normalizeTuitionFeeForCategory(
      student.feeCategory,
      student.tuitionFees
    ),
  }));
  const [errors, setErrors] = useState<Partial<Record<RegistrationField, string>>>({});
  const [extraQualErrors, setExtraQualErrors] = useState<
    Record<string, ExtraQualificationErrors>
  >({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [rawPhotoForCrop, setRawPhotoForCrop] = useState<string | null>(null);
  const [pctManual, setPctManual] = useState(false);
  const { showToast } = useToast();

  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const updateField = (name: RegistrationField, value: string) => {
    setData((prev) => {
      const next: RegistrationFormData = { ...prev, [name]: value };

      if (name === "courseName") {
        if (!isLateralEntryAllowed(value) && next.admissionType === "Lateral Entry") {
          next.admissionType = "Regular";
        }
        const validBatches = getBatchOptions(value);
        if (!validBatches.includes(next.batch)) next.batch = "";
        const validYears = getYearOptions(value, next.admissionType);
        if (!validYears.includes(next.currentYear)) next.currentYear = "";
        if (value === "D-Pharmacy") {
          next.semester = "N/A";
        } else {
          if (next.semester === "N/A") next.semester = "";
          const validSems = getSemesterOptions(
            value,
            next.admissionType,
            next.currentYear
          );
          if (next.semester && !validSems.includes(next.semester)) next.semester = "";
        }
      }

      if (name === "admissionType") {
        const validYears = getYearOptions(next.courseName, value);
        if (!validYears.includes(next.currentYear)) next.currentYear = "";
        if (next.courseName !== "D-Pharmacy") {
          const validSems = getSemesterOptions(
            next.courseName,
            value,
            next.currentYear
          );
          if (next.semester && !validSems.includes(next.semester)) next.semester = "";
        }
      }

      if (name === "currentYear" && next.courseName !== "D-Pharmacy") {
        const validSems = getSemesterOptions(
          next.courseName,
          next.admissionType,
          value
        );
        if (next.semester && !validSems.includes(next.semester)) next.semester = "";
      }

      if (name === "feeCategory") {
        next.tuitionFees = normalizeTuitionFeeForCategory(value, next.tuitionFees);
      }

      if ((name === "obtainedMarks" || name === "totalMarks") && !pctManual) {
        const obt = parseFloat(next.obtainedMarks);
        const tot = parseFloat(next.totalMarks);
        if (!isNaN(obt) && !isNaN(tot) && tot > 0 && obt <= tot) {
          next.percentage = ((obt / tot) * 100).toFixed(2);
        }
      }

      const err = validateField(name, next);
      setErrors((prevErr) => {
        const updated = { ...prevErr, [name]: err };
        if (name === "courseName" || name === "admissionType" || name === "currentYear") {
          updated.admissionType = next.admissionType
            ? validateField("admissionType", next)
            : "";
          updated.batch = next.batch ? validateField("batch", next) : "";
          updated.currentYear = next.currentYear
            ? validateField("currentYear", next)
            : "";
          updated.semester = next.semester ? validateField("semester", next) : "";
          if (next.classRollNumber) {
            updated.classRollNumber = validateField("classRollNumber", next);
          }
        }
        if (name === "feeCategory") {
          updated.tuitionFees = next.tuitionFees
            ? validateField("tuitionFees", next)
            : "";
        }
        if (name === "obtainedMarks" || name === "totalMarks") {
          updated.obtainedMarks = validateField("obtainedMarks", next);
          updated.totalMarks = validateField("totalMarks", next);
          if (next.percentage) updated.percentage = validateField("percentage", next);
        }
        if (name === "dob" || name === "admissionDate") {
          if (next.dob) updated.dob = validateField("dob", next);
        }
        return updated;
      });
      return next;
    });
  };

  const addExtraQualification = () => {
    const newItem: ExtraQualification = {
      id: `qual-${Date.now()}`,
      qualificationType: "12th",
      customName: "",
      boardOrUniversity: "",
      instituteName: "",
      streamOrTrade: "",
      passingYear: "",
      obtainedMarks: "",
      totalMarks: "",
      percentage: "",
    };
    setData((prev) => ({
      ...prev,
      otherQualification: "12th",
      extraQualifications: [...prev.extraQualifications, newItem],
    }));
    setErrors((prevErr) => ({ ...prevErr, otherQualification: "" }));
  };

  const updateExtraQualification = (
    id: string,
    field: keyof ExtraQualification,
    value: string
  ) => {
    setData((prev) => {
      const nextList = prev.extraQualifications.map((q) => {
        if (q.id !== id) return q;
        const updated = { ...q, [field]: value };
        if (field === "obtainedMarks" || field === "totalMarks") {
          const obt = parseFloat(updated.obtainedMarks);
          const tot = parseFloat(updated.totalMarks);
          if (!isNaN(obt) && !isNaN(tot) && tot > 0 && obt <= tot) {
            updated.percentage = ((obt / tot) * 100).toFixed(2);
          }
        }
        return updated;
      });
      setExtraQualErrors((prevErr) => {
        const item = nextList.find((q) => q.id === id);
        if (!item) return prevErr;
        const itemErrs = validateExtraQualificationItem(item);
        const copy = { ...prevErr };
        if (Object.keys(itemErrs).length > 0) copy[id] = itemErrs;
        else delete copy[id];
        return copy;
      });
      return { ...prev, extraQualifications: nextList };
    });
  };

  const removeExtraQualification = (id: string) => {
    setExtraQualErrors((prevErr) => {
      const copy = { ...prevErr };
      delete copy[id];
      return copy;
    });
    setData((prev) => ({
      ...prev,
      extraQualifications: prev.extraQualifications.filter((q) => q.id !== id),
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError("");

    const { fieldErrors, extraQualErrors: eqErrs } = validateRegistration(data);
    if (Object.keys(fieldErrors).length > 0 || Object.keys(eqErrs).length > 0) {
      setErrors(fieldErrors);
      setExtraQualErrors(eqErrs);
      const msg = "Please fix the highlighted validation errors before saving.";
      setSaveError(msg);
      showToast("error", msg, "Validation Error");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/admin/students", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referenceNo: student.referenceNo,
          updates: data,
        }),
      });
      const json = (await res.json()) as {
        student?: RegistrationRecord;
        error?: string;
        errors?: Partial<Record<RegistrationField, string>>;
        extraQualErrors?: Record<string, ExtraQualificationErrors>;
      };
      if (!res.ok || !json.student) {
        if (json.errors) setErrors(json.errors);
        if (json.extraQualErrors) setExtraQualErrors(json.extraQualErrors);
        const msg = json.error || "Failed to save student changes.";
        setSaveError(msg);
        showToast("error", msg, "Update Failed");
        return;
      }
      showToast("success", `Updated ${json.student.studentName} successfully.`, "Saved");
      onSaved(json.student);
    } catch {
      const msg = "Network error while saving.";
      setSaveError(msg);
      showToast("error", msg, "Network Error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div
        className="crop-modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="Edit complete student registration"
      >
        <div className="crop-modal admin-full-edit-modal">
          <div className="crop-modal-head">
            <div>
              <h3 style={{ margin: 0 }}>Edit Student Registration</h3>
              <span className="field-hint" style={{ margin: 0 }}>
                Ref: {student.referenceNo} · All 42 fields &amp; validations active
              </span>
            </div>
            <button type="button" className="btn-text btn-sm" onClick={onClose}>
              ✕ Close
            </button>
          </div>

          <form onSubmit={handleSave} className="admin-full-edit-body" noValidate>
            {saveError && <div className="alert-banner error-banner">{saveError}</div>}

            {/* SECTION 1: PHOTO & ADMISSION */}
            <div className="edit-section-title">1. Photo &amp; Admission Details</div>
            <div className={`photo-card ${errors.photoDataUrl ? "invalid-photo" : ""}`}>
              <div className="photo-preview">
                {data.photoDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={data.photoDataUrl} alt="Student" />
                ) : (
                  <span className="photo-placeholder">Passport<br />Photo *</span>
                )}
              </div>
              <div className="photo-actions">
                <label htmlFor="admin-edit-photo" className="btn-outline btn-sm">
                  {data.photoDataUrl ? "Change Photo" : "Upload Photo *"}
                </label>
                <input
                  ref={photoInputRef}
                  type="file"
                  id="admin-edit-photo"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const r = new FileReader();
                    r.onload = () => {
                      if (typeof r.result === "string") setRawPhotoForCrop(r.result);
                    };
                    r.readAsDataURL(f);
                  }}
                />
                {data.photoDataUrl && (
                  <button
                    type="button"
                    className="btn-outline btn-sm"
                    onClick={() => setRawPhotoForCrop(data.photoDataUrl)}
                  >
                    Crop / Edit
                  </button>
                )}
                {errors.photoDataUrl && (
                  <div className="error-msg" style={{ width: "100%" }}>
                    {errors.photoDataUrl}
                  </div>
                )}
              </div>
            </div>

            <div className="grid-3">
              <div className="field-group">
                <label>1. Academic Year *</label>
                <input
                  type="text"
                  value={data.academicYear}
                  readOnly
                  className="input-readonly"
                />
              </div>
              <div className="field-group">
                <label>Batch *</label>
                <select
                  value={data.batch}
                  className={errors.batch ? "invalid" : ""}
                  onChange={(e) => updateField("batch", e.target.value)}
                >
                  <option value="">Select Batch</option>
                  {getBatchOptions(data.courseName).map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
                {errors.batch && <div className="error-msg">{errors.batch}</div>}
              </div>
              <div className="field-group">
                <label>2. Course Name *</label>
                <select
                  value={data.courseName}
                  className={errors.courseName ? "invalid" : ""}
                  onChange={(e) => updateField("courseName", e.target.value)}
                >
                  {COURSE_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                {errors.courseName && (
                  <div className="error-msg">{errors.courseName}</div>
                )}
              </div>
            </div>

            <div className="grid-3">
              <div className="field-group">
                <label>3. Admission Type *</label>
                <div className={`pill-group ${errors.admissionType ? "invalid-group" : ""}`}>
                  {(["Regular", "Lateral Entry"] as const).map((opt) => (
                    <label key={opt} className="pill-option">
                      <input
                        type="radio"
                        name="adminAdmissionType"
                        disabled={
                          opt === "Lateral Entry" &&
                          !isLateralEntryAllowed(data.courseName)
                        }
                        checked={data.admissionType === opt}
                        onChange={() => updateField("admissionType", opt)}
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
                {errors.admissionType && (
                  <div className="error-msg">{errors.admissionType}</div>
                )}
              </div>
              <div className="field-group">
                <label>Current Year *</label>
                <select
                  value={data.currentYear}
                  className={errors.currentYear ? "invalid" : ""}
                  onChange={(e) => updateField("currentYear", e.target.value)}
                >
                  <option value="">Select Year</option>
                  {getYearOptions(data.courseName, data.admissionType).map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
                {errors.currentYear && (
                  <div className="error-msg">{errors.currentYear}</div>
                )}
              </div>
              <div className="field-group">
                <label>Semester {data.courseName !== "D-Pharmacy" && "*"}</label>
                {data.courseName === "D-Pharmacy" ? (
                  <input
                    type="text"
                    value="Not Applicable (Annual)"
                    readOnly
                    className="input-readonly"
                  />
                ) : (
                  <select
                    value={data.semester}
                    className={errors.semester ? "invalid" : ""}
                    onChange={(e) => updateField("semester", e.target.value)}
                  >
                    <option value="">Select Semester</option>
                    {getSemesterOptions(
                      data.courseName,
                      data.admissionType,
                      data.currentYear
                    ).map((s) => (
                      <option key={s} value={s}>
                        Semester {s}
                      </option>
                    ))}
                  </select>
                )}
                {errors.semester && <div className="error-msg">{errors.semester}</div>}
              </div>
            </div>

            <div className="grid-3">
              <div className="field-group">
                <label>
                  4. Class Roll No. (
                  {data.admissionType === "Lateral Entry" ? "num/LE/num" : "num/num"}) *
                </label>
                <input
                  type="text"
                  placeholder={
                    data.admissionType === "Lateral Entry"
                      ? "e.g. 734/LE/25"
                      : "e.g. 202/26"
                  }
                  value={data.classRollNumber}
                  className={errors.classRollNumber ? "invalid" : ""}
                  onChange={(e) =>
                    updateField("classRollNumber", e.target.value.toUpperCase())
                  }
                />
                {errors.classRollNumber && (
                  <div className="error-msg">{errors.classRollNumber}</div>
                )}
              </div>
              <div className="field-group">
                <label>5. Board Roll Number *</label>
                <input
                  type="text"
                  value={data.boardRollNumber}
                  className={errors.boardRollNumber ? "invalid" : ""}
                  onChange={(e) => updateField("boardRollNumber", e.target.value)}
                />
                {errors.boardRollNumber && (
                  <div className="error-msg">{errors.boardRollNumber}</div>
                )}
              </div>
              <div className="field-group">
                <label>6. Admission Date *</label>
                <input
                  type="date"
                  value={data.admissionDate}
                  className={errors.admissionDate ? "invalid" : ""}
                  onChange={(e) => updateField("admissionDate", e.target.value)}
                />
                {errors.admissionDate && (
                  <div className="error-msg">{errors.admissionDate}</div>
                )}
              </div>
            </div>

            <div className="grid-2">
              <div className="field-group">
                <label>7. Counselling Round *</label>
                <div
                  className={`pill-group pill-compact ${
                    errors.counsellingRound ? "invalid-group" : ""
                  }`}
                >
                  {(["1", "2", "3"] as const).map((opt) => (
                    <label key={opt} className="pill-option">
                      <input
                        type="radio"
                        name="adminRound"
                        checked={data.counsellingRound === opt}
                        onChange={() => updateField("counsellingRound", opt)}
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
                {errors.counsellingRound && (
                  <div className="error-msg">{errors.counsellingRound}</div>
                )}
              </div>
              <div className="field-group">
                <label>8. Fee Category *</label>
                <div
                  className={`pill-group pill-compact ${
                    errors.feeCategory ? "invalid-group" : ""
                  }`}
                >
                  {(
                    [
                      "Full Fees",
                      "CM Scholarship",
                      "PM Scholarship",
                      "Fee Waiver",
                    ] as const
                  ).map((opt) => (
                    <label key={opt} className="pill-option">
                      <input
                        type="radio"
                        name="adminFeeCat"
                        checked={data.feeCategory === opt}
                        onChange={() => updateField("feeCategory", opt)}
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
                {errors.feeCategory && (
                  <div className="error-msg">{errors.feeCategory}</div>
                )}
              </div>
            </div>

            {/* SECTION 2: PERSONAL & FAMILY */}
            <div className="edit-section-title">2. Personal &amp; Family Details</div>
            <div className="grid-2">
              <div className="field-group">
                <label>9. Name of Student *</label>
                <input
                  type="text"
                  value={data.studentName}
                  className={errors.studentName ? "invalid" : ""}
                  onChange={(e) => updateField("studentName", e.target.value)}
                />
                {errors.studentName && (
                  <div className="error-msg">{errors.studentName}</div>
                )}
              </div>
              <div className="field-group">
                <label>10. Date of Birth *</label>
                <input
                  type="date"
                  value={data.dob}
                  className={errors.dob ? "invalid" : ""}
                  onChange={(e) => updateField("dob", e.target.value)}
                />
                {errors.dob && <div className="error-msg">{errors.dob}</div>}
              </div>
              <div className="field-group">
                <label>11. Father&apos;s Name *</label>
                <input
                  type="text"
                  value={data.fatherName}
                  className={errors.fatherName ? "invalid" : ""}
                  onChange={(e) => updateField("fatherName", e.target.value)}
                />
                {errors.fatherName && (
                  <div className="error-msg">{errors.fatherName}</div>
                )}
              </div>
              <div className="field-group">
                <label>12. Mother&apos;s Name *</label>
                <input
                  type="text"
                  value={data.motherName}
                  className={errors.motherName ? "invalid" : ""}
                  onChange={(e) => updateField("motherName", e.target.value)}
                />
                {errors.motherName && (
                  <div className="error-msg">{errors.motherName}</div>
                )}
              </div>
              <div className="field-group">
                <label>13. Gender *</label>
                <div className={`pill-group ${errors.gender ? "invalid-group" : ""}`}>
                  {(["Male", "Female"] as const).map((opt) => (
                    <label key={opt} className="pill-option">
                      <input
                        type="radio"
                        name="adminGender"
                        checked={data.gender === opt}
                        onChange={() => updateField("gender", opt)}
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
                {errors.gender && <div className="error-msg">{errors.gender}</div>}
              </div>
              <div className="field-group">
                <label>14. Category *</label>
                <div
                  className={`pill-group pill-compact ${
                    errors.category ? "invalid-group" : ""
                  }`}
                >
                  {(["General", "SC", "ST", "BC"] as const).map((opt) => (
                    <label key={opt} className="pill-option">
                      <input
                        type="radio"
                        name="adminCategory"
                        checked={data.category === opt}
                        onChange={() => updateField("category", opt)}
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
                {errors.category && <div className="error-msg">{errors.category}</div>}
              </div>
              <div className="field-group">
                <label>15. Student Mobile (+91) *</label>
                <input
                  type="tel"
                  maxLength={10}
                  value={data.studentMobile}
                  className={errors.studentMobile ? "invalid" : ""}
                  onChange={(e) =>
                    updateField("studentMobile", e.target.value.replace(/\D/g, ""))
                  }
                />
                {errors.studentMobile && (
                  <div className="error-msg">{errors.studentMobile}</div>
                )}
              </div>
              <div className="field-group">
                <label>16. E-Mail ID *</label>
                <input
                  type="email"
                  value={data.email}
                  className={errors.email ? "invalid" : ""}
                  onChange={(e) => updateField("email", e.target.value)}
                />
                {errors.email && <div className="error-msg">{errors.email}</div>}
              </div>
              <div className="field-group">
                <label>17. Annual Income (₹) *</label>
                <input
                  type="number"
                  value={data.annualIncome}
                  className={errors.annualIncome ? "invalid" : ""}
                  onChange={(e) => updateField("annualIncome", e.target.value)}
                />
                {errors.annualIncome && (
                  <div className="error-msg">{errors.annualIncome}</div>
                )}
              </div>
              <div className="field-group">
                <label>18. Occupation *</label>
                <input
                  type="text"
                  value={data.occupation}
                  className={errors.occupation ? "invalid" : ""}
                  onChange={(e) => updateField("occupation", e.target.value)}
                />
                {errors.occupation && (
                  <div className="error-msg">{errors.occupation}</div>
                )}
              </div>
              <div className="field-group">
                <label>19a. Father&apos;s Mobile (+91) *</label>
                <input
                  type="tel"
                  maxLength={10}
                  value={data.fatherMobile}
                  className={errors.fatherMobile ? "invalid" : ""}
                  onChange={(e) =>
                    updateField("fatherMobile", e.target.value.replace(/\D/g, ""))
                  }
                />
                {errors.fatherMobile && (
                  <div className="error-msg">{errors.fatherMobile}</div>
                )}
              </div>
              <div className="field-group">
                <label>19b. Mother&apos;s Mobile (+91)</label>
                <input
                  type="tel"
                  maxLength={10}
                  value={data.motherMobile}
                  className={errors.motherMobile ? "invalid" : ""}
                  onChange={(e) =>
                    updateField("motherMobile", e.target.value.replace(/\D/g, ""))
                  }
                />
                {errors.motherMobile && (
                  <div className="error-msg">{errors.motherMobile}</div>
                )}
              </div>
            </div>

            {/* SECTION 3: ADDRESS */}
            <div className="edit-section-title">3. Address Details</div>
            <div className="grid-2">
              <div className="field-group">
                <label>20. Region *</label>
                <div className={`pill-group ${errors.region ? "invalid-group" : ""}`}>
                  {(["Rural", "Urban"] as const).map((opt) => (
                    <label key={opt} className="pill-option">
                      <input
                        type="radio"
                        name="adminRegion"
                        checked={data.region === opt}
                        onChange={() => updateField("region", opt)}
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
                {errors.region && <div className="error-msg">{errors.region}</div>}
              </div>
              <div className="field-group">
                <label>21. Address Line 1 *</label>
                <input
                  type="text"
                  value={data.addressLine1}
                  className={errors.addressLine1 ? "invalid" : ""}
                  onChange={(e) => updateField("addressLine1", e.target.value)}
                />
                {errors.addressLine1 && (
                  <div className="error-msg">{errors.addressLine1}</div>
                )}
              </div>
              <div className="field-group">
                <label>22. Village / Town *</label>
                <input
                  type="text"
                  value={data.villageTown}
                  className={errors.villageTown ? "invalid" : ""}
                  onChange={(e) => updateField("villageTown", e.target.value)}
                />
                {errors.villageTown && (
                  <div className="error-msg">{errors.villageTown}</div>
                )}
              </div>
              <div className="field-group">
                <label>23. Tehsil *</label>
                <input
                  type="text"
                  value={data.tehsil}
                  className={errors.tehsil ? "invalid" : ""}
                  onChange={(e) => updateField("tehsil", e.target.value)}
                />
                {errors.tehsil && <div className="error-msg">{errors.tehsil}</div>}
              </div>
            </div>
            <div className="grid-3">
              <div className="field-group">
                <label>24. District *</label>
                <input
                  type="text"
                  value={data.district}
                  className={errors.district ? "invalid" : ""}
                  onChange={(e) => updateField("district", e.target.value)}
                />
                {errors.district && <div className="error-msg">{errors.district}</div>}
              </div>
              <div className="field-group">
                <label>25. State *</label>
                <input
                  type="text"
                  value={data.state}
                  className={errors.state ? "invalid" : ""}
                  onChange={(e) => updateField("state", e.target.value)}
                />
                {errors.state && <div className="error-msg">{errors.state}</div>}
              </div>
              <div className="field-group">
                <label>26. PIN Code *</label>
                <input
                  type="text"
                  maxLength={6}
                  value={data.pinCode}
                  className={errors.pinCode ? "invalid" : ""}
                  onChange={(e) =>
                    updateField("pinCode", e.target.value.replace(/\D/g, ""))
                  }
                />
                {errors.pinCode && <div className="error-msg">{errors.pinCode}</div>}
              </div>
            </div>

            {/* SECTION 4: 10TH, EXTRA QUALIFICATIONS & TUITION FEES */}
            <div className="edit-section-title">
              4. 10th, Additional Qualifications &amp; Tuition Fees
            </div>
            <div className="grid-2">
              <div className="field-group">
                <label>27. 10th School Type *</label>
                <div className={`pill-group ${errors.schoolType ? "invalid-group" : ""}`}>
                  {(["Govt.", "Private"] as const).map((opt) => (
                    <label key={opt} className="pill-option">
                      <input
                        type="radio"
                        name="adminSchoolType"
                        checked={data.schoolType === opt}
                        onChange={() => updateField("schoolType", opt)}
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
                {errors.schoolType && (
                  <div className="error-msg">{errors.schoolType}</div>
                )}
              </div>
              <div className="field-group">
                <label>28. Board *</label>
                <div
                  className={`pill-group pill-compact ${
                    errors.board ? "invalid-group" : ""
                  }`}
                >
                  {(["PSEB", "CBSE", "ICSE", "Other"] as const).map((opt) => (
                    <label key={opt} className="pill-option">
                      <input
                        type="radio"
                        name="adminBoard"
                        checked={data.board === opt}
                        onChange={() => updateField("board", opt)}
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
                {errors.board && <div className="error-msg">{errors.board}</div>}
              </div>
            </div>

            {data.board === "Other" && (
              <div className="field-group">
                <label>Specify Board Name *</label>
                <input
                  type="text"
                  value={data.otherBoardName}
                  className={errors.otherBoardName ? "invalid" : ""}
                  onChange={(e) => updateField("otherBoardName", e.target.value)}
                />
                {errors.otherBoardName && (
                  <div className="error-msg">{errors.otherBoardName}</div>
                )}
              </div>
            )}

            <div className="grid-2">
              <div className="field-group">
                <label>29. 10th School Name *</label>
                <input
                  type="text"
                  value={data.schoolName}
                  className={errors.schoolName ? "invalid" : ""}
                  onChange={(e) => updateField("schoolName", e.target.value)}
                />
                {errors.schoolName && (
                  <div className="error-msg">{errors.schoolName}</div>
                )}
              </div>
              <div className="field-group">
                <label>30. School Address *</label>
                <input
                  type="text"
                  value={data.schoolAddress}
                  className={errors.schoolAddress ? "invalid" : ""}
                  onChange={(e) => updateField("schoolAddress", e.target.value)}
                />
                {errors.schoolAddress && (
                  <div className="error-msg">{errors.schoolAddress}</div>
                )}
              </div>
            </div>

            <div className="grid-3">
              <div className="field-group">
                <label>31. School District *</label>
                <input
                  type="text"
                  value={data.schoolDistrict}
                  className={errors.schoolDistrict ? "invalid" : ""}
                  onChange={(e) => updateField("schoolDistrict", e.target.value)}
                />
                {errors.schoolDistrict && (
                  <div className="error-msg">{errors.schoolDistrict}</div>
                )}
              </div>
              <div className="field-group">
                <label>32. School State *</label>
                <input
                  type="text"
                  value={data.schoolState}
                  className={errors.schoolState ? "invalid" : ""}
                  onChange={(e) => updateField("schoolState", e.target.value)}
                />
                {errors.schoolState && (
                  <div className="error-msg">{errors.schoolState}</div>
                )}
              </div>
              <div className="field-group">
                <label>33. School PIN Code *</label>
                <input
                  type="text"
                  maxLength={6}
                  value={data.schoolPinCode}
                  className={errors.schoolPinCode ? "invalid" : ""}
                  onChange={(e) =>
                    updateField("schoolPinCode", e.target.value.replace(/\D/g, ""))
                  }
                />
                {errors.schoolPinCode && (
                  <div className="error-msg">{errors.schoolPinCode}</div>
                )}
              </div>
            </div>

            <div className="grid-4-compact">
              <div className="field-group">
                <label>34. Obtained *</label>
                <input
                  type="number"
                  step="any"
                  value={data.obtainedMarks}
                  className={errors.obtainedMarks ? "invalid" : ""}
                  onChange={(e) => {
                    setPctManual(false);
                    updateField("obtainedMarks", e.target.value);
                  }}
                />
                {errors.obtainedMarks && (
                  <div className="error-msg">{errors.obtainedMarks}</div>
                )}
              </div>
              <div className="field-group">
                <label>35. Total *</label>
                <input
                  type="number"
                  step="any"
                  value={data.totalMarks}
                  className={errors.totalMarks ? "invalid" : ""}
                  onChange={(e) => {
                    setPctManual(false);
                    updateField("totalMarks", e.target.value);
                  }}
                />
                {errors.totalMarks && (
                  <div className="error-msg">{errors.totalMarks}</div>
                )}
              </div>
              <div className="field-group">
                <label>36. % *</label>
                <input
                  type="number"
                  step="0.01"
                  value={data.percentage}
                  className={errors.percentage ? "invalid" : ""}
                  onChange={(e) => {
                    setPctManual(true);
                    updateField("percentage", e.target.value);
                  }}
                />
                {errors.percentage && (
                  <div className="error-msg">{errors.percentage}</div>
                )}
              </div>
              <div className="field-group">
                <label>37. Year *</label>
                <input
                  type="number"
                  value={data.passingYear}
                  className={errors.passingYear ? "invalid" : ""}
                  onChange={(e) => updateField("passingYear", e.target.value)}
                />
                {errors.passingYear && (
                  <div className="error-msg">{errors.passingYear}</div>
                )}
              </div>
            </div>

            <div className="extra-qual-header">
              <strong>
                38. Additional Qualifications{" "}
                {data.admissionType === "Lateral Entry" ? (
                  <span className="req">*</span>
                ) : (
                  "(Optional)"
                )}
              </strong>
              <button
                type="button"
                className="btn-outline btn-sm"
                onClick={addExtraQualification}
              >
                + Add Qualification
              </button>
            </div>
            {errors.otherQualification && (
              <div className="error-msg" style={{ marginBottom: "10px" }}>
                {errors.otherQualification}
              </div>
            )}

            {data.extraQualifications.map((q, idx) => (
              <div key={q.id} className="extra-qual-card" style={{ marginBottom: "10px" }}>
                <div className="extra-qual-card-head">
                  <strong>Qualification #{idx + 1}</strong>
                  <button
                    type="button"
                    className="btn-text btn-sm"
                    style={{ color: "var(--danger)" }}
                    onClick={() => removeExtraQualification(q.id)}
                  >
                    ✕ Remove
                  </button>
                </div>
                <div className="grid-3">
                  <div className="field-group">
                    <label>Type</label>
                    <select
                      value={q.qualificationType}
                      onChange={(e) =>
                        updateExtraQualification(
                          q.id,
                          "qualificationType",
                          e.target.value
                        )
                      }
                    >
                      {(["12th", "ITI", "Diploma", "Certificate", "Other"] as const).map(
                        (t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <div className="field-group">
                    <label>Board / Univ. *</label>
                    <input
                      type="text"
                      value={q.boardOrUniversity}
                      className={
                        extraQualErrors[q.id]?.boardOrUniversity ? "invalid" : ""
                      }
                      onChange={(e) =>
                        updateExtraQualification(
                          q.id,
                          "boardOrUniversity",
                          e.target.value
                        )
                      }
                    />
                    {extraQualErrors[q.id]?.boardOrUniversity && (
                      <div className="error-msg">
                        {extraQualErrors[q.id].boardOrUniversity}
                      </div>
                    )}
                  </div>
                  <div className="field-group">
                    <label>Institute *</label>
                    <input
                      type="text"
                      value={q.instituteName}
                      className={extraQualErrors[q.id]?.instituteName ? "invalid" : ""}
                      onChange={(e) =>
                        updateExtraQualification(q.id, "instituteName", e.target.value)
                      }
                    />
                    {extraQualErrors[q.id]?.instituteName && (
                      <div className="error-msg">
                        {extraQualErrors[q.id].instituteName}
                      </div>
                    )}
                  </div>
                  <div className="field-group">
                    <label>Year *</label>
                    <input
                      type="number"
                      value={q.passingYear}
                      className={extraQualErrors[q.id]?.passingYear ? "invalid" : ""}
                      onChange={(e) =>
                        updateExtraQualification(q.id, "passingYear", e.target.value)
                      }
                    />
                    {extraQualErrors[q.id]?.passingYear && (
                      <div className="error-msg">
                        {extraQualErrors[q.id].passingYear}
                      </div>
                    )}
                  </div>
                  <div className="field-group">
                    <label>Obtained / Max</label>
                    <div className="marks-split">
                      <input
                        type="number"
                        placeholder="Obt"
                        value={q.obtainedMarks}
                        className={extraQualErrors[q.id]?.obtainedMarks ? "invalid" : ""}
                        onChange={(e) =>
                          updateExtraQualification(q.id, "obtainedMarks", e.target.value)
                        }
                      />
                      <input
                        type="number"
                        placeholder="Max"
                        value={q.totalMarks}
                        className={extraQualErrors[q.id]?.totalMarks ? "invalid" : ""}
                        onChange={(e) =>
                          updateExtraQualification(q.id, "totalMarks", e.target.value)
                        }
                      />
                    </div>
                    {(extraQualErrors[q.id]?.obtainedMarks ||
                      extraQualErrors[q.id]?.totalMarks) && (
                      <div className="error-msg">
                        {extraQualErrors[q.id]?.obtainedMarks ||
                          extraQualErrors[q.id]?.totalMarks}
                      </div>
                    )}
                  </div>
                  <div className="field-group">
                    <label>Percentage</label>
                    <input
                      type="number"
                      step="0.01"
                      value={q.percentage}
                      className={extraQualErrors[q.id]?.percentage ? "invalid" : ""}
                      onChange={(e) =>
                        updateExtraQualification(q.id, "percentage", e.target.value)
                      }
                    />
                  </div>
                </div>
              </div>
            ))}

            <div className="field-group">
              <label>39. Tuition Fees (₹) *</label>
              <div
                className={`pill-group pill-compact ${
                  errors.tuitionFees ? "invalid-group" : ""
                }`}
              >
                {(
                  [
                    { value: "11000", label: "₹11,000" },
                    { value: "3300", label: "₹3,300" },
                    { value: "2200", label: "₹2,200" },
                    { value: "1100", label: "₹1,100" },
                    { value: "nil", label: "NIL" },
                  ] as const
                ).map((opt) => (
                  <label key={opt.value} className="pill-option">
                    <input
                      type="radio"
                      name="adminTuition"
                      disabled={!getAllowedTuitionFees(data.feeCategory).includes(opt.value)}
                      checked={data.tuitionFees === opt.value}
                      onChange={() => updateField("tuitionFees", opt.value)}
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
              {data.feeCategory && (
                <span className="field-hint">
                  {(data.feeCategory === "Full Fees" ||
                    data.feeCategory === "PM Scholarship") &&
                    `${data.feeCategory} selected — Tuition Fee is fixed at ₹11,000.`}
                  {data.feeCategory === "CM Scholarship" &&
                    "CM Scholarship selected — Choose ₹3,300, ₹2,200, ₹1,100, or NIL."}
                  {data.feeCategory === "Fee Waiver" &&
                    "Fee Waiver selected — Tuition Fee is fixed at NIL."}
                </span>
              )}
              {errors.tuitionFees && (
                <div className="error-msg">{errors.tuitionFees}</div>
              )}
            </div>

            {/* SECTION 5: OTHER IDs */}
            <div className="edit-section-title">5. Identity Details</div>
            <div className="grid-3">
              <div className="field-group">
                <label>40. Aadhaar *</label>
                <input
                  type="text"
                  maxLength={18}
                  value={data.aadhaar}
                  className={errors.aadhaar ? "invalid" : ""}
                  onChange={(e) => updateField("aadhaar", formatDigits4x3(e.target.value))}
                />
                {errors.aadhaar && <div className="error-msg">{errors.aadhaar}</div>}
              </div>
              <div className="field-group">
                <label>41. APAAR ID</label>
                <input
                  type="text"
                  maxLength={18}
                  value={data.apaarId}
                  className={errors.apaarId ? "invalid" : ""}
                  onChange={(e) => updateField("apaarId", formatDigits4x3(e.target.value))}
                />
                {errors.apaarId && <div className="error-msg">{errors.apaarId}</div>}
              </div>
              <div className="field-group">
                <label>42. Voter Card</label>
                <input
                  type="text"
                  maxLength={16}
                  style={{ textTransform: "uppercase" }}
                  value={data.voterCard}
                  className={errors.voterCard ? "invalid" : ""}
                  onChange={(e) => updateField("voterCard", e.target.value)}
                />
                {errors.voterCard && <div className="error-msg">{errors.voterCard}</div>}
              </div>
            </div>

            <div className="crop-modal-foot admin-edit-sticky-foot">
              <button type="button" className="btn-outline" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? (
                  <span className="spinner-inline">
                    <span className="spinner spinner-sm spinner-white" aria-hidden="true" />
                    Saving...
                  </span>
                ) : (
                  "Save All Changes"
                )}
              </button>
            </div>
          </form>
        </div>
      </div>

      {rawPhotoForCrop && (
        <PhotoCropModal
          imageSrc={rawPhotoForCrop}
          onCancel={() => setRawPhotoForCrop(null)}
          onApply={(cropped) => {
            updateField("photoDataUrl", cropped);
            setRawPhotoForCrop(null);
          }}
        />
      )}
    </>
  );
}
