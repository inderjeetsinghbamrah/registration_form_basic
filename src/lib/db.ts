import crypto from "node:crypto";
import { Pool } from "pg";
import { createClient } from "@supabase/supabase-js";
import type { RegistrationFormData, RegistrationRecord } from "@/types/registration";

const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_IMAGE_MIMES = new Set(["jpeg", "jpg", "png", "webp"]);

declare global {
  var __regFormPgPool: Pool | undefined;
}

function getPgPool(): Pool {
  if (!globalThis.__regFormPgPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("Missing DATABASE_URL environment variable.");
    }
    globalThis.__regFormPgPool = new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
      max: 5,
    });
  }
  return globalThis.__regFormPgPool;
}

function getSupabaseStorageAdmin() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;

  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function uploadPhotoIfNeeded(
  referenceNo: string,
  photoDataUrl: string
): Promise<string> {
  if (!photoDataUrl) return "";

  const match = photoDataUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error("Invalid photo format. Please upload a JPG, PNG, or WebP image.");
  }

  const rawSubtype = match[1].toLowerCase();
  if (!ALLOWED_IMAGE_MIMES.has(rawSubtype)) {
    throw new Error("Unsupported image type. Allowed: JPG, PNG, WebP.");
  }

  const buffer = Buffer.from(match[2], "base64");
  if (buffer.byteLength > MAX_PHOTO_BYTES) {
    throw new Error("Photo size must be under 2 MB.");
  }

  const supabase = getSupabaseStorageAdmin();
  if (!supabase) return "";

  const ext = rawSubtype === "jpeg" ? "jpg" : rawSubtype;
  const bucket = process.env.SUPABASE_BUCKET || "uploads";
  const filePath = `reg_form_photos/${referenceNo}.${ext}`;

  const { error } = await supabase.storage.from(bucket).upload(filePath, buffer, {
    contentType: `image/${rawSubtype === "jpg" ? "jpeg" : rawSubtype}`,
    upsert: false,
  });

  if (error) {
    console.warn("Photo upload to Supabase Storage failed:", error.message);
    return "";
  }

  // Store storage path (avoid exposing public bucket URLs unnecessarily)
  return `${bucket}/${filePath}`;
}

function generateReferenceNo(): string {
  const rand = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `GPCB-2026-${rand}`;
}

export async function saveRegistration(
  data: RegistrationFormData
): Promise<RegistrationRecord> {
  const pool = getPgPool();
  const referenceNo = generateReferenceNo();
  const submittedAt = new Date().toISOString();

  const storedPhotoPath = await uploadPhotoIfNeeded(referenceNo, data.photoDataUrl);
  const voterCardUpper = data.voterCard.trim().toUpperCase();

  const query = `
    INSERT INTO reg_form.student_registrations (
      reference_no, submitted_at, photo_data_url,
      academic_year, batch, course_name, admission_type, current_year, semester,
      class_roll_number, board_roll_number,
      admission_date, counselling_round, fee_category,
      student_name, dob, father_name, mother_name, gender, category,
      student_mobile, email, annual_income, occupation, father_mobile, mother_mobile,
      region, address_line_1, village_town, tehsil, district, state, pin_code,
      school_type, board, other_board_name, school_name, school_address,
      school_district, school_state, school_pin_code,
      obtained_marks, total_marks, percentage, passing_year,
      other_qualification, other_qualification_detail, extra_qualifications, tuition_fees,
      aadhaar, apaar_id, voter_card
    ) VALUES (
      $1, $2, $3,
      $4, $5, $6, $7, $8, $9,
      $10, $11,
      $12, $13, $14,
      $15, $16, $17, $18, $19, $20,
      $21, $22, $23, $24, $25, $26,
      $27, $28, $29, $30, $31, $32, $33,
      $34, $35, $36, $37, $38,
      $39, $40, $41,
      $42, $43, $44, $45,
      $46, $47, $48, $49,
      $50, $51, $52
    )
  `;

  const values = [
    referenceNo,
    submittedAt,
    storedPhotoPath || null,
    data.academicYear.trim(),
    data.batch.trim(),
    data.courseName.trim(),
    data.admissionType,
    data.currentYear.trim(),
    data.courseName === "D-Pharmacy" ? "N/A" : data.semester.trim(),
    data.classRollNumber.trim(),
    data.boardRollNumber.trim(),
    data.admissionDate,
    data.counsellingRound,
    data.feeCategory,
    data.studentName.trim(),
    data.dob,
    data.fatherName.trim(),
    data.motherName.trim(),
    data.gender,
    data.category,
    data.studentMobile.trim(),
    data.email.trim(),
    Number(data.annualIncome),
    data.occupation.trim(),
    data.fatherMobile.trim(),
    data.motherMobile.trim() || null,
    data.region,
    data.addressLine1.trim(),
    data.villageTown.trim(),
    data.tehsil.trim(),
    data.district.trim(),
    data.state.trim(),
    data.pinCode.trim(),
    data.schoolType,
    data.board,
    data.otherBoardName.trim() || null,
    data.schoolName.trim(),
    data.schoolAddress.trim(),
    data.schoolDistrict.trim(),
    data.schoolState.trim(),
    data.schoolPinCode.trim(),
    Number(data.obtainedMarks),
    Number(data.totalMarks),
    Number(data.percentage),
    Number(data.passingYear),
    data.otherQualification || "None",
    data.otherQualificationDetail.trim() || null,
    JSON.stringify(data.extraQualifications || []),
    data.tuitionFees,
    data.aadhaar.trim(),
    data.apaarId.trim() || null,
    voterCardUpper || null,
  ];

  await pool.query(query, values);

  return {
    ...data,
    photoDataUrl: storedPhotoPath,
    voterCard: voterCardUpper,
    referenceNo,
    submittedAt,
  };
}

