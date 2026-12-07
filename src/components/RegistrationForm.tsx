"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { PhotoCropModal } from "@/components/PhotoCropModal";
import { PrintableForm } from "@/components/PrintableForm";
import { ReviewSummary, getMissingRequiredCount } from "@/components/ReviewSummary";
import { useToast } from "@/components/ToastProvider";
import {
  COURSE_OPTIONS,
  type ExtraQualificationErrors,
  INITIAL_FORM_DATA,
  TAB_FIELDS,
  TAB_NAMES,
  formatDigits4x3,
  getAllowedTuitionFees,
  getBatchOptions,
  getCurrentAcademicYear,
  getSemesterOptions,
  getYearOptions,
  isLateralEntryAllowed,
  normalizeTuitionFeeForCategory,
  validateAllExtraQualifications,
  validateExtraQualificationItem,
  validateField,
  validateRegistration,
  validateTab,
} from "@/lib/validation";
import type {
  CorrectionRequest,
  ExtraQualification,
  RegistrationField,
  RegistrationFormData,
  RegistrationRecord,
} from "@/types/registration";

const STORAGE_KEY = "gpcb_student_reg_next_v1";

export function RegistrationForm() {
  const [data, setData] = useState<RegistrationFormData>(INITIAL_FORM_DATA);
  const [errors, setErrors] = useState<Partial<Record<RegistrationField, string>>>({});
  const [extraQualErrors, setExtraQualErrors] = useState<
    Record<string, ExtraQualificationErrors>
  >({});
  const [currentTab, setCurrentTab] = useState(0);
  const [confirmDeclaration, setConfirmDeclaration] = useState(false);
  const [percentageManuallyEdited, setPercentageManuallyEdited] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);
  const [rawPhotoForCrop, setRawPhotoForCrop] = useState<string | null>(null);
  const [currentCalYear, setCurrentCalYear] = useState<number | null>(null);

  // Reprint / Status lookup by Board Roll Number modal state
  const [reprintOpen, setReprintOpen] = useState(false);
  const [lookupRoll, setLookupRoll] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [lookupRecord, setLookupRecord] = useState<RegistrationRecord | null>(null);
  const [lookupCorrectionReq, setLookupCorrectionReq] =
    useState<CorrectionRequest | null>(null);

  // Duplicate / unlocked edit check on Board Roll Number (Field 5)
  const [checkingRoll, setCheckingRoll] = useState(false);
  const [existingRecord, setExistingRecord] = useState<RegistrationRecord | null>(null);
  const [existingCorrectionReq, setExistingCorrectionReq] =
    useState<CorrectionRequest | null>(null);
  const [rollDisabledMsg, setRollDisabledMsg] = useState("");
  const [editingUnlockedRef, setEditingUnlockedRef] = useState<string | null>(null);

  // Correction request form state (no login required)
  const [correctionReason, setCorrectionReason] = useState("");
  const [sendingCorrection, setSendingCorrection] = useState(false);
  const { showToast } = useToast();

  const tabBtnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Restore draft from localStorage on mount and set dynamic academic year
  useEffect(() => {
    queueMicrotask(() => {
      const now = new Date();
      setCurrentCalYear(now.getFullYear());
      const dynamicAcademicYear = getCurrentAcademicYear(now);
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) {
          setData((prev) => ({ ...prev, academicYear: dynamicAcademicYear }));
          return;
        }
        const parsed = JSON.parse(raw) as Partial<RegistrationFormData>;
        setData((prev) => {
          const merged = {
            ...prev,
            ...parsed,
            academicYear: dynamicAcademicYear,
          };
          merged.tuitionFees = normalizeTuitionFeeForCategory(
            merged.feeCategory,
            merged.tuitionFees
          );
          return merged;
        });
      } catch {
        setData((prev) => ({ ...prev, academicYear: dynamicAcademicYear }));
      }
    });
  }, []);

  // Persist draft to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore quota exceeded if photo is large
    }
  }, [data]);

  const updateField = (name: RegistrationField, value: string) => {
    setData((prev) => {
      const next: RegistrationFormData = { ...prev, [name]: value };

      // Enforce course / admissionType / year / semester rules
      if (name === "courseName") {
        if (!isLateralEntryAllowed(value) && next.admissionType === "Lateral Entry") {
          next.admissionType = "Regular";
        }
        const validBatches = getBatchOptions(value);
        if (!validBatches.includes(next.batch)) {
          next.batch = "";
        }
        const validYears = getYearOptions(value, next.admissionType);
        if (!validYears.includes(next.currentYear)) {
          next.currentYear = "";
        }
        if (value === "D-Pharmacy") {
          next.semester = "N/A";
        } else {
          if (next.semester === "N/A") next.semester = "";
          const validSems = getSemesterOptions(
            value,
            next.admissionType,
            next.currentYear
          );
          if (next.semester && !validSems.includes(next.semester)) {
            next.semester = "";
          }
        }
      }

      if (name === "admissionType") {
        const validYears = getYearOptions(next.courseName, value);
        if (!validYears.includes(next.currentYear)) {
          next.currentYear = "";
        }
        if (next.courseName !== "D-Pharmacy") {
          const validSems = getSemesterOptions(
            next.courseName,
            value,
            next.currentYear
          );
          if (next.semester && !validSems.includes(next.semester)) {
            next.semester = "";
          }
        }
      }

      if (name === "currentYear" && next.courseName !== "D-Pharmacy") {
        const validSems = getSemesterOptions(
          next.courseName,
          next.admissionType,
          value
        );
        if (next.semester && !validSems.includes(next.semester)) {
          next.semester = "";
        }
      }

      // Enforce Fee Category -> Tuition Fees rules
      if (name === "feeCategory") {
        next.tuitionFees = normalizeTuitionFeeForCategory(value, next.tuitionFees);
      }

      // Auto-calculate percentage when marks change unless manually overridden
      if ((name === "obtainedMarks" || name === "totalMarks") && !percentageManuallyEdited) {
        const obt = parseFloat(next.obtainedMarks);
        const tot = parseFloat(next.totalMarks);
        if (!isNaN(obt) && !isNaN(tot) && tot > 0 && obt <= tot) {
          next.percentage = ((obt / tot) * 100).toFixed(2);
        }
      }

      const err = validateField(name, next);
      if (name === "boardRollNumber") {
        setExistingRecord(null);
      }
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
          if (next.percentage) {
            updated.percentage = validateField("percentage", next);
          }
        }
        if (name === "dob" || name === "admissionDate") {
          if (next.dob) updated.dob = validateField("dob", next);
        }
        return updated;
      });
      return next;
    });
  };

  const handleDigits4x3 = (name: "aadhaar" | "apaarId", raw: string) => {
    updateField(name, formatDigits4x3(raw));
  };

  const handleNumericOnly = (name: RegistrationField, raw: string) => {
    updateField(name, raw.replace(/\D/g, ""));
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
      const first = nextList[0];
      const summaryType: RegistrationFormData["otherQualification"] = !first
        ? "None"
        : first.qualificationType === "12th" || first.qualificationType === "ITI"
          ? first.qualificationType
          : "Other";
      setExtraQualErrors((prevErr) => {
        const updatedItem = nextList.find((q) => q.id === id);
        if (!updatedItem) return prevErr;
        const itemErrs = validateExtraQualificationItem(updatedItem);
        const copy = { ...prevErr };
        if (Object.keys(itemErrs).length > 0) {
          copy[id] = itemErrs;
        } else {
          delete copy[id];
        }
        return copy;
      });

      return {
        ...prev,
        otherQualification: summaryType,
        extraQualifications: nextList,
      };
    });
  };

  const removeExtraQualification = (id: string) => {
    setExtraQualErrors((prevErr) => {
      const copy = { ...prevErr };
      delete copy[id];
      return copy;
    });
    setData((prev) => {
      const nextList = prev.extraQualifications.filter((q) => q.id !== id);
      const first = nextList[0];
      const summaryType: RegistrationFormData["otherQualification"] = !first
        ? "None"
        : first.qualificationType === "12th" || first.qualificationType === "ITI"
          ? first.qualificationType
          : "Other";
      setExtraQualErrors((prevErr) => {
        const updatedItem = nextList.find((q) => q.id === id);
        if (!updatedItem) return prevErr;
        const itemErrs = validateExtraQualificationItem(updatedItem);
        const copy = { ...prevErr };
        if (Object.keys(itemErrs).length > 0) {
          copy[id] = itemErrs;
        } else {
          delete copy[id];
        }
        return copy;
      });

      return {
        ...prev,
        otherQualification: summaryType,
        extraQualifications: nextList,
      };
    });
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setRawPhotoForCrop(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const switchTab = (nextIndex: number) => {
    const clamped = Math.max(0, Math.min(5, nextIndex));
    if (clamped > 0 && !editingUnlockedRef && (existingRecord || rollDisabledMsg)) {
      return;
    }
    setCurrentTab(clamped);
    setSubmittedRef(null);
    setSubmittedAt(null);
    setExistingRecord(null);
    setRollDisabledMsg("");
    setEditingUnlockedRef(null);
    setSubmitError("");
    tabBtnRefs.current[clamped]?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
    if (window.scrollY > 20) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const checkExistingBoardRoll = async (roll: string): Promise<RegistrationRecord | null> => {
    const trimmed = roll.trim();
    if (!trimmed || editingUnlockedRef) {
      if (!trimmed) {
        setExistingRecord(null);
        setRollDisabledMsg("");
      }
      return null;
    }
    setCheckingRoll(true);
    setRollDisabledMsg("");
    try {
      const res = await fetch("/api/registrations/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ boardRollNumber: trimmed }),
      });
      if (res.status === 403) {
        const errJson = (await res.json()) as { error?: string };
        const msg =
          errJson.error ||
          "This registration is disabled. Please contact your Class Incharge.";
        setRollDisabledMsg(msg);
        setExistingRecord(null);
        showToast("error", msg, "Registration Disabled");
        return null;
      }
      if (res.ok) {
        const json = (await res.json()) as {
          record?: RegistrationRecord;
          correctionRequest?: CorrectionRequest | null;
        };
        if (json.record) {
          setExistingRecord(json.record);
          setExistingCorrectionReq(json.correctionRequest || null);
          if (json.record.canEdit) {
            showToast(
              "info",
              `Unlocked for re-editing (${json.record.boardRollNumber}). Tap Load & Edit Form.`,
              "Form Unlocked"
            );
          } else {
            showToast(
              "warning",
              `Already registered (${json.record.referenceNo}). You can print PDF or request correction.`,
              "Already Registered"
            );
          }
          return json.record;
        }
      }
      setExistingRecord(null);
      setExistingCorrectionReq(null);
      return null;
    } catch {
      return null;
    } finally {
      setCheckingRoll(false);
    }
  };

  const loadUnlockedRecordForEdit = (rec: RegistrationRecord) => {
    setData({
      ...INITIAL_FORM_DATA,
      ...rec,
      academicYear: rec.academicYear || getCurrentAcademicYear(),
      tuitionFees: normalizeTuitionFeeForCategory(rec.feeCategory, rec.tuitionFees),
    });
    setEditingUnlockedRef(rec.referenceNo);
    setExistingRecord(null);
    setErrors({});
    setExtraQualErrors({});
    showToast("info", "Loaded your saved details for editing.", "Edit Mode Active");
  };

  const handleNext = async () => {
    const tabErrors = validateTab(currentTab, data);
    let hasExtraErr = false;
    if (currentTab === 3) {
      const eqErrs = validateAllExtraQualifications(data);
      setExtraQualErrors(eqErrs);
      hasExtraErr = Object.keys(eqErrs).length > 0;
      if (
        data.admissionType === "Lateral Entry" &&
        data.extraQualifications.length === 0
      ) {
        tabErrors.otherQualification =
          "For Lateral Entry, at least one qualification other than 10th (e.g. 12th, ITI, Diploma) is required.";
      }
    }
    if (Object.keys(tabErrors).length > 0 || hasExtraErr) {
      setErrors((prev) => ({ ...prev, ...tabErrors }));
      showToast("error", "Please fix the highlighted fields before continuing.");
      return;
    }
    if (currentTab === 0 && !editingUnlockedRef) {
      const found = existingRecord || (await checkExistingBoardRoll(data.boardRollNumber));
      if (found || rollDisabledMsg) {
        return;
      }
    }
    switchTab(currentTab + 1);
  };

  const handleReset = () => {
    if (!window.confirm("Clear all entered details and start over?")) return;
    setData({ ...INITIAL_FORM_DATA, academicYear: getCurrentAcademicYear() });
    setErrors({});
    setExtraQualErrors({});
    setConfirmDeclaration(false);
    setPercentageManuallyEdited(false);
    setSubmittedRef(null);
    setSubmittedAt(null);
    setExistingRecord(null);
    setRollDisabledMsg("");
    setEditingUnlockedRef(null);
    setSubmitError("");
    if (photoInputRef.current) photoInputRef.current.value = "";
    localStorage.removeItem(STORAGE_KEY);
    showToast("info", "Form cleared and reset.", "Form Reset");
    switchTab(0);
  };

  const handleSubmit = async () => {
    setSubmitError("");
    const { fieldErrors, extraQualErrors: eqErrs } = validateRegistration(data);
    if (Object.keys(fieldErrors).length > 0 || Object.keys(eqErrs).length > 0) {
      setErrors(fieldErrors);
      setExtraQualErrors(eqErrs);
      const msg = "Please complete all required fields and fix any errors before submitting.";
      setSubmitError(msg);
      showToast("error", msg, "Validation Error");
      return;
    }
    if (!confirmDeclaration) {
      const msg = "Please accept the declaration checkbox to confirm.";
      setSubmitError(msg);
      showToast("warning", msg, "Declaration Required");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/registrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = (await res.json()) as {
        referenceNo?: string;
        submittedAt?: string;
        updated?: boolean;
        error?: string;
        errors?: Partial<Record<RegistrationField, string>>;
      };

      if (!res.ok) {
        if (json.errors) setErrors(json.errors);
        const msg = json.error || "Submission failed. Please check your details.";
        setSubmitError(msg);
        showToast("error", msg, "Submission Failed");
        return;
      }

      setSubmittedRef(json.referenceNo || "GPCB-2026-SAVED");
      setSubmittedAt(json.submittedAt || null);
      setEditingUnlockedRef(null);
      localStorage.removeItem(STORAGE_KEY);
      showToast(
        "success",
        json.updated
          ? `Registration updated! Ref: ${json.referenceNo}`
          : `Registration submitted! Ref: ${json.referenceNo}`,
        "Success"
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      const msg = "Network error while submitting. Please try again.";
      setSubmitError(msg);
      showToast("error", msg, "Network Error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadJson = () => {
    const payload = { ...data, referenceNo: submittedRef };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${submittedRef || "registration"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLookupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError("");
    setLookupRecord(null);
    const trimmed = lookupRoll.trim();
    if (!trimmed) {
      setLookupError("Please enter a Board Roll Number.");
      return;
    }

    setLookupLoading(true);
    try {
      const res = await fetch("/api/registrations/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ boardRollNumber: trimmed }),
      });
      const json = (await res.json()) as {
        record?: RegistrationRecord;
        correctionRequest?: CorrectionRequest | null;
        error?: string;
      };
      if (!res.ok || !json.record) {
        const msg = json.error || "Registration not found.";
        setLookupError(msg);
        showToast("error", msg, "Lookup Failed");
        return;
      }
      setLookupRecord(json.record);
      setLookupCorrectionReq(json.correctionRequest || null);
      showToast(
        "success",
        `Found registration for ${json.record.studentName}.`,
        "Record Found"
      );
    } catch {
      const msg = "Network error while searching. Please try again.";
      setLookupError(msg);
      showToast("error", msg, "Network Error");
    } finally {
      setLookupLoading(false);
    }
  };

  const handleSendCorrectionRequest = async (boardRollNumber: string) => {
    const trimmedReason = correctionReason.trim();
    if (trimmedReason.length < 5) {
      showToast(
        "warning",
        "Please describe what needs to be corrected (at least 5 characters)."
      );
      return;
    }
    setSendingCorrection(true);
    try {
      const res = await fetch("/api/registrations/correction-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ boardRollNumber, reason: trimmedReason }),
      });
      const json = (await res.json()) as {
        correctionRequest?: CorrectionRequest;
        error?: string;
      };
      if (!res.ok || !json.correctionRequest) {
        showToast("error", json.error || "Failed to send correction request.");
        return;
      }
      setCorrectionReason("");
      if (reprintOpen) setLookupCorrectionReq(json.correctionRequest);
      else setExistingCorrectionReq(json.correctionRequest);
      showToast(
        "success",
        "Correction request sent to Admin and your Class Incharge!",
        "Request Sent"
      );
    } catch {
      showToast("error", "Network error while sending request.");
    } finally {
      setSendingCorrection(false);
    }
  };

  // Progress & tab completion
  const progressPercent = useMemo(() => {
    const reqFields = TAB_FIELDS.slice(0, 5)
      .flat()
      .filter(
        (f) =>
          f !== "motherMobile" &&
          f !== "apaarId" &&
          f !== "voterCard" &&
          (f !== "semester" || data.courseName !== "D-Pharmacy") &&
          (f !== "otherBoardName" || data.board === "Other")
      );
    const filled = reqFields.filter((f) => Boolean(String(data[f] || "").trim())).length;
    return Math.round((filled / reqFields.length) * 100);
  }, [data]);

  const tabDone = useMemo(() => {
    const done = [0, 1, 2, 3, 4].map(
      (idx) => Object.keys(validateTab(idx, data)).length === 0
    );
    const allDone = done.every(Boolean) && confirmDeclaration;
    return [...done, allDone];
  }, [data, confirmDeclaration]);

  const missingCount = useMemo(() => getMissingRequiredCount(data), [data]);

  return (
    <div className="page-wrapper">
      {/* Fixed/Sticky Full-Width Header */}
      <header className="college-header">
        <div className="header-container">
          <div className="header-top-row">
            <div className="header-brand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/college-logo.png"
                alt="Government Polytechnic College, Bathinda Logo"
                className="header-logo"
              />
              <div>
                <h1>Government Polytechnic College, Bathinda</h1>
                <p className="subtitle">
                  Student Registration Form · Academic Year{" "}
                  {data.academicYear || "—"}
                </p>
              </div>
            </div>
            <div className="header-actions">
              <div className="progress-wrap" aria-label="Form completion progress">
                <div className="progress-meta">
                  <span>
                    Step {currentTab + 1} of 6 · {TAB_NAMES[currentTab]}
                  </span>
                  <span>{progressPercent}% complete</span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
                </div>
              </div>
              <div className="header-btn-row">
                <button
                  type="button"
                  className="header-reprint-btn"
                  onClick={() => {
                    setLookupError("");
                    setCorrectionReason("");
                    setReprintOpen(true);
                  }}
                >
                  Print / Request Edit
                </button>
                <Link href="/admin" className="header-reprint-btn">
                  Superadmin
                </Link>
              </div>
            </div>
          </div>
        </div>
      </header>

      <div className="app-shell">

      {/* Responsive Workspace Layout (Top tabs on mobile/tablet, Left sidebar on desktop) */}
      <div className={`workspace-layout ${submittedRef ? "is-submitted" : ""}`}>
        {/* Sticky Tab Navigation */}
        {!submittedRef && (
          <nav className="tab-nav" role="tablist" aria-label="Registration form sections">
            {TAB_NAMES.map((label, idx) => (
              <button
                key={label}
                ref={(el) => {
                  tabBtnRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                aria-selected={currentTab === idx}
                className={`tab-btn ${currentTab === idx ? "active" : ""} ${
                  tabDone[idx] ? "done" : ""
                }`}
                onClick={() => switchTab(idx)}
              >
                <span className="tab-num">{idx + 1}</span>
                <span className="tab-text">{label}</span>
                <span className="tab-status" aria-hidden="true" />
              </button>
            ))}
          </nav>
        )}

        {/* Main Container */}
        <main className="form-container">
        {submittedRef ? (
          <section className="tab-panel active">
            <div className="receipt-card">
              <div className="receipt-badge">✓</div>
              <h2>Registration Submitted!</h2>
              <p className="receipt-ref">
                Reference No: <strong>{submittedRef}</strong>
              </p>
              <p className="receipt-sub">
                Your registration has been saved. Print or download a copy for your college
                records.
              </p>
              <div className="receipt-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => window.print()}
                >
                  Print / Save PDF
                </button>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={handleDownloadJson}
                >
                  Download Copy (JSON)
                </button>
                <button
                  type="button"
                  className="btn-text"
                  onClick={() => {
                    setSubmittedRef(null);
                    setData({
                      ...INITIAL_FORM_DATA,
                      academicYear: getCurrentAcademicYear(),
                    });
                    setConfirmDeclaration(false);
                    switchTab(0);
                  }}
                >
                  New Registration
                </button>
              </div>
            </div>
            <ReviewSummary data={data} />
          </section>
        ) : (
          <form onSubmit={(e) => e.preventDefault()} noValidate>
            {/* TAB 1: ADMISSION DETAILS (1-8 + Photo) */}
            {currentTab === 0 && (
              <section className="tab-panel active" role="tabpanel">
                <div className="panel-header">
                  <h2>Admission Details</h2>
                  <p>Fields 1–8 · Basic course and admission information</p>
                </div>

                <div
                  className={`photo-card ${errors.photoDataUrl ? "invalid-photo" : ""}`}
                >
                  <div className="photo-preview">
                    {data.photoDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={data.photoDataUrl} alt="Uploaded student photo" />
                    ) : (
                      <span className="photo-placeholder">
                        Passport
                        <br />
                        Photo *
                      </span>
                    )}
                  </div>
                  <div className="photo-actions">
                    <label htmlFor="studentPhoto" className="btn-outline btn-sm">
                      {data.photoDataUrl ? "Change Photo" : "Upload Photo *"}
                    </label>
                    <input
                      ref={photoInputRef}
                      type="file"
                      id="studentPhoto"
                      accept="image/*"
                      hidden
                      onChange={handlePhotoChange}
                    />
                    {data.photoDataUrl && (
                      <>
                        <button
                          type="button"
                          className="btn-outline btn-sm"
                          onClick={() => setRawPhotoForCrop(data.photoDataUrl)}
                        >
                          Crop / Edit
                        </button>
                        <button
                          type="button"
                          className="btn-text btn-sm"
                          onClick={() => {
                            updateField("photoDataUrl", "");
                            if (photoInputRef.current) photoInputRef.current.value = "";
                          }}
                        >
                          Remove
                        </button>
                      </>
                    )}
                    <p className="field-hint">
                      Required · Auto-crops to passport size (Constrained or Free edit)
                    </p>
                    {errors.photoDataUrl && (
                      <div className="error-msg" style={{ width: "100%" }}>
                        {errors.photoDataUrl}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid-3">
                  <div className="field-group">
                    <label htmlFor="academicYear">
                      <span className="q-num">1.</span> Academic Year{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="academicYear"
                      value={data.academicYear}
                      readOnly
                      aria-readonly="true"
                      className="input-readonly"
                    />
                    <span className="field-hint">Auto-calculated (read-only)</span>
                  </div>

                  <div className="field-group">
                    <label htmlFor="batch">
                      Batch <span className="req">*</span>
                    </label>
                    <select
                      id="batch"
                      value={data.batch}
                      className={errors.batch ? "invalid" : ""}
                      onChange={(e) => updateField("batch", e.target.value)}
                    >
                      <option value="">Select Batch</option>
                      {getBatchOptions(data.courseName, currentCalYear).map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                    {errors.batch && <div className="error-msg">{errors.batch}</div>}
                  </div>

                  <div className="field-group">
                    <label htmlFor="courseName">
                      <span className="q-num">2.</span> Course Name{" "}
                      <span className="req">*</span>
                    </label>
                    <select
                      id="courseName"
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
                    <span className="field-label">
                      <span className="q-num">3.</span> Admission Type{" "}
                      <span className="req">*</span>
                    </span>
                    <div
                      className={`pill-group ${errors.admissionType ? "invalid-group" : ""}`}
                    >
                      {(["Regular", "Lateral Entry"] as const).map((opt) => {
                        const disabled =
                          opt === "Lateral Entry" &&
                          !isLateralEntryAllowed(data.courseName);
                        return (
                          <label key={opt} className="pill-option">
                            <input
                              type="radio"
                              name="admissionType"
                              disabled={disabled}
                              checked={data.admissionType === opt}
                              onChange={() => updateField("admissionType", opt)}
                            />
                            <span>{opt}</span>
                          </label>
                        );
                      })}
                    </div>
                    {!isLateralEntryAllowed(data.courseName) && (
                      <span className="field-hint">
                        Lateral Entry not applicable for {data.courseName}
                      </span>
                    )}
                    {errors.admissionType && (
                      <div className="error-msg">{errors.admissionType}</div>
                    )}
                  </div>

                  <div className="field-group">
                    <label htmlFor="currentYear">
                      Current Year <span className="req">*</span>
                    </label>
                    <select
                      id="currentYear"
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
                    <label htmlFor="semester">
                      Semester{" "}
                      {data.courseName !== "D-Pharmacy" && <span className="req">*</span>}
                    </label>
                    {data.courseName === "D-Pharmacy" ? (
                      <input
                        type="text"
                        id="semester"
                        value="Not Applicable (Annual)"
                        readOnly
                        className="input-readonly"
                      />
                    ) : (
                      <select
                        id="semester"
                        value={data.semester}
                        className={errors.semester ? "invalid" : ""}
                        onChange={(e) => updateField("semester", e.target.value)}
                      >
                        <option value="">Select Semester</option>
                        {getSemesterOptions(
                          data.courseName,
                          data.admissionType,
                          data.currentYear
                        ).map((sem) => (
                          <option key={sem} value={sem}>
                            Semester {sem}
                          </option>
                        ))}
                      </select>
                    )}
                    {errors.semester && (
                      <div className="error-msg">{errors.semester}</div>
                    )}
                  </div>
                </div>

                <div className="grid-2">
                  <div className="field-group">
                    <label htmlFor="classRollNumber">
                      <span className="q-num">4.</span> Class Roll Number{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="classRollNumber"
                      placeholder={
                        data.admissionType === "Lateral Entry"
                          ? "e.g. 734/LE/25"
                          : "e.g. 202/26"
                      }
                      inputMode="text"
                      value={data.classRollNumber}
                      className={errors.classRollNumber ? "invalid" : ""}
                      onChange={(e) =>
                        updateField("classRollNumber", e.target.value.toUpperCase())
                      }
                    />
                    <span className="field-hint">
                      {data.admissionType === "Lateral Entry"
                        ? "Format: number/LE/number (e.g. 734/LE/25)"
                        : "Format: number/number (e.g. 202/26)"}
                    </span>
                    {errors.classRollNumber && (
                      <div className="error-msg">{errors.classRollNumber}</div>
                    )}
                  </div>

                  <div className="field-group">
                    <label htmlFor="boardRollNumber">
                      <span className="q-num">5.</span> Board Roll Number{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="boardRollNumber"
                      placeholder="e.g. 261045012"
                      inputMode="numeric"
                      readOnly={Boolean(editingUnlockedRef)}
                      value={data.boardRollNumber}
                      className={`${errors.boardRollNumber ? "invalid" : ""} ${
                        editingUnlockedRef ? "input-readonly" : ""
                      }`}
                      onChange={(e) => updateField("boardRollNumber", e.target.value)}
                      onBlur={(e) => checkExistingBoardRoll(e.target.value)}
                    />
                    {checkingRoll && (
                      <span className="field-hint spinner-inline">
                        <span className="spinner spinner-sm" aria-hidden="true" />
                        Checking registration status...
                      </span>
                    )}
                    {editingUnlockedRef && (
                      <span className="field-hint" style={{ color: "var(--success)" }}>
                        Editing unlocked registration ({editingUnlockedRef})
                      </span>
                    )}
                    {errors.boardRollNumber && (
                      <div className="error-msg">{errors.boardRollNumber}</div>
                    )}
                  </div>
                </div>

                {rollDisabledMsg && (
                  <div className="alert-banner error-banner" role="alert">
                    <strong>Registration Disabled:</strong> {rollDisabledMsg}
                  </div>
                )}

                {existingRecord && (
                  <div className="existing-reg-banner" role="alert">
                    <div className="existing-reg-title">
                      {existingRecord.canEdit
                        ? `Registration Unlocked for Re-Editing (${existingRecord.boardRollNumber})`
                        : `Registration Already Exists for Board Roll No. ${existingRecord.boardRollNumber}`}
                    </div>
                    <p className="existing-reg-text">
                      Student: <strong>{existingRecord.studentName}</strong> · Ref:{" "}
                      <strong>{existingRecord.referenceNo}</strong>
                      <br />
                      {existingRecord.canEdit ? (
                        <>
                          Your Superadmin / Class Incharge has unlocked this form for
                          corrections. Tap <strong>Load &amp; Edit Form</strong> below to
                          update your details and re-submit.
                        </>
                      ) : (
                        <>
                          Your form is already submitted. You can print your official PDF
                          below.{" "}
                          <strong>
                            If you want to change anything, please contact your Class
                            Incharge.
                          </strong>
                        </>
                      )}
                    </p>
                    <div className="existing-reg-actions">
                      {existingRecord.canEdit && (
                        <button
                          type="button"
                          className="btn-primary btn-sm"
                          onClick={() => loadUnlockedRecordForEdit(existingRecord)}
                        >
                          Load &amp; Edit Form
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-success btn-sm"
                        onClick={() => window.print()}
                      >
                        Print / Save Official PDF
                      </button>
                    </div>

                    {existingCorrectionReq && (
                      <div className={`correction-status-box status-${existingCorrectionReq.status}`}>
                        <strong>
                          Correction Request Status:{" "}
                          {existingCorrectionReq.status.toUpperCase()}
                        </strong>
                        <div>Requested: {existingCorrectionReq.reason}</div>
                        {existingCorrectionReq.adminRemark && (
                          <div>
                            Message from {existingCorrectionReq.resolvedBy || "Admin"}:{" "}
                            <strong>{existingCorrectionReq.adminRemark}</strong>
                          </div>
                        )}
                      </div>
                    )}

                    {!existingRecord.canEdit &&
                      existingCorrectionReq?.status !== "pending" && (
                        <div className="correction-request-form">
                          <textarea
                            rows={2}
                            placeholder="Need changes? Write what you want to correct and send a request to Admin / Class Incharge..."
                            value={correctionReason}
                            onChange={(e) => setCorrectionReason(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn-outline btn-sm"
                            disabled={sendingCorrection}
                            onClick={() =>
                              handleSendCorrectionRequest(existingRecord.boardRollNumber)
                            }
                          >
                            {sendingCorrection
                              ? "Sending..."
                              : "Send Correction Request"}
                          </button>
                        </div>
                      )}
                  </div>
                )}

                <div className="grid-2">
                  <div className="field-group">
                    <label htmlFor="admissionDate">
                      <span className="q-num">6.</span> Admission Date{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="date"
                      id="admissionDate"
                      value={data.admissionDate}
                      className={errors.admissionDate ? "invalid" : ""}
                      onChange={(e) => updateField("admissionDate", e.target.value)}
                    />
                    {errors.admissionDate && (
                      <div className="error-msg">{errors.admissionDate}</div>
                    )}
                  </div>

                  <div className="field-group">
                    <span className="field-label">
                      <span className="q-num">7.</span> Counselling Round{" "}
                      <span className="req">*</span>
                    </span>
                    <div
                      className={`pill-group pill-compact ${
                        errors.counsellingRound ? "invalid-group" : ""
                      }`}
                    >
                      {(["1", "2", "3"] as const).map((opt) => (
                        <label key={opt} className="pill-option">
                          <input
                            type="radio"
                            name="counsellingRound"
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
                </div>

                <div className="field-group">
                  <span className="field-label">
                    <span className="q-num">8.</span> Fee Category{" "}
                    <span className="req">*</span>
                  </span>
                  <div
                    className={`pill-group ${errors.feeCategory ? "invalid-group" : ""}`}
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
                          name="feeCategory"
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
              </section>
            )}

            {/* TAB 2: PERSONAL & FAMILY DETAILS (9-19) */}
            {currentTab === 1 && (
              <section className="tab-panel active" role="tabpanel">
                <div className="panel-header">
                  <h2>Personal &amp; Family Details</h2>
                  <p>Fields 9–19 · Student and parent information</p>
                </div>

                <div className="grid-2">
                  <div className="field-group">
                    <label htmlFor="studentName">
                      <span className="q-num">9.</span> Name of Student{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="studentName"
                      placeholder="Full name as per 10th certificate"
                      autoComplete="name"
                      value={data.studentName}
                      className={errors.studentName ? "invalid" : ""}
                      onChange={(e) => updateField("studentName", e.target.value)}
                    />
                    {errors.studentName && (
                      <div className="error-msg">{errors.studentName}</div>
                    )}
                  </div>

                  <div className="field-group">
                    <label htmlFor="dob">
                      <span className="q-num">10.</span> Date of Birth{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="date"
                      id="dob"
                      autoComplete="bday"
                      value={data.dob}
                      className={errors.dob ? "invalid" : ""}
                      onChange={(e) => updateField("dob", e.target.value)}
                    />
                    {errors.dob && <div className="error-msg">{errors.dob}</div>}
                  </div>
                </div>

                <div className="grid-2">
                  <div className="field-group">
                    <label htmlFor="fatherName">
                      <span className="q-num">11.</span> Father&apos;s Name{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="fatherName"
                      placeholder="Father's full name"
                      value={data.fatherName}
                      className={errors.fatherName ? "invalid" : ""}
                      onChange={(e) => updateField("fatherName", e.target.value)}
                    />
                    {errors.fatherName && (
                      <div className="error-msg">{errors.fatherName}</div>
                    )}
                  </div>

                  <div className="field-group">
                    <label htmlFor="motherName">
                      <span className="q-num">12.</span> Mother&apos;s Name{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="motherName"
                      placeholder="Mother's full name"
                      value={data.motherName}
                      className={errors.motherName ? "invalid" : ""}
                      onChange={(e) => updateField("motherName", e.target.value)}
                    />
                    {errors.motherName && (
                      <div className="error-msg">{errors.motherName}</div>
                    )}
                  </div>
                </div>

                <div className="grid-2">
                  <div className="field-group">
                    <span className="field-label">
                      <span className="q-num">13.</span> Gender{" "}
                      <span className="req">*</span>
                    </span>
                    <div className={`pill-group ${errors.gender ? "invalid-group" : ""}`}>
                      {(["Male", "Female"] as const).map((opt) => (
                        <label key={opt} className="pill-option">
                          <input
                            type="radio"
                            name="gender"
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
                    <span className="field-label">
                      <span className="q-num">14.</span> Category{" "}
                      <span className="req">*</span>
                    </span>
                    <div
                      className={`pill-group pill-compact ${
                        errors.category ? "invalid-group" : ""
                      }`}
                    >
                      {(["General", "SC", "ST", "BC"] as const).map((opt) => (
                        <label key={opt} className="pill-option">
                          <input
                            type="radio"
                            name="category"
                            checked={data.category === opt}
                            onChange={() => updateField("category", opt)}
                          />
                          <span>{opt}</span>
                        </label>
                      ))}
                    </div>
                    {errors.category && (
                      <div className="error-msg">{errors.category}</div>
                    )}
                  </div>
                </div>

                <div className="grid-2">
                  <div className="field-group">
                    <label htmlFor="studentMobile">
                      <span className="q-num">15.</span> Mobile Number{" "}
                      <span className="req">*</span>
                    </label>
                    <div className="input-prefix-wrap">
                      <span className="input-prefix">+91</span>
                      <input
                        type="tel"
                        id="studentMobile"
                        placeholder="10-digit mobile number"
                        inputMode="numeric"
                        maxLength={10}
                        value={data.studentMobile}
                        className={errors.studentMobile ? "invalid" : ""}
                        onChange={(e) =>
                          handleNumericOnly("studentMobile", e.target.value)
                        }
                      />
                    </div>
                    {errors.studentMobile && (
                      <div className="error-msg">{errors.studentMobile}</div>
                    )}
                  </div>

                  <div className="field-group">
                    <label htmlFor="email">
                      <span className="q-num">16.</span> E-Mail ID{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="email"
                      id="email"
                      placeholder="student@example.com"
                      autoComplete="email"
                      value={data.email}
                      className={errors.email ? "invalid" : ""}
                      onChange={(e) => updateField("email", e.target.value)}
                    />
                    {errors.email && <div className="error-msg">{errors.email}</div>}
                  </div>
                </div>

                <div className="grid-2">
                  <div className="field-group">
                    <label htmlFor="annualIncome">
                      <span className="q-num">17.</span> Annual Income of Parents (₹){" "}
                      <span className="req">*</span>
                    </label>
                    <div className="input-prefix-wrap">
                      <span className="input-prefix">₹</span>
                      <input
                        type="number"
                        id="annualIncome"
                        placeholder="e.g. 150000"
                        inputMode="numeric"
                        min={0}
                        value={data.annualIncome}
                        className={errors.annualIncome ? "invalid" : ""}
                        onChange={(e) => updateField("annualIncome", e.target.value)}
                      />
                    </div>
                    {errors.annualIncome && (
                      <div className="error-msg">{errors.annualIncome}</div>
                    )}
                  </div>

                  <div className="field-group">
                    <label htmlFor="occupation">
                      <span className="q-num">18.</span> Occupation{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="occupation"
                      list="occupation-list"
                      placeholder="e.g. Farmer, Business, Govt. Service"
                      value={data.occupation}
                      className={errors.occupation ? "invalid" : ""}
                      onChange={(e) => updateField("occupation", e.target.value)}
                    />
                    <datalist id="occupation-list">
                      <option value="Agriculture / Farmer" />
                      <option value="Private Service" />
                      <option value="Government Service" />
                      <option value="Self-Employed / Business" />
                      <option value="Daily Wage / Labour" />
                    </datalist>
                    {errors.occupation && (
                      <div className="error-msg">{errors.occupation}</div>
                    )}
                  </div>
                </div>

                <div className="sub-section-title">
                  <span className="q-num">19.</span> Mobile Number of Parents
                </div>
                <div className="grid-2">
                  <div className="field-group">
                    <label htmlFor="fatherMobile">
                      Father&apos;s Mobile <span className="req">*</span>
                    </label>
                    <div className="input-prefix-wrap">
                      <span className="input-prefix">+91</span>
                      <input
                        type="tel"
                        id="fatherMobile"
                        placeholder="10-digit mobile number"
                        inputMode="numeric"
                        maxLength={10}
                        value={data.fatherMobile}
                        className={errors.fatherMobile ? "invalid" : ""}
                        onChange={(e) =>
                          handleNumericOnly("fatherMobile", e.target.value)
                        }
                      />
                    </div>
                    {errors.fatherMobile && (
                      <div className="error-msg">{errors.fatherMobile}</div>
                    )}
                  </div>

                  <div className="field-group">
                    <label htmlFor="motherMobile">Mother&apos;s Mobile</label>
                    <div className="input-prefix-wrap">
                      <span className="input-prefix">+91</span>
                      <input
                        type="tel"
                        id="motherMobile"
                        placeholder="10-digit mobile (optional)"
                        inputMode="numeric"
                        maxLength={10}
                        value={data.motherMobile}
                        className={errors.motherMobile ? "invalid" : ""}
                        onChange={(e) =>
                          handleNumericOnly("motherMobile", e.target.value)
                        }
                      />
                    </div>
                    {errors.motherMobile && (
                      <div className="error-msg">{errors.motherMobile}</div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* TAB 3: ADDRESS DETAILS (20-26) */}
            {currentTab === 2 && (
              <section className="tab-panel active" role="tabpanel">
                <div className="panel-header">
                  <h2>Address Details</h2>
                  <p>Fields 20–26 · Permanent residential address</p>
                </div>

                <div className="field-group">
                  <span className="field-label">
                    <span className="q-num">20.</span> Region{" "}
                    <span className="req">*</span>
                  </span>
                  <div className={`pill-group ${errors.region ? "invalid-group" : ""}`}>
                    {(["Rural", "Urban"] as const).map((opt) => (
                      <label key={opt} className="pill-option">
                        <input
                          type="radio"
                          name="region"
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
                  <label htmlFor="addressLine1">
                    <span className="q-num">21.</span> Address Line 1{" "}
                    <span className="req">*</span>
                  </label>
                  <input
                    type="text"
                    id="addressLine1"
                    placeholder="House No., Street, Ward / Mohalla"
                    autoComplete="street-address"
                    value={data.addressLine1}
                    className={errors.addressLine1 ? "invalid" : ""}
                    onChange={(e) => updateField("addressLine1", e.target.value)}
                  />
                  {errors.addressLine1 && (
                    <div className="error-msg">{errors.addressLine1}</div>
                  )}
                </div>

                <div className="grid-2">
                  <div className="field-group">
                    <label htmlFor="villageTown">
                      <span className="q-num">22.</span> Village / Town Name{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="villageTown"
                      placeholder="Village or Town name"
                      value={data.villageTown}
                      className={errors.villageTown ? "invalid" : ""}
                      onChange={(e) => updateField("villageTown", e.target.value)}
                    />
                    {errors.villageTown && (
                      <div className="error-msg">{errors.villageTown}</div>
                    )}
                  </div>

                  <div className="field-group">
                    <label htmlFor="tehsil">
                      <span className="q-num">23.</span> Tehsil{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="tehsil"
                      placeholder="e.g. Bathinda, Talwandi Sabo"
                      value={data.tehsil}
                      className={errors.tehsil ? "invalid" : ""}
                      onChange={(e) => updateField("tehsil", e.target.value)}
                    />
                    {errors.tehsil && <div className="error-msg">{errors.tehsil}</div>}
                  </div>
                </div>

                <div className="grid-3">
                  <div className="field-group">
                    <label htmlFor="district">
                      <span className="q-num">24.</span> District{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="district"
                      placeholder="e.g. Bathinda"
                      value={data.district}
                      className={errors.district ? "invalid" : ""}
                      onChange={(e) => updateField("district", e.target.value)}
                    />
                    {errors.district && (
                      <div className="error-msg">{errors.district}</div>
                    )}
                  </div>

                  <div className="field-group">
                    <label htmlFor="state">
                      <span className="q-num">25.</span> State{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="state"
                      list="states-list"
                      placeholder="State"
                      value={data.state}
                      className={errors.state ? "invalid" : ""}
                      onChange={(e) => updateField("state", e.target.value)}
                    />
                    {errors.state && <div className="error-msg">{errors.state}</div>}
                  </div>

                  <div className="field-group">
                    <label htmlFor="pinCode">
                      <span className="q-num">26.</span> PIN Code{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="pinCode"
                      placeholder="6-digit PIN"
                      inputMode="numeric"
                      maxLength={6}
                      value={data.pinCode}
                      className={errors.pinCode ? "invalid" : ""}
                      onChange={(e) => handleNumericOnly("pinCode", e.target.value)}
                    />
                    {errors.pinCode && <div className="error-msg">{errors.pinCode}</div>}
                  </div>
                </div>
              </section>
            )}

            {/* TAB 4: QUALIFICATIONS & FEE DETAILS (27-39) */}
            {currentTab === 3 && (
              <section className="tab-panel active" role="tabpanel">
                <div className="panel-header">
                  <h2>Qualifications &amp; Fee Details</h2>
                  <p>
                    10th Matriculation (Fixed · Fields 27–37), Additional Qualifications,
                    and Tuition Fee (Field 39)
                  </p>
                </div>

                <div className="sub-section-title">10th Matriculation Details (Fixed)</div>

                <div className="grid-2">
                  <div className="field-group">
                    <span className="field-label">
                      <span className="q-num">27.</span> 10th School Type{" "}
                      <span className="req">*</span>
                    </span>
                    <div
                      className={`pill-group ${errors.schoolType ? "invalid-group" : ""}`}
                    >
                      {(["Govt.", "Private"] as const).map((opt) => (
                        <label key={opt} className="pill-option">
                          <input
                            type="radio"
                            name="schoolType"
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
                    <span className="field-label">
                      <span className="q-num">28.</span> Board{" "}
                      <span className="req">*</span>
                    </span>
                    <div
                      className={`pill-group pill-compact ${
                        errors.board ? "invalid-group" : ""
                      }`}
                    >
                      {(["PSEB", "CBSE", "ICSE", "Other"] as const).map((opt) => (
                        <label key={opt} className="pill-option">
                          <input
                            type="radio"
                            name="board"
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
                    <label htmlFor="otherBoardName">
                      Specify Board Name <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="otherBoardName"
                      placeholder="Enter your 10th board name"
                      value={data.otherBoardName}
                      className={errors.otherBoardName ? "invalid" : ""}
                      onChange={(e) => updateField("otherBoardName", e.target.value)}
                    />
                    {errors.otherBoardName && (
                      <div className="error-msg">{errors.otherBoardName}</div>
                    )}
                  </div>
                )}

                <div className="field-group">
                  <label htmlFor="schoolName">
                    <span className="q-num">29.</span> 10th School Name{" "}
                    <span className="req">*</span>
                  </label>
                  <input
                    type="text"
                    id="schoolName"
                    placeholder="Full name of 10th school"
                    value={data.schoolName}
                    className={errors.schoolName ? "invalid" : ""}
                    onChange={(e) => updateField("schoolName", e.target.value)}
                  />
                  {errors.schoolName && (
                    <div className="error-msg">{errors.schoolName}</div>
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="schoolAddress">
                    <span className="q-num">30.</span> School Address Line 1{" "}
                    <span className="req">*</span>
                  </label>
                  <input
                    type="text"
                    id="schoolAddress"
                    placeholder="School locality / village / street"
                    value={data.schoolAddress}
                    className={errors.schoolAddress ? "invalid" : ""}
                    onChange={(e) => updateField("schoolAddress", e.target.value)}
                  />
                  {errors.schoolAddress && (
                    <div className="error-msg">{errors.schoolAddress}</div>
                  )}
                </div>

                <div className="grid-3">
                  <div className="field-group">
                    <label htmlFor="schoolDistrict">
                      <span className="q-num">31.</span> District{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="schoolDistrict"
                      placeholder="School district"
                      value={data.schoolDistrict}
                      className={errors.schoolDistrict ? "invalid" : ""}
                      onChange={(e) => updateField("schoolDistrict", e.target.value)}
                    />
                    {errors.schoolDistrict && (
                      <div className="error-msg">{errors.schoolDistrict}</div>
                    )}
                  </div>

                  <div className="field-group">
                    <label htmlFor="schoolState">
                      <span className="q-num">32.</span> State{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="schoolState"
                      list="states-list"
                      placeholder="School state"
                      value={data.schoolState}
                      className={errors.schoolState ? "invalid" : ""}
                      onChange={(e) => updateField("schoolState", e.target.value)}
                    />
                    {errors.schoolState && (
                      <div className="error-msg">{errors.schoolState}</div>
                    )}
                  </div>

                  <div className="field-group">
                    <label htmlFor="schoolPinCode">
                      <span className="q-num">33.</span> PIN Code{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="schoolPinCode"
                      placeholder="6-digit PIN"
                      inputMode="numeric"
                      maxLength={6}
                      value={data.schoolPinCode}
                      className={errors.schoolPinCode ? "invalid" : ""}
                      onChange={(e) =>
                        handleNumericOnly("schoolPinCode", e.target.value)
                      }
                    />
                    {errors.schoolPinCode && (
                      <div className="error-msg">{errors.schoolPinCode}</div>
                    )}
                  </div>
                </div>

                <div className="grid-3">
                  <div className="field-group">
                    <label htmlFor="obtainedMarks">
                      <span className="q-num">34.</span> Obtained Marks{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="number"
                      id="obtainedMarks"
                      placeholder="e.g. 520"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      value={data.obtainedMarks}
                      className={errors.obtainedMarks ? "invalid" : ""}
                      onChange={(e) => {
                        setPercentageManuallyEdited(false);
                        updateField("obtainedMarks", e.target.value);
                      }}
                    />
                    {errors.obtainedMarks && (
                      <div className="error-msg">{errors.obtainedMarks}</div>
                    )}
                  </div>

                  <div className="field-group">
                    <label htmlFor="totalMarks">
                      <span className="q-num">35.</span> Total Marks{" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="number"
                      id="totalMarks"
                      placeholder="e.g. 650"
                      inputMode="decimal"
                      min={1}
                      step="any"
                      value={data.totalMarks}
                      className={errors.totalMarks ? "invalid" : ""}
                      onChange={(e) => {
                        setPercentageManuallyEdited(false);
                        updateField("totalMarks", e.target.value);
                      }}
                    />
                    {errors.totalMarks && (
                      <div className="error-msg">{errors.totalMarks}</div>
                    )}
                  </div>

                  <div className="field-group">
                    <label htmlFor="percentage">
                      <span className="q-num">36.</span> Percentage (%){" "}
                      <span className="req">*</span>
                    </label>
                    <input
                      type="number"
                      id="percentage"
                      placeholder="Auto-calculated"
                      inputMode="decimal"
                      min={0}
                      max={100}
                      step="0.01"
                      value={data.percentage}
                      className={errors.percentage ? "invalid" : ""}
                      onChange={(e) => {
                        setPercentageManuallyEdited(true);
                        updateField("percentage", e.target.value);
                      }}
                    />
                    <span className="field-hint">Auto-filled from marks</span>
                    {errors.percentage && (
                      <div className="error-msg">{errors.percentage}</div>
                    )}
                  </div>
                </div>

                <div className="field-group">
                  <label htmlFor="passingYear">
                    <span className="q-num">37.</span> Year of Passing{" "}
                    <span className="req">*</span>
                  </label>
                  <input
                    type="number"
                    id="passingYear"
                    placeholder="e.g. 2026"
                    inputMode="numeric"
                    min={2000}
                    max={2026}
                    value={data.passingYear}
                    className={errors.passingYear ? "invalid" : ""}
                    onChange={(e) => updateField("passingYear", e.target.value)}
                  />
                  {errors.passingYear && (
                    <div className="error-msg">{errors.passingYear}</div>
                  )}
                </div>

                <hr className="section-divider" />

                <div className="extra-qual-header">
                  <div>
                    <div className="sub-section-title" style={{ margin: 0 }}>
                      <span className="q-num">38.</span> Additional Qualifications{" "}
                      {data.admissionType === "Lateral Entry" ? (
                        <span className="req">*</span>
                      ) : (
                        "(Optional)"
                      )}
                    </div>
                    <p className="field-hint" style={{ margin: "2px 0 0" }}>
                      {data.admissionType === "Lateral Entry"
                        ? "Required for Lateral Entry — Add 12th, ITI, Diploma, or other qualification"
                        : "Add 12th, ITI, Diploma, or any other qualification you have completed"}
                    </p>
                  </div>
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

                {data.extraQualifications.length === 0 ? (
                  <div className="empty-qual-box">
                    No extra qualifications added. Tap <strong>+ Add Qualification</strong>{" "}
                    if you have 12th, ITI, Diploma, or other certificates.
                  </div>
                ) : (
                  <div className="extra-qual-list">
                    {data.extraQualifications.map((qual, idx) => (
                      <div key={qual.id} className="extra-qual-card">
                        <div className="extra-qual-card-head">
                          <strong>Qualification #{idx + 1}</strong>
                          <button
                            type="button"
                            className="btn-text btn-sm"
                            style={{ color: "var(--danger)" }}
                            onClick={() => removeExtraQualification(qual.id)}
                          >
                            ✕ Remove
                          </button>
                        </div>

                        <div className="grid-2">
                          <div className="field-group">
                            <label>Qualification Type</label>
                            <div className="pill-group pill-compact">
                              {(["12th", "ITI", "Diploma", "Certificate", "Other"] as const).map(
                                (t) => (
                                  <label key={t} className="pill-option">
                                    <input
                                      type="radio"
                                      name={`extra-type-${qual.id}`}
                                      checked={qual.qualificationType === t}
                                      onChange={() =>
                                        updateExtraQualification(
                                          qual.id,
                                          "qualificationType",
                                          t
                                        )
                                      }
                                    />
                                    <span>{t}</span>
                                  </label>
                                )
                              )}
                            </div>
                          </div>

                          {qual.qualificationType === "Other" ? (
                            <div className="field-group">
                              <label>
                                Specify Qualification Name <span className="req">*</span>
                              </label>
                              <input
                                type="text"
                                placeholder="e.g. Polytechnic / Skill Course"
                                value={qual.customName}
                                className={
                                  extraQualErrors[qual.id]?.customName ? "invalid" : ""
                                }
                                onChange={(e) =>
                                  updateExtraQualification(
                                    qual.id,
                                    "customName",
                                    e.target.value
                                  )
                                }
                              />
                              {extraQualErrors[qual.id]?.customName && (
                                <div className="error-msg">
                                  {extraQualErrors[qual.id].customName}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="field-group">
                              <label>Stream / Trade / Specialization</label>
                              <input
                                type="text"
                                placeholder="e.g. Non-Medical, Electrician, Draftsman"
                                value={qual.streamOrTrade}
                                onChange={(e) =>
                                  updateExtraQualification(
                                    qual.id,
                                    "streamOrTrade",
                                    e.target.value
                                  )
                                }
                              />
                            </div>
                          )}
                        </div>

                        <div className="grid-2">
                          <div className="field-group">
                            <label>
                              Board / University / Council <span className="req">*</span>
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. PSEB, CBSE, NCVT, PSBTE"
                              value={qual.boardOrUniversity}
                              className={
                                extraQualErrors[qual.id]?.boardOrUniversity
                                  ? "invalid"
                                  : ""
                              }
                              onChange={(e) =>
                                updateExtraQualification(
                                  qual.id,
                                  "boardOrUniversity",
                                  e.target.value
                                )
                              }
                            />
                            {extraQualErrors[qual.id]?.boardOrUniversity && (
                              <div className="error-msg">
                                {extraQualErrors[qual.id].boardOrUniversity}
                              </div>
                            )}
                          </div>

                          <div className="field-group">
                            <label>
                              School / Institute Name <span className="req">*</span>
                            </label>
                            <input
                              type="text"
                              placeholder="Full institute name"
                              value={qual.instituteName}
                              className={
                                extraQualErrors[qual.id]?.instituteName ? "invalid" : ""
                              }
                              onChange={(e) =>
                                updateExtraQualification(
                                  qual.id,
                                  "instituteName",
                                  e.target.value
                                )
                              }
                            />
                            {extraQualErrors[qual.id]?.instituteName && (
                              <div className="error-msg">
                                {extraQualErrors[qual.id].instituteName}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="grid-3">
                          <div className="field-group">
                            <label>
                              Passing Year <span className="req">*</span>
                            </label>
                            <input
                              type="number"
                              placeholder="e.g. 2026"
                              inputMode="numeric"
                              min={2000}
                              max={2026}
                              value={qual.passingYear}
                              className={
                                extraQualErrors[qual.id]?.passingYear ? "invalid" : ""
                              }
                              onChange={(e) =>
                                updateExtraQualification(
                                  qual.id,
                                  "passingYear",
                                  e.target.value
                                )
                              }
                            />
                            {extraQualErrors[qual.id]?.passingYear && (
                              <div className="error-msg">
                                {extraQualErrors[qual.id].passingYear}
                              </div>
                            )}
                          </div>

                          <div className="field-group">
                            <label>Obtained / Max Marks</label>
                            <div className="marks-split">
                              <input
                                type="number"
                                placeholder="Obtained"
                                inputMode="decimal"
                                min={0}
                                value={qual.obtainedMarks}
                                className={
                                  extraQualErrors[qual.id]?.obtainedMarks ? "invalid" : ""
                                }
                                onChange={(e) =>
                                  updateExtraQualification(
                                    qual.id,
                                    "obtainedMarks",
                                    e.target.value
                                  )
                                }
                              />
                              <input
                                type="number"
                                placeholder="Max/Total"
                                inputMode="decimal"
                                min={1}
                                value={qual.totalMarks}
                                className={
                                  extraQualErrors[qual.id]?.totalMarks ? "invalid" : ""
                                }
                                onChange={(e) =>
                                  updateExtraQualification(
                                    qual.id,
                                    "totalMarks",
                                    e.target.value
                                  )
                                }
                              />
                            </div>
                            {(extraQualErrors[qual.id]?.obtainedMarks ||
                              extraQualErrors[qual.id]?.totalMarks) && (
                              <div className="error-msg">
                                {extraQualErrors[qual.id]?.obtainedMarks ||
                                  extraQualErrors[qual.id]?.totalMarks}
                              </div>
                            )}
                          </div>

                          <div className="field-group">
                            <label>Percentage (%)</label>
                            <input
                              type="number"
                              placeholder="Auto / Manual"
                              inputMode="decimal"
                              min={0}
                              max={100}
                              step="0.01"
                              value={qual.percentage}
                              className={
                                extraQualErrors[qual.id]?.percentage ? "invalid" : ""
                              }
                              onChange={(e) =>
                                updateExtraQualification(
                                  qual.id,
                                  "percentage",
                                  e.target.value
                                )
                              }
                            />
                            {extraQualErrors[qual.id]?.percentage && (
                              <div className="error-msg">
                                {extraQualErrors[qual.id].percentage}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <hr className="section-divider" />

                <div className="sub-section-title">Fee Details</div>

                <div className="fee-category-banner">
                  <div>
                    <span className="field-hint" style={{ margin: 0 }}>
                      Selected Fee Category (Field 8):
                    </span>
                    <strong style={{ fontSize: "0.98rem" }}>
                      {data.feeCategory || "Not selected yet"}
                    </strong>
                  </div>
                  <button
                    type="button"
                    className="btn-outline btn-sm"
                    onClick={() => switchTab(0)}
                  >
                    {data.feeCategory ? "Change Category" : "Select in Admission"}
                  </button>
                </div>

                <div className="field-group">
                  <span className="field-label">
                    <span className="q-num">39.</span> Tuition Fees (₹){" "}
                    <span className="req">*</span>
                  </span>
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
                    ).map((opt) => {
                      const allowedFees = getAllowedTuitionFees(data.feeCategory);
                      const disabled = !allowedFees.includes(opt.value);
                      return (
                        <label key={opt.value} className="pill-option">
                          <input
                            type="radio"
                            name="tuitionFees"
                            disabled={disabled}
                            checked={data.tuitionFees === opt.value}
                            onChange={() => updateField("tuitionFees", opt.value)}
                          />
                          <span>{opt.label}</span>
                        </label>
                      );
                    })}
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
              </section>
            )}

            {/* TAB 5: OTHER DETAILS / IDs (40-42) */}
            {currentTab === 4 && (
              <section className="tab-panel active" role="tabpanel">
                <div className="panel-header">
                  <h2>Other Details &amp; IDs</h2>
                  <p>Fields 40–42 · Government identity numbers</p>
                </div>

                <div className="field-group">
                  <label htmlFor="aadhaar">
                    <span className="q-num">40.</span> Aadhaar Number{" "}
                    <span className="req">*</span>
                  </label>
                  <input
                    type="text"
                    id="aadhaar"
                    placeholder="XXXX - XXXX - XXXX"
                    inputMode="numeric"
                    maxLength={18}
                    value={data.aadhaar}
                    className={errors.aadhaar ? "invalid" : ""}
                    onChange={(e) => handleDigits4x3("aadhaar", e.target.value)}
                  />
                  <span className="field-hint">
                    12-digit Aadhaar number (auto-formatted)
                  </span>
                  {errors.aadhaar && <div className="error-msg">{errors.aadhaar}</div>}
                </div>

                <div className="field-group">
                  <label htmlFor="apaarId">
                    <span className="q-num">41.</span> APAAR ID (APPAR ID)
                  </label>
                  <input
                    type="text"
                    id="apaarId"
                    placeholder="XXXX - XXXX - XXXX"
                    inputMode="numeric"
                    maxLength={18}
                    value={data.apaarId}
                    className={errors.apaarId ? "invalid" : ""}
                    onChange={(e) => handleDigits4x3("apaarId", e.target.value)}
                  />
                  <span className="field-hint">
                    12-digit Automated Permanent Academic Account Registry ID (if
                    available)
                  </span>
                  {errors.apaarId && <div className="error-msg">{errors.apaarId}</div>}
                </div>

                <div className="field-group">
                  <label htmlFor="voterCard">
                    <span className="q-num">42.</span> Voter Card Number
                  </label>
                  <input
                    type="text"
                    id="voterCard"
                    placeholder="e.g. ABC1234567 (if available)"
                    maxLength={16}
                    style={{ textTransform: "uppercase" }}
                    value={data.voterCard}
                    onChange={(e) => updateField("voterCard", e.target.value)}
                  />
                  <span className="field-hint">
                    Optional · EPIC number if 18+ and registered
                  </span>
                </div>
              </section>
            )}

            {/* TAB 6: REVIEW & CONFIRM */}
            {currentTab === 5 && (
              <section className="tab-panel active" role="tabpanel">
                <div className="panel-header">
                  <h2>Review &amp; Confirm</h2>
                  <p>Please verify all details carefully before final submission</p>
                </div>

                {missingCount > 0 && (
                  <div className="alert-banner">
                    <strong>Some required fields are incomplete.</strong>{" "}
                    <span>
                      {missingCount} required field(s) still need to be filled. Tap
                      &ldquo;Edit&rdquo; on any section to complete them.
                    </span>
                  </div>
                )}

                {submitError && (
                  <div className="alert-banner error-banner">
                    <strong>Submission Error:</strong> {submitError}
                  </div>
                )}

                <ReviewSummary data={data} onEditTab={switchTab} />

                <div className="declaration-box">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={confirmDeclaration}
                      onChange={(e) => setConfirmDeclaration(e.target.checked)}
                    />
                    <span>
                      I hereby declare that all the details filled in this registration
                      form are true and correct to the best of my knowledge.
                    </span>
                  </label>
                  <p className="field-hint" style={{ marginTop: "8px", marginBottom: 0 }}>
                    You can print or save your official PDF form immediately after final
                    submission.
                  </p>
                </div>
              </section>
            )}

            <datalist id="states-list">
              <option value="Punjab" />
              <option value="Haryana" />
              <option value="Rajasthan" />
              <option value="Himachal Pradesh" />
              <option value="Chandigarh" />
              <option value="Delhi" />
              <option value="Uttar Pradesh" />
              <option value="Jammu and Kashmir" />
              <option value="Uttarakhand" />
            </datalist>
          </form>
        )}
        </main>
      </div>

      {/* Photo Crop Modal */}
      {rawPhotoForCrop && (
        <PhotoCropModal
          imageSrc={rawPhotoForCrop}
          onCancel={() => {
            setRawPhotoForCrop(null);
            if (photoInputRef.current) photoInputRef.current.value = "";
          }}
          onApply={(cropped) => {
            updateField("photoDataUrl", cropped);
            setRawPhotoForCrop(null);
            if (photoInputRef.current) photoInputRef.current.value = "";
            showToast("success", "Passport photo cropped and attached.");
          }}
        />
      )}

      {/* Fixed Full-Width Footer Bar */}
      {!submittedRef && (
        <footer className="bottom-bar">
          <div className="bottom-bar-inner">
            <button
              type="button"
              className="btn-outline"
              disabled={currentTab === 0}
              onClick={() => switchTab(currentTab - 1)}
            >
              ← Previous
            </button>

            <button
              type="button"
              className="btn-text btn-reset"
              title="Reset form"
              onClick={handleReset}
            >
              Reset
            </button>

            {currentTab < 5 ? (
              <button type="button" className="btn-primary" onClick={handleNext}>
                Next →
              </button>
            ) : (
              <button
                type="button"
                className="btn-success"
                disabled={missingCount > 0 || !confirmDeclaration || submitting}
                onClick={handleSubmit}
              >
                {submitting ? "Submitting..." : "Confirm & Submit"}
              </button>
            )}
          </div>
        </footer>
      )}
      </div>

      {/* Reprint Submitted Form by Board Roll Number Modal */}
      {reprintOpen && (
        <div
          className="crop-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Print submitted registration form"
        >
          <div className="crop-modal">
            <div className="crop-modal-head">
              <h3>Print Submitted Form</h3>
              <button
                type="button"
                className="btn-text btn-sm"
                onClick={() => setReprintOpen(false)}
              >
                ✕ Close
              </button>
            </div>

            <div className="reprint-body">
              <p className="field-hint" style={{ marginTop: 0, marginBottom: "12px" }}>
                Enter your <strong>Board Roll Number</strong> to retrieve and print your
                submitted registration form.
              </p>

              <form onSubmit={handleLookupSubmit} className="reprint-search-row">
                <input
                  type="text"
                  placeholder="Enter Board Roll Number (e.g. 261045012)"
                  value={lookupRoll}
                  onChange={(e) => setLookupRoll(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={lookupLoading}
                >
                  {lookupLoading ? (
                    <span className="spinner-inline">
                      <span className="spinner spinner-sm spinner-white" aria-hidden="true" />
                      Searching...
                    </span>
                  ) : (
                    "Find Form"
                  )}
                </button>
              </form>

              {lookupError && (
                <div className="alert-banner error-banner" style={{ marginTop: "12px" }}>
                  {lookupError}
                </div>
              )}

              {lookupRecord && (
                <div className="reprint-result-card">
                  <div className="reprint-result-head">
                    <div>
                      <strong>{lookupRecord.studentName}</strong>
                      <div className="field-hint" style={{ margin: 0 }}>
                        Ref: {lookupRecord.referenceNo} · Board Roll:{" "}
                        {lookupRecord.boardRollNumber}
                      </div>
                    </div>
                    <span className="reprint-status-pill">Submitted</span>
                  </div>
                  <div className="reprint-meta-grid">
                    <div>
                      <span className="review-label">Course</span>
                      <strong>{lookupRecord.courseName}</strong>
                    </div>
                    <div>
                      <span className="review-label">Batch / Year</span>
                      <strong>
                        {lookupRecord.batch} ({lookupRecord.currentYear})
                      </strong>
                    </div>
                  </div>
                  <div style={{ marginTop: "14px", display: "flex", gap: "10px", flexWrap: "wrap" }}>
                    {lookupRecord.canEdit && (
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ flex: 1 }}
                        onClick={() => {
                          loadUnlockedRecordForEdit(lookupRecord);
                          setReprintOpen(false);
                          switchTab(0);
                        }}
                      >
                        Load &amp; Edit Form
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-success"
                      style={{ flex: 1 }}
                      onClick={() => window.print()}
                    >
                      Print / Save Official PDF
                    </button>
                  </div>

                  {lookupCorrectionReq && (
                    <div
                      className={`correction-status-box status-${lookupCorrectionReq.status}`}
                      style={{ marginTop: "12px" }}
                    >
                      <strong>
                        Correction Request Status:{" "}
                        {lookupCorrectionReq.status.toUpperCase()}
                      </strong>
                      <div>Requested: {lookupCorrectionReq.reason}</div>
                      {lookupCorrectionReq.adminRemark && (
                        <div>
                          Message from {lookupCorrectionReq.resolvedBy || "Admin"}:{" "}
                          <strong>{lookupCorrectionReq.adminRemark}</strong>
                        </div>
                      )}
                    </div>
                  )}

                  {!lookupRecord.canEdit &&
                    lookupCorrectionReq?.status !== "pending" && (
                      <div className="correction-request-form" style={{ marginTop: "12px" }}>
                        <textarea
                          rows={2}
                          placeholder="Need to change any detail? Explain the correction needed and send a request to Admin / Class Incharge..."
                          value={correctionReason}
                          onChange={(e) => setCorrectionReason(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn-outline btn-sm"
                          disabled={sendingCorrection}
                          onClick={() =>
                            handleSendCorrectionRequest(lookupRecord.boardRollNumber)
                          }
                        >
                          {sendingCorrection
                            ? "Sending..."
                            : "Send Correction Request"}
                        </button>
                      </div>
                    )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Printable A4 PDF Layout (ONLY available after final submission or lookup) */}
      {(submittedRef || lookupRecord || existingRecord) && (
        <PrintableForm
          data={
            reprintOpen && lookupRecord
              ? lookupRecord
              : submittedRef
                ? data
                : existingRecord || data
          }
          referenceNo={
            reprintOpen && lookupRecord
              ? lookupRecord.referenceNo
              : submittedRef
                ? submittedRef
                : existingRecord?.referenceNo
          }
          submittedAt={
            reprintOpen && lookupRecord
              ? lookupRecord.submittedAt
              : submittedRef
                ? submittedAt
                : existingRecord?.submittedAt
          }
        />
      )}
    </div>
  );
}
