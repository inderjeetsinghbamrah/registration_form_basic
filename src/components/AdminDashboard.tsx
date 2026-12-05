"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PrintableForm } from "@/components/PrintableForm";
import { COURSE_OPTIONS } from "@/lib/validation";
import type {
  AssignedClass,
  ClassInchargeUser,
  RegistrationRecord,
} from "@/types/registration";

interface SessionInfo {
  username: string;
  fullName: string;
  role: "superadmin" | "incharge";
  assignedClasses: AssignedClass[];
}

function escapeCsvCell(val: unknown): string {
  let str = String(val ?? "");
  // Prevent CSV formula injection in Excel/Sheets
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function AdminDashboard() {
  const [authChecked, setAuthChecked] = useState(false);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [totpQrUrl, setTotpQrUrl] = useState("");
  const [showQrModal, setShowQrModal] = useState(false);

  // Two-tier login state
  const [loginStep, setLoginStep] = useState<"password" | "totp">("password");
  const [username, setUsername] = useState("superadmin");
  const [password, setPassword] = useState("");
  const [preAuthToken, setPreAuthToken] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  // Dashboard tabs & view mode
  const [activeTab, setActiveTab] = useState<"students" | "incharges">("students");
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");

  // Students state
  const [students, setStudents] = useState<RegistrationRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "ACTIVE" | "UNLOCKED" | "DISABLED"
  >("ALL");
  const [sortBy, setSortBy] = useState<
    "submittedAt" | "studentName" | "boardRollNumber" | "courseName" | "currentYear" | "status"
  >("submittedAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [printStudent, setPrintStudent] = useState<RegistrationRecord | null>(null);
  const [editStudent, setEditStudent] = useState<RegistrationRecord | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [bannerMsg, setBannerMsg] = useState("");

  // Class Incharge management state (Superadmin only)
  const [incharges, setIncharges] = useState<ClassInchargeUser[]>([]);
  const [newInchargeName, setNewInchargeName] = useState("");
  const [newInchargeUser, setNewInchargeUser] = useState("");
  const [newInchargePass, setNewInchargePass] = useState("");
  const [pickCourse, setPickCourse] = useState<string>(COURSE_OPTIONS[0]);
  const [pickYear, setPickYear] = useState<string>("ALL");
  const [assignedList, setAssignedList] = useState<AssignedClass[]>([]);
  const [inchargeSaving, setInchargeSaving] = useState(false);
  const [inchargeMsg, setInchargeMsg] = useState("");

  const fetchStudents = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await fetch("/api/admin/students");
      if (res.status === 401) {
        setSession(null);
        return;
      }
      const json = (await res.json()) as { students?: RegistrationRecord[] };
      setStudents(json.students || []);
    } catch {
      setBannerMsg("Failed to load student list.");
    } finally {
      setLoadingList(false);
    }
  }, []);

  const fetchIncharges = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/incharges");
      if (!res.ok) return;
      const json = (await res.json()) as { incharges?: ClassInchargeUser[] };
      setIncharges(json.incharges || []);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    queueMicrotask(async () => {
      try {
        const res = await fetch("/api/admin/login");
        const json = (await res.json()) as {
          authenticated?: boolean;
          session?: SessionInfo;
          totpQrUrl?: string;
        };
        if (json.authenticated && json.session) {
          setSession(json.session);
          setTotpQrUrl(json.totpQrUrl || "");
          await fetchStudents();
          if (json.session.role === "superadmin") {
            await fetchIncharges();
          }
        }
      } finally {
        setAuthChecked(true);
      }
    });
  }, [fetchStudents, fetchIncharges]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setLoginLoading(true);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: "password", username, password }),
      });
      const json = (await res.json()) as {
        step?: string;
        preAuthToken?: string;
        authenticated?: boolean;
        session?: SessionInfo;
        error?: string;
      };
      if (!res.ok) {
        setLoginError(json.error || "Invalid credentials.");
        return;
      }
      if (json.step === "totp_required" && json.preAuthToken) {
        setPreAuthToken(json.preAuthToken);
        setLoginStep("totp");
        setPassword("");
        return;
      }
      if (json.authenticated && json.session) {
        setSession(json.session);
        setPassword("");
        await fetchStudents();
      }
    } catch {
      setLoginError("Network error. Please try again.");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleTotpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setLoginLoading(true);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: "totp", preAuthToken, code: totpCode }),
      });
      const json = (await res.json()) as {
        authenticated?: boolean;
        session?: SessionInfo;
        error?: string;
      };
      if (!res.ok || !json.authenticated || !json.session) {
        setLoginError(json.error || "Invalid authenticator code.");
        return;
      }
      setSession(json.session);
      setTotpCode("");
      const authRes = await fetch("/api/admin/login");
      const authJson = (await authRes.json()) as { totpQrUrl?: string };
      setTotpQrUrl(authJson.totpQrUrl || "");
      await fetchStudents();
      await fetchIncharges();
    } catch {
      setLoginError("Network error. Please try again.");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/login", { method: "DELETE" });
    setSession(null);
    setLoginStep("password");
    setStudents([]);
    setIncharges([]);
  };

  const handleAction = async (
    referenceNo: string,
    action: "unlock" | "lock" | "disable" | "enable"
  ) => {
    setActionBusy(referenceNo);
    setBannerMsg("");
    try {
      const res = await fetch("/api/admin/students", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ referenceNo, action }),
      });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        setBannerMsg(json.error || "Action failed.");
        return;
      }
      setStudents((prev) =>
        prev.map((s) => {
          if (s.referenceNo !== referenceNo) return s;
          if (action === "unlock") return { ...s, canEdit: true };
          if (action === "lock") return { ...s, canEdit: false };
          if (action === "disable") return { ...s, isDisabled: true, canEdit: false };
          return { ...s, isDisabled: false };
        })
      );
    } finally {
      setActionBusy(null);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editStudent) return;
    setEditSaving(true);
    setBannerMsg("");
    try {
      const res = await fetch("/api/admin/students", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referenceNo: editStudent.referenceNo,
          updates: {
            studentName: editStudent.studentName,
            fatherName: editStudent.fatherName,
            motherName: editStudent.motherName,
            courseName: editStudent.courseName,
            batch: editStudent.batch,
            admissionType: editStudent.admissionType,
            currentYear: editStudent.currentYear,
            semester: editStudent.semester,
            classRollNumber: editStudent.classRollNumber,
            boardRollNumber: editStudent.boardRollNumber,
            feeCategory: editStudent.feeCategory,
            tuitionFees: editStudent.tuitionFees,
            studentMobile: editStudent.studentMobile,
            fatherMobile: editStudent.fatherMobile,
            email: editStudent.email,
            district: editStudent.district,
            state: editStudent.state,
            pinCode: editStudent.pinCode,
            aadhaar: editStudent.aadhaar,
          },
        }),
      });
      const json = (await res.json()) as {
        student?: RegistrationRecord;
        error?: string;
      };
      if (!res.ok || !json.student) {
        setBannerMsg(json.error || "Failed to update student.");
        return;
      }
      setStudents((prev) =>
        prev.map((s) =>
          s.referenceNo === json.student!.referenceNo ? json.student! : s
        )
      );
      setEditStudent(null);
    } finally {
      setEditSaving(false);
    }
  };

  const handleDelete = async (student: RegistrationRecord) => {
    const confirmed = window.confirm(
      `PERMANENTLY DELETE ${student.studentName} (${student.boardRollNumber} / ${student.referenceNo})?\n\nThis action cannot be undone.`
    );
    if (!confirmed) return;

    setActionBusy(student.referenceNo);
    setBannerMsg("");
    try {
      const res = await fetch("/api/admin/students", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ referenceNo: student.referenceNo }),
      });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        setBannerMsg(json.error || "Failed to delete student.");
        return;
      }
      setStudents((prev) =>
        prev.filter((s) => s.referenceNo !== student.referenceNo)
      );
    } finally {
      setActionBusy(null);
    }
  };

  const handlePrintStudent = (student: RegistrationRecord) => {
    setPrintStudent(student);
    setTimeout(() => window.print(), 80);
  };

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (courseFilter !== "ALL" && s.courseName !== courseFilter) return false;
      if (statusFilter === "DISABLED" && !s.isDisabled) return false;
      if (statusFilter === "UNLOCKED" && (!s.canEdit || s.isDisabled)) return false;
      if (statusFilter === "ACTIVE" && (s.isDisabled || s.canEdit)) return false;
      if (!q) return true;
      return (
        s.studentName.toLowerCase().includes(q) ||
        s.boardRollNumber.toLowerCase().includes(q) ||
        s.classRollNumber.toLowerCase().includes(q) ||
        s.referenceNo.toLowerCase().includes(q) ||
        s.studentMobile.includes(q) ||
        s.courseName.toLowerCase().includes(q)
      );
    });
  }, [students, search, courseFilter, statusFilter]);

  const sortedStudents = useMemo(() => {
    const getStatusRank = (s: RegistrationRecord) =>
      s.isDisabled ? 2 : s.canEdit ? 1 : 0;

    return [...filteredStudents].sort((a, b) => {
      let cmp = 0;
      if (sortBy === "status") {
        cmp = getStatusRank(a) - getStatusRank(b);
      } else {
        const valA = String(a[sortBy] || "").toLowerCase();
        const valB = String(b[sortBy] || "").toLowerCase();
        cmp = valA.localeCompare(valB, undefined, { numeric: true });
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [filteredStudents, sortBy, sortDir]);

  const toggleSort = (
    col: "submittedAt" | "studentName" | "boardRollNumber" | "courseName" | "currentYear" | "status"
  ) => {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir("asc");
    }
  };

  const renderSortArrow = (
    col: "submittedAt" | "studentName" | "boardRollNumber" | "courseName" | "currentYear" | "status"
  ) => {
    if (sortBy !== col) return " ↕";
    return sortDir === "asc" ? " ↑" : " ↓";
  };

  const handleExportCsv = () => {
    const headers = [
      "Reference No",
      "Submitted At",
      "Status",
      "Academic Year",
      "Batch",
      "Course Name",
      "Admission Type",
      "Current Year",
      "Semester",
      "Class Roll No",
      "Board Roll No",
      "Admission Date",
      "Counselling Round",
      "Fee Category",
      "Tuition Fees",
      "Student Name",
      "DOB",
      "Father Name",
      "Mother Name",
      "Gender",
      "Category",
      "Student Mobile",
      "Email",
      "Annual Income",
      "Occupation",
      "Father Mobile",
      "Mother Mobile",
      "Region",
      "Address Line 1",
      "Village/Town",
      "Tehsil",
      "District",
      "State",
      "PIN Code",
      "10th School Type",
      "10th Board",
      "10th School Name",
      "Obtained Marks",
      "Total Marks",
      "Percentage",
      "Passing Year",
      "Aadhaar",
      "APAAR ID",
      "Voter Card",
    ];

    const rows = filteredStudents.map((s) => [
      s.referenceNo,
      s.submittedAt,
      s.isDisabled ? "Disabled" : s.canEdit ? "Unlocked" : "Active",
      s.academicYear,
      s.batch,
      s.courseName,
      s.admissionType,
      s.currentYear,
      s.semester,
      s.classRollNumber,
      s.boardRollNumber,
      s.admissionDate,
      s.counsellingRound,
      s.feeCategory,
      s.tuitionFees,
      s.studentName,
      s.dob,
      s.fatherName,
      s.motherName,
      s.gender,
      s.category,
      s.studentMobile,
      s.email,
      s.annualIncome,
      s.occupation,
      s.fatherMobile,
      s.motherMobile,
      s.region,
      s.addressLine1,
      s.villageTown,
      s.tehsil,
      s.district,
      s.state,
      s.pinCode,
      s.schoolType,
      s.board === "Other" ? s.otherBoardName : s.board,
      s.schoolName,
      s.obtainedMarks,
      s.totalMarks,
      s.percentage,
      s.passingYear,
      s.aadhaar,
      s.apaarId,
      s.voterCard,
    ]);

    const csvContent = [headers, ...rows]
      .map((r) => r.map(escapeCsvCell).join(","))
      .join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gpcb-students-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(filteredStudents, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gpcb-students-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Class Incharge handlers
  const handleAddAssignedClass = () => {
    const exists = assignedList.some(
      (c) => c.courseName === pickCourse && c.currentYear === pickYear
    );
    if (!exists) {
      setAssignedList((prev) => [
        ...prev,
        { courseName: pickCourse, currentYear: pickYear },
      ]);
    }
  };

  const handleCreateIncharge = async (e: React.FormEvent) => {
    e.preventDefault();
    setInchargeMsg("");
    setInchargeSaving(true);
    try {
      const res = await fetch("/api/admin/incharges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: newInchargeName,
          username: newInchargeUser,
          password: newInchargePass,
          assignedClasses: assignedList,
        }),
      });
      const json = (await res.json()) as {
        incharge?: ClassInchargeUser;
        error?: string;
      };
      if (!res.ok || !json.incharge) {
        setInchargeMsg(json.error || "Failed to create Class Incharge.");
        return;
      }
      setIncharges((prev) => [json.incharge!, ...prev]);
      setNewInchargeName("");
      setNewInchargeUser("");
      setNewInchargePass("");
      setAssignedList([]);
      setInchargeMsg(`Created Class Incharge "${json.incharge.username}".`);
    } finally {
      setInchargeSaving(false);
    }
  };

  const handleToggleIncharge = async (user: ClassInchargeUser) => {
    const res = await fetch("/api/admin/incharges", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: user.id, isActive: !user.isActive }),
    });
    if (res.ok) {
      setIncharges((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, isActive: !u.isActive } : u))
      );
    }
  };

  const handleDeleteIncharge = async (user: ClassInchargeUser) => {
    if (!window.confirm(`Delete Class Incharge "${user.fullName}" (${user.username})?`)) {
      return;
    }
    const res = await fetch("/api/admin/incharges", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: user.id }),
    });
    if (res.ok) {
      setIncharges((prev) => prev.filter((u) => u.id !== user.id));
    }
  };

  const stats = useMemo(() => {
    const total = students.length;
    const disabled = students.filter((s) => s.isDisabled).length;
    const unlocked = students.filter((s) => !s.isDisabled && s.canEdit).length;
    const active = total - disabled - unlocked;
    return { total, active, unlocked, disabled };
  }, [students]);

  if (!authChecked) {
    return (
      <div className="admin-login-shell">
        <div className="admin-login-card">
          <div className="loading-box">
            <span className="spinner" aria-hidden="true" />
            <span>Checking admin session...</span>
          </div>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="admin-login-shell">
        <div className="admin-login-card">
          <div className="admin-login-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/college-logo.png"
              alt="College Logo"
              className="header-logo"
            />
            <div>
              <h1>Admin &amp; Incharge Login</h1>
              <p className="field-hint" style={{ margin: 0 }}>
                Government Polytechnic College, Bathinda
              </p>
            </div>
          </div>

          <div className="admin-tier-badge">
            {loginStep === "password"
              ? "Tier 1 · Credentials Verification"
              : "Tier 2 · Superadmin Authenticator 2FA"}
          </div>

          {loginError && <div className="alert-banner error-banner">{loginError}</div>}

          {loginStep === "password" ? (
            <form onSubmit={handlePasswordSubmit}>
              <div className="field-group">
                <label htmlFor="admin-user">Username</label>
                <input
                  id="admin-user"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
              <div className="field-group">
                <label htmlFor="admin-pass">Password</label>
                <div className="password-input-wrap">
                  <input
                    id="admin-pass"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    title={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? (
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                        <line x1="1" y1="1" x2="23" y2="23" />
                      </svg>
                    ) : (
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                className="btn-primary"
                style={{ width: "100%" }}
                disabled={loginLoading}
              >
                {loginLoading ? "Verifying..." : "Sign In →"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleTotpSubmit}>
              <p className="field-hint" style={{ marginTop: 0, marginBottom: "12px" }}>
                Enter the 6-digit code from your Authenticator app.
              </p>
              <div className="field-group">
                <label htmlFor="admin-totp">6-Digit Authenticator Code</label>
                <input
                  id="admin-totp"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="000000"
                  className="totp-input"
                  autoFocus
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                />
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => {
                    setLoginStep("password");
                    setLoginError("");
                  }}
                >
                  ← Back
                </button>
                <button
                  type="submit"
                  className="btn-success"
                  style={{ flex: 1 }}
                  disabled={loginLoading || totpCode.length !== 6}
                >
                  {loginLoading ? "Verifying..." : "Verify & Login"}
                </button>
              </div>
            </form>
          )}

          <div className="admin-login-footer">
            <Link href="/" className="admin-back-link">
              ← Back to Student Registration Form
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-wrapper admin-page-wrapper">
      <header className="college-header">
        <div className="header-container">
          <div className="header-top-row">
            <div className="header-brand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/college-logo.png"
                alt="College Logo"
                className="header-logo"
              />
              <div>
                <h1>
                  {session.role === "superadmin"
                    ? "Superadmin Portal"
                    : "Class Incharge Portal"}
                </h1>
                <p className="subtitle">
                  Signed in as <strong>{session.fullName}</strong> (
                  {session.role === "superadmin"
                    ? "2FA Protected"
                    : `${session.assignedClasses.length} Assigned Class(es)`}
                  )
                </p>
              </div>
            </div>

            <div className="admin-header-btns">
              {session.role === "superadmin" && totpQrUrl && (
                <button
                  type="button"
                  className="header-reprint-btn"
                  onClick={() => setShowQrModal(true)}
                >
                  2FA QR
                </button>
              )}
              <Link href="/" className="header-reprint-btn">
                Student Form
              </Link>
              <button
                type="button"
                className="header-reprint-btn"
                onClick={handleLogout}
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="app-shell admin-main">
        {/* Admin Section Tabs */}
        {session.role === "superadmin" && (
          <div className="admin-subnav">
            <button
              type="button"
              className={`tab-btn ${activeTab === "students" ? "active" : ""}`}
              onClick={() => setActiveTab("students")}
            >
              Students ({students.length})
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === "incharges" ? "active" : ""}`}
              onClick={() => setActiveTab("incharges")}
            >
              Class Incharges ({incharges.length})
            </button>
          </div>
        )}

        {activeTab === "students" ? (
          <>
            {/* Stats Row */}
            <div className="admin-stats-grid">
              <div className="admin-stat-card">
                <span className="review-label">Total Students</span>
                <strong>{stats.total}</strong>
              </div>
              <div className="admin-stat-card">
                <span className="review-label">Active (Locked)</span>
                <strong style={{ color: "var(--success)" }}>{stats.active}</strong>
              </div>
              <div className="admin-stat-card">
                <span className="review-label">Unlocked for Edit</span>
                <strong style={{ color: "var(--primary)" }}>{stats.unlocked}</strong>
              </div>
              <div className="admin-stat-card">
                <span className="review-label">Disabled</span>
                <strong style={{ color: "var(--danger)" }}>{stats.disabled}</strong>
              </div>
            </div>

            {/* Filters + View Mode + Export */}
            <div className="admin-toolbar-card">
              <div className="admin-filters">
                <input
                  type="text"
                  placeholder="Search Name, Board Roll, Ref No., Mobile..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <select
                  value={courseFilter}
                  onChange={(e) => setCourseFilter(e.target.value)}
                >
                  <option value="ALL">All Courses</option>
                  {COURSE_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(
                      e.target.value as "ALL" | "ACTIVE" | "UNLOCKED" | "DISABLED"
                    )
                  }
                >
                  <option value="ALL">All Statuses</option>
                  <option value="ACTIVE">Active (Locked)</option>
                  <option value="UNLOCKED">Unlocked for Edit</option>
                  <option value="DISABLED">Disabled</option>
                </select>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={fetchStudents}
                  disabled={loadingList}
                >
                  {loadingList ? "..." : "Refresh"}
                </button>
              </div>

              <div className="admin-toolbar-actions">
                <div className="crop-mode-group" role="group" aria-label="Display mode">
                  <button
                    type="button"
                    className={`crop-mode-btn ${viewMode === "cards" ? "active" : ""}`}
                    onClick={() => setViewMode("cards")}
                  >
                    Cards View
                  </button>
                  <button
                    type="button"
                    className={`crop-mode-btn ${viewMode === "table" ? "active" : ""}`}
                    onClick={() => setViewMode("table")}
                  >
                    Table View
                  </button>
                </div>

                <div className="admin-export-btns">
                  <button
                    type="button"
                    className="btn-outline btn-sm"
                    onClick={handleExportCsv}
                    disabled={filteredStudents.length === 0}
                  >
                    Export CSV
                  </button>
                  <button
                    type="button"
                    className="btn-outline btn-sm"
                    onClick={handleExportJson}
                    disabled={filteredStudents.length === 0}
                  >
                    Export JSON
                  </button>
                </div>
              </div>
            </div>

            {bannerMsg && <div className="alert-banner error-banner">{bannerMsg}</div>}

            {loadingList && students.length === 0 ? (
              <div className="tab-panel loading-box">
                <span className="spinner" aria-hidden="true" />
                <span>Loading registrations...</span>
              </div>
            ) : sortedStudents.length === 0 ? (
              <div className="tab-panel">No matching student registrations found.</div>
            ) : viewMode === "cards" ? (
              <div className="admin-cards-grid">
                {sortedStudents.map((s) => {
                  const busy = actionBusy === s.referenceNo;
                  return (
                    <article
                      key={s.referenceNo}
                      className={`admin-student-card ${s.isDisabled ? "is-disabled" : ""}`}
                    >
                      <div className="admin-student-top">
                        <div className="admin-student-identity">
                          {s.photoDataUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={s.photoDataUrl}
                              alt={s.studentName}
                              className="admin-student-avatar"
                            />
                          ) : (
                            <div className="admin-student-avatar admin-avatar-fallback">
                              {s.studentName.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <h3>{s.studentName}</h3>
                            <div className="field-hint" style={{ margin: 0 }}>
                              <strong>{s.classRollNumber || "—"}</strong> · Board Roll:{" "}
                              <strong>{s.boardRollNumber}</strong>
                            </div>
                          </div>
                        </div>

                        <div>
                          {s.isDisabled ? (
                            <span className="status-pill pill-danger">Disabled</span>
                          ) : s.canEdit ? (
                            <span className="status-pill pill-info">Unlocked</span>
                          ) : (
                            <span className="status-pill pill-ok">Active</span>
                          )}
                        </div>
                      </div>

                      <div className="admin-student-meta">
                        <div>
                          <span className="review-label">Course &amp; Batch</span>
                          <strong>
                            {s.courseName} ({s.batch || "—"})
                          </strong>
                        </div>
                        <div>
                          <span className="review-label">Year / Sem / Type</span>
                          <strong>
                            {s.currentYear || "—"} ·{" "}
                            {s.courseName === "D-Pharmacy"
                              ? "Annual"
                              : `Sem ${s.semester || "—"}`}{" "}
                            · {s.admissionType}
                          </strong>
                        </div>
                        <div>
                          <span className="review-label">Mobile / Email</span>
                          <strong>
                            +91 {s.studentMobile} · {s.email}
                          </strong>
                        </div>
                        <div>
                          <span className="review-label">Fee Category / Tuition</span>
                          <strong>
                            {s.feeCategory} (
                            {s.tuitionFees === "nil" ? "NIL" : `₹${s.tuitionFees}`})
                          </strong>
                        </div>
                      </div>

                      <div className="admin-student-actions">
                        <button
                          type="button"
                          className="icon-action-btn"
                          data-tooltip="View / Print PDF"
                          title="View / Print PDF"
                          aria-label="View / Print PDF"
                          onClick={() => handlePrintStudent(s)}
                        >
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <polyline points="6 9 6 2 18 2 18 9" />
                            <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                            <rect x="6" y="14" width="12" height="8" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          className="icon-action-btn"
                          data-tooltip="Edit Student Details"
                          title="Edit Student Details"
                          aria-label="Edit Student Details"
                          onClick={() => setEditStudent(s)}
                        >
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                          </svg>
                        </button>
                        {!s.isDisabled && (
                          <button
                            type="button"
                            className={`icon-action-btn ${s.canEdit ? "is-active-info" : ""}`}
                            data-tooltip={s.canEdit ? "Lock Re-Edit" : "Unlock for Re-Edit"}
                            title={s.canEdit ? "Lock Re-Edit" : "Unlock for Re-Edit"}
                            aria-label={s.canEdit ? "Lock Re-Edit" : "Unlock for Re-Edit"}
                            disabled={busy}
                            onClick={() =>
                              handleAction(s.referenceNo, s.canEdit ? "lock" : "unlock")
                            }
                          >
                            {s.canEdit ? (
                              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                              </svg>
                            ) : (
                              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                                <path d="M7 11V7a5 5 0 0 1 9.9-1" />
                              </svg>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          className={`icon-action-btn ${s.isDisabled ? "is-active-ok" : ""}`}
                          data-tooltip={s.isDisabled ? "Enable Student" : "Disable Student"}
                          title={s.isDisabled ? "Enable Student" : "Disable Student"}
                          aria-label={s.isDisabled ? "Enable Student" : "Disable Student"}
                          disabled={busy}
                          onClick={() =>
                            handleAction(
                              s.referenceNo,
                              s.isDisabled ? "enable" : "disable"
                            )
                          }
                        >
                          {s.isDisabled ? (
                            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                              <polyline points="22 4 12 14.01 9 11.01" />
                            </svg>
                          ) : (
                            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <circle cx="12" cy="12" r="10" />
                              <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
                            </svg>
                          )}
                        </button>
                        <button
                          type="button"
                          className="icon-action-btn is-danger"
                          data-tooltip="Delete Permanently"
                          title="Delete Permanently"
                          aria-label="Delete Permanently"
                          disabled={busy}
                          onClick={() => handleDelete(s)}
                        >
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                            <line x1="10" y1="11" x2="10" y2="17" />
                            <line x1="14" y1="11" x2="14" y2="17" />
                          </svg>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th className="sortable-th" onClick={() => toggleSort("studentName")}>
                        Student{renderSortArrow("studentName")}
                      </th>
                      <th className="sortable-th" onClick={() => toggleSort("boardRollNumber")}>
                        Board Roll{renderSortArrow("boardRollNumber")}
                      </th>
                      <th className="sortable-th" onClick={() => toggleSort("courseName")}>
                        Course / Batch{renderSortArrow("courseName")}
                      </th>
                      <th className="sortable-th" onClick={() => toggleSort("currentYear")}>
                        Year / Sem{renderSortArrow("currentYear")}
                      </th>
                      <th>Mobile</th>
                      <th>Fee</th>
                      <th className="sortable-th" onClick={() => toggleSort("status")}>
                        Status{renderSortArrow("status")}
                      </th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedStudents.map((s) => {
                      const busy = actionBusy === s.referenceNo;
                      return (
                        <tr
                          key={s.referenceNo}
                          className={s.isDisabled ? "row-disabled" : ""}
                        >
                          <td>
                            <div className="admin-student-identity">
                              {s.photoDataUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={s.photoDataUrl}
                                  alt={s.studentName}
                                  className="admin-table-avatar"
                                />
                              ) : (
                                <div className="admin-table-avatar admin-avatar-fallback">
                                  {s.studentName.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <div>
                                <strong>{s.studentName}</strong>
                                <div className="field-hint" style={{ margin: 0 }}>
                                  {s.classRollNumber || "—"}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>{s.boardRollNumber}</td>
                          <td>
                            {s.courseName}
                            <div className="field-hint" style={{ margin: 0 }}>
                              {s.batch || "—"}
                            </div>
                          </td>
                          <td>
                            {s.currentYear || "—"} ·{" "}
                            {s.courseName === "D-Pharmacy"
                              ? "Annual"
                              : `Sem ${s.semester || "—"}`}
                          </td>
                          <td>+91 {s.studentMobile}</td>
                          <td>
                            {s.feeCategory} (
                            {s.tuitionFees === "nil" ? "NIL" : `₹${s.tuitionFees}`})
                          </td>
                          <td>
                            {s.isDisabled ? (
                              <span className="status-pill pill-danger">Disabled</span>
                            ) : s.canEdit ? (
                              <span className="status-pill pill-info">Unlocked</span>
                            ) : (
                              <span className="status-pill pill-ok">Active</span>
                            )}
                          </td>
                          <td>
                            <div className="table-action-btns">
                              <button
                                type="button"
                                className="icon-action-btn icon-sm"
                                data-tooltip="View / Print PDF"
                                title="View / Print PDF"
                                aria-label="View / Print PDF"
                                onClick={() => handlePrintStudent(s)}
                              >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <polyline points="6 9 6 2 18 2 18 9" />
                                  <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                                  <rect x="6" y="14" width="12" height="8" />
                                </svg>
                              </button>
                              <button
                                type="button"
                                className="icon-action-btn icon-sm"
                                data-tooltip="Edit Student Details"
                                title="Edit Student Details"
                                aria-label="Edit Student Details"
                                onClick={() => setEditStudent(s)}
                              >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                                </svg>
                              </button>
                              {!s.isDisabled && (
                                <button
                                  type="button"
                                  className={`icon-action-btn icon-sm ${s.canEdit ? "is-active-info" : ""}`}
                                  data-tooltip={s.canEdit ? "Lock Re-Edit" : "Unlock for Re-Edit"}
                                  title={s.canEdit ? "Lock Re-Edit" : "Unlock for Re-Edit"}
                                  aria-label={s.canEdit ? "Lock Re-Edit" : "Unlock for Re-Edit"}
                                  disabled={busy}
                                  onClick={() =>
                                    handleAction(
                                      s.referenceNo,
                                      s.canEdit ? "lock" : "unlock"
                                    )
                                  }
                                >
                                  {s.canEdit ? (
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                                    </svg>
                                  ) : (
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                                      <path d="M7 11V7a5 5 0 0 1 9.9-1" />
                                    </svg>
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                className={`icon-action-btn icon-sm ${s.isDisabled ? "is-active-ok" : ""}`}
                                data-tooltip={s.isDisabled ? "Enable Student" : "Disable Student"}
                                title={s.isDisabled ? "Enable Student" : "Disable Student"}
                                aria-label={s.isDisabled ? "Enable Student" : "Disable Student"}
                                disabled={busy}
                                onClick={() =>
                                  handleAction(
                                    s.referenceNo,
                                    s.isDisabled ? "enable" : "disable"
                                  )
                                }
                              >
                                {s.isDisabled ? (
                                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                                    <polyline points="22 4 12 14.01 9 11.01" />
                                  </svg>
                                ) : (
                                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <circle cx="12" cy="12" r="10" />
                                    <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
                                  </svg>
                                )}
                              </button>
                              <button
                                type="button"
                                className="icon-action-btn icon-sm is-danger"
                                data-tooltip="Delete Permanently"
                                title="Delete Permanently"
                                aria-label="Delete Permanently"
                                disabled={busy}
                                onClick={() => handleDelete(s)}
                              >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <polyline points="3 6 5 6 21 6" />
                                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                                  <line x1="10" y1="11" x2="10" y2="17" />
                                  <line x1="14" y1="11" x2="14" y2="17" />
                                </svg>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : (
          /* CLASS INCHARGES MANAGEMENT (Superadmin Only) */
          <div className="incharge-layout">
            <div className="tab-panel">
              <div className="panel-header">
                <h2>Create Class Incharge</h2>
                <p>Assign one or more courses &amp; years to a Class Incharge</p>
              </div>

              {inchargeMsg && <div className="alert-banner">{inchargeMsg}</div>}

              <form onSubmit={handleCreateIncharge}>
                <div className="grid-3">
                  <div className="field-group">
                    <label>Full Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Prof. Harpreet Singh"
                      value={newInchargeName}
                      onChange={(e) => setNewInchargeName(e.target.value)}
                    />
                  </div>
                  <div className="field-group">
                    <label>Username *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. cse_incharge"
                      value={newInchargeUser}
                      onChange={(e) => setNewInchargeUser(e.target.value.toLowerCase())}
                    />
                  </div>
                  <div className="field-group">
                    <label>Password (min 8 chars) *</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      placeholder="Strong password"
                      value={newInchargePass}
                      onChange={(e) => setNewInchargePass(e.target.value)}
                    />
                  </div>
                </div>

                <div className="sub-section-title">Assign Classes *</div>
                <div className="assign-class-row">
                  <select
                    value={pickCourse}
                    onChange={(e) => setPickCourse(e.target.value)}
                  >
                    {COURSE_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={pickYear}
                    onChange={(e) => setPickYear(e.target.value)}
                  >
                    <option value="ALL">All Years</option>
                    <option value="1st Year">1st Year</option>
                    <option value="2nd Year">2nd Year</option>
                    <option value="3rd Year">3rd Year</option>
                  </select>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={handleAddAssignedClass}
                  >
                    + Add Class
                  </button>
                </div>

                {assignedList.length > 0 && (
                  <div className="assigned-pills">
                    {assignedList.map((c, idx) => (
                      <span key={`${c.courseName}-${c.currentYear}`} className="assigned-pill">
                        {c.courseName} ({c.currentYear})
                        <button
                          type="button"
                          onClick={() =>
                            setAssignedList((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div style={{ marginTop: "14px" }}>
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={inchargeSaving || assignedList.length === 0}
                  >
                    {inchargeSaving ? "Creating..." : "Create Class Incharge"}
                  </button>
                </div>
              </form>
            </div>

            <div className="tab-panel" style={{ marginTop: "16px" }}>
              <div className="panel-header">
                <h2>Existing Class Incharges</h2>
                <p>Class Incharges can view, edit, unlock, disable, or delete their assigned students</p>
              </div>

              {incharges.length === 0 ? (
                <p className="field-hint">No Class Incharges created yet.</p>
              ) : (
                <div className="admin-cards-grid">
                  {incharges.map((u) => (
                    <div key={u.id} className="admin-student-card">
                      <div className="admin-student-top">
                        <div>
                          <h3 style={{ margin: 0 }}>{u.fullName}</h3>
                          <div className="field-hint" style={{ margin: 0 }}>
                            Username: <strong>{u.username}</strong>
                          </div>
                        </div>
                        <span
                          className={`status-pill ${u.isActive ? "pill-ok" : "pill-danger"}`}
                        >
                          {u.isActive ? "Active" : "Disabled"}
                        </span>
                      </div>

                      <div className="assigned-pills">
                        {u.assignedClasses.map((c) => (
                          <span
                            key={`${c.courseName}-${c.currentYear}`}
                            className="assigned-pill"
                          >
                            {c.courseName} ({c.currentYear})
                          </span>
                        ))}
                      </div>

                      <div className="admin-student-actions">
                        <button
                          type="button"
                          className="btn-outline btn-sm"
                          onClick={() => handleToggleIncharge(u)}
                        >
                          {u.isActive ? "Disable" : "Enable"}
                        </button>
                        <button
                          type="button"
                          className="btn-danger-outline btn-sm"
                          onClick={() => handleDeleteIncharge(u)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Edit Student Modal */}
      {editStudent && (
        <div
          className="crop-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Edit student registration"
        >
          <div className="crop-modal" style={{ maxWidth: "680px" }}>
            <div className="crop-modal-head">
              <h3>Edit Student ({editStudent.referenceNo})</h3>
              <button
                type="button"
                className="btn-text btn-sm"
                onClick={() => setEditStudent(null)}
              >
                ✕ Close
              </button>
            </div>

            <form
              onSubmit={handleSaveEdit}
              style={{ padding: "16px", overflowY: "auto", maxHeight: "78vh" }}
            >
              <div className="grid-2">
                <div className="field-group">
                  <label>Student Name</label>
                  <input
                    type="text"
                    required
                    value={editStudent.studentName}
                    onChange={(e) =>
                      setEditStudent({ ...editStudent, studentName: e.target.value })
                    }
                  />
                </div>
                <div className="field-group">
                  <label>Board Roll Number</label>
                  <input
                    type="text"
                    required
                    value={editStudent.boardRollNumber}
                    onChange={(e) =>
                      setEditStudent({ ...editStudent, boardRollNumber: e.target.value })
                    }
                  />
                </div>
                <div className="field-group">
                  <label>Father&apos;s Name</label>
                  <input
                    type="text"
                    required
                    value={editStudent.fatherName}
                    onChange={(e) =>
                      setEditStudent({ ...editStudent, fatherName: e.target.value })
                    }
                  />
                </div>
                <div className="field-group">
                  <label>Mother&apos;s Name</label>
                  <input
                    type="text"
                    required
                    value={editStudent.motherName}
                    onChange={(e) =>
                      setEditStudent({ ...editStudent, motherName: e.target.value })
                    }
                  />
                </div>
                <div className="field-group">
                  <label>Course Name</label>
                  <select
                    value={editStudent.courseName}
                    onChange={(e) =>
                      setEditStudent({ ...editStudent, courseName: e.target.value })
                    }
                  >
                    {COURSE_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field-group">
                  <label>Current Year</label>
                  <select
                    value={editStudent.currentYear}
                    onChange={(e) =>
                      setEditStudent({ ...editStudent, currentYear: e.target.value })
                    }
                  >
                    <option value="1st Year">1st Year</option>
                    <option value="2nd Year">2nd Year</option>
                    <option value="3rd Year">3rd Year</option>
                  </select>
                </div>
                <div className="field-group">
                  <label>Student Mobile</label>
                  <input
                    type="tel"
                    maxLength={10}
                    value={editStudent.studentMobile}
                    onChange={(e) =>
                      setEditStudent({
                        ...editStudent,
                        studentMobile: e.target.value.replace(/\D/g, ""),
                      })
                    }
                  />
                </div>
                <div className="field-group">
                  <label>Email</label>
                  <input
                    type="email"
                    value={editStudent.email}
                    onChange={(e) =>
                      setEditStudent({ ...editStudent, email: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="crop-modal-foot" style={{ padding: "12px 0 0", background: "none" }}>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setEditStudent(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={editSaving}>
                  {editSaving ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2FA QR Code Modal */}
      {showQrModal && totpQrUrl && (
        <div
          className="crop-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="2FA Authenticator QR Code"
        >
          <div className="crop-modal" style={{ maxWidth: "360px" }}>
            <div className="crop-modal-head">
              <h3>2FA Authenticator QR</h3>
              <button
                type="button"
                className="btn-text btn-sm"
                onClick={() => setShowQrModal(false)}
              >
                ✕ Close
              </button>
            </div>
            <div style={{ padding: "18px", textAlign: "center" }}>
              <p className="field-hint" style={{ marginTop: 0 }}>
                Scan this QR code in Google Authenticator, Microsoft Authenticator, or
                Authy.
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={totpQrUrl}
                alt="2FA QR Code"
                width={200}
                height={200}
                style={{ borderRadius: "8px", border: "1px solid var(--border-light)" }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Printable A4 PDF for selected student */}
      {printStudent && (
        <PrintableForm
          data={printStudent}
          referenceNo={printStudent.referenceNo}
          submittedAt={printStudent.submittedAt}
        />
      )}
    </div>
  );
}