function mapRowToRecord(row: Record<string, unknown>, photoUrlOverride?: string): RegistrationRecord {
  const submittedAtRaw = row.submitted_at;
  const admissionDateRaw = row.admission_date;
  const dobRaw = row.dob;

  return {
    referenceNo: String(row.reference_no || ""),
    submittedAt:
      submittedAtRaw instanceof Date
        ? submittedAtRaw.toISOString()
        : String(submittedAtRaw || ""),
    photoDataUrl:
      photoUrlOverride !== undefined
        ? photoUrlOverride
        : String(row.photo_data_url || ""),
    academicYear: String(row.academic_year || ""),
    batch: String(row.batch || ""),
    courseName: String(row.course_name || ""),
    admissionType: String(row.admission_type || "") as RegistrationFormData["admissionType"],
    currentYear: String(row.current_year || ""),
    semester: String(row.semester || ""),
    classRollNumber: String(row.class_roll_number || ""),
    boardRollNumber: String(row.board_roll_number || ""),
    admissionDate:
      admissionDateRaw instanceof Date
        ? admissionDateRaw.toISOString().slice(0, 10)
        : String(admissionDateRaw || ""),
    counsellingRound: String(row.counselling_round || "") as RegistrationFormData["counsellingRound"],
    feeCategory: String(row.fee_category || "") as RegistrationFormData["feeCategory"],
    studentName: String(row.student_name || ""),
    dob:
      dobRaw instanceof Date
        ? dobRaw.toISOString().slice(0, 10)
        : String(dobRaw || ""),
    fatherName: String(row.father_name || ""),
    motherName: String(row.mother_name || ""),
    gender: String(row.gender || "") as RegistrationFormData["gender"],
    category: String(row.category || "") as RegistrationFormData["category"],
    studentMobile: String(row.student_mobile || ""),
    email: String(row.email || ""),
    annualIncome: String(row.annual_income ?? ""),
    occupation: String(row.occupation || ""),
    fatherMobile: String(row.father_mobile || ""),
    motherMobile: String(row.mother_mobile || ""),
    region: String(row.region || "") as RegistrationFormData["region"],
    addressLine1: String(row.address_line_1 || ""),
    villageTown: String(row.village_town || ""),
    tehsil: String(row.tehsil || ""),
    district: String(row.district || ""),
    state: String(row.state || ""),
    pinCode: String(row.pin_code || ""),
    schoolType: String(row.school_type || "") as RegistrationFormData["schoolType"],
    board: String(row.board || "") as RegistrationFormData["board"],
    otherBoardName: String(row.other_board_name || ""),
    schoolName: String(row.school_name || ""),
    schoolAddress: String(row.school_address || ""),
    schoolDistrict: String(row.school_district || ""),
    schoolState: String(row.school_state || ""),
    schoolPinCode: String(row.school_pin_code || ""),
    obtainedMarks: String(row.obtained_marks ?? ""),
    totalMarks: String(row.total_marks ?? ""),
    percentage: String(row.percentage ?? ""),
    passingYear: String(row.passing_year ?? ""),
    otherQualification: (row.other_qualification || "None") as RegistrationFormData["otherQualification"],
    otherQualificationDetail: String(row.other_qualification_detail || ""),
    extraQualifications: Array.isArray(row.extra_qualifications)
      ? (row.extra_qualifications as RegistrationFormData["extraQualifications"])
      : [],
    tuitionFees: String(row.tuition_fees || "") as RegistrationFormData["tuitionFees"],
    aadhaar: String(row.aadhaar || ""),
    apaarId: String(row.apaar_id || ""),
    voterCard: String(row.voter_card || ""),
  };
}

async function resolveSignedPhotoUrl(storedPath: string): Promise<string> {
  if (!storedPath || storedPath.startsWith("data:image/") || storedPath.startsWith("http")) {
    return storedPath;
  }
  const slashIdx = storedPath.indexOf("/");
  if (slashIdx <= 0) return "";
  const bucket = storedPath.slice(0, slashIdx);
  const filePath = storedPath.slice(slashIdx + 1);
  const supabase = getSupabaseStorageAdmin();
  if (!supabase) return "";
  const { data } = await supabase.storage.from(bucket).createSignedUrl(filePath, 300);
  return data?.signedUrl || "";
}

export async function findRegistrationByBoardRoll(
  boardRollNumber: string
): Promise<RegistrationRecord | null> {
  const pool = getPgPool();
  const { rows } = await pool.query(
    `SELECT * FROM reg_form.student_registrations
     WHERE LOWER(TRIM(board_roll_number)) = LOWER(TRIM($1))
     ORDER BY submitted_at DESC
     LIMIT 1`,
    [boardRollNumber]
  );

  if (rows.length === 0) return null;
  const row = rows[0] as Record<string, unknown>;
  const photoUrl = await resolveSignedPhotoUrl(String(row.photo_data_url || ""));
  return mapRowToRecord(row, photoUrl);
}

export async function listRegistrations(): Promise<RegistrationRecord[]> {
  const pool = getPgPool();
  const { rows } = await pool.query(
    `SELECT * FROM reg_form.student_registrations ORDER BY submitted_at DESC LIMIT 500`
  );

  return rows.map((row) => mapRowToRecord(row as Record<string, unknown>));
}
