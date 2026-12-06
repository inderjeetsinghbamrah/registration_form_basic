"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminEditModal } from "@/components/AdminEditModal";
import { PrintableForm } from "@/components/PrintableForm";
import { useToast } from "@/components/ToastProvider";
import { COURSE_OPTIONS } from "@/lib/validation";
import type {
  AssignedClass,
  ClassInchargeUser,
  CorrectionRequest,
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

  // Self-service Change Password modal (Superadmin & Class Incharges)
  const [showChangePassModal, setShowChangePassModal] = useState(false);
  const [cpCurrent, setCpCurrent] = useState("");
  const [cpNew, setCpNew] = useState("");
  const [cpConfirm, setCpConfirm] = useState("");
  const [cpShow, setCpShow] = useState(false);
  const [cpSaving, setCpSaving] = useState(false);
  const [cpError, setCpError] = useState("");

  // Two-tier login state
  const [loginStep, setLoginStep] = useState<"password" | "totp" | "reset_password">(
    "password"
  );
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [preAuthToken, setPreAuthToken] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [newResetPass, setNewResetPass] = useState("");
  const [confirmResetPass, setConfirmResetPass] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  // Dashboard tabs & view mode
  const [activeTab, setActiveTab] = useState<"students" | "incharges">("students");
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");

  // Students state
  const [students, setStudents] = useState<RegistrationRecord[]>([]);
  const [pendingRequests, setPendingRequests] = useState<CorrectionRequest[]>([]);
  const [reviewRequest, setReviewRequest] = useState<CorrectionRequest | null>(null);
  const [reviewRemark, setReviewRemark] = useState("");
  const [resolvingReq, setResolvingReq] = useState(false);
  const [markingRead, setMarkingRead] = useState(false);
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
  const [bannerMsg, setBannerMsg] = useState("");

  // Class Incharge management state (Superadmin only)
  const [incharges, setIncharges] = useState<ClassInchargeUser[]>([]);
  const [newInchargeName, setNewInchargeName] = useState("");
  const [newInchargeUser, setNewInchargeUser] = useState("");
  const [pickCourse, setPickCourse] = useState<string>(COURSE_OPTIONS[0]);
  const [pickYear, setPickYear] = useState<string>("ALL");
  const [pickSem, setPickSem] = useState<string>("ALL");
  const [assignedList, setAssignedList] = useState<AssignedClass[]>([]);
  const [addClassPick, setAddClassPick] = useState<
    Record<number, { courseName: string; currentYear: string; semester: string }>
  >({});
  // Modal for multi-selecting & filtering specific students to map to an incharge
  const [mapModalIncharge, setMapModalIncharge] =
    useState<ClassInchargeUser | null>(null);
  const [mapSearch, setMapSearch] = useState("");
  const [mapCourseFilter, setMapCourseFilter] = useState("ALL");
  const [mapYearFilter, setMapYearFilter] = useState("ALL");
  const [mapSemFilter, setMapSemFilter] = useState("ALL");
  const [selectedMapRefs, setSelectedMapRefs] = useState<string[]>([]);
  const [mapSaving, setMapSaving] = useState(false);

  // Modal for viewing & unmapping currently mapped special students
  const [viewMappedInchargeId, setViewMappedInchargeId] = useState<number | null>(null);
  const [viewMappedSearch, setViewMappedSearch] = useState("");

  const [inchargeSaving, setInchargeSaving] = useState(false);
  const [inchargeMsg, setInchargeMsg] = useState("");
  const { showToast } = useToast();

  const fetchStudents = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await fetch("/api/admin/students");
      if (res.status === 401) {
        setSession(null);
        return;
      }
      const json = (await res.json()) as {
        students?: RegistrationRecord[];
        pendingRequests?: CorrectionRequest[];
      };
      setStudents(json.students || []);
      setPendingRequests(json.pendingRequests || []);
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

  const unreadNotifications = useMemo(() => {
    if (!session) return [];
    return pendingRequests.filter(
      (r) => !r.readByUsers.includes(session.username)
    );
  }, [pendingRequests, session]);

  const pendingByRef = useMemo(() => {
    const map = new Map<string, CorrectionRequest>();
    for (const r of pendingRequests) {
      if (!map.has(r.referenceNo)) {
        map.set(r.referenceNo, r);
      }
    }
    return map;
  }, [pendingRequests]);

  const handleMarkNotificationsRead = async () => {
    if (unreadNotifications.length === 0) return;
    setMarkingRead(true);
    try {
      const res = await fetch("/api/admin/correction-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestIds: unreadNotifications.map((r) => r.id),
        }),
      });
      if (res.ok && session) {
        setPendingRequests((prev) =>
          prev.map((r) =>
            r.readByUsers.includes(session.username)
              ? r
              : { ...r, readByUsers: [...r.readByUsers, session.username] }
          )
        );
        showToast("info", "Notifications marked as read.");
      }
    } catch {
      showToast("error", "Failed to mark notifications read.");
    } finally {
      setMarkingRead(false);
    }
  };

  const handleResolveRequest = async (action: "approve" | "reject") => {
    if (!reviewRequest) return;
    setResolvingReq(true);
    try {
      const res = await fetch("/api/admin/correction-requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: reviewRequest.id,
          action,
          adminRemark: reviewRemark.trim(),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        showToast("error", json.error || "Could not process request.");
        return;
      }
      showToast(
        action === "approve" ? "success" : "info",
        action === "approve"
          ? `Request approved and form unlocked for ${reviewRequest.studentName}.`
          : `Request rejected for ${reviewRequest.studentName}.`
      );
      setReviewRequest(null);
      setReviewRemark("");
      await fetchStudents();
    } catch {
      showToast("error", "Network error while processing request.");
    } finally {
      setResolvingReq(false);
    }
  };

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
        const msg = json.error || "Invalid credentials.";
        setLoginError(msg);
        showToast("error", msg, "Login Failed");
        return;
      }
      if (json.step === "totp_required" && json.preAuthToken) {
        setPreAuthToken(json.preAuthToken);
        setLoginStep("totp");
        setPassword("");
        showToast("info", "Enter your 6-digit authenticator code.", "Tier 2 Verification");
        return;
      }
      if (json.step === "password_reset_required" && json.preAuthToken) {
        setPreAuthToken(json.preAuthToken);
        setLoginStep("reset_password");
        setPassword("");
        showToast("warning", "Please set a new password to continue.", "First-Time Login");
        return;
      }
      if (json.authenticated && json.session) {
        setSession(json.session);
        setPassword("");
        showToast("success", `Welcome, ${json.session.fullName}!`, "Signed In");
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
        step?: string;
        preAuthToken?: string;
        authenticated?: boolean;
        session?: SessionInfo;
        error?: string;
      };
      if (!res.ok) {
        setLoginError(json.error || "Invalid authenticator code.");
        return;
      }
      if (json.step === "password_reset_required" && json.preAuthToken) {
        setPreAuthToken(json.preAuthToken);
        setLoginStep("reset_password");
        setTotpCode("");
        return;
      }
      if (!json.authenticated || !json.session) {
        setLoginError(json.error || "Invalid authenticator code.");
        return;
      }
      setSession(json.session);
      setTotpCode("");
      showToast("success", `Welcome back, ${json.session.fullName}!`, "2FA Verified");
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

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    if (newResetPass.length < 8) {
      setLoginError("New password must be at least 8 characters.");
      return;
    }
    if (newResetPass !== confirmResetPass) {
      setLoginError("Passwords do not match.");
      return;
    }
    setLoginLoading(true);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          step: "reset_password",
          preAuthToken,
          newPassword: newResetPass,
        }),
      });
      const json = (await res.json()) as {
        authenticated?: boolean;
        session?: SessionInfo;
        error?: string;
      };
      if (!res.ok || !json.authenticated || !json.session) {
        setLoginError(json.error || "Failed to reset password.");
        return;
      }
      setSession(json.session);
      setNewResetPass("");
      setConfirmResetPass("");
      showToast("success", "Password updated! Welcome to your portal.", "Password Set");
      await fetchStudents();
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
    showToast("info", "Signed out securely.", "Logged Out");
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setCpError("");
    if (cpNew.length < 8) {
      setCpError("New password must be at least 8 characters.");
      return;
    }
    if (cpNew !== cpConfirm) {
      setCpError("New passwords do not match.");
      return;
    }
    setCpSaving(true);
    try {
      const res = await fetch("/api/admin/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: cpCurrent,
          newPassword: cpNew,
        }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        const msg = json.error || "Failed to update password.";
        setCpError(msg);
        showToast("error", msg, "Password Update Failed");
        return;
      }
      setShowChangePassModal(false);
      setCpCurrent("");
      setCpNew("");
      setCpConfirm("");
      showToast("success", "Your password has been updated successfully.", "Password Changed");
    } catch {
      setCpError("Network error. Please try again.");
    } finally {
      setCpSaving(false);
    }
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
        const msg = json.error || "Action failed.";
        setBannerMsg(msg);
        showToast("error", msg, "Action Failed");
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
      if (action === "unlock") showToast("info", "Student unlocked for re-editing.");
      if (action === "lock") showToast("success", "Student form locked.");
      if (action === "disable") showToast("warning", "Student registration disabled.");
      if (action === "enable") showToast("success", "Student registration enabled.");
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
      showToast(
        "warning",
        `Permanently deleted ${student.studentName}.`,
        "Record Deleted"
      );
    } finally {
      setActionBusy(null);
    }
  };

  const handlePrintStudent = (student: RegistrationRecord) => {
    setPrintStudent(student);
    setTimeout(() => window.print(), 80);
  };

  const availableCourseOptions = useMemo(() => {
    if (!session || session.role === "superadmin") {
      return [...COURSE_OPTIONS];
    }
    const mapped = new Set<string>();
    for (const ac of session.assignedClasses || []) {
      if (ac.courseName) mapped.add(ac.courseName);
    }
    for (const s of students) {
      if (s.courseName) mapped.add(s.courseName);
    }
    const ordered = COURSE_OPTIONS.filter((c) => mapped.has(c));
    for (const c of mapped) {
      if (!ordered.includes(c as (typeof COURSE_OPTIONS)[number])) {
        ordered.push(c as (typeof COURSE_OPTIONS)[number]);
      }
    }
    return ordered;
  }, [session, students]);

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
    showToast("success", `Exported ${filteredStudents.length} student(s) to CSV.`);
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
    showToast("success", `Exported ${filteredStudents.length} student(s) to JSON.`);
  };

  // Class Incharge handlers
  const handleAddAssignedClass = () => {
    const exists = assignedList.some(
      (c) =>
        c.courseName === pickCourse &&
        c.currentYear === pickYear &&
        (c.semester || "ALL") === pickSem
    );
    if (!exists) {
      setAssignedList((prev) => [
        ...prev,
        { courseName: pickCourse, currentYear: pickYear, semester: pickSem },
      ]);
    }
  };

  const isCoveredByClasses = (
    classes: AssignedClass[],
    stu: RegistrationRecord
  ): boolean =>
    classes.some(
      (c) =>
        c.courseName === stu.courseName &&
        (c.currentYear === "ALL" || c.currentYear === stu.currentYear) &&
        (!c.semester || c.semester === "ALL" || c.semester === stu.semester)
    );

  const openMapStudentModal = (user: ClassInchargeUser) => {
    setMapModalIncharge(user);
    setMapSearch("");
    setMapCourseFilter("ALL");
    setMapYearFilter("ALL");
    setMapSemFilter("ALL");
    setSelectedMapRefs([]);
  };

  const mapModalCandidates = useMemo(() => {
    if (!mapModalIncharge) return [];
    const q = mapSearch.trim().toLowerCase();
    const hasFilter =
      q.length > 0 ||
      mapCourseFilter !== "ALL" ||
      mapYearFilter !== "ALL" ||
      mapSemFilter !== "ALL";
    if (!hasFilter) return [];

    return students.filter((stu) => {
      if (isCoveredByClasses(mapModalIncharge.assignedClasses, stu)) return false;
      if ((mapModalIncharge.assignedStudents || []).includes(stu.referenceNo)) {
        return false;
      }
      if (mapCourseFilter !== "ALL" && stu.courseName !== mapCourseFilter) return false;
      if (mapYearFilter !== "ALL" && stu.currentYear !== mapYearFilter) return false;
      if (mapSemFilter !== "ALL" && stu.semester !== mapSemFilter) return false;
      if (!q) return true;
      return (
        stu.studentName.toLowerCase().includes(q) ||
        stu.boardRollNumber.toLowerCase().includes(q) ||
        stu.classRollNumber.toLowerCase().includes(q)
      );
    });
  }, [
    mapModalIncharge,
    students,
    mapSearch,
    mapCourseFilter,
    mapYearFilter,
    mapSemFilter,
  ]);

  const handleConfirmMultiMap = async () => {
    if (!mapModalIncharge || selectedMapRefs.length === 0) return;
    setMapSaving(true);
    try {
      const nextStudents = Array.from(
        new Set([...(mapModalIncharge.assignedStudents || []), ...selectedMapRefs])
      );
      const res = await fetch("/api/admin/incharges", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: mapModalIncharge.id,
          assignedStudents: nextStudents,
        }),
      });
      const json = (await res.json()) as {
        assignedStudents?: string[];
        error?: string;
      };
      if (!res.ok) {
        showToast("error", json.error || "Failed to map students.");
        return;
      }
      setIncharges((prev) =>
        prev.map((u) =>
          u.id === mapModalIncharge.id
            ? { ...u, assignedStudents: json.assignedStudents || nextStudents }
            : u
        )
      );
      showToast(
        "success",
        `Mapped ${selectedMapRefs.length} student(s) to ${mapModalIncharge.fullName}.`
      );
      setMapModalIncharge(null);
    } finally {
      setMapSaving(false);
    }
  };

  const handleUnmapStudentFromIncharge = async (
    user: ClassInchargeUser,
    referenceNo: string
  ) => {
    const nextStudents = (user.assignedStudents || []).filter((r) => r !== referenceNo);
    const res = await fetch("/api/admin/incharges", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: user.id, assignedStudents: nextStudents }),
    });
    if (res.ok) {
      setIncharges((prev) =>
        prev.map((u) =>
          u.id === user.id ? { ...u, assignedStudents: nextStudents } : u
        )
      );
      showToast("info", "Removed special student mapping.");
    }
  };

  const handleAddClassToExistingIncharge = async (user: ClassInchargeUser) => {
    const pick = addClassPick[user.id] || {
      courseName: COURSE_OPTIONS[0],
      currentYear: "ALL",
      semester: "ALL",
    };
    const exists = user.assignedClasses.some(
      (c) =>
        c.courseName === pick.courseName &&
        c.currentYear === pick.currentYear &&
        (c.semester || "ALL") === pick.semester
    );
    if (exists) {
      showToast("info", "This class grouping is already assigned.");
      return;
    }
    const nextClasses = [...user.assignedClasses, pick];
    const res = await fetch("/api/admin/incharges", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: user.id, assignedClasses: nextClasses }),
    });
    const json = (await res.json()) as {
      assignedStudents?: string[];
      removedCount?: number;
    };
    if (res.ok) {
      setIncharges((prev) =>
        prev.map((u) =>
          u.id === user.id
            ? {
                ...u,
                assignedClasses: nextClasses,
                assignedStudents: json.assignedStudents || u.assignedStudents,
              }
            : u
        )
      );
      if (json.removedCount && json.removedCount > 0) {
        showToast(
          "info",
          `Class added & removed ${json.removedCount} redundant special student mapping(s) now covered by class grouping.`,
          "Auto-Cleaned Mappings"
        );
      } else {
        showToast("success", "Class assigned to incharge.");
      }
    }
  };

  const handleRemoveClassFromIncharge = async (
    user: ClassInchargeUser,
    idx: number
  ) => {
    if (user.assignedClasses.length <= 1 && (user.assignedStudents || []).length === 0) {
      showToast("warning", "Incharge must have at least one class or student assigned.");
      return;
    }
    const nextClasses = user.assignedClasses.filter((_, i) => i !== idx);
    const res = await fetch("/api/admin/incharges", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: user.id, assignedClasses: nextClasses }),
    });
    if (res.ok) {
      setIncharges((prev) =>
        prev.map((u) =>
          u.id === user.id ? { ...u, assignedClasses: nextClasses } : u
        )
      );
      showToast("info", "Removed class assignment.");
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
          assignedClasses: assignedList,
        }),
      });
      const json = (await res.json()) as {
        incharge?: ClassInchargeUser;
        defaultPassword?: string;
        error?: string;
      };
      if (!res.ok || !json.incharge) {
        const msg = json.error || "Failed to create Class Incharge.";
        setInchargeMsg(msg);
        showToast("error", msg, "Create Failed");
        return;
      }
      setIncharges((prev) => [json.incharge!, ...prev]);
      setNewInchargeName("");
      setNewInchargeUser("");
      setAssignedList([]);
      const msg = `Created "${json.incharge.username}" with default password "${
        json.defaultPassword || "Welcome@123"
      }" (must reset on first login).`;
      setInchargeMsg(msg);
      showToast("success", msg, "Class Incharge Created");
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
      showToast(
        user.isActive ? "warning" : "success",
        `${user.username} ${user.isActive ? "disabled" : "enabled"}.`
      );
    }
  };

  const handleResetInchargePassword = async (user: ClassInchargeUser) => {
    if (
      !window.confirm(
        `Reset password for "${user.username}" back to default (Welcome@123)? They will be required to change it on next login.`
      )
    ) {
      return;
    }
    const res = await fetch("/api/admin/incharges", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: user.id, resetToDefault: true }),
    });
    if (res.ok) {
      setIncharges((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, mustResetPassword: true } : u))
      );
      const msg = `Password for "${user.username}" reset to default (Welcome@123).`;
      setInchargeMsg(msg);
      showToast("info", msg, "Password Reset");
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
      showToast("warning", `Deleted Class Incharge "${user.username}".`);
    }
  };

  const stats = useMemo(() => {
    const total = filteredStudents.length;
    const disabled = filteredStudents.filter((s) => s.isDisabled).length;
    const unlocked = filteredStudents.filter((s) => !s.isDisabled && s.canEdit).length;
    const active = total - disabled - unlocked;
    return { total, allTotal: students.length, active, unlocked, disabled };
  }, [filteredStudents, students.length]);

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
              ? "Tier 1 · Email & Password Verification"
              : loginStep === "totp"
                ? "Tier 2 · Superadmin Authenticator 2FA"
                : "First-Time Login · Set New Password"}
          </div>

          {loginError && <div className="alert-banner error-banner">{loginError}</div>}

          {loginStep === "password" ? (
            <form onSubmit={handlePasswordSubmit}>
              <div className="field-group">
                <label htmlFor="admin-user">Email ID</label>
                <input
                  id="admin-user"
                  type="email"
                  autoComplete="email"
                  placeholder="Enter your email ID"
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
          ) : loginStep === "totp" ? (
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
          ) : (
            <form onSubmit={handleResetPasswordSubmit}>
              <p className="field-hint" style={{ marginTop: 0, marginBottom: "12px" }}>
                For your security, you must change the default password before accessing
                the Class Incharge portal.
              </p>
              <div className="field-group">
                <label htmlFor="new-reset-pass">New Password (min 8 characters)</label>
                <div className="password-input-wrap">
                  <input
                    id="new-reset-pass"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Enter new strong password"
                    minLength={8}
                    required
                    value={newResetPass}
                    onChange={(e) => setNewResetPass(e.target.value)}
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </div>
              <div className="field-group">
                <label htmlFor="confirm-reset-pass">Confirm New Password</label>
                <input
                  id="confirm-reset-pass"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Re-enter new password"
                  minLength={8}
                  required
                  value={confirmResetPass}
                  onChange={(e) => setConfirmResetPass(e.target.value)}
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
                  disabled={loginLoading}
                >
                  {loginLoading ? "Saving..." : "Set Password & Sign In"}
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
              <button
                type="button"
                className="header-reprint-btn"
                onClick={() => {
                  setCpCurrent("");
                  setCpNew("");
                  setCpConfirm("");
                  setCpError("");
                  setShowChangePassModal(true);
                }}
              >
                Change Password
              </button>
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
            {/* Unread Correction Request Notification Bar */}
            {unreadNotifications.length > 0 && (
              <div className="admin-notif-bar" role="region" aria-label="Correction Request Notifications">
                <div className="admin-notif-head">
                  <div>
                    <strong>
                      🔔 {unreadNotifications.length} New Correction Request
                      {unreadNotifications.length > 1 ? "s" : ""}
                    </strong>
                    <p className="field-hint" style={{ margin: "2px 0 0" }}>
                      Reading clears this notification bar; rows remain flashing{" "}
                      <strong>Action Required</strong> until you Approve or Reject.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-outline"
                    disabled={markingRead}
                    onClick={handleMarkNotificationsRead}
                  >
                    {markingRead ? "Clearing..." : "Mark Notifications Read"}
                  </button>
                </div>
                <div className="admin-notif-list">
                  {unreadNotifications.map((req) => (
                    <div key={req.id} className="admin-notif-item">
                      <div>
                        <strong>{req.studentName}</strong>{" "}
                        <span className="field-hint" style={{ display: "inline" }}>
                          (Board Roll: {req.boardRollNumber})
                        </span>
                        <div className="admin-notif-reason">&ldquo;{req.reason}&rdquo;</div>
                      </div>
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ padding: "6px 12px", fontSize: "0.82rem" }}
                        onClick={() => {
                          setReviewRequest(req);
                          setReviewRemark("");
                        }}
                      >
                        Review
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Stats Row (Filtered Counts) */}
            <div className="admin-stats-grid">
              <div className="admin-stat-card">
                <span className="review-label">
                  {stats.total !== stats.allTotal ? "Matching Students" : "Total Students"}
                </span>
                <strong>
                  {stats.total}
                  {stats.total !== stats.allTotal && (
                    <span className="field-hint" style={{ display: "inline", marginLeft: "6px" }}>
                      / {stats.allTotal}
                    </span>
                  )}
                </strong>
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
                  {availableCourseOptions.map((c) => (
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
                <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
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
                  <span className="field-hint" style={{ margin: 0 }}>
                    Showing <strong>{sortedStudents.length}</strong> of{" "}
                    <strong>{students.length}</strong>
                  </span>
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
                  const pendingReq = pendingByRef.get(s.referenceNo);
                  return (
                    <article
                      key={s.referenceNo}
                      className={`admin-student-card ${s.isDisabled ? "is-disabled" : ""} ${
                        pendingReq ? "needs-action-card" : ""
                      }`}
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

                        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "6px" }}>
                          {s.isDisabled ? (
                            <span className="status-pill pill-danger">Disabled</span>
                          ) : s.canEdit ? (
                            <span className="status-pill pill-info">Unlocked</span>
                          ) : (
                            <span className="status-pill pill-ok">Active</span>
                          )}
                          {pendingReq && (
                            <button
                              type="button"
                              className="action-required-flash"
                              title={`Correction Request: ${pendingReq.reason}`}
                              onClick={() => {
                                setReviewRequest(pendingReq);
                                setReviewRemark("");
                              }}
                            >
                              ⚡ Action Required
                            </button>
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
                      const pendingReq = pendingByRef.get(s.referenceNo);
                      return (
                        <tr
                          key={s.referenceNo}
                          className={`${s.isDisabled ? "row-disabled" : ""} ${
                            pendingReq ? "needs-action-row" : ""
                          }`}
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
                            <div style={{ display: "flex", flexDirection: "column", gap: "4px", alignItems: "flex-start" }}>
                              {s.isDisabled ? (
                                <span className="status-pill pill-danger">Disabled</span>
                              ) : s.canEdit ? (
                                <span className="status-pill pill-info">Unlocked</span>
                              ) : (
                                <span className="status-pill pill-ok">Active</span>
                              )}
                              {pendingReq && (
                                <button
                                  type="button"
                                  className="action-required-flash"
                                  title={`Correction Request: ${pendingReq.reason}`}
                                  onClick={() => {
                                    setReviewRequest(pendingReq);
                                    setReviewRemark("");
                                  }}
                                >
                                  ⚡ Action Required
                                </button>
                              )}
                            </div>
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
                <div className="grid-2">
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
                    <label>Email ID (Username) *</label>
                    <input
                      type="email"
                      required
                      placeholder="e.g. incharge@gpcb.edu.in"
                      value={newInchargeUser}
                      onChange={(e) => setNewInchargeUser(e.target.value.toLowerCase())}
                    />
                  </div>
                </div>
                <div className="alert-banner" style={{ marginBottom: "14px" }}>
                  <strong>Default Password:</strong> <code>Welcome@123</code> will be
                  assigned automatically. The Class Incharge will be forced to reset it on
                  their first login.
                </div>

                <div className="sub-section-title">Assign Classes *</div>
                <div className="assign-class-row assign-class-row-4">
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
                  <select
                    value={pickSem}
                    onChange={(e) => setPickSem(e.target.value)}
                  >
                    <option value="ALL">All Semesters</option>
                    {["1", "2", "3", "4", "5", "6"].map((sem) => (
                      <option key={sem} value={sem}>
                        Sem {sem}
                      </option>
                    ))}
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
                      <span
                        key={`${c.courseName}-${c.currentYear}-${c.semester || "ALL"}`}
                        className="assigned-pill"
                      >
                        {c.courseName} ({c.currentYear}
                        {c.semester && c.semester !== "ALL"
                          ? ` · Sem ${c.semester}`
                          : ""}
                        )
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
                            Email: <strong>{u.username}</strong>
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                          {u.mustResetPassword && (
                            <span className="status-pill pill-info">Reset Pending</span>
                          )}
                          <span
                            className={`status-pill ${u.isActive ? "pill-ok" : "pill-danger"}`}
                          >
                            {u.isActive ? "Active" : "Disabled"}
                          </span>
                        </div>
                      </div>

                      <div className="assigned-pills">
                        {u.assignedClasses.map((c, cIdx) => (
                          <span
                            key={`${c.courseName}-${c.currentYear}-${c.semester || "ALL"}`}
                            className="assigned-pill"
                          >
                            {c.courseName} ({c.currentYear}
                            {c.semester && c.semester !== "ALL"
                              ? ` · Sem ${c.semester}`
                              : ""}
                            )
                            <button
                              type="button"
                              title="Remove class"
                              onClick={() => handleRemoveClassFromIncharge(u, cIdx)}
                            >
                              ✕
                            </button>
                          </span>
                        ))}
                      </div>

                      {/* Add Class to Existing Incharge */}
                      <div className="incharge-inline-map">
                        <select
                          value={
                            addClassPick[u.id]?.courseName || COURSE_OPTIONS[0]
                          }
                          onChange={(e) =>
                            setAddClassPick((prev) => ({
                              ...prev,
                              [u.id]: {
                                courseName: e.target.value,
                                currentYear: prev[u.id]?.currentYear || "ALL",
                                semester: prev[u.id]?.semester || "ALL",
                              },
                            }))
                          }
                        >
                          {COURSE_OPTIONS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                        <select
                          value={addClassPick[u.id]?.currentYear || "ALL"}
                          onChange={(e) =>
                            setAddClassPick((prev) => ({
                              ...prev,
                              [u.id]: {
                                courseName:
                                  prev[u.id]?.courseName || COURSE_OPTIONS[0],
                                currentYear: e.target.value,
                                semester: prev[u.id]?.semester || "ALL",
                              },
                            }))
                          }
                        >
                          <option value="ALL">All Years</option>
                          <option value="1st Year">1st Year</option>
                          <option value="2nd Year">2nd Year</option>
                          <option value="3rd Year">3rd Year</option>
                        </select>
                        <select
                          value={addClassPick[u.id]?.semester || "ALL"}
                          onChange={(e) =>
                            setAddClassPick((prev) => ({
                              ...prev,
                              [u.id]: {
                                courseName:
                                  prev[u.id]?.courseName || COURSE_OPTIONS[0],
                                currentYear: prev[u.id]?.currentYear || "ALL",
                                semester: e.target.value,
                              },
                            }))
                          }
                        >
                          <option value="ALL">All Sem</option>
                          {["1", "2", "3", "4", "5", "6"].map((sem) => (
                            <option key={sem} value={sem}>
                              Sem {sem}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="btn-outline btn-sm"
                          onClick={() => handleAddClassToExistingIncharge(u)}
                        >
                          + Class
                        </button>
                      </div>

                      {/* Special Individual Student Mapping (Compact Buttons -> Modal) */}
                      <div className="special-map-box">
                        <div className="special-map-head">
                          <span className="field-hint" style={{ margin: 0 }}>
                            <strong>Special Mapped Students:</strong>{" "}
                            <strong>{(u.assignedStudents || []).length}</strong>
                          </span>
                          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                            {(u.assignedStudents || []).length > 0 && (
                              <button
                                type="button"
                                className="btn-outline btn-sm"
                                onClick={() => {
                                  setViewMappedSearch("");
                                  setViewMappedInchargeId(u.id);
                                }}
                              >
                                View / Unmap ({(u.assignedStudents || []).length})
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn-outline btn-sm"
                              onClick={() => openMapStudentModal(u)}
                            >
                              + Map Students
                            </button>
                          </div>
                        </div>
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
                          className="btn-outline btn-sm"
                          onClick={() => handleResetInchargePassword(u)}
                        >
                          Reset Password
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

      {/* Complete 42-Field Edit Student Modal */}
      {editStudent && (
        <AdminEditModal
          student={editStudent}
          onClose={() => setEditStudent(null)}
          onSaved={(updated) => {
            setStudents((prev) =>
              prev.map((s) => (s.referenceNo === updated.referenceNo ? updated : s))
            );
            setEditStudent(null);
          }}
        />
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

      {/* View & Unmap Mapped Students Modal */}
      {viewMappedInchargeId !== null && (() => {
        const activeUser = incharges.find((x) => x.id === viewMappedInchargeId);
        if (!activeUser) return null;
        const q = viewMappedSearch.trim().toLowerCase();
        const mappedList = (activeUser.assignedStudents || [])
          .map((refNo) => ({
            refNo,
            stu: students.find((s) => s.referenceNo === refNo) || null,
          }))
          .filter(({ refNo, stu }) => {
            if (!q) return true;
            if (!stu) return refNo.toLowerCase().includes(q);
            return (
              stu.studentName.toLowerCase().includes(q) ||
              stu.boardRollNumber.toLowerCase().includes(q) ||
              stu.classRollNumber.toLowerCase().includes(q) ||
              stu.courseName.toLowerCase().includes(q)
            );
          });

        return (
          <div
            className="crop-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="View and unmap mapped students"
          >
            <div className="crop-modal" style={{ maxWidth: "640px" }}>
              <div className="crop-modal-head">
                <div>
                  <h3 style={{ margin: 0 }}>
                    Mapped Students · {activeUser.fullName}
                  </h3>
                  <span className="field-hint" style={{ margin: 0 }}>
                    {(activeUser.assignedStudents || []).length} special student(s) mapped
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-text btn-sm"
                  onClick={() => setViewMappedInchargeId(null)}
                >
                  ✕ Close
                </button>
              </div>

              <div className="map-modal-body">
                <input
                  type="text"
                  placeholder="Filter mapped students by Name, Roll No., Course..."
                  value={viewMappedSearch}
                  onChange={(e) => setViewMappedSearch(e.target.value)}
                  style={{ marginBottom: "12px", minHeight: "40px", fontSize: "0.9rem" }}
                />

                {mappedList.length === 0 ? (
                  <div className="empty-qual-box">No mapped students found.</div>
                ) : (
                  <div className="map-candidates-list">
                    {mappedList.map(({ refNo, stu }) => (
                      <div key={refNo} className="map-candidate-row">
                        {stu?.photoDataUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={stu.photoDataUrl}
                            alt={stu.studentName}
                            className="admin-table-avatar"
                          />
                        ) : (
                          <div className="admin-table-avatar admin-avatar-fallback">
                            {(stu?.studentName || refNo).slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <strong>{stu?.studentName || refNo}</strong>
                          <div className="field-hint" style={{ margin: 0 }}>
                            {stu?.classRollNumber || "—"} · Board:{" "}
                            <strong>{stu?.boardRollNumber || "—"}</strong>
                          </div>
                          {stu && (
                            <div className="field-hint" style={{ margin: 0 }}>
                              {stu.courseName} · {stu.currentYear}
                              {stu.semester && stu.semester !== "N/A"
                                ? ` · Sem ${stu.semester}`
                                : ""}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          className="btn-danger-outline btn-sm"
                          onClick={() =>
                            handleUnmapStudentFromIncharge(activeUser, refNo)
                          }
                        >
                          Unmap
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="crop-modal-foot">
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setViewMappedInchargeId(null)}
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Multi-Select Filterable Map Students Modal */}
      {mapModalIncharge && (
        <div
          className="crop-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Map specific students to class incharge"
        >
          <div className="crop-modal" style={{ maxWidth: "680px" }}>
            <div className="crop-modal-head">
              <div>
                <h3 style={{ margin: 0 }}>
                  Map Students to {mapModalIncharge.fullName}
                </h3>
                <span className="field-hint" style={{ margin: 0 }}>
                  Filter students and select multiple to map (excludes students already in
                  assigned classes)
                </span>
              </div>
              <button
                type="button"
                className="btn-text btn-sm"
                onClick={() => setMapModalIncharge(null)}
              >
                ✕ Close
              </button>
            </div>

            <div className="map-modal-body">
              <div className="map-modal-filters">
                <input
                  type="text"
                  placeholder="Search Name, Board Roll, Class Roll..."
                  value={mapSearch}
                  onChange={(e) => setMapSearch(e.target.value)}
                />
                <select
                  value={mapCourseFilter}
                  onChange={(e) => setMapCourseFilter(e.target.value)}
                >
                  <option value="ALL">All Courses</option>
                  {COURSE_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  value={mapYearFilter}
                  onChange={(e) => setMapYearFilter(e.target.value)}
                >
                  <option value="ALL">All Years</option>
                  <option value="1st Year">1st Year</option>
                  <option value="2nd Year">2nd Year</option>
                  <option value="3rd Year">3rd Year</option>
                </select>
                <select
                  value={mapSemFilter}
                  onChange={(e) => setMapSemFilter(e.target.value)}
                >
                  <option value="ALL">All Sem</option>
                  {["1", "2", "3", "4", "5", "6", "N/A"].map((sem) => (
                    <option key={sem} value={sem}>
                      {sem === "N/A" ? "Annual (N/A)" : `Sem ${sem}`}
                    </option>
                  ))}
                </select>
              </div>

              {mapSearch.trim() === "" &&
              mapCourseFilter === "ALL" &&
              mapYearFilter === "ALL" &&
              mapSemFilter === "ALL" ? (
                <div className="empty-qual-box" style={{ marginTop: "12px" }}>
                  Enter a search term or choose a Course / Year / Semester filter above to
                  view matching students.
                </div>
              ) : mapModalCandidates.length === 0 ? (
                <div className="empty-qual-box" style={{ marginTop: "12px" }}>
                  No unmapped students match these filters.
                </div>
              ) : (
                <>
                  <div className="map-select-bar">
                    <span className="field-hint" style={{ margin: 0 }}>
                      {mapModalCandidates.length} matching ·{" "}
                      <strong>{selectedMapRefs.length}</strong> selected
                    </span>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button
                        type="button"
                        className="btn-text btn-xs"
                        onClick={() =>
                          setSelectedMapRefs(
                            mapModalCandidates.map((s) => s.referenceNo)
                          )
                        }
                      >
                        Select All
                      </button>
                      {selectedMapRefs.length > 0 && (
                        <button
                          type="button"
                          className="btn-text btn-xs"
                          onClick={() => setSelectedMapRefs([])}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="map-candidates-list">
                    {mapModalCandidates.map((stu) => {
                      const checked = selectedMapRefs.includes(stu.referenceNo);
                      return (
                        <label
                          key={stu.referenceNo}
                          className={`map-candidate-row ${checked ? "is-selected" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setSelectedMapRefs((prev) =>
                                e.target.checked
                                  ? [...prev, stu.referenceNo]
                                  : prev.filter((r) => r !== stu.referenceNo)
                              );
                            }}
                          />
                          {stu.photoDataUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={stu.photoDataUrl}
                              alt={stu.studentName}
                              className="admin-table-avatar"
                            />
                          ) : (
                            <div className="admin-table-avatar admin-avatar-fallback">
                              {stu.studentName.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <strong>{stu.studentName}</strong>
                            <div className="field-hint" style={{ margin: 0 }}>
                              {stu.classRollNumber || "—"} · Board:{" "}
                              <strong>{stu.boardRollNumber}</strong>
                            </div>
                            <div className="field-hint" style={{ margin: 0 }}>
                              {stu.courseName} · {stu.currentYear}
                              {stu.semester && stu.semester !== "N/A"
                                ? ` · Sem ${stu.semester}`
                                : ""}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            <div className="crop-modal-foot">
              <button
                type="button"
                className="btn-outline"
                onClick={() => setMapModalIncharge(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={selectedMapRefs.length === 0 || mapSaving}
                onClick={handleConfirmMultiMap}
              >
                {mapSaving
                  ? "Mapping..."
                  : `Map Selected (${selectedMapRefs.length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Self-Service Change Password Modal (All Users) */}
      {showChangePassModal && (
        <div
          className="crop-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Change your password"
        >
          <div className="crop-modal" style={{ maxWidth: "430px" }}>
            <div className="crop-modal-head">
              <h3>Change Password</h3>
              <button
                type="button"
                className="btn-text btn-sm"
                onClick={() => setShowChangePassModal(false)}
              >
                ✕ Close
              </button>
            </div>

            <form onSubmit={handleChangeOwnPassword} style={{ padding: "16px 18px" }}>
              {cpError && <div className="alert-banner error-banner">{cpError}</div>}

              <div className="field-group">
                <label htmlFor="cp-current">Current Password *</label>
                <div className="password-input-wrap">
                  <input
                    id="cp-current"
                    type={cpShow ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={cpCurrent}
                    onChange={(e) => setCpCurrent(e.target.value)}
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setCpShow((v) => !v)}
                    aria-label={cpShow ? "Hide password" : "Show password"}
                  >
                    {cpShow ? (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                        <line x1="1" y1="1" x2="23" y2="23" />
                      </svg>
                    ) : (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>

              <div className="field-group">
                <label htmlFor="cp-new">New Password (min 8 chars) *</label>
                <input
                  id="cp-new"
                  type={cpShow ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={cpNew}
                  onChange={(e) => setCpNew(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label htmlFor="cp-confirm">Confirm New Password *</label>
                <input
                  id="cp-confirm"
                  type={cpShow ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={cpConfirm}
                  onChange={(e) => setCpConfirm(e.target.value)}
                />
              </div>

              <div className="crop-modal-foot" style={{ padding: "10px 0 0", background: "none" }}>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setShowChangePassModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={cpSaving}>
                  {cpSaving ? "Updating..." : "Update Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Review Student Correction Request Modal */}
      {reviewRequest && (
        <div
          className="crop-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-req-title"
          onClick={() => !resolvingReq && setReviewRequest(null)}
        >
          <div
            className="crop-modal-card"
            style={{ maxWidth: "520px" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="crop-modal-head">
              <h3 id="review-req-title">Review Correction Request</h3>
              <button
                type="button"
                className="crop-close-btn"
                onClick={() => !resolvingReq && setReviewRequest(null)}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <div className="crop-modal-body" style={{ padding: "18px", display: "grid", gap: "12px" }}>
              <div>
                <div className="review-label">Student</div>
                <strong>{reviewRequest.studentName}</strong>{" "}
                <span className="field-hint" style={{ display: "inline" }}>
                  (Board Roll: {reviewRequest.boardRollNumber} · Ref: {reviewRequest.referenceNo})
                </span>
              </div>

              <div className="correction-status-box status-pending" style={{ margin: 0 }}>
                <strong>Student&apos;s Requested Change:</strong>
                <p style={{ margin: "4px 0 0" }}>{reviewRequest.reason}</p>
              </div>

              <div className="field-group">
                <label htmlFor="review-remark">
                  Message / Remark to Student (Optional — shown when student checks status)
                </label>
                <textarea
                  id="review-remark"
                  rows={3}
                  maxLength={500}
                  placeholder="e.g., Form unlocked for 24 hours — please update your DOB and re-submit. / Rejected: attached proof does not match."
                  value={reviewRemark}
                  onChange={(e) => setReviewRemark(e.target.value)}
                />
              </div>

              <div
                className="crop-modal-foot"
                style={{ padding: "8px 0 0", background: "none", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}
              >
                <button
                  type="button"
                  className="btn-outline"
                  disabled={resolvingReq}
                  onClick={() => setReviewRequest(null)}
                >
                  Cancel
                </button>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn-danger"
                    disabled={resolvingReq}
                    onClick={() => handleResolveRequest("reject")}
                  >
                    {resolvingReq ? "Processing..." : "Reject Request"}
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={resolvingReq}
                    onClick={() => handleResolveRequest("approve")}
                  >
                    {resolvingReq ? "Processing..." : "Accept & Unlock Form"}
                  </button>
                </div>
              </div>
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
