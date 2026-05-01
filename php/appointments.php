<?php
/**
 * DR. PANDA ·  php/appointments.php
 * ─────────────────────────────────────────────────────────────
 * Manages appointment booking, listing and doctor responses.
 *
 *   GET  /php/appointments.php              — list my appointments
 *   POST /php/appointments.php              — patient books new appointment
 *   POST /php/appointments.php?action=respond — doctor confirms or declines
 */
require_once __DIR__ . '/db.php';

$user   = require_auth();
$action = $_GET['action'] ?? '';

/* ── GET — list appointments ────────────────────────────────── */
if ($_SERVER['REQUEST_METHOD'] === 'GET') {

    if ($user['role'] === 'patient') {
        // Patient sees their own appointments with doctor name + specialisation
        $appts = rows(
            'SELECT a.id, a.doctor_id, a.slot, a.date, a.fee_ugx,
                    a.notes, a.status, a.doctor_response, a.created_at,
                    u.name   AS doctor_name,
                    dp.specialisation AS spec
             FROM appointments a
             JOIN users u            ON a.doctor_id = u.id
             JOIN doctor_profiles dp ON a.doctor_id = dp.user_id
             WHERE a.patient_id = ?
             ORDER BY a.created_at DESC',
            'i', $user['id']
        );
    } else {
        // Doctor sees appointments assigned to them with patient name
        $appts = rows(
            'SELECT a.id, a.patient_id, a.slot, a.date, a.fee_ugx,
                    a.notes, a.status, a.doctor_response, a.created_at,
                    u.name AS patient_name
             FROM appointments a
             JOIN users u ON a.patient_id = u.id
             WHERE a.doctor_id = ?
             ORDER BY a.created_at DESC',
            'i', $user['id']
        );
    }
    ok(['appointments' => $appts]);
}

/* ── POST from here ─────────────────────────────────────────── */
allow_method('POST');

/* ── Book new appointment (patient only) ────────────────────── */
if ($action === '') {
    require_auth('patient');
    require_fields('doctor_id', 'slot', 'date', 'fee');

    $docId = (int)(body()['doctor_id']);
    $slot  = field('slot');
    $rawDate = field('date');
    $parsedTs = strtotime($rawDate);
    $date  = $parsedTs ? date('Y-m-d', $parsedTs) : $rawDate;
    $fee   = (int)(body()['fee']);
    $notes = field('notes');
    $pay   = field('payment_method', 'clinic');

    // ── Business rule: slot must not already be taken ────────
    // A patient cannot book a slot that is already pending or confirmed
    $taken = row(
        "SELECT id FROM appointments
         WHERE doctor_id = ? AND slot = ? AND date = ?
           AND status IN ('pending','confirmed')",
        'iss', $docId, $slot, $date
    );
    if ($taken) fail('This slot has already been booked. Please choose another time.');

    // ── Insert the appointment ───────────────────────────────
    $apptId = insert(
        'INSERT INTO appointments
             (patient_id, doctor_id, slot, date, fee_ugx, notes, payment_method, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, "pending")',
        'iisisss',
        $user['id'], $docId, $slot, $date, $fee, $notes, $pay
    );
    if (!$apptId) {
        $fallback = row(
            'SELECT id FROM appointments
             WHERE patient_id = ? AND doctor_id = ? AND slot = ? AND date = ?
             ORDER BY id DESC LIMIT 1',
            'iiss', $user['id'], $docId, $slot, $date
        );
        $apptId = (int)($fallback['id'] ?? 0);
    }

    // ── Notify the doctor ────────────────────────────────────
    // The doctor will see this in their notification bell
    $body_text = $user['name'] . ' has requested ' . $slot . ' on ' . $date
               . '. Reason: ' . ($notes ?: 'Not specified.');
    insert(
        'INSERT INTO notifications (for_user, type, title, body)
         VALUES (?, "appointment", "New appointment request", ?)',
        'is', $docId, $body_text
    );

    ok(['appointment_id' => $apptId]);
}

/* ── Doctor responds: confirm or decline ────────────────────── */
if ($action === 'respond') {
    require_auth('doctor');
    require_fields('appointment_id', 'status');

    $apptId  = (int)(body()['appointment_id']);
    $status  = field('status');      // 'confirmed' or 'declined'
    $message = field('doctor_response');

    if (!in_array($status, ['confirmed', 'declined'], true))
        fail('Status must be "confirmed" or "declined".');

    // Verify this appointment belongs to the logged-in doctor
    $appt = row(
        'SELECT * FROM appointments WHERE id = ? AND doctor_id = ?',
        'ii', $apptId, $user['id']
    );
    if (!$appt) fail('Appointment not found.', 404);

    // Use a sensible default message if the doctor left the field blank
    $default = $status === 'confirmed'
        ? 'Your appointment is confirmed. Please arrive 10 minutes early.'
        : 'This slot is no longer available. Please book another time.';
    $msg = $message ?: $default;

    // ── Update the appointment record ────────────────────────
    exec_sql(
        'UPDATE appointments SET status = ?, doctor_response = ? WHERE id = ?',
        'ssi', $status, $msg, $apptId
    );

    // ── Notify the patient ───────────────────────────────────
    $title = $status === 'confirmed' ? 'Appointment confirmed' : 'Appointment declined';
    $notif = $status === 'confirmed'
        ? $user['name'] . ' confirmed your appointment at ' . $appt['slot']
          . ' on ' . $appt['date'] . '. ' . $msg
        : $user['name'] . ' could not accept your slot at ' . $appt['slot']
          . '. ' . $msg;

    insert(
        'INSERT INTO notifications (for_user, type, title, body)
         VALUES (?, ?, ?, ?)',
        'isss', $appt['patient_id'], 'response', $title, $notif
    );

    ok(['status' => $status, 'message' => $msg]);
}

fail('Unknown action.', 404);
