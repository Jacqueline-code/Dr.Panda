<?php
/**
 * DR. PANDA v4  ·  php/db.php
 * ─────────────────────────────────────────────────────────────
 * Central database connection and helper functions.
 * Uses mysqli — the standard taught in class.
 *
 * XAMPP SETUP:
 *   1. Start Apache + MySQL in XAMPP Control Panel
 *   2. Open phpMyAdmin → New → name it "drpanda" → Create
 *   3. Click drpanda → Import → choose sql/drpanda.sql → Go
 *   4. Put this project folder inside htdocs/drpanda/
 *   5. Visit http://localhost/drpanda/
 *
 * XAMPP default credentials: root / (empty password)
 * Change DB_PASS below if you set a MySQL root password.
 */

define('DB_HOST', 'localhost');
define('DB_USER', 'root');
define('DB_PASS', '');          // empty by default in XAMPP
define('DB_NAME', 'drpanda');
define('DB_PORT', 3306);

if (PHP_SAPI !== 'cli') {
    ini_set('display_errors', '0');
}

set_exception_handler(function ($e) {
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'ok' => false,
        'error' => 'Internal server error.',
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
});

/* ── Connection (singleton) ────────────────────────────────── */
function db(): mysqli {
    static $conn = null;
    if ($conn !== null) return $conn;

    // mysqli_report makes mysqli throw exceptions on errors
    // instead of silently returning false — catches every SQL mistake
    mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

    try {
        $conn = new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME, DB_PORT);
        $conn->set_charset('utf8mb4');
    } catch (mysqli_sql_exception $e) {
        // Send a clean JSON error — never expose the real message to the browser
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode([
            'ok'    => false,
            'error' => 'Database unavailable. Make sure XAMPP MySQL is running and the drpanda database exists.'
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    return $conn;
}

/* ── Prepared-statement helpers ────────────────────────────── */

/**
 * run(sql, types, ...values)
 * Prepares, binds, executes. Returns the mysqli_stmt.
 * types string: 's'=string, 'i'=int, 'd'=double, 'b'=blob
 *
 * Example:
 *   $stmt = run('INSERT INTO users (name,email) VALUES (?,?)', 'ss', $name, $email);
 */
function run(string $sql, string $types = '', ...$values): mysqli_stmt {
    $stmt = db()->prepare($sql);
    if ($types !== '' && count($values)) {
        $stmt->bind_param($types, ...$values);
    }
    $stmt->execute();
    return $stmt;
}

/**
 * rows(sql, types, ...values) → array of associative arrays
 * Use for SELECT queries that return multiple rows.
 */
function rows(string $sql, string $types = '', ...$values): array {
    $stmt   = run($sql, $types, ...$values);
    $result = $stmt->get_result();
    $data   = [];
    while ($row = $result->fetch_assoc()) $data[] = $row;
    $stmt->close();
    return $data;
}

/**
 * row(sql, types, ...values) → array|null
 * Use for SELECT queries that return one row (or none).
 */
function row(string $sql, string $types = '', ...$values): ?array {
    $stmt   = run($sql, $types, ...$values);
    $result = $stmt->get_result();
    $data   = $result->fetch_assoc();
    $stmt->close();
    return $data ?: null;
}

/**
 * insert(sql, types, ...values) → int (last insert id)
 * Use for INSERT statements.
 */
function insert(string $sql, string $types = '', ...$values): int {
    $stmt = run($sql, $types, ...$values);
    $id   = (int) db()->insert_id;
    $stmt->close();
    return $id;
}

/**
 * exec(sql, types, ...values) → int (affected rows)
 * Use for UPDATE, DELETE statements.
 */
function exec_sql(string $sql, string $types = '', ...$values): int {
    $stmt    = run($sql, $types, ...$values);
    $affected = $stmt->affected_rows;
    $stmt->close();
    return $affected;
}

/* ── Response helpers ──────────────────────────────────────── */

/** Always use ok() / fail() instead of echo + exit directly */
function ok(array $data = []): void {
    header('Content-Type: application/json; charset=utf-8');
    $response = array_merge(['ok' => true], $data);
    $json = json_encode($response, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        http_response_code(500);
        echo json_encode(['ok' => false, 'error' => 'JSON encoding error'], JSON_UNESCAPED_UNICODE);
    } else {
        echo $json;
    }
    exit;
}

function fail(string $msg, int $code = 400): void {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    $json = json_encode(['ok' => false, 'error' => $msg], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        echo '{"ok":false,"error":"Internal error"}';
    } else {
        echo $json;
    }
    exit;
}

/* ── Session helpers ───────────────────────────────────────── */

function start_session(): void {
    if (session_status() !== PHP_SESSION_ACTIVE) {
        // Secure session cookie — httponly prevents JS from reading it
        session_set_cookie_params([
            'lifetime' => 0,           // expires when browser closes
            'path'     => '/',
            'secure'   => false,       // set true when deployed on HTTPS
            'httponly' => true,
            'samesite' => 'Strict',
        ]);
        session_start();
    }
}

/** Return the logged-in user array, or null */
function get_user(): ?array {
    start_session();
    return $_SESSION['user'] ?? null;
}

/**
 * require_auth(?role)
 * Returns the user array if authenticated and role matches.
 * Sends 401/403 JSON and exits if not.
 */
function require_auth(?string $role = null): array {
    $user = get_user();
    if (!$user) fail('Not authenticated. Please log in.', 401);
    if ($role && $user['role'] !== $role) fail('Access denied.', 403);

    // Regenerate session id every 15 minutes — prevents session fixation
    if (!isset($_SESSION['regen_at']) || time() - $_SESSION['regen_at'] > 900) {
        session_regenerate_id(true);
        $_SESSION['regen_at'] = time();
    }
    return $user;
}

/** Write user data to the session after a successful login */
function set_user(array $user): void {
    start_session();
    session_regenerate_id(true);    // new id on every login
    $_SESSION['user']     = $user;
    $_SESSION['regen_at'] = time();
}

/** Destroy the session completely on sign-out */
function clear_session(): void {
    start_session();
    $_SESSION = [];
    session_destroy();
    setcookie(session_name(), '', time() - 3600, '/');
}

/* ── Input helpers ─────────────────────────────────────────── */

/** Decode the JSON request body once and cache it */
function body(): array {
    static $b = null;
    if ($b !== null) return $b;
    $b = json_decode(file_get_contents('php://input'), true) ?? [];
    return $b;
}

/**
 * field(key, default)
 * Read a body field, trim it, and strip HTML-dangerous characters.
 * For arrays (e.g. allergens list) use body()['key'] directly.
 */
function field(string $k, $default = '') {
    $v = body()[$k] ?? $default;
    return is_string($v)
        ? htmlspecialchars(trim($v), ENT_QUOTES, 'UTF-8')
        : $v;
}

/** Require that all listed fields exist and are non-empty in the body */
function require_fields(string ...$fields): void {
    foreach ($fields as $f) {
        $v = body()[$f] ?? null;
        if ($v === null || $v === '' || $v === []) {
            fail("Missing required field: {$f}.");
        }
    }
}

/** Enforce HTTP method — sends 405 and exits if wrong */
function allow_method(string $method): void {
    if ($_SERVER['REQUEST_METHOD'] !== strtoupper($method)) {
        fail('Method not allowed.', 405);
    }
}
