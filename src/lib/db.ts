import crypto from "node:crypto";
import { Pool } from "pg";
import { createClient } from "@supabase/supabase-js";
import { isStudentInAssignedClasses } from "@/lib/adminAuth";
import {
  CACHE_KEYS,
  cachedFetch,
  invalidateCorrectionCaches,
  invalidateInchargeCaches,
  invalidateStudentCaches,
} from "@/lib/cache";
import type {
  AssignedClass,
  ClassInchargeUser,
  CorrectionRequest,
  RegistrationFormData,
  RegistrationRecord,
} from "@/types/registration";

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
  await invalidateStudentCaches({
    referenceNo,
    boardRollNumber: data.boardRollNumber,
  });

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
    isDisabled: Boolean(row.is_disabled),
    canEdit: Boolean(row.can_edit),
    unlockedAt:
      row.unlocked_at instanceof Date
        ? row.unlocked_at.toISOString()
        : row.unlocked_at
          ? String(row.unlocked_at)
          : null,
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

  return cachedFetch(
    `reg:photo:${storedPath}`,
    async () => {
      const supabase = getSupabaseStorageAdmin();
      if (!supabase) return "";
      const { data } = await supabase.storage.from(bucket).createSignedUrl(filePath, 300);
      return data?.signedUrl || "";
    },
    { l1TtlSeconds: 180, redisTtlSeconds: 240 }
  );
}

export async function findRegistrationByBoardRoll(
  boardRollNumber: string
): Promise<RegistrationRecord | null> {
  return cachedFetch(
    CACHE_KEYS.STUDENT_BY_BOARD(boardRollNumber),
    async () => {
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
    },
    { l1TtlSeconds: 15, redisTtlSeconds: 120 }
  );
}

export async function listRegistrations(): Promise<RegistrationRecord[]> {
  return cachedFetch(
    CACHE_KEYS.ALL_STUDENTS,
    async () => {
      const pool = getPgPool();
      const { rows } = await pool.query(
        `SELECT * FROM reg_form.student_registrations ORDER BY submitted_at DESC LIMIT 500`
      );

      return Promise.all(
        rows.map(async (row) => {
          const r = row as Record<string, unknown>;
          const photoUrl = await resolveSignedPhotoUrl(String(r.photo_data_url || ""));
          return mapRowToRecord(r, photoUrl);
        })
      );
    },
    { l1TtlSeconds: 15, redisTtlSeconds: 120 }
  );
}

