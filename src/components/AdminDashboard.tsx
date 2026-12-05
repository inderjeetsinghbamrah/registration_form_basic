"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PrintableForm } from "@/components/PrintableForm";
import { COURSE_OPTIONS } from "@/lib/validation";
import type { RegistrationRecord } from "@/types/registration";

export function AdminDashboard() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [adminUser, setAdminUser] = useState("");
  const [totpQrUrl, setTotpQrUrl] = useState("");
  const [showQrModal, setShowQrModal] = useState(false);

  // Two-tier login state
  const [loginStep, setLoginStep] = useState<"password" | "totp">("password");
  const [username, setUsername] = useState("superadmin");
  const [password, setPassword] = useState("");
  const [preAuthToken, setPreAuthToken] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  // Dashboard state
  const [students, setStudents] = useState<RegistrationRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "ACTIVE" | "UNLOCKED" | "DISABLED"
  >("ALL");
  const [printStudent, setPrintStudent] = useState<RegistrationRecord | null>(null);
  const [bannerMsg, setBannerMsg] = useState("");

  const fetchStudents = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await fetch("/api/admin/students");
      if (res.status === 401) {
        setAuthenticated(false);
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

  useEffect(() => {
    queueMicrotask(async () => {
      try {
        const res = await fetch("/api/admin/login");
        const json = (await res.json()) as {
          authenticated?: boolean;
          username?: string;
          totpQrUrl?: string;
        };
        if (json.authenticated) {
          setAuthenticated(true);
          setAdminUser(json.username || "superadmin");
          setTotpQrUrl(json.totpQrUrl || "");
          await fetchStudents();
        }
      } finally {
        setAuthChecked(true);
      }
    });
  }, [fetchStudents]);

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
        preAuthToken?: string;
        error?: string;
      };
      if (!res.ok || !json.preAuthToken) {
        setLoginError(json.error || "Invalid credentials.");
        return;
      }
      setPreAuthToken(json.preAuthToken);
      setLoginStep("totp");
      setPassword("");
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
        username?: string;
        error?: string;
      };
      if (!res.ok || !json.authenticated) {
        setLoginError(json.error || "Invalid authenticator code.");
        return;
      }
      setAuthenticated(true);
      setAdminUser(json.username || "superadmin");
      setTotpCode("");
      // Fetch QR URL & students
      const authRes = await fetch("/api/admin/login");
      const authJson = (await authRes.json()) as { totpQrUrl?: string };
      setTotpQrUrl(authJson.totpQrUrl || "");
      await fetchStudents();
    } catch {
      setLoginError("Network error. Please try again.");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/login", { method: "DELETE" });
    setAuthenticated(false);
    setLoginStep("password");
    setStudents([]);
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
        s.referenceNo.toLowerCase().includes(q) ||
        s.studentMobile.includes(q) ||
        s.courseName.toLowerCase().includes(q)
      );
    });
  }, [students, search, courseFilter, statusFilter]);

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
          <p className="field-hint" style={{ textAlign: "center" }}>
            Checking Superadmin session...
          </p>
        </div>
      </div>
    );
  }

  if (!authenticated) {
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
              <h1>Superadmin Login</h1>
              <p className="field-hint" style={{ margin: 0 }}>
                Government Polytechnic College, Bathinda
              </p>
            </div>
          </div>

          <div className="admin-tier-badge">
            {loginStep === "password"
              ? "Tier 1 of 2 · Password Verification"
              : "Tier 2 of 2 · Authenticator 2FA"}
          </div>

          {loginError && (
            <div className="alert-banner error-banner">{loginError}</div>
          )}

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
                <input
                  id="admin-pass"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <button
                type="submit"
                className="btn-primary"
                style={{ width: "100%" }}
                disabled={loginLoading}
              >
                {loginLoading ? "Verifying..." : "Continue to 2FA →"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleTotpSubmit}>
              <p className="field-hint" style={{ marginTop: 0, marginBottom: "12px" }}>
                Enter the 6-digit code from your Authenticator app (Google Authenticator /
                Authy / Microsoft Authenticator).
              </p>
              <div className="field-group">
                <label htmlFor="admin-totp">6-Digit Authenticator Code</label>
                <input
                  id="admin-totp"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="000000"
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

          <div style={{ marginTop: "16px", textAlign: "center" }}>
            <Link href="/" className="field-hint" style={{ textDecoration: "underline" }}>
              ← Back to Student Registration Form
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-wrapper">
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
                <h1>Superadmin Portal</h1>
                <p className="subtitle">
                  Signed in as <strong>{adminUser}</strong> · 2FA Protected
                </p>
              </div>
            </div>

            <div className="admin-header-btns">
              {totpQrUrl && (
                <button
                  type="button"
                  className="header-reprint-btn"
                  onClick={() => setShowQrModal(true)}
                >
                  2FA Setup QR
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

        {/* Filters */}
        <div className="admin-filters">
          <input
            type="text"
            placeholder="Search by Name, Board Roll No., Ref No., Mobile..."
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
            {loadingList ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        {bannerMsg && <div className="alert-banner error-banner">{bannerMsg}</div>}

        {loadingList && students.length === 0 ? (
          <div className="tab-panel">Loading registrations...</div>
        ) : filteredStudents.length === 0 ? (
          <div className="tab-panel">No matching student registrations found.</div>
        ) : (
          <div className="admin-cards-grid">
            {filteredStudents.map((s) => {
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
                          Board Roll: <strong>{s.boardRollNumber}</strong> · Ref:{" "}
                          <strong>{s.referenceNo}</strong>
                        </div>
                      </div>
                    </div>

                    <div className="admin-status-badges">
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
                      className="btn-outline btn-sm"
                      onClick={() => handlePrintStudent(s)}
                    >
                      View / Print PDF
                    </button>

                    {!s.isDisabled && (
                      <button
                        type="button"
                        className="btn-outline btn-sm"
                        disabled={busy}
                        onClick={() =>
                          handleAction(s.referenceNo, s.canEdit ? "lock" : "unlock")
                        }
                      >
                        {s.canEdit ? "Lock Edit" : "Unlock Re-Edit"}
                      </button>
                    )}

                    <button
                      type="button"
                      className="btn-outline btn-sm"
                      disabled={busy}
                      onClick={() =>
                        handleAction(s.referenceNo, s.isDisabled ? "enable" : "disable")
                      }
                    >
                      {s.isDisabled ? "Enable Student" : "Disable Student"}
                    </button>

                    <button
                      type="button"
                      className="btn-danger-outline btn-sm"
                      disabled={busy}
                      onClick={() => handleDelete(s)}
                    >
                      Delete Permanently
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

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
