<?php
/**
 * DR. PANDA v4  ·  php/patient.php
 * ─────────────────────────────────────────────────────────────
 * Returns a patient's profile for the View Patient page.
 * Only accessible by doctors.
 *
 *   GET /php/patient.php?id=N
 */
require_once __DIR__ . '/db.php';

require_auth('doctor');   // only doctors may view patient profiles

$pid = (int)($_GET['id'] ?? 0);
if (!$pid) fail('Patient id is required.');

$patient = row(
    'SELECT id, name, phone, blood_group, district, dob, gender
     FROM users
     WHERE id = ? AND role = "patient"',
    'i', $pid
);
if (!$patient) fail('Patient not found.', 404);

// Attach the patient's recorded allergens
$patient['allergens'] = array_column(
    rows(
        'SELECT allergen FROM patient_allergens WHERE patient_id = ?',
        'i', $pid
    ),
    'allergen'
);

ok(['patient' => $patient]);