export async function updateUnlockedRegistration(
  referenceNo: string,
  data: RegistrationFormData
): Promise<RegistrationRecord | null> {
  const pool = getPgPool();
  const submittedAt = new Date().toISOString();
  const storedPhotoPath = data.photoDataUrl.startsWith("data:image/")
    ? await uploadPhotoIfNeeded(referenceNo, data.photoDataUrl)
    : undefined;
  const voterCardUpper = data.voterCard.trim().toUpperCase();

  const query = `
    UPDATE reg_form.student_registrations SET
      submitted_at = $2,
      photo_data_url = COALESCE($3, photo_data_url),
      academic_year = $4,
      batch = $5,
      course_name = $6,
      admission_type = $7,
      current_year = $8,
      semester = $9,
      class_roll_number = $10,
      board_roll_number = $11,
      admission_date = $12,
      counselling_round = $13,
      fee_category = $14,
      student_name = $15,
      dob = $16,
      father_name = $17,
      mother_name = $18,
      gender = $19,
      category = $20,
      student_mobile = $21,
      email = $22,
      annual_income = $23,
      occupation = $24,
      father_mobile = $25,
      mother_mobile = $26,
      region = $27,
      address_line_1 = $28,
      village_town = $29,
      tehsil = $30,
      district = $31,
      state = $32,
      pin_code = $33,
      school_type = $34,
      board = $35,
      other_board_name = $36,
      school_name = $37,
      school_address = $38,
      school_district = $39,
      school_state = $40,
      school_pin_code = $41,
      obtained_marks = $42,
      total_marks = $43,
      percentage = $44,
      passing_year = $45,
      other_qualification = $46,
      other_qualification_detail = $47,
      extra_qualifications = $48,
      tuition_fees = $49,
      aadhaar = $50,
      apaar_id = $51,
      voter_card = $52,
      can_edit = FALSE
    WHERE reference_no = $1 AND can_edit = TRUE AND is_disabled = FALSE
    RETURNING *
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

  const { rows } = await pool.query(query, values);
  if (rows.length === 0) return null;
  const r = rows[0] as Record<string, unknown>;
  await invalidateStudentCaches({
    referenceNo,
    boardRollNumber: data.boardRollNumber,
  });
  const photoUrl = await resolveSignedPhotoUrl(String(r.photo_data_url || ""));
  return mapRowToRecord(r, photoUrl);
}

export async function setStudentEditLock(
  referenceNo: string,
  canEdit: boolean
): Promise<boolean> {
  const pool = getPgPool();
  const { rowCount } = await pool.query(
    `UPDATE reg_form.student_registrations
     SET can_edit = $2,
         unlocked_at = CASE WHEN $2 THEN NOW() ELSE unlocked_at END
     WHERE reference_no = $1`,
    [referenceNo, canEdit]
  );
  if ((rowCount ?? 0) > 0) {
    await invalidateStudentCaches({ referenceNo });
    return true;
  }
  return false;
}

export async function setStudentDisabled(
  referenceNo: string,
  isDisabled: boolean
): Promise<boolean> {
  const pool = getPgPool();
  const { rowCount } = await pool.query(
    `UPDATE reg_form.student_registrations
     SET is_disabled = $2,
         can_edit = CASE WHEN $2 THEN FALSE ELSE can_edit END
     WHERE reference_no = $1`,
    [referenceNo, isDisabled]
  );
  if ((rowCount ?? 0) > 0) {
    await invalidateStudentCaches({ referenceNo });
    return true;
  }
  return false;
}

export async function deleteStudentPermanently(referenceNo: string): Promise<boolean> {
  const pool = getPgPool();
  const { rows } = await pool.query(
    `DELETE FROM reg_form.student_registrations
     WHERE reference_no = $1
     RETURNING photo_data_url`,
    [referenceNo]
  );
  if (rows.length === 0) return false;

  await invalidateStudentCaches({ referenceNo });
  await invalidateCorrectionCaches(referenceNo);

  const storedPath = String((rows[0] as Record<string, unknown>).photo_data_url || "");
  if (storedPath && !storedPath.startsWith("data:") && storedPath.includes("/")) {
    const slashIdx = storedPath.indexOf("/");
    const bucket = storedPath.slice(0, slashIdx);
    const filePath = storedPath.slice(slashIdx + 1);
    const supabase = getSupabaseStorageAdmin();
    if (supabase) {
      await supabase.storage.from(bucket).remove([filePath]).catch(() => {});
    }
  }
  return true;
}

export async function findRegistrationByReference(
  referenceNo: string
): Promise<RegistrationRecord | null> {
  return cachedFetch(
    CACHE_KEYS.STUDENT_BY_REF(referenceNo),
    async () => {
      const pool = getPgPool();
      const { rows } = await pool.query(
        `SELECT * FROM reg_form.student_registrations WHERE reference_no = $1 LIMIT 1`,
        [referenceNo]
      );
      if (rows.length === 0) return null;
      const r = rows[0] as Record<string, unknown>;
      const photoUrl = await resolveSignedPhotoUrl(String(r.photo_data_url || ""));
      return mapRowToRecord(r, photoUrl);
    },
    { l1TtlSeconds: 15, redisTtlSeconds: 120 }
  );
}

export async function adminUpdateStudent(
  referenceNo: string,
  data: Partial<RegistrationFormData>
): Promise<RegistrationRecord | null> {
  const pool = getPgPool();
  const existing = await findRegistrationByReference(referenceNo);
  if (!existing) return null;

  const merged: RegistrationFormData = {
    ...existing,
    ...data,
  };

  if (
    data.boardRollNumber &&
    data.boardRollNumber.trim().toLowerCase() !== existing.boardRollNumber.trim().toLowerCase()
  ) {
    const dup = await pool.query(
      `SELECT reference_no FROM reg_form.student_registrations
       WHERE LOWER(TRIM(board_roll_number)) = LOWER(TRIM($1)) AND reference_no <> $2
       LIMIT 1`,
      [data.boardRollNumber, referenceNo]
    );
    if (dup.rows.length > 0) {
      throw new Error("This Board Roll Number is already registered to another student.");
    }
  }

  const storedPhotoPath =
    data.photoDataUrl && data.photoDataUrl.startsWith("data:image/")
      ? await uploadPhotoIfNeeded(referenceNo, data.photoDataUrl)
      : undefined;

  const query = `
    UPDATE reg_form.student_registrations SET
      photo_data_url = COALESCE($2, photo_data_url),
      academic_year = $3,
      batch = $4,
      course_name = $5,
      admission_type = $6,
      current_year = $7,
      semester = $8,
      class_roll_number = $9,
      board_roll_number = $10,
      admission_date = $11,
      counselling_round = $12,
      fee_category = $13,
      student_name = $14,
      dob = $15,
      father_name = $16,
      mother_name = $17,
      gender = $18,
      category = $19,
      student_mobile = $20,
      email = $21,
      annual_income = $22,
      occupation = $23,
      father_mobile = $24,
      mother_mobile = $25,
      region = $26,
      address_line_1 = $27,
      village_town = $28,
      tehsil = $29,
      district = $30,
      state = $31,
      pin_code = $32,
      school_type = $33,
      board = $34,
      other_board_name = $35,
      school_name = $36,
      school_address = $37,
      school_district = $38,
      school_state = $39,
      school_pin_code = $40,
      obtained_marks = $41,
      total_marks = $42,
      percentage = $43,
      passing_year = $44,
      other_qualification = $45,
      other_qualification_detail = $46,
      extra_qualifications = $47,
      tuition_fees = $48,
      aadhaar = $49,
      apaar_id = $50,
      voter_card = $51
    WHERE reference_no = $1
    RETURNING *
  `;

  const values = [
    referenceNo,
    storedPhotoPath || null,
    merged.academicYear.trim(),
    merged.batch.trim(),
    merged.courseName.trim(),
    merged.admissionType,
    merged.currentYear.trim(),
    merged.courseName === "D-Pharmacy" ? "N/A" : merged.semester.trim(),
    merged.classRollNumber.trim(),
    merged.boardRollNumber.trim(),
    merged.admissionDate,
    merged.counsellingRound,
    merged.feeCategory,
    merged.studentName.trim(),
    merged.dob,
    merged.fatherName.trim(),
    merged.motherName.trim(),
    merged.gender,
    merged.category,
    merged.studentMobile.trim(),
    merged.email.trim(),
    Number(merged.annualIncome),
    merged.occupation.trim(),
    merged.fatherMobile.trim(),
    merged.motherMobile.trim() || null,
    merged.region,
    merged.addressLine1.trim(),
    merged.villageTown.trim(),
    merged.tehsil.trim(),
    merged.district.trim(),
    merged.state.trim(),
    merged.pinCode.trim(),
    merged.schoolType,
    merged.board,
    merged.otherBoardName.trim() || null,
    merged.schoolName.trim(),
    merged.schoolAddress.trim(),
    merged.schoolDistrict.trim(),
    merged.schoolState.trim(),
    merged.schoolPinCode.trim(),
    Number(merged.obtainedMarks),
    Number(merged.totalMarks),
    Number(merged.percentage),
    Number(merged.passingYear),
    merged.otherQualification || "None",
    merged.otherQualificationDetail.trim() || null,
    JSON.stringify(merged.extraQualifications || []),
    merged.tuitionFees,
    merged.aadhaar.trim(),
    merged.apaarId.trim() || null,
    merged.voterCard.trim().toUpperCase() || null,
  ];

  const { rows } = await pool.query(query, values);
  if (rows.length === 0) return null;
  const r = rows[0] as Record<string, unknown>;
  await invalidateStudentCaches({
    referenceNo,
    boardRollNumber: merged.boardRollNumber,
  });
  const photoUrl = await resolveSignedPhotoUrl(String(r.photo_data_url || ""));
  return mapRowToRecord(r, photoUrl);
}

// --- Class Incharge Users ---
export async function pruneAssignedStudentsForClasses(
  assignedClasses: AssignedClass[],
  assignedStudents: string[]
): Promise<{ pruned: string[]; removedCount: number }> {
  if (!assignedStudents || assignedStudents.length === 0) {
    return { pruned: [], removedCount: 0 };
  }
  const pool = getPgPool();
  const uniqueRefs = Array.from(new Set(assignedStudents.filter(Boolean)));
  const { rows } = await pool.query(
    `SELECT reference_no, course_name, current_year, semester
     FROM reg_form.student_registrations
     WHERE reference_no = ANY($1::text[])`,
    [uniqueRefs]
  );

  const byRef = new Map<
    string,
    { courseName: string; currentYear: string; semester: string }
  >();
  for (const r of rows) {
    byRef.set(String(r.reference_no), {
      courseName: String(r.course_name || ""),
      currentYear: String(r.current_year || ""),
      semester: String(r.semester || ""),
    });
  }

  const pruned: string[] = [];
  let removedCount = 0;
  for (const ref of uniqueRefs) {
    const stu = byRef.get(ref);
    if (!stu) {
      removedCount += 1;
      continue;
    }
    if (isStudentInAssignedClasses(assignedClasses, stu)) {
      removedCount += 1;
      continue;
    }
    pruned.push(ref);
  }
  return { pruned, removedCount };
}

export async function listClassIncharges(): Promise<ClassInchargeUser[]> {
  return cachedFetch(
    CACHE_KEYS.ALL_INCHARGES,
    async () => {
      const pool = getPgPool();
      const { rows } = await pool.query(
        `SELECT id, username, full_name, assigned_classes, assigned_students, is_active, must_reset_password, created_at
         FROM reg_form.class_incharges
         ORDER BY created_at DESC`
      );
      return Promise.all(
        rows.map(async (r) => {
          const assignedClasses = Array.isArray(r.assigned_classes)
            ? (r.assigned_classes as AssignedClass[])
            : [];
          const rawStudents = Array.isArray(r.assigned_students)
            ? (r.assigned_students as string[])
            : [];
          const { pruned, removedCount } = await pruneAssignedStudentsForClasses(
            assignedClasses,
            rawStudents
          );
          if (removedCount > 0) {
            await pool.query(
              `UPDATE reg_form.class_incharges SET assigned_students = $2 WHERE id = $1`,
              [r.id, JSON.stringify(pruned)]
            );
          }
          return {
            id: Number(r.id),
            username: String(r.username),
            fullName: String(r.full_name),
            assignedClasses,
            assignedStudents: pruned,
            isActive: Boolean(r.is_active),
            mustResetPassword: Boolean(r.must_reset_password),
            createdAt:
              r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
          };
        })
      );
    },
    { l1TtlSeconds: 20, redisTtlSeconds: 300 }
  );
}

export async function findClassInchargeForLogin(username: string): Promise<{
  id: number;
  username: string;
  fullName: string;
  passwordHash: string;
  assignedClasses: AssignedClass[];
  assignedStudents: string[];
  isActive: boolean;
  mustResetPassword: boolean;
} | null> {
  const pool = getPgPool();
  const { rows } = await pool.query(
    `SELECT id, username, full_name, password_hash, assigned_classes, assigned_students, is_active, must_reset_password
     FROM reg_form.class_incharges
     WHERE LOWER(username) = LOWER($1)
     LIMIT 1`,
    [username.trim()]
  );
  if (rows.length === 0) return null;
  const r = rows[0];
  const assignedClasses = Array.isArray(r.assigned_classes)
    ? (r.assigned_classes as AssignedClass[])
    : [];
  const rawStudents = Array.isArray(r.assigned_students)
    ? (r.assigned_students as string[])
    : [];
  const { pruned, removedCount } = await pruneAssignedStudentsForClasses(
    assignedClasses,
    rawStudents
  );
  if (removedCount > 0) {
    await pool.query(
      `UPDATE reg_form.class_incharges SET assigned_students = $2 WHERE id = $1`,
      [r.id, JSON.stringify(pruned)]
    );
  }
  return {
    id: Number(r.id),
    username: String(r.username),
    fullName: String(r.full_name),
    passwordHash: String(r.password_hash),
    assignedClasses,
    assignedStudents: pruned,
    isActive: Boolean(r.is_active),
    mustResetPassword: Boolean(r.must_reset_password),
  };
}

export async function createClassIncharge(input: {
  username: string;
  fullName: string;
  passwordHash: string;
  assignedClasses: AssignedClass[];
  assignedStudents?: string[];
}): Promise<ClassInchargeUser> {
  const pool = getPgPool();
  const { pruned } = await pruneAssignedStudentsForClasses(
    input.assignedClasses,
    input.assignedStudents || []
  );
  const { rows } = await pool.query(
    `INSERT INTO reg_form.class_incharges (username, full_name, password_hash, assigned_classes, assigned_students, must_reset_password)
     VALUES ($1, $2, $3, $4, $5, TRUE)
     RETURNING id, username, full_name, assigned_classes, assigned_students, is_active, must_reset_password, created_at`,
    [
      input.username.trim().toLowerCase(),
      input.fullName.trim(),
      input.passwordHash,
      JSON.stringify(input.assignedClasses),
      JSON.stringify(pruned),
    ]
  );
  const r = rows[0];
  await invalidateInchargeCaches();
  return {
    id: Number(r.id),
    username: String(r.username),
    fullName: String(r.full_name),
    assignedClasses: Array.isArray(r.assigned_classes)
      ? (r.assigned_classes as AssignedClass[])
      : [],
    assignedStudents: Array.isArray(r.assigned_students)
      ? (r.assigned_students as string[])
      : [],
    isActive: Boolean(r.is_active),
    mustResetPassword: Boolean(r.must_reset_password),
    createdAt:
      r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
  };
}

export async function updateClassIncharge(
  id: number,
  updates: {
    assignedClasses?: AssignedClass[];
    assignedStudents?: string[];
    isActive?: boolean;
    passwordHash?: string;
    mustResetPassword?: boolean;
  }
): Promise<{ ok: boolean; assignedStudents?: string[]; removedCount?: number }> {
  const pool = getPgPool();
  const existingRes = await pool.query(
    `SELECT assigned_classes, assigned_students FROM reg_form.class_incharges WHERE id = $1 LIMIT 1`,
    [id]
  );
  if (existingRes.rows.length === 0) return { ok: false };

  const currentClasses = Array.isArray(existingRes.rows[0].assigned_classes)
    ? (existingRes.rows[0].assigned_classes as AssignedClass[])
    : [];
  const currentStudents = Array.isArray(existingRes.rows[0].assigned_students)
    ? (existingRes.rows[0].assigned_students as string[])
    : [];

  const nextClasses = updates.assignedClasses ?? currentClasses;
  const nextRawStudents = updates.assignedStudents ?? currentStudents;
  const { pruned, removedCount } = await pruneAssignedStudentsForClasses(
    nextClasses,
    nextRawStudents
  );

  const { rowCount } = await pool.query(
    `UPDATE reg_form.class_incharges SET
       assigned_classes = $2,
       assigned_students = $3,
       is_active = COALESCE($4, is_active),
       password_hash = COALESCE($5, password_hash),
       must_reset_password = COALESCE($6, must_reset_password)
     WHERE id = $1`,
    [
      id,
      JSON.stringify(nextClasses),
      JSON.stringify(pruned),
      typeof updates.isActive === "boolean" ? updates.isActive : null,
      updates.passwordHash || null,
      typeof updates.mustResetPassword === "boolean"
        ? updates.mustResetPassword
        : null,
    ]
  );
  if ((rowCount ?? 0) > 0) {
    await invalidateInchargeCaches();
  }
  return {
    ok: (rowCount ?? 0) > 0,
    assignedStudents: pruned,
    removedCount,
  };
}

export async function completeInchargePasswordReset(
  username: string,
  newPasswordHash: string
): Promise<boolean> {
  const pool = getPgPool();
  const { rowCount } = await pool.query(
    `UPDATE reg_form.class_incharges
     SET password_hash = $2, must_reset_password = FALSE
     WHERE LOWER(username) = LOWER($1)`,
    [username.trim(), newPasswordHash]
  );
  if ((rowCount ?? 0) > 0) {
    await invalidateInchargeCaches();
    return true;
  }
  return false;
}

// --- Superadmin Accounts (Database-backed) ---
export async function findSuperadminForLogin(email: string): Promise<{
  id: number;
  email: string;
  fullName: string;
  passwordHash: string;
  totpSecret: string;
  mustResetPassword: boolean;
  isActive: boolean;
} | null> {
  const pool = getPgPool();
  const { rows } = await pool.query(
    `SELECT id, email, full_name, password_hash, totp_secret, must_reset_password, is_active
     FROM reg_form.superadmins
     WHERE LOWER(email) = LOWER($1)
     LIMIT 1`,
    [email.trim()]
  );
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    id: Number(r.id),
    email: String(r.email),
    fullName: String(r.full_name || "Superadmin"),
    passwordHash: String(r.password_hash),
    totpSecret: String(r.totp_secret),
    mustResetPassword: Boolean(r.must_reset_password),
    isActive: Boolean(r.is_active),
  };
}

export async function completeSuperadminPasswordReset(
  email: string,
  newPasswordHash: string
): Promise<boolean> {
  const pool = getPgPool();
  const { rowCount } = await pool.query(
    `UPDATE reg_form.superadmins
     SET password_hash = $2, must_reset_password = FALSE
     WHERE LOWER(email) = LOWER($1)`,
    [email.trim(), newPasswordHash]
  );
  return (rowCount ?? 0) > 0;
}

// --- Student Correction Requests ---
function mapCorrectionRow(r: Record<string, unknown>): CorrectionRequest {
  return {
    id: Number(r.id),
    referenceNo: String(r.reference_no || ""),
    boardRollNumber: String(r.board_roll_number || ""),
    studentName: String(r.student_name || ""),
    reason: String(r.reason || ""),
    status: String(r.status || "pending") as CorrectionRequest["status"],
    adminRemark: String(r.admin_remark || ""),
    resolvedBy: String(r.resolved_by || ""),
    resolvedAt:
      r.resolved_at instanceof Date
        ? r.resolved_at.toISOString()
        : r.resolved_at
          ? String(r.resolved_at)
          : null,
    readByUsers: Array.isArray(r.read_by_users)
      ? (r.read_by_users as string[])
      : [],
    createdAt:
      r.created_at instanceof Date
        ? r.created_at.toISOString()
        : String(r.created_at || ""),
  };
}

export async function getLatestCorrectionRequest(
  referenceNo: string
): Promise<CorrectionRequest | null> {
  return cachedFetch(
    CACHE_KEYS.LATEST_CORRECTION(referenceNo),
    async () => {
      const pool = getPgPool();
      const { rows } = await pool.query(
        `SELECT * FROM reg_form.correction_requests
         WHERE reference_no = $1
         ORDER BY created_at DESC
         LIMIT 1`,
        [referenceNo]
      );
      if (rows.length === 0) return null;
      return mapCorrectionRow(rows[0] as Record<string, unknown>);
    },
    { l1TtlSeconds: 10, redisTtlSeconds: 60 }
  );
}

export async function createCorrectionRequest(input: {
  referenceNo: string;
  boardRollNumber: string;
  studentName: string;
  reason: string;
}): Promise<CorrectionRequest> {
  const pool = getPgPool();
  // Prevent duplicate pending request for same student
  const existing = await pool.query(
    `SELECT * FROM reg_form.correction_requests
     WHERE reference_no = $1 AND status = 'pending'
     LIMIT 1`,
    [input.referenceNo]
  );
  if (existing.rows.length > 0) {
    throw new Error("You already have a pending correction request.");
  }

  const { rows } = await pool.query(
    `INSERT INTO reg_form.correction_requests (reference_no, board_roll_number, student_name, reason)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [
      input.referenceNo,
      input.boardRollNumber.trim(),
      input.studentName.trim(),
      input.reason.trim(),
    ]
  );
  await invalidateCorrectionCaches(input.referenceNo);
  return mapCorrectionRow(rows[0] as Record<string, unknown>);
}

