-- ================================================================
-- DR. PANDA HEALTH SYSTEM  ·  drpanda.sql
-- ================================================================

-- ================================================================

CREATE DATABASE IF NOT EXISTS drpanda
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE drpanda;

-- ── USERS ─────────────────────────────────────────────────────
-- Single table for patients and doctors (role column differentiates)
CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(120) NOT NULL,
  email         VARCHAR(180) NOT NULL UNIQUE,
  password      VARCHAR(255) NOT NULL,      -- bcrypt via password_hash()
  role          ENUM('patient','doctor') NOT NULL,
  phone         VARCHAR(20),
  -- patient fields
  dob           DATE,
  gender        VARCHAR(30),
  blood_group   VARCHAR(6),
  district      VARCHAR(80),
  -- flags
  onboarded     TINYINT(1) NOT NULL DEFAULT 0,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_email (email),
  INDEX idx_role  (role)
) ENGINE=InnoDB;

-- ── PATIENT ALLERGENS ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS patient_allergens (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id    INT UNSIGNED NOT NULL,
  allergen      VARCHAR(80)  NOT NULL,
  UNIQUE KEY uq_pat_al (patient_id, allergen),
  FOREIGN KEY (patient_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ── DOCTOR PROFILES ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS doctor_profiles (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id         INT UNSIGNED NOT NULL UNIQUE,
  specialisation  VARCHAR(100),
  qualification   VARCHAR(255),
  experience      VARCHAR(60),
  bio             TEXT,
  fee_ugx         INT UNSIGNED DEFAULT 35000,
  start_time      TIME DEFAULT '09:00:00',
  end_time        TIME DEFAULT '17:00:00',
  working_days    VARCHAR(60) DEFAULT 'Mon,Tue,Wed,Thu,Fri',
  clinic          VARCHAR(150),
  address         VARCHAR(255),
  languages       VARCHAR(150) DEFAULT 'English',
  rating          DECIMAL(3,2) DEFAULT 4.50,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ── DOCTOR ACCEPTED PAYMENT METHODS ───────────────────────────
CREATE TABLE IF NOT EXISTS doctor_payments (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  doctor_id   INT UNSIGNED NOT NULL,
  method      VARCHAR(40)  NOT NULL,
  UNIQUE KEY uq_doc_pay (doctor_id, method),
  FOREIGN KEY (doctor_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ── APPOINTMENTS ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS appointments (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id       INT UNSIGNED NOT NULL,
  doctor_id        INT UNSIGNED NOT NULL,
  slot             VARCHAR(10)  NOT NULL,   -- e.g. '09:00'
  date             VARCHAR(20)  NOT NULL,   -- e.g. '15 Apr 2026'
  fee_ugx          INT UNSIGNED NOT NULL,
  platform_fee     INT UNSIGNED DEFAULT 2000,
  payment_method   VARCHAR(30)  DEFAULT 'clinic',
  notes            TEXT,                    -- patient's reason for visit
  status           ENUM('pending','confirmed','declined','completed') DEFAULT 'pending',
  doctor_response  TEXT,
  created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_patient  (patient_id),
  INDEX idx_doctor   (doctor_id),
  INDEX idx_slot     (doctor_id, date, slot),
  FOREIGN KEY (patient_id) REFERENCES users(id),
  FOREIGN KEY (doctor_id)  REFERENCES users(id)
) ENGINE=InnoDB;

-- ── PRESCRIPTIONS ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS prescriptions (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id        INT UNSIGNED NOT NULL,
  doctor_id         INT UNSIGNED NOT NULL,
  appointment_id    INT UNSIGNED,
  clinical_notes    TEXT,
  is_referral       TINYINT(1) DEFAULT 0,
  referral_to       VARCHAR(150),
  referral_reason   TEXT,
  created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_patient (patient_id),
  FOREIGN KEY (patient_id)     REFERENCES users(id),
  FOREIGN KEY (doctor_id)      REFERENCES users(id),
  FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ── PRESCRIPTION LINE ITEMS ────────────────────────────────────
CREATE TABLE IF NOT EXISTS prescription_drugs (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  prescription_id   INT UNSIGNED NOT NULL,
  drug_name         VARCHAR(120) NOT NULL,
  dose              VARCHAR(80),
  duration          VARCHAR(80),
  FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ── NOTIFICATIONS ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  for_user    INT UNSIGNED NOT NULL,
  type        ENUM('appointment','prescription','response','info') DEFAULT 'info',
  title       VARCHAR(150) NOT NULL,
  body        TEXT,
  is_read     TINYINT(1) DEFAULT 0,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user_read (for_user, is_read),
  FOREIGN KEY (for_user) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ── LOGIN RATE LIMITING ────────────────────────────────────────
-- One row per (IP, 5-min window). Cleaned up by TRUNCATE or cron.
CREATE TABLE IF NOT EXISTS login_attempts (
  ip        VARCHAR(45)  NOT NULL,
  window    VARCHAR(20)  NOT NULL,   -- 'YYYY-MM-DD HH:MM' 5-min bucket
  attempts  TINYINT UNSIGNED DEFAULT 1,
  PRIMARY KEY (ip, window)
) ENGINE=InnoDB;

-- ── SEED DEMO DATA ─────────────────────────────────────────────
-- Passwords = 'demo1234' hashed with bcrypt (cost 12)
-- You can log in with patient@drpanda.ug / demo1234
--                   doctor@drpanda.ug  / demo1234

INSERT IGNORE INTO users
  (id,name,email,password,role,phone,blood_group,district,onboarded)
VALUES
  (1,'Amara Nakato',
   'patient@drpanda.ug',
   '$2y$12$9Vb5QZqR3WfJlOuKxY7.ROk3LvCzG1VnH4e8dPmEqA2X5rTiYw6wW',
   'patient','0700123456','O+','Kampala',1),
  (2,'Dr. James Okello',
   'doctor@drpanda.ug',
   '$2y$12$9Vb5QZqR3WfJlOuKxY7.ROk3LvCzG1VnH4e8dPmEqA2X5rTiYw6wW',
   'doctor','0701234567',NULL,'Kampala',1);

INSERT IGNORE INTO patient_allergens (patient_id,allergen) VALUES
  (1,'Penicillin'),(1,'NSAIDs');

INSERT IGNORE INTO doctor_profiles
  (user_id,specialisation,qualification,experience,bio,fee_ugx,start_time,end_time,clinic,working_days,languages)
VALUES
  (2,'Cardiologist','MBChB (Makerere), MMed Internal Medicine','More than 15 years',
   'Interventional cardiology specialist. Formerly at Mulago National Referral Hospital.',
   70000,'08:00:00','15:00:00','Mulago National Referral Hospital',
   'Mon,Tue,Wed,Thu,Fri','English,Luganda');

INSERT IGNORE INTO doctor_payments (doctor_id,method) VALUES
  (2,'Clinic'),(2,'NHIS'),(2,'Bank');

-- Sample pending appointment so both demo accounts have data immediately
INSERT IGNORE INTO appointments
  (id,patient_id,doctor_id,slot,date,fee_ugx,notes,status)
VALUES
  (101,1,2,'10:00','15 Apr 2026',70000,'Hypertension follow-up. BP elevated for 3 weeks.','pending');

-- Sample prescription
INSERT IGNORE INTO prescriptions (id,patient_id,doctor_id,clinical_notes) VALUES
  (201,1,2,'Ongoing hypertension management.');
INSERT IGNORE INTO prescription_drugs (prescription_id,drug_name,dose,duration) VALUES
  (201,'Atenolol 50mg','1 tablet daily','30 days'),
  (201,'Vitamin D3 1000IU','1 tablet daily','30 days');

-- Seed notifications
INSERT IGNORE INTO notifications (id,for_user,type,title,body) VALUES
  (301,1,'prescription','New prescription',
   'Dr. James Okello has prescribed medication for you. Open the pharmacy to view and order.'),
  (302,2,'appointment','New appointment request',
   'Amara Nakato has requested 10:00 on 15 Apr 2026. Reason: Hypertension follow-up. BP elevated for 3 weeks.');
