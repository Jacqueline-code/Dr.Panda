<?php
/**
 * DR. PANDA  ·  php/doctors.php
 * ─────────────────────────────────────────────────────────────
 * Returns doctor data for Find Doctor and Book Appointment pages.
 *
 *   GET /php/doctors.php        — list all onboarded doctors
 *   GET /php/doctors.php?id=N   — single doctor by id
 *
 * No authentication required — the doctor list is publicly
 * visible so patients can browse before logging in.
 * Taken slots are attached so the JS can mark them in the UI.
 */
require_once __DIR__ . '/db.php';

$id = isset($_GET['id']) ? (int)$_GET['id'] : 0;

/* ── Single doctor ──────────────────────────────────────────── */
if ($id) {
    $doc = row(
        'SELECT u.id, u.name, u.phone,
                dp.specialisation, dp.qualification, dp.experience, dp.bio,
                dp.fee_ugx, dp.start_time, dp.end_time, dp.clinic,
                dp.address, dp.working_days, dp.languages, dp.rating
         FROM users u
         JOIN doctor_profiles dp ON u.id = dp.user_id
         WHERE u.id = ? AND u.role = "doctor" AND u.onboarded = 1',
        'i', $id
    );
    if (!$doc) fail('Doctor not found.', 404);

    // Accepted payment methods
    $doc['payments'] = array_column(
        rows('SELECT method FROM doctor_payments WHERE doctor_id = ?', 'i', $id),
        'method'
    );

    // Slots already booked (pending or confirmed) for today onward
    // so the JS can mark them as taken
    $doc['taken'] = array_column(
        rows(
            "SELECT slot FROM appointments
             WHERE doctor_id = ? AND status IN ('pending','confirmed')",
            'i', $id
        ),
        'slot'
    );

    ok(['doctor' => $doc]);
}

/* ── Full list ──────────────────────────────────────────────── */
$docs = rows(
    'SELECT u.id, u.name, u.phone,
            dp.specialisation, dp.qualification, dp.experience, dp.bio,
            dp.fee_ugx, dp.start_time, dp.end_time, dp.clinic,
            dp.address, dp.working_days, dp.languages, dp.rating
     FROM users u
     JOIN doctor_profiles dp ON u.id = dp.user_id
     WHERE u.role = "doctor" AND u.onboarded = 1
     ORDER BY dp.specialisation, u.name'
);

foreach ($docs as &$d) {
    $d['payments'] = array_column(
        rows('SELECT method FROM doctor_payments WHERE doctor_id = ?', 'i', $d['id']),
        'method'
    );
    $d['taken'] = array_column(
        rows(
            "SELECT slot FROM appointments
             WHERE doctor_id = ? AND status IN ('pending','confirmed')",
            'i', $d['id']
        ),
        'slot'
    );
}
unset($d); // break the reference

ok(['doctors' => $docs]);
