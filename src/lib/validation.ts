import type {
  ExtraQualification,
  RegistrationField,
  RegistrationFormData,
} from "@/types/registration";

export const COURSE_OPTIONS = [
  "Architectural Assistantship",
  "Civil Engineering",
  "Computer Science and Engineering",
  "Electrical Engineering",
  "Electronics and Communication Engineering",
  "Information Technology",
  "Mechanical Engineering",
  "Mechanical Engineering (Production)",
  "D-Pharmacy",
] as const;

export function getCurrentAcademicYear(date: Date = new Date()): string {
  const currentYear = date.getFullYear();
  const month = date.getMonth(); // 0 = Jan, 5 = Jun, 6 = Jul, 11 = Dec
  if (month >= 6) {
    return `${currentYear}-${currentYear + 1}`;
  }
  return `${currentYear - 1}-${currentYear}`;
}

export function getBatchOptions(
  courseName: string,
  year?: number | null
): string[] {
  if (year === null) return [];
  const y = typeof year === "number" ? year : new Date().getFullYear();
  if (courseName === "D-Pharmacy") {
    // 2-year annual diploma batches
    return [`${y - 1}-${y + 1}`, `${y}-${y + 2}`];
  }
  // 3-year diploma batches (e.g., for 2026: 2024-2027, 2025-2028, 2026-2029)
  return [`${y - 2}-${y + 1}`, `${y - 1}-${y + 2}`, `${y}-${y + 3}`];
}

export function isLateralEntryAllowed(courseName: string): boolean {
  return (
    courseName !== "Architectural Assistantship" && courseName !== "D-Pharmacy"
  );
}

export function getAllowedTuitionFees(
  feeCategory: string
): Array<"11000" | "3300" | "2200" | "1100" | "nil"> {
  switch (feeCategory) {
    case "Full Fees":
    case "PM Scholarship":
      return ["11000"];
    case "CM Scholarship":
      return ["3300", "2200", "1100", "nil"];
    case "Fee Waiver":
      return ["nil"];
    default:
      return ["11000", "3300", "2200", "1100", "nil"];
  }
}

export function normalizeTuitionFeeForCategory(
  feeCategory: string,
  currentFee: RegistrationFormData["tuitionFees"]
): RegistrationFormData["tuitionFees"] {
  if (feeCategory === "Full Fees" || feeCategory === "PM Scholarship") {
    return "11000";
  }
  if (feeCategory === "Fee Waiver") {
    return "nil";
  }
  if (feeCategory === "CM Scholarship" && currentFee === "11000") {
    return "";
  }
  return currentFee;
}

export function getYearOptions(
  courseName: string,
  admissionType: string
): string[] {
  if (courseName === "D-Pharmacy") {
    return ["1st Year", "2nd Year"];
  }
  if (admissionType === "Lateral Entry") {
    return ["2nd Year", "3rd Year"];
  }
  return ["1st Year", "2nd Year", "3rd Year"];
}

export function getSemesterOptions(
  courseName: string,
  admissionType: string,
  currentYear: string
): string[] {
  if (courseName === "D-Pharmacy") {
    return [];
  }
  if (currentYear === "1st Year") {
    return admissionType === "Lateral Entry" ? [] : ["1", "2"];
  }
  if (currentYear === "2nd Year") {
    return ["3", "4"];
  }
  if (currentYear === "3rd Year") {
    return ["5", "6"];
  }
  return admissionType === "Lateral Entry"
    ? ["3", "4", "5", "6"]
    : ["1", "2", "3", "4", "5", "6"];
}

export const INITIAL_FORM_DATA: RegistrationFormData = {
  photoDataUrl: "",
  academicYear: "",
  batch: "",
  courseName: "Architectural Assistantship",
  admissionType: "",
  currentYear: "",
  semester: "",
  classRollNumber: "",
  boardRollNumber: "",
  admissionDate: "",
  counsellingRound: "",
  feeCategory: "",
  studentName: "",
  dob: "",
  fatherName: "",
  motherName: "",
  gender: "",
  category: "",
  studentMobile: "",
  email: "",
  annualIncome: "",
  occupation: "",
  fatherMobile: "",
  motherMobile: "",
  region: "",
  addressLine1: "",
  villageTown: "",
  tehsil: "",
  district: "",
  state: "Punjab",
  pinCode: "",
  schoolType: "",
  board: "",
  otherBoardName: "",
  schoolName: "",
  schoolAddress: "",
  schoolDistrict: "",
  schoolState: "Punjab",
  schoolPinCode: "",
  obtainedMarks: "",
  totalMarks: "",
  percentage: "",
  passingYear: "",
  otherQualification: "None",
  otherQualificationDetail: "",
  extraQualifications: [],
  tuitionFees: "",
  aadhaar: "",
  apaarId: "",
  voterCard: "",
};

