<?php
/**
 * DR. PANDA v4  ·  php/auth.php
 * ─────────────────────────────────────────────────────────────
 * Handles all authentication actions via query string:
 *
 *   GET  ?action=me        — return logged-in user or 401
 *   POST ?action=login     — verify credentials, start session
 *   POST ?action=register  — create account, start session
 *   POST ?action=logout    — destroy session
 *
 * Passwords are stored as bcrypt hashes (password_hash / password_verify).
 * Rate limiting is enforced per IP in the login_attempts table.
 */
require_once __DIR__ . '/db.php';

$action = $_GET['action'] ?? '';

/* ── GET /me ── who is currently logged in? ─────────────────── */
if ($action === 'me') {
    $user = get_user();
    if (!$user) fail('Not authenticated.', 401);

    // Attach live allergens for patients (needed by pharmacy allergen check)
    if ($user['role'] === 'patient') {
        $user['allergens'] = array_column(
            rows('SELECT allergen FROM patient_allergens WHERE patient_id = ?', 'i', $user['id']),
            'allergen'
        );
    }

    // Attach doctor profile fields for doctors
    if ($user['role'] === 'doctor') {
        $dp = row('SELECT * FROM doctor_profiles WHERE user_id = ?', 'i', $user['id']);
        if ($dp) {
            if (isset($dp['id'])) $dp['doctor_profile_id'] = $dp['id'];
            unset($dp['id']);
            $user = array_merge($user, $dp);
        }
        $user['payments'] = array_column(
            rows('SELECT method FROM doctor_payments WHERE doctor_id = ?', 'i', $user['id']),
            'method'
        );
    }

    unset($user['password']); // never send the hash to the client
    ok(['user' => $user]);
}

/* ── POST only from here ────────────────────────────────────── */
allow_method('POST');

/* ── login ──────────────────────────────────────────────────── */
if ($action === 'login') {
    require_fields('email', 'password');

    $email = strtolower(trim(body()['email']));
    $pass  = body()['password'];     // raw — needed for bcrypt verify

    // ── Rate limiting ────────────────────────────────────────
    // Max 5 failed attempts per IP per 5-minute window.
    // Window key = "YYYY-MM-DD HH:MM" rounded to 5-min bucket.
    $ip     = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
    $window = date('Y-m-d H:i', floor(time() / 300) * 300);

    // Keep auth functional even if login_attempts schema is missing/misaligned.
    try {
        $attempt = row(
            'SELECT attempts FROM login_attempts WHERE ip = ? AND `window` = ?',
            'ss', $ip, $window
        );
        if ($attempt && (int)$attempt['attempts'] >= 5) {
            fail('Too many failed login attempts. Please wait 5 minutes.', 429);
        }
    } catch (Throwable $e) {
        // Fail open for rate-limiter faults; main auth flow should still work.
    }

    // ── Look up user ─────────────────────────────────────────
    $found = row('SELECT * FROM users WHERE email = ?', 's', $email);

    if (!$found || !password_verify($pass, $found['password'])) {
        // Record failure — INSERT or increment
        try {
            exec_sql(
                'INSERT INTO login_attempts (ip, `window`, attempts)
                 VALUES (?, ?, 1)
                 ON DUPLICATE KEY UPDATE attempts = attempts + 1',
                'ss', $ip, $window
            );
        } catch (Throwable $e) {
            // Ignore rate-limiter write failures.
        }
        fail('Incorrect email or password.', 401);
    }

    // ── Load role-specific profile data ──────────────────────
    if ($found['role'] === 'patient') {
        $found['allergens'] = array_column(
            rows('SELECT allergen FROM patient_allergens WHERE patient_id = ?', 'i', $found['id']),
            'allergen'
        );
    }
    if ($found['role'] === 'doctor') {
        $dp = row('SELECT * FROM doctor_profiles WHERE user_id = ?', 'i', $found['id']);
        if ($dp) {
            if (isset($dp['id'])) $dp['doctor_profile_id'] = $dp['id'];
            unset($dp['id']);
            $found = array_merge($found, $dp);
        }
        $found['payments'] = array_column(
            rows('SELECT method FROM doctor_payments WHERE doctor_id = ?', 'i', $found['id']),
            'method'
        );
    }

    unset($found['password']);
    set_user($found);
    ok(['user' => $found]);
}

/* ── register ───────────────────────────────────────────────── */
if ($action === 'register') {
    require_fields('name', 'email', 'password', 'role');

    $name  = field('name');
    $email = strtolower(trim(body()['email']));
    $pass  = body()['password'];
    $role  = field('role');
    $phone = field('phone');
    $spec  = field('specialisation');

    // ── Validation ───────────────────────────────────────────
    if (strlen($pass) < 8)
        fail('Password must be at least 8 characters.');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL))
        fail('Invalid email address.');
    if (!in_array($role, ['patient', 'doctor'], true))
        fail('Invalid role selected.');

    // ── Duplicate email check ────────────────────────────────
    $existing = row('SELECT id FROM users WHERE email = ?', 's', $email);
    if ($existing) fail('An account with this email already exists.');

    // ── Hash password with bcrypt ────────────────────────────
    // password_hash uses bcrypt by default (cost 10).
    // This is much stronger than SHA-256 — it is salted and slow by design.
    $hash = password_hash($pass, PASSWORD_DEFAULT);

    // ── Insert user ──────────────────────────────────────────
    $userId = insert(
        'INSERT INTO users (name, email, password, role, phone, onboarded) VALUES (?, ?, ?, ?, ?, 0)',
        'sssss', $name, $email, $hash, $role, $phone
    );

    // Create a blank doctor profile row so onboard.php can UPSERT
    if ($role === 'doctor') {
        exec_sql(
            'INSERT INTO doctor_profiles (user_id, specialisation) VALUES (?, ?)',
            'is', $userId, $spec
        );
    }

    // Return user without password
    $newUser = row(
        'SELECT id, name, email, role, phone, onboarded FROM users WHERE id = ?',
        'i', $userId
    );
    set_user($newUser);
    ok(['user' => $newUser]);
}

/* ── logout ─────────────────────────────────────────────────── */
if ($action === 'logout') {
    clear_session();
    ok(['message' => 'Signed out successfully.']);
}

fail('Unknown action.', 404);
