<?php
/**
 * DR. PANDA  ·  php/prescriptions.php
 * ─────────────────────────────────────────────────────────────
 * Manages prescriptions written by doctors for patients.
 *
 *   GET  /php/prescriptions.php               — patient: my prescriptions
 *   GET  /php/prescriptions.php?patient_id=N  — doctor: a patient's history
 *   POST /php/prescriptions.php               — doctor: write new prescription
 */
require_once __DIR__ . '/db.php';

$user = require_auth();

/* ── GET — fetch prescriptions ──────────────────────────────── */
if ($_SERVER['REQUEST_METHOD'] === 'GET') {

    // Determine which patient's prescriptions to fetch
    if ($user['role'] === 'patient') {
        $pid = $user['id'];
        // Mark all prescription notifications as read now that patient is viewing
        exec_sql(
            'UPDATE notifications SET is_read = 1
             WHERE for_user = ? AND type = "prescription"',
            'i', $pid
        );
    } else {
        // Doctor requesting a specific patient's history
        $pid = (int)($_GET['patient_id'] ?? 0);
        if (!$pid) fail('patient_id is required for doctor view.');
    }

    // Fetch all prescriptions for this patient
    $rxList = rows(
        'SELECT p.id, p.patient_id, p.doctor_id, p.appointment_id,
                p.clinical_notes, p.is_referral, p.referral_to,
                p.referral_reason, p.created_at,
                u.name AS doctor_name
         FROM prescriptions p
         JOIN users u ON p.doctor_id = u.id
         WHERE p.patient_id = ?
         ORDER BY p.created_at DESC',
        'i', $pid
    );

    // Attach the individual drug lines to each prescription
    foreach ($rxList as &$rx) {
        $rx['drugs'] = rows(
            'SELECT drug_name, dose, duration
             FROM prescription_drugs
             WHERE prescription_id = ?',
            'i', $rx['id']
        );
    }
    unset($rx);

    ok(['prescriptions' => $rxList]);
}

/* ── POST — doctor writes a new prescription ────────────────── */
allow_method('POST');
require_auth('doctor');
require_fields('patient_id', 'drugs');

$pid       = (int)(body()['patient_id']);
$drugs     = body()['drugs'];           // array: [{name, dose, duration}]
$apptId    = (int)(body()['appointment_id'] ?? 0);
$notes     = field('clinical_notes');
$isRef     = !empty(body()['is_referral']) ? 1 : 0;
$refTo     = field('referral_to');
$refReason = field('referral_reason');

if (!is_array($drugs) || count($drugs) === 0)
    fail('At least one drug is required.');

// Verify the patient exists
$patient = row('SELECT id, name FROM users WHERE id = ? AND role = "patient"', 'i', $pid);
if (!$patient) fail('Patient not found.', 404);

// ── Insert prescription header ───────────────────────────────
$rxId = insert(
    'INSERT INTO prescriptions
         (patient_id, doctor_id, appointment_id, clinical_notes,
          is_referral, referral_to, referral_reason)
     VALUES (?, ?, ?, ?, ?, ?, ?)',
    'iiisiss',
    $pid,
    $user['id'],
    $apptId ?: null,
    $notes,
    $isRef,
    $refTo,
    $refReason
);

// ── Insert each drug line ────────────────────────────────────
foreach ($drugs as $d) {
    $dname = trim(htmlspecialchars($d['name']    ?? '', ENT_QUOTES, 'UTF-8'));
    $dose  = trim(htmlspecialchars($d['dose']     ?? '', ENT_QUOTES, 'UTF-8'));
    $dur   = trim(htmlspecialchars($d['duration'] ?? '', ENT_QUOTES, 'UTF-8'));
    if ($dname === '') continue;
    exec_sql(
        'INSERT INTO prescription_drugs (prescription_id, drug_name, dose, duration)
         VALUES (?, ?, ?, ?)',
        'isss', $rxId, $dname, $dose, $dur
    );
}

// ── Notify the patient ───────────────────────────────────────
// This makes the pharmacy bell badge light up immediately
$cnt  = count($drugs);
$body_text = $user['name'] . ' has prescribed ' . $cnt
           . ' medication' . ($cnt > 1 ? 's' : '')
           . ' for you. Open the pharmacy to view and order.';
insert(
    'INSERT INTO notifications (for_user, type, title, body)
     VALUES (?, "prescription", "New prescription", ?)',
    'is', $pid, $body_text
);

ok(['prescription_id' => $rxId]);
