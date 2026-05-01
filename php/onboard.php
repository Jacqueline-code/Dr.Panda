<?php
/**
 * DR. PANDA v4  ·  php/onboard.php
 * ─────────────────────────────────────────────────────────────
 * Saves onboarding data after registration.
 *
 *   POST ?role=patient  — blood group, district, allergens
 *   POST ?role=doctor   — specialisation, fee, schedule, clinic
 *
 * Both endpoints update the user's onboarded flag to 1 and
 * refresh the session so the redirect goes to the right page.
 */
require_once __DIR__ . '/db.php';
allow_method('POST');

$user = require_auth();               // must be logged in
$role = $_GET['role'] ?? $user['role'];

/* ══════════════════════════════════════════════════════════════
   PATIENT ONBOARDING
══════════════════════════════════════════════════════════════ */
if ($role === 'patient') {
    $dob      = field('dob');
    $gender   = field('gender');
    $blood    = field('blood_group');
    $district = field('district');
    $allergens = body()['allergens'] ?? [];   // array of strings from JS

    // Update core user row
    exec_sql(
        'UPDATE users SET dob = ?, gender = ?, blood_group = ?, district = ?, onboarded = 1
         WHERE id = ?',
        'ssssi', $dob, $gender, $blood, $district, $user['id']
    );

    // Replace allergens — delete old ones, insert new set
    exec_sql('DELETE FROM patient_allergens WHERE patient_id = ?', 'i', $user['id']);
    foreach ($allergens as $a) {
        $a = trim(htmlspecialchars($a, ENT_QUOTES, 'UTF-8'));
        if ($a !== '') {
            exec_sql(
                'INSERT INTO patient_allergens (patient_id, allergen) VALUES (?, ?)',
                'is', $user['id'], $a
            );
        }
    }

    // Refresh session with updated data
    $updated = row(
        'SELECT id, name, email, role, phone, blood_group, district, onboarded
         FROM users WHERE id = ?',
        'i', $user['id']
    );
    $updated['allergens'] = $allergens;
    set_user($updated);
    ok(['user' => $updated]);
}

/* ══════════════════════════════════════════════════════════════
   DOCTOR ONBOARDING
══════════════════════════════════════════════════════════════ */
if ($role === 'doctor') {
    $spec      = field('specialisation');
    $qual      = field('qualification');
    $exp       = field('experience');
    $bio       = field('bio');
    $fee       = (int)(body()['fee'] ?? 35000);
    $start     = field('start_time', '09:00');
    $end       = field('end_time',   '17:00');
    $clinic    = field('clinic');
    $district  = field('district');
    $address   = field('address');
    $days      = implode(',', body()['working_days'] ?? []);
    $payments  = body()['payments']  ?? ['Clinic'];
    $languages = implode(',', body()['languages'] ?? ['English']);

    // Validate that at least a specialisation was given
    if (!$spec) fail('Specialisation is required.');

    // Update district on main user row
    exec_sql('UPDATE users SET district = ?, onboarded = 1 WHERE id = ?', 'si', $district, $user['id']);

    // UPSERT doctor profile — works whether the row already exists or not
    exec_sql(
        'INSERT INTO doctor_profiles
             (user_id, specialisation, qualification, experience, bio,
              fee_ugx, start_time, end_time, clinic, address, working_days, languages)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
             specialisation = VALUES(specialisation),
             qualification  = VALUES(qualification),
             experience     = VALUES(experience),
             bio            = VALUES(bio),
             fee_ugx        = VALUES(fee_ugx),
             start_time     = VALUES(start_time),
             end_time       = VALUES(end_time),
             clinic         = VALUES(clinic),
             address        = VALUES(address),
             working_days   = VALUES(working_days),
             languages      = VALUES(languages)',
        'issssissssss',
        $user['id'], $spec, $qual, $exp, $bio,
        $fee, $start, $end, $clinic, $address, $days, $languages
    );

    // Replace payment methods
    exec_sql('DELETE FROM doctor_payments WHERE doctor_id = ?', 'i', $user['id']);
    foreach ($payments as $m) {
        $m = trim(htmlspecialchars($m, ENT_QUOTES, 'UTF-8'));
        if ($m !== '') {
            exec_sql(
                'INSERT INTO doctor_payments (doctor_id, method) VALUES (?, ?)',
                'is', $user['id'], $m
            );
        }
    }

    // Refresh session
    $updated = row(
        'SELECT id, name, email, role, phone, district, onboarded FROM users WHERE id = ?',
        'i', $user['id']
    );
    $dp = row('SELECT * FROM doctor_profiles WHERE user_id = ?', 'i', $user['id']);
    if ($dp) {
        if (isset($dp['id'])) $dp['doctor_profile_id'] = $dp['id'];
        unset($dp['id']);
        $updated = array_merge($updated, $dp);
    }
    $updated['payments'] = $payments;
    set_user($updated);
    ok(['user' => $updated]);
}

fail('Unknown role.');