export const TAB_NAMES = [
  "Admission",
  "Personal",
  "Address",
  "Qualifications & Fees",
  "IDs",
  "Review",
] as const;

export const TAB_FIELDS: RegistrationField[][] = [
  [
    "photoDataUrl",
    "academicYear",
    "batch",
    "courseName",
    "admissionType",
    "currentYear",
    "semester",
    "classRollNumber",
    "boardRollNumber",
    "admissionDate",
    "counsellingRound",
    "feeCategory",
  ],
  [
    "studentName",
    "dob",
    "fatherName",
    "motherName",
    "gender",
    "category",
    "studentMobile",
    "email",
    "annualIncome",
    "occupation",
    "fatherMobile",
    "motherMobile",
  ],
  ["region", "addressLine1", "villageTown", "tehsil", "district", "state", "pinCode"],
  [
    "schoolType",
    "board",
    "otherBoardName",
    "schoolName",
    "schoolAddress",
    "schoolDistrict",
    "schoolState",
    "schoolPinCode",
    "obtainedMarks",
    "totalMarks",
    "percentage",
    "passingYear",
    "tuitionFees",
  ],
  ["aadhaar", "apaarId", "voterCard"],
];

export const OPTIONAL_FIELDS = new Set<RegistrationField>([
  "motherMobile",
  "otherQualification",
  "otherQualificationDetail",
  "apaarId",
  "voterCard",
]);

const ALLOWED_ENUMS: Partial<Record<RegistrationField, readonly string[]>> = {
  courseName: COURSE_OPTIONS,
  admissionType: ["Regular", "Lateral Entry"],
  counsellingRound: ["1", "2", "3"],
  feeCategory: ["Full Fees", "CM Scholarship", "PM Scholarship", "Fee Waiver"],
  gender: ["Male", "Female"],
  category: ["General", "SC", "ST", "BC"],
  region: ["Rural", "Urban"],
  schoolType: ["Govt.", "Private"],
  board: ["PSEB", "CBSE", "ICSE", "Other"],
  tuitionFees: ["11000", "3300", "2200", "1100", "nil"],
};

const ALLOWED_EXTRA_TYPES = new Set([
  "12th",
  "ITI",
  "Diploma",
  "Certificate",
  "Other",
]);

export interface ExtraQualificationErrors {
  customName?: string;
  boardOrUniversity?: string;
  instituteName?: string;
  passingYear?: string;
  obtainedMarks?: string;
  totalMarks?: string;
  percentage?: string;
}

export function formatDigits4x3(val: string): string {
  const digits = val.replace(/\D/g, "").slice(0, 12);
  const parts = digits.match(/.{1,4}/g);
  return parts ? parts.join(" - ") : "";
}

