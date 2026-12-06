-- Isolated schema for Government Polytechnic College, Bathinda Registration Form
-- Keeps all existing tables in `public` completely untouched and unexposed to Supabase Data API (PostgREST).

CREATE SCHEMA IF NOT EXISTS reg_form;

-- Block direct access from public, anon, and authenticated roles
REVOKE ALL ON SCHEMA reg_form FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS reg_form.student_registrations (
  id BIGSERIAL PRIMARY KEY,
  reference_no VARCHAR(32) NOT NULL UNIQUE,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Photo (stored in Supabase Storage bucket `uploads/reg_form_photos/...`)
  photo_data_url TEXT,

  -- 1-8: Admission Details
  academic_year VARCHAR(32) NOT NULL,
  batch VARCHAR(16),
  course_name VARCHAR(120) NOT NULL,
  admission_type VARCHAR(32) NOT NULL,
  current_year VARCHAR(16),
  semester VARCHAR(16),
  class_roll_number VARCHAR(64) NOT NULL,
  board_roll_number VARCHAR(64) NOT NULL,
  admission_date DATE NOT NULL,
  counselling_round VARCHAR(8) NOT NULL,
  fee_category VARCHAR(32) NOT NULL,

  -- 9-19: Personal & Family Details
  student_name VARCHAR(150) NOT NULL,
  dob DATE NOT NULL,
  father_name VARCHAR(150) NOT NULL,
  mother_name VARCHAR(150) NOT NULL,
  gender VARCHAR(16) NOT NULL,
  category VARCHAR(16) NOT NULL,
  student_mobile VARCHAR(10) NOT NULL,
  email VARCHAR(150) NOT NULL,
  annual_income NUMERIC(12, 2) NOT NULL,
  occupation VARCHAR(120) NOT NULL,
  father_mobile VARCHAR(10) NOT NULL,
  mother_mobile VARCHAR(10),

  -- 20-26: Address Details
  region VARCHAR(16) NOT NULL,
  address_line_1 TEXT NOT NULL,
  village_town VARCHAR(120) NOT NULL,
  tehsil VARCHAR(120) NOT NULL,
  district VARCHAR(120) NOT NULL,
  state VARCHAR(80) NOT NULL,
  pin_code VARCHAR(6) NOT NULL,

  -- 27-39: 10th & Fee Details
  school_type VARCHAR(16) NOT NULL,
  board VARCHAR(32) NOT NULL,
  other_board_name VARCHAR(120),
  school_name VARCHAR(200) NOT NULL,
  school_address TEXT NOT NULL,
  school_district VARCHAR(120) NOT NULL,
  school_state VARCHAR(80) NOT NULL,
  school_pin_code VARCHAR(6) NOT NULL,
  obtained_marks NUMERIC(7, 2) NOT NULL,
  total_marks NUMERIC(7, 2) NOT NULL,
  percentage NUMERIC(5, 2) NOT NULL,
  passing_year SMALLINT NOT NULL,
  other_qualification VARCHAR(32),
  other_qualification_detail VARCHAR(150),
  extra_qualifications JSONB NOT NULL DEFAULT '[]'::jsonb,
  tuition_fees VARCHAR(16) NOT NULL,

  -- 40-42: Other Details & IDs
  aadhaar VARCHAR(18) NOT NULL,
  apaar_id VARCHAR(18),
  voter_card VARCHAR(24),

  -- Admin controls
  is_disabled BOOLEAN NOT NULL DEFAULT FALSE,
  can_edit BOOLEAN NOT NULL DEFAULT FALSE,
  unlocked_at TIMESTAMPTZ
);

-- Defense-in-depth: enable RLS and revoke all privileges from anon/authenticated
ALTER TABLE reg_form.student_registrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE reg_form.student_registrations FROM PUBLIC, anon, authenticated;

-- Class Incharge users created by Superadmin (isolated in reg_form schema)
CREATE TABLE IF NOT EXISTS reg_form.class_incharges (
  id BIGSERIAL PRIMARY KEY,
  username VARCHAR(64) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  password_hash TEXT NOT NULL,
  assigned_classes JSONB NOT NULL DEFAULT '[]'::jsonb,
  assigned_students JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  must_reset_password BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE reg_form.class_incharges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE reg_form.class_incharges FROM PUBLIC, anon, authenticated;

-- Superadmin accounts stored securely in database (salted scrypt password hash + TOTP secret)
CREATE TABLE IF NOT EXISTS reg_form.superadmins (
  id BIGSERIAL PRIMARY KEY,
  email VARCHAR(120) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL DEFAULT 'Superadmin',
  password_hash TEXT NOT NULL,
  totp_secret VARCHAR(64) NOT NULL,
  must_reset_password BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE reg_form.superadmins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE reg_form.superadmins FROM PUBLIC, anon, authenticated;

-- Student correction requests when form is locked (no student login required; keyed by reference_no / board_roll_number)
CREATE TABLE IF NOT EXISTS reg_form.correction_requests (
  id BIGSERIAL PRIMARY KEY,
  reference_no VARCHAR(32) NOT NULL,
  board_roll_number VARCHAR(64) NOT NULL,
  student_name VARCHAR(150) NOT NULL,
  reason TEXT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  admin_remark TEXT,
  resolved_by VARCHAR(120),
  resolved_at TIMESTAMPTZ,
  read_by_users JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE reg_form.correction_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE reg_form.correction_requests FROM PUBLIC, anon, authenticated;