export async function listPendingCorrectionRequests(): Promise<CorrectionRequest[]> {
  return cachedFetch(
    CACHE_KEYS.PENDING_CORRECTIONS,
    async () => {
      const pool = getPgPool();
      const { rows } = await pool.query(
        `SELECT * FROM reg_form.correction_requests
         WHERE status = 'pending'
         ORDER BY created_at DESC`
      );
      return rows.map((r) => mapCorrectionRow(r as Record<string, unknown>));
    },
    { l1TtlSeconds: 10, redisTtlSeconds: 60 }
  );
}

export async function markCorrectionRequestsRead(
  requestIds: number[],
  username: string
): Promise<void> {
  if (requestIds.length === 0) return;
  const pool = getPgPool();
  const { rows } = await pool.query(
    `SELECT id, read_by_users FROM reg_form.correction_requests WHERE id = ANY($1::bigint[])`,
    [requestIds]
  );
  let changed = false;
  for (const r of rows) {
    const current = Array.isArray(r.read_by_users) ? (r.read_by_users as string[]) : [];
    if (!current.includes(username)) {
      const next = [...current, username];
      await pool.query(
        `UPDATE reg_form.correction_requests SET read_by_users = $2 WHERE id = $1`,
        [r.id, JSON.stringify(next)]
      );
      changed = true;
    }
  }
  if (changed) {
    await invalidateCorrectionCaches();
  }
}