function isValidIsoDate(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const d = new Date(`${val}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === val;
}

export function sanitizeExtraQualifications(raw: unknown): ExtraQualification[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 10).map((item, idx) => {
    const obj = (typeof item === "object" && item !== null ? item : {}) as Record<
      string,
      unknown
    >;
    const rawType = String(obj.qualificationType || "12th");
    const qualificationType = (
      ALLOWED_EXTRA_TYPES.has(rawType) ? rawType : "Other"
    ) as ExtraQualification["qualificationType"];

    return {
      id: String(obj.id || `qual-${idx + 1}`).slice(0, 40),
      qualificationType,
      customName: String(obj.customName || "").slice(0, 120),
      boardOrUniversity: String(obj.boardOrUniversity || "").slice(0, 120),
      instituteName: String(obj.instituteName || "").slice(0, 200),
      streamOrTrade: String(obj.streamOrTrade || "").slice(0, 120),
      passingYear: String(obj.passingYear || "").slice(0, 4),
      obtainedMarks: String(obj.obtainedMarks || "").slice(0, 10),
      totalMarks: String(obj.totalMarks || "").slice(0, 10),
      percentage: String(obj.percentage || "").slice(0, 10),
    };
  });
}

export function validateExtraQualificationItem(
  q: ExtraQualification
): ExtraQualificationErrors {
  const errs: ExtraQualificationErrors = {};

  if (q.qualificationType === "Other" && !q.customName.trim()) {
    errs.customName = "Please specify the qualification name.";
  }
  if (!q.boardOrUniversity.trim()) {
    errs.boardOrUniversity = "Board / University is required.";
  }
  if (!q.instituteName.trim()) {
    errs.instituteName = "School / Institute name is required.";
  }

  if (q.passingYear.trim()) {
    const yr = Number(q.passingYear);
    if (!Number.isInteger(yr) || yr < 2000 || yr > 2026) {
      errs.passingYear = "Passing year must be between 2000 and 2026.";
    }
  } else {
    errs.passingYear = "Passing year is required.";
  }

  const hasObt = q.obtainedMarks.trim() !== "";
  const hasTot = q.totalMarks.trim() !== "";
  if (hasObt || hasTot) {
    const obt = Number(q.obtainedMarks);
    const tot = Number(q.totalMarks);
    if (!hasTot || !Number.isFinite(tot) || tot <= 0 || tot > 10000) {
      errs.totalMarks = "Max/Total marks must be greater than 0 (max 10,000).";
    }
    if (!hasObt || !Number.isFinite(obt) || obt < 0) {
      errs.obtainedMarks = "Obtained marks must be 0 or greater.";
    } else if (Number.isFinite(tot) && tot > 0 && obt > tot) {
      errs.obtainedMarks = "Obtained marks cannot be larger than max/total marks.";
    }
  }

  if (q.percentage.trim() !== "") {
    const pct = Number(q.percentage);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      errs.percentage = "Percentage must be between 0 and 100.";
    }
  }

  return errs;
}

export function validateField(
  name: RegistrationField,
  data: RegistrationFormData
): string {
  const val = String(data[name] || "").trim();

  if (name === "otherBoardName") {
    if (data.board === "Other" && !val) {
      return "Please specify your 10th board name.";
    }
    return "";
  }

  // Strict enum allow-list check
  const allowed = ALLOWED_ENUMS[name];
  if (allowed) {
    if (!val) return "Please select an option.";
    if (!allowed.includes(val)) return "Invalid selection.";
    if (
      name === "admissionType" &&
      val === "Lateral Entry" &&
      !isLateralEntryAllowed(data.courseName)
    ) {
      return `Lateral Entry is not applicable for ${data.courseName}.`;
    }
    if (name === "tuitionFees" && data.feeCategory) {
      const allowedFees = getAllowedTuitionFees(data.feeCategory);
      if (!(allowedFees as string[]).includes(val)) {
        return `Selected tuition fee is not valid for ${data.feeCategory}.`;
      }
    }
    return "";
  }

  if (name === "batch") {
    if (!val) return "Please select a batch.";
    const validBatches = getBatchOptions(data.courseName);
    if (!validBatches.includes(val)) {
      return "Please select a valid batch for this course.";
    }
    return "";
  }

  if (name === "currentYear") {
    if (!val) return "Please select current year.";
    const validYears = getYearOptions(data.courseName, data.admissionType);
    if (!validYears.includes(val)) {
      return `Invalid year for ${data.courseName || "selected course"} (${
        data.admissionType || "Regular"
      }).`;
    }
    return "";
  }

  if (name === "semester") {
    if (data.courseName === "D-Pharmacy") {
      return "";
    }
    if (!val) return "Please select semester.";
    const validSemesters = getSemesterOptions(
      data.courseName,
      data.admissionType,
      data.currentYear
    );
    if (!validSemesters.includes(val)) {
      return "Selected semester does not match the current year / admission type.";
    }
    return "";
  }

  if (OPTIONAL_FIELDS.has(name)) {
    if (name === "motherMobile" && val && !/^[6-9]\d{9}$/.test(val)) {
      return "Enter a valid 10-digit Indian mobile number (starts with 6–9).";
    }
    if (name === "apaarId" && val) {
      const digits = val.replace(/\D/g, "");
      if (digits.length !== 12) return "APAAR ID must be 12 digits if provided.";
      if (/^(\d)\1{11}$/.test(digits)) return "Enter a valid APAAR ID.";
    }
    if (name === "voterCard" && val && !/^[A-Za-z0-9]{6,16}$/.test(val)) {
      return "Voter Card Number must be 6–16 alphanumeric characters.";
    }
    return "";
  }

  switch (name) {
    case "photoDataUrl":
      if (!val) return "Passport-size photo is required.";
      if (
        !val.startsWith("data:image/") &&
        !val.startsWith("http") &&
        !val.startsWith("uploads/")
      ) {
        return "Please upload a valid JPG, PNG, or WebP photo.";
      }
      return "";

    case "classRollNumber":
      if (!val) return "Class Roll Number is required.";
      if (data.admissionType === "Lateral Entry") {
        if (!/^\d+\/LE\/\d+$/i.test(val)) {
          return "For Lateral Entry, use number/LE/number format (e.g. 734/LE/25).";
        }
      } else if (!/^\d+\/\d+$/.test(val)) {
        return "Use number/number format (e.g. 202/26).";
      }
      return "";

    case "studentName":
    case "fatherName":
    case "motherName":
      if (val.length < 2 || val.length > 150) {
        return "Name must be between 2 and 150 characters.";
      }
      if (!/^[A-Za-z.\s'-]+$/.test(val) || !/[A-Za-z]{2,}/.test(val)) {
        return "Enter a valid name using letters.";
      }
      return "";

    case "dob": {
      if (!isValidIsoDate(val)) return "Enter a valid date of birth.";
      const year = Number(val.slice(0, 4));
      if (year < 1965 || year > 2013) {
        return "Date of birth must be between 1965 and 2013.";
      }
      if (data.admissionDate && isValidIsoDate(data.admissionDate) && val >= data.admissionDate) {
        return "Date of birth must be earlier than admission date.";
      }
      return "";
    }

    case "admissionDate": {
      if (!isValidIsoDate(val)) return "Enter a valid admission date.";
      const year = Number(val.slice(0, 4));
      if (year < 2020 || year > 2027) {
        return "Admission date year must be between 2020 and 2027.";
      }
      return "";
    }

    case "studentMobile":
    case "fatherMobile":
      return /^[6-9]\d{9}$/.test(val)
        ? ""
        : "Enter a valid 10-digit Indian mobile number (starts with 6–9).";

    case "email":
      if (val.length > 150) return "Email must be under 150 characters.";
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)
        ? ""
        : "Enter a valid email address.";

    case "annualIncome": {
      if (val === "") return "Annual income is required.";
      const inc = Number(val);
      if (!Number.isFinite(inc) || inc < 0 || inc > 100000000) {
        return "Enter a valid annual income (0 – 10,00,00,000).";
      }
      return "";
    }

    case "pinCode":
    case "schoolPinCode":
      return /^[1-9]\d{5}$/.test(val)
        ? ""
        : "Enter a valid 6-digit Indian PIN code (cannot start with 0).";

    case "obtainedMarks": {
      if (val === "") return "Obtained marks are required.";
      const obt = Number(val);
      const tot = Number(data.totalMarks);
      if (!Number.isFinite(obt) || obt < 0) {
        return "Obtained marks cannot be negative.";
      }
      if (data.totalMarks.trim() !== "" && Number.isFinite(tot) && tot > 0 && obt > tot) {
        return "Obtained marks cannot be larger than max/total marks.";
      }
      return "";
    }

    case "totalMarks": {
      if (val === "") return "Max/Total marks are required.";
      const tot = Number(val);
      if (!Number.isFinite(tot) || tot <= 0 || tot > 10000) {
        return "Max/Total marks must be greater than 0 (max 10,000).";
      }
      return "";
    }

    case "percentage": {
      if (val === "") return "Percentage is required.";
      const pct = Number(val);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        return "Percentage must be between 0 and 100.";
      }
      return "";
    }

    case "passingYear": {
      const yr = Number(val);
      if (!Number.isInteger(yr) || yr < 2000 || yr > 2026) {
        return "Enter a valid passing year (2000–2026).";
      }
      return "";
    }

    case "aadhaar": {
      const digits = val.replace(/\D/g, "");
      if (digits.length !== 12) return "Aadhaar must be exactly 12 digits.";
      if (/^(\d)\1{11}$/.test(digits)) return "Enter a valid Aadhaar number.";
      return "";
    }

    default:
      return val ? "" : "This field is required.";
  }
}

export function validateTab(
  tabIdx: number,
  data: RegistrationFormData
): Partial<Record<RegistrationField, string>> {
  const errors: Partial<Record<RegistrationField, string>> = {};
  if (tabIdx < 0 || tabIdx > 4) return errors;

  for (const field of TAB_FIELDS[tabIdx]) {
    const err = validateField(field, data);
    if (err) errors[field] = err;
  }
  return errors;
}

export function validateAllExtraQualifications(
  data: RegistrationFormData
): Record<string, ExtraQualificationErrors> {
  const result: Record<string, ExtraQualificationErrors> = {};
  for (const q of data.extraQualifications || []) {
    const errs = validateExtraQualificationItem(q);
    if (Object.keys(errs).length > 0) {
      result[q.id] = errs;
    }
  }
  return result;
}

export function validateRegistration(data: RegistrationFormData): {
  fieldErrors: Partial<Record<RegistrationField, string>>;
  extraQualErrors: Record<string, ExtraQualificationErrors>;
} {
  const fieldErrors: Partial<Record<RegistrationField, string>> = {};
  for (let i = 0; i < 5; i += 1) {
    Object.assign(fieldErrors, validateTab(i, data));
  }
  if (
    data.admissionType === "Lateral Entry" &&
    (!data.extraQualifications || data.extraQualifications.length === 0)
  ) {
    fieldErrors.otherQualification =
      "For Lateral Entry, at least one qualification other than 10th (e.g. 12th, ITI, Diploma) is required.";
  }
  const extraQualErrors = validateAllExtraQualifications(data);
  return { fieldErrors, extraQualErrors };
}
