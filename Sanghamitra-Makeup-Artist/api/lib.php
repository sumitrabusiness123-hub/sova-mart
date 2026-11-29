<?php
declare(strict_types=1);
require __DIR__ . '/config.php';

const SITE_ROOT = __DIR__ . '/..';
const CONTENT_FILE = SITE_ROOT . '/data/content.json';
const UPLOAD_DIR = SITE_ROOT . '/assets/images/uploads';
const UPLOAD_URL = 'assets/images/uploads';
const BOOKING_STATUSES = ['new', 'contacted', 'confirmed', 'completed', 'cancelled'];

header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
header('X-Frame-Options: DENY');

function json_out($data, int $code = 200): void {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function fail(string $msg, int $code = 400): void { json_out(['ok' => false, 'error' => $msg], $code); }

function body_json(): array {
    $raw = file_get_contents('php://input', false, null, 0, 2 * 1024 * 1024) ?: '';
    $d = json_decode($raw, true);
    return is_array($d) ? $d : [];
}

function client_ip(): string { return substr((string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'), 0, 45); }

function db(): PDO {
    static $pdo = null;
    if ($pdo) return $pdo;
    if (!is_dir(PRIVATE_DIR)) mkdir(PRIVATE_DIR, 0750, true);
    $pdo = new PDO('sqlite:' . PRIVATE_DIR . '/site.sqlite', null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $pdo->exec('PRAGMA journal_mode = WAL');
    $pdo->exec('CREATE TABLE IF NOT EXISTS admins (id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS bookings (id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT, event_date TEXT, location TEXT, service TEXT, message TEXT, status TEXT NOT NULL DEFAULT \'new\', ip TEXT)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS hits (kind TEXT NOT NULL, ip TEXT NOT NULL, at INTEGER NOT NULL)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS hits_idx ON hits (kind, ip, at)');
    return $pdo;
}

/** Simple rate limiter. Returns false when the limit for this IP is used up. */
function rate_ok(string $kind, int $max, int $window): bool {
    $now = time();
    $pdo = db();
    $pdo->prepare('DELETE FROM hits WHERE at < ?')->execute([$now - 86400]);
    $st = $pdo->prepare('SELECT COUNT(*) FROM hits WHERE kind = ? AND ip = ? AND at > ?');
    $st->execute([$kind, client_ip(), $now - $window]);
    return (int)$st->fetchColumn() < $max;
}
function rate_hit(string $kind): void {
    db()->prepare('INSERT INTO hits (kind, ip, at) VALUES (?, ?, ?)')->execute([$kind, client_ip(), time()]);
}

function start_session(): void {
    if (session_status() === PHP_SESSION_ACTIVE) return;
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    session_name('sm_admin');
    session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'secure' => $https, 'httponly' => true, 'samesite' => 'Strict']);
    ini_set('session.use_strict_mode', '1');
    session_start();
    // Expire idle sessions after 2 hours.
    if (isset($_SESSION['seen']) && time() - $_SESSION['seen'] > 7200) { $_SESSION = []; session_regenerate_id(true); }
    $_SESSION['seen'] = time();
}

function current_admin(): ?string { start_session(); return $_SESSION['admin'] ?? null; }

function csrf_token(): string {
    start_session();
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(32));
    return $_SESSION['csrf'];
}

function require_admin(bool $mutating = true): string {
    $u = current_admin();
    if (!$u) fail('Please sign in.', 401);
    if ($mutating) {
        $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
        if (!is_string($sent) || !hash_equals(csrf_token(), $sent)) fail('Your session expired. Reload the page and sign in again.', 403);
    }
    return $u;
}

function read_content(): array {
    $c = json_decode((string)@file_get_contents(CONTENT_FILE), true);
    return is_array($c) ? $c : [];
}

function write_content(array $c): void {
    $json = json_encode($c, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $tmp = CONTENT_FILE . '.tmp';
    if (file_put_contents($tmp, $json, LOCK_EX) === false || !rename($tmp, CONTENT_FILE)) fail('Could not save content. Check that data/ is writable.', 500);
    // Keep the last version as a backup.
    @copy(CONTENT_FILE, PRIVATE_DIR . '/content.backup.json');
}

function clean_text($v, int $max = 2000): string {
    $v = is_scalar($v) ? (string)$v : '';
    $v = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $v) ?? '';
    return mb_substr(trim($v), 0, $max);
}
