export interface ExtraQualification {
  id: string;
  qualificationType: "12th" | "ITI" | "Diploma" | "Certificate" | "Other";
  customName: string;
  boardOrUniversity: string;
  instituteName: string;
  streamOrTrade: string;
  passingYear: string;
  obtainedMarks: string;
  totalMarks: string;
  percentage: string;
}

export interface RegistrationFormData {
  // Photo (top-right box on PDF)
  photoDataUrl: string;

  // 1-8: Admission Details
  academicYear: string;
  batch: string;
  courseName: string;
  admissionType: "Regular" | "Lateral Entry" | "";
  currentYear: string;
  semester: string;
  classRollNumber: string;
  boardRollNumber: string;
  admissionDate: string;
  counsellingRound: "1" | "2" | "3" | "";
  feeCategory: "Full Fees" | "CM Scholarship" | "PM Scholarship" | "Fee Waiver" | "";

  // 9-19: Personal & Family Details
  studentName: string;
  dob: string;
  fatherName: string;
  motherName: string;
  gender: "Male" | "Female" | "";
  category: "General" | "SC" | "ST" | "BC" | "";
  studentMobile: string;
  email: string;
  annualIncome: string;
  occupation: string;
  fatherMobile: string;
  motherMobile: string;

  // 20-26: Address Details
  region: "Rural" | "Urban" | "";
  addressLine1: string;
  villageTown: string;
  tehsil: string;
  district: string;
  state: string;
  pinCode: string;

  // 27-39: 10th (Fixed), Extra Qualifications & Fee Details
  schoolType: "Govt." | "Private" | "";
  board: "PSEB" | "CBSE" | "ICSE" | "Other" | "";
  otherBoardName: string;
  schoolName: string;
  schoolAddress: string;
  schoolDistrict: string;
  schoolState: string;
  schoolPinCode: string;
  obtainedMarks: string;
  totalMarks: string;
  percentage: string;
  passingYear: string;
  otherQualification: "None" | "12th" | "ITI" | "Other";
  otherQualificationDetail: string;
  extraQualifications: ExtraQualification[];
  tuitionFees: "11000" | "3300" | "2200" | "1100" | "nil" | "";

  // 40-42: Other Details & IDs
  aadhaar: string;
  apaarId: string;
  voterCard: string;
}

export type RegistrationField = keyof Omit<RegistrationFormData, "extraQualifications">;

export interface RegistrationRecord extends RegistrationFormData {
  referenceNo: string;
  submittedAt: string;
  isDisabled?: boolean;
  canEdit?: boolean;
  unlockedAt?: string | null;
}

export interface AssignedClass {
  courseName: string;
  currentYear: string; // e.g. "1st Year" | "2nd Year" | "3rd Year" | "ALL"
  semester?: string; // e.g. "1".."6" | "ALL"
}

export interface ClassInchargeUser {
  id: number;
  username: string;
  fullName: string;
  assignedClasses: AssignedClass[];
  assignedStudents: string[]; // Array of student referenceNo values
  isActive: boolean;
  mustResetPassword: boolean;
  createdAt: string;
}

export interface CorrectionRequest {
  id: number;
  referenceNo: string;
  boardRollNumber: string;
  studentName: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  adminRemark: string;
  resolvedBy: string;
  resolvedAt: string | null;
  readByUsers: string[];
  createdAt: string;
}
