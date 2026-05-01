<?php
declare(strict_types=1);

$port = $argv[1] ?? '8090';
$base = "http://127.0.0.1:{$port}/php/";
$ts = time();
$patEmail = "pat{$ts}@test.local";
$docEmail = "doc{$ts}@test.local";
$pass = 'testpass123';

function req(string $base, string $path, string $method = 'GET', ?array $json = null, array &$cookie = []): array {
    $ch = curl_init($base . $path);
    $headers = ['Accept: application/json'];
    if (!empty($cookie)) {
        $headers[] = 'Cookie: ' . implode('; ', $cookie);
    }
    if ($json !== null) {
        $payload = json_encode($json);
        $headers[] = 'Content-Type: application/json';
        curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
    }
    curl_setopt($ch, CURLOPT_CUSTOMREQUEST, $method);
    curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_HEADER, true);
    $resp = curl_exec($ch);
    if ($resp === false) {
        throw new RuntimeException('Curl error: ' . curl_error($ch));
    }
    $status = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $headerSize = curl_getinfo($ch, CURLINFO_HEADER_SIZE);
    $rawHeaders = substr($resp, 0, $headerSize);
    $body = substr($resp, $headerSize);
    curl_close($ch);

    foreach (explode("\r\n", $rawHeaders) as $line) {
        if (stripos($line, 'Set-Cookie:') === 0) {
            $pair = trim(substr($line, strlen('Set-Cookie:')));
            $kv = explode(';', $pair, 2)[0];
            $cookie[explode('=', $kv, 2)[0]] = $kv;
        }
    }

    $decoded = json_decode($body, true);
    return ['status' => $status, 'body' => $decoded, 'raw' => $body];
}

function must(bool $cond, string $msg): void {
    if (!$cond) {
        throw new RuntimeException($msg);
    }
}

$patCookie = [];
$docCookie = [];

$r = req($base, 'auth.php?action=me', 'GET', null, $patCookie);
must($r['status'] === 401, 'Expected unauthenticated /me to return 401');

$r = req($base, 'auth.php?action=register', 'POST', [
    'name' => 'Test Patient',
    'email' => $patEmail,
    'password' => $pass,
    'role' => 'patient',
    'phone' => '0700000001',
    'specialisation' => '',
], $patCookie);
must(($r['body']['ok'] ?? false) === true, 'Patient register failed: ' . $r['raw']);
$patId = (int)$r['body']['user']['id'];

$r = req($base, 'onboard.php?role=patient', 'POST', [
    'dob' => '1998-01-01',
    'gender' => 'Female',
    'blood_group' => 'A+',
    'district' => 'Kampala',
    'allergens' => ['NSAIDs'],
], $patCookie);
must(($r['body']['ok'] ?? false) === true, 'Patient onboarding failed: ' . $r['raw']);

req($base, 'auth.php?action=logout', 'POST', [], $patCookie);

$r = req($base, 'auth.php?action=login', 'POST', [
    'email' => $patEmail,
    'password' => $pass,
], $patCookie);
must(($r['body']['ok'] ?? false) === true, 'Patient login failed: ' . $r['raw']);

$r = req($base, 'auth.php?action=register', 'POST', [
    'name' => 'Dr Test Medic',
    'email' => $docEmail,
    'password' => $pass,
    'role' => 'doctor',
    'phone' => '0700000002',
    'specialisation' => 'Cardiologist',
], $docCookie);
must(($r['body']['ok'] ?? false) === true, 'Doctor register failed: ' . $r['raw']);
$docId = (int)$r['body']['user']['id'];

$r = req($base, 'onboard.php?role=doctor', 'POST', [
    'specialisation' => 'Cardiologist',
    'qualification' => 'MBChB',
    'experience' => '5 years',
    'bio' => 'Testing',
    'fee' => 65000,
    'start_time' => '09:00',
    'end_time' => '17:00',
    'working_days' => ['Mon', 'Tue'],
    'payments' => ['Clinic', 'Bank'],
    'clinic' => 'Test Clinic',
    'district' => 'Kampala',
    'address' => 'Test Address',
    'languages' => ['English'],
], $docCookie);
must(($r['body']['ok'] ?? false) === true, 'Doctor onboarding failed: ' . $r['raw']);

$r = req($base, 'appointments.php', 'POST', [
    'doctor_id' => $docId,
    'slot' => '16:30',
    'date' => date('d M Y'),
    'fee' => 65000,
    'notes' => 'E2E check',
    'payment_method' => 'clinic',
], $patCookie);
must(($r['body']['ok'] ?? false) === true, 'Book appointment failed: ' . $r['raw']);
$apptId = (int)$r['body']['appointment_id'];

$r = req($base, 'appointments.php?action=respond', 'POST', [
    'appointment_id' => $apptId,
    'status' => 'confirmed',
    'doctor_response' => 'See you soon',
], $docCookie);
must(($r['body']['ok'] ?? false) === true, 'Appointment response failed: ' . $r['raw']);

$r = req($base, 'prescriptions.php', 'POST', [
    'patient_id' => $patId,
    'appointment_id' => $apptId,
    'drugs' => [['name' => 'Paracetamol 500mg', 'dose' => '1 tablet', 'duration' => '5 days']],
    'clinical_notes' => 'hydrate',
    'is_referral' => false,
    'referral_to' => '',
    'referral_reason' => '',
], $docCookie);
must(($r['body']['ok'] ?? false) === true, 'Prescription save failed: ' . $r['raw']);

require_once __DIR__ . '/../php/db.php';
$p = row('SELECT id, onboarded FROM users WHERE email = ?', 's', $patEmail);
$d = row('SELECT id, onboarded FROM users WHERE email = ?', 's', $docEmail);
$a = row('SELECT id FROM appointments WHERE patient_id = ? AND doctor_id = ? ORDER BY id DESC LIMIT 1', 'ii', $p['id'], $d['id']);
$rx = row('SELECT id FROM prescriptions WHERE patient_id = ? AND doctor_id = ? ORDER BY id DESC LIMIT 1', 'ii', $p['id'], $d['id']);
must((bool)$p && (bool)$d && (bool)$a && (bool)$rx, 'DB write validation failed');

echo "E2E_OK patient={$patEmail} doctor={$docEmail} appointment={$apptId}\n";