export async function resolveCorrectionRequest(input: {
  requestId: number;
  action: "approve" | "reject";
  adminRemark: string;
  resolvedBy: string;
}): Promise<CorrectionRequest | null> {
  const pool = getPgPool();
  const nextStatus = input.action === "approve" ? "approved" : "rejected";
  const { rows } = await pool.query(
    `UPDATE reg_form.correction_requests
     SET status = $2,
         admin_remark = $3,
         resolved_by = $4,
         resolved_at = NOW()
     WHERE id = $1 AND status = 'pending'
     RETURNING *`,
    [
      input.requestId,
      nextStatus,
      input.adminRemark.trim() || null,
      input.resolvedBy,
    ]
  );
  if (rows.length === 0) return null;
  const updated = mapCorrectionRow(rows[0] as Record<string, unknown>);

  if (input.action === "approve") {
    await setStudentEditLock(updated.referenceNo, true);
  }
  await invalidateCorrectionCaches(updated.referenceNo);
  return updated;
}

export async function deleteClassIncharge(id: number): Promise<boolean> {
  const pool = getPgPool();
  const { rowCount } = await pool.query(
    `DELETE FROM reg_form.class_incharges WHERE id = $1`,
    [id]
  );
  if ((rowCount ?? 0) > 0) {
    await invalidateInchargeCaches();
    return true;
  }
  return false;
}
