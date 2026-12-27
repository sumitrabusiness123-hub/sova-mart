<?php
/**
 * Admin authentication, sessions, CSRF, rate limiting, TOTP two-factor and permissions.
 */
declare(strict_types=1);

const SESSION_COOKIE = 'sm_admin';
const SESSION_HOURS = 12;
const DEVICE_COOKIE = 'sm_device'; // a browser that has signed in before, see assert_not_locked()
const DEVICE_DAYS = 180;
const SESSION_IDLE_MINUTES = 120;

/** Every permission in the system, grouped for the role editor. */
function permission_catalog(): array
{
    return [
        'Dashboard' => ['dashboard.view' => 'View dashboard and statistics'],
        'Products' => [
            'products.view' => 'View products', 'products.edit' => 'Add and edit products',
            'products.delete' => 'Delete products', 'products.import' => 'Import and export products',
            'categories.manage' => 'Manage categories', 'media.manage' => 'Upload and manage images and media',
        ],
        'Pricing' => ['pricing.manage' => 'Change prices, bulk pricing and scheduled prices', 'offers.manage' => 'Manage offers and coupons'],
        'Inventory' => ['inventory.view' => 'View stock and movements', 'inventory.manage' => 'Stock in/out, adjustments and audits'],
        'Orders' => [
            'orders.view' => 'View orders', 'orders.manage' => 'Update order status, notes and invoices',
            'orders.refund' => 'Authorise refunds', 'payments.view' => 'View payments', 'payments.manage' => 'Record payments, payment and shipping settings',
        ],
        'Customers' => [
            'customers.view' => 'View customers', 'customers.pii' => 'See customer phone, email and address',
            'customers.manage' => 'Edit and block customers', 'customers.export' => 'Export customer data',
        ],
        'Website' => ['design.manage' => 'Website design, banners and content', 'seo.manage' => 'SEO, analytics and marketing tags'],
        'Reports' => ['reports.view' => 'View sales and stock reports', 'reports.financial' => 'See costs, profit and financial reports'],
        'Administration' => [
            'users.manage' => 'Manage admin users and roles', 'audit.view' => 'View audit log and login activity',
            'system.manage' => 'Backups, maintenance mode, system health',
        ],
    ];
}

function all_permissions(): array
{
    $out = [];
    foreach (permission_catalog() as $group) foreach ($group as $k => $_) $out[] = $k;
    return $out;
}

function default_roles(): array
{
    return [
        'super_admin' => ['Super Admin', 'Complete access to every module.', ['*']],
        'product_manager' => ['Product Manager', 'Products, images, categories and pricing.',
            ['dashboard.view', 'products.view', 'products.edit', 'products.delete', 'products.import', 'categories.manage', 'media.manage', 'pricing.manage', 'offers.manage', 'inventory.view']],
        'inventory_manager' => ['Inventory Manager', 'Stock and inventory management.',
            ['dashboard.view', 'products.view', 'inventory.view', 'inventory.manage', 'reports.view']],
        'order_manager' => ['Order Manager', 'Orders and customer service.',
            ['dashboard.view', 'orders.view', 'orders.manage', 'payments.view', 'customers.view', 'customers.pii', 'customers.manage', 'products.view', 'inventory.view']],
        'content_manager' => ['Content Manager', 'Website design, banners, SEO and content.',
            ['dashboard.view', 'design.manage', 'seo.manage', 'media.manage', 'products.view', 'offers.manage']],
        'accountant' => ['Accountant', 'Sales reports, payments and financial reports.',
            ['dashboard.view', 'reports.view', 'reports.financial', 'payments.view', 'payments.manage', 'orders.view', 'customers.view', 'products.view', 'inventory.view']],
    ];
}

/* ---------------- sessions ---------------- */

function current_admin(): ?array
{
    return $GLOBALS['__admin'] ?? null;
}

function load_session(): ?array
{
    if (array_key_exists('__admin', $GLOBALS)) return $GLOBALS['__admin'];
    $GLOBALS['__admin'] = null;
    $token = $_COOKIE[SESSION_COOKIE] ?? '';
    if (!preg_match('/^[a-f0-9]{64}$/', $token)) return null;
    $sid = hash('sha256', $token);
    $row = one('SELECT s.id AS sid, s.csrf_token, s.last_seen_at, s.expires_at, a.id, a.name, a.email, a.status, a.totp_enabled,
                       a.must_change_password, a.role_id, r.slug AS role_slug, r.name AS role_name, r.permissions
                FROM admin_sessions s JOIN admin_users a ON a.id = s.admin_id JOIN roles r ON r.id = a.role_id
                WHERE s.id = ?', [$sid]);
    if (!$row) return null;
    $idle = strtotime($row['last_seen_at']) < time() - SESSION_IDLE_MINUTES * 60;
    if ($row['status'] !== 'active' || strtotime($row['expires_at']) < time() || $idle) {
        q('DELETE FROM admin_sessions WHERE id = ?', [$sid]);
        return null;
    }
    if (strtotime($row['last_seen_at']) < time() - 60) q('UPDATE admin_sessions SET last_seen_at = NOW() WHERE id = ?', [$sid]);
    $perms = json_decode($row['permissions'], true) ?: [];
    $row['permissions'] = in_array('*', $perms, true) ? all_permissions() : array_values(array_intersect($perms, all_permissions()));
    $row['is_super'] = in_array('*', $perms, true);
    return $GLOBALS['__admin'] = $row;
}

function start_session(array $admin): array
{
    $token = bin2hex(random_bytes(32));
    $csrf = bin2hex(random_bytes(32));
    insert('admin_sessions', [
        'id' => hash('sha256', $token), 'admin_id' => $admin['id'], 'csrf_token' => $csrf, 'ip' => client_ip(),
        'user_agent' => user_agent(), 'expires_at' => date('Y-m-d H:i:s', time() + SESSION_HOURS * 3600),
    ]);
    set_session_cookie($token, time() + SESSION_HOURS * 3600);
    q('DELETE FROM admin_sessions WHERE expires_at < NOW()');
    unset($GLOBALS['__admin']);
    return ['csrf' => $csrf];
}

function set_session_cookie(string $value, int $expires): void
{
    setcookie(SESSION_COOKIE, $value, [
        'expires' => $expires, 'path' => '/', 'secure' => (bool) config('cookie_secure', true),
        'httponly' => true, 'samesite' => 'Strict',
    ]);
}

function end_session(): void
{
    $token = $_COOKIE[SESSION_COOKIE] ?? '';
    if ($token !== '') q('DELETE FROM admin_sessions WHERE id = ?', [hash('sha256', $token)]);
    set_session_cookie('', time() - 3600);
    $GLOBALS['__admin'] = null;
}

/** Super Admins must use two-factor sign-in. */
function needs_two_factor(array $a): bool
{
    return $a['is_super'] && !$a['totp_enabled'];
}

/**
 * Require a logged-in admin; for state-changing requests also require the CSRF token. Until the temporary password is
 * changed and a required two-factor sign-in is on, only the admin's own account pages ($own) work.
 */
function require_admin(bool $own = false): array
{
    $a = load_session();
    if (!$a) throw new HttpError(401, 'Please sign in.');
    if (method() !== 'GET') {
        $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
        if (!hash_equals($a['csrf_token'], $sent)) throw new HttpError(419, 'Your session expired. Please refresh the page.');
    }
    if (!$own && $a['must_change_password']) throw new HttpError(403, 'Please change your password first.', ['must_change_password' => true]);
    if (!$own && needs_two_factor($a)) throw new HttpError(403, 'Please set up two-factor sign-in first.', ['two_factor_setup' => true]);
    return $a;
}

function can(string $perm): bool
{
    $a = current_admin();
    return $a && in_array($perm, $a['permissions'], true);
}

function require_perm(string ...$perms): array
{
    $a = require_admin(in_array('self', $perms, true));
    foreach ($perms as $p) {
        if ($p !== 'self' && !can($p)) throw new HttpError(403, "You don't have permission to do this.");
    }
    return $a;
}

/** For actions on the whole database: a permission is not enough. */
function require_super(): array
{
    $a = require_admin();
    if (!$a['is_super']) throw new HttpError(403, 'Only a Super Admin can do this.');
    return $a;
}

/* ---------------- passwords & rate limiting ---------------- */

/** Ask a signed-in admin for the password again. Five wrong tries end the session. */
function confirm_password(array $a, string $password, string $error = 'Password is incorrect.', string $field = 'password'): void
{
    $bucket = 'confirm:' . $a['sid'];
    $tries = (int) val('SELECT hits FROM rate_limits WHERE bucket = ?', [$bucket]);
    if ($tries < 5 && password_verify($password, (string) val('SELECT password_hash FROM admin_users WHERE id = ?', [$a['id']]))) return;
    $tries = count_hit($bucket, SESSION_HOURS * 3600);
    audit('auth.password_check_failed', 'admin', $a['id'], "{$a['name']} entered a wrong password for a protected action");
    if ($tries < 5) throw new HttpError(422, $error, ['errors' => [$field => 'Incorrect']]);
    notify('security', 'Session ended after wrong passwords', "{$a['email']} from " . client_ip(), '#/audit', 'audit.view', $bucket);
    end_session();
    throw new HttpError(401, 'Too many wrong passwords. Please sign in again.');
}

function hash_password(string $pw): string
{
    return defined('PASSWORD_ARGON2ID') ? password_hash($pw, PASSWORD_ARGON2ID) : password_hash($pw, PASSWORD_BCRYPT, ['cost' => 12]);
}

function check_password_strength(string $pw): void
{
    if (strlen($pw) < 10 || !preg_match('/[A-Z]/', $pw) || !preg_match('/[a-z]/', $pw) || !preg_match('/\d/', $pw)) {
        throw new HttpError(422, 'Password must be at least 10 characters with upper-case, lower-case letters and a number.',
            ['errors' => ['password' => 'Too weak']]);
    }
}

/** Count one hit in a fixed window and return the total. One statement, so parallel requests are all counted. */
function count_hit(string $key, int $windowSeconds): int
{
    q('INSERT INTO rate_limits (bucket, hits, window_start) VALUES (?, 1, NOW()) ON DUPLICATE KEY UPDATE
       hits = IF(window_start < NOW() - INTERVAL ? SECOND, 1, hits + 1), window_start = IF(window_start < NOW() - INTERVAL ? SECOND, NOW(), window_start)',
        [$key, $windowSeconds, $windowSeconds]);
    return (int) val('SELECT hits FROM rate_limits WHERE bucket = ?', [$key]);
}

/** Fixed-window rate limiter backed by the database. Throws 429 when exceeded. */
function rate_limit(string $bucket, int $max, int $windowSeconds): void
{
    $key = substr($bucket, 0, 120);
    if (count_hit($key, $windowSeconds) > $max) {
        $retry = $windowSeconds - (int) val('SELECT TIMESTAMPDIFF(SECOND, window_start, NOW()) FROM rate_limits WHERE bucket = ?', [$key]);
        header('Retry-After: ' . max(1, $retry));
        throw new HttpError(429, 'Too many requests. Please wait a moment and try again.');
    }
}

function record_login(?string $email, ?int $adminId, bool $success, string $reason): void
{
    insert('login_attempts', ['email' => $email, 'admin_id' => $adminId, 'ip' => client_ip(), 'success' => $success ? 1 : 0,
        'reason' => $reason, 'user_agent' => user_agent()]);
}

/** Signature of the "signed in here before" cookie. A new password makes old cookies worthless. */
function device_signature(array $u, int $expires): string
{
    return hash_hmac('sha256', "device|{$u['id']}|$expires", config('app_key', '') . $u['password_hash']);
}

function remember_device(array $u): void
{
    $exp = time() + DEVICE_DAYS * 86400;
    setcookie(DEVICE_COOKIE, "$exp." . device_signature($u, $exp), [
        'expires' => $exp, 'path' => '/', 'secure' => (bool) config('cookie_secure', true), 'httponly' => true, 'samesite' => 'Strict',
    ]);
}

function known_device(?array $u): bool
{
    if (!$u || !preg_match('/^(\d{10})\.([a-f0-9]{64})$/D', (string) ($_COOKIE[DEVICE_COOKIE] ?? ''), $m)) return false;
    return (int) $m[1] > time() && hash_equals(device_signature($u, (int) $m[1]), $m[2]);
}

/**
 * Lock out after repeated failures within 15 minutes: 5 for an account from one IP, 20 from one IP, and 20 for an account
 * from everywhere. The last one does not apply to a browser that has signed in to the account before, so strangers
 * typing wrong passwords cannot keep the owner out.
 */
function assert_not_locked(string $email, ?array $u): void
{
    $byBoth = (int) val('SELECT COUNT(*) FROM login_attempts WHERE email = ? AND ip = ? AND success = 0 AND created_at > NOW() - INTERVAL 15 MINUTE', [$email, client_ip()]);
    $byEmail = (int) val('SELECT COUNT(*) FROM login_attempts WHERE email = ? AND success = 0 AND created_at > NOW() - INTERVAL 15 MINUTE', [$email]);
    $byIp = (int) val('SELECT COUNT(*) FROM login_attempts WHERE ip = ? AND success = 0 AND created_at > NOW() - INTERVAL 15 MINUTE', [client_ip()]);
    if ($byBoth >= 5 || $byIp >= 20 || ($byEmail >= 20 && !known_device($u))) {
        throw new HttpError(429, 'Too many failed sign-in attempts. Try again in 15 minutes.');
    }
}

/* ---------------- TOTP (RFC 6238) ---------------- */

function base32_encode(string $bin): string
{
    $alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; $bits = ''; $out = '';
    foreach (str_split($bin) as $c) $bits .= str_pad(decbin(ord($c)), 8, '0', STR_PAD_LEFT);
    foreach (str_split($bits, 5) as $chunk) $out .= $alpha[bindec(str_pad($chunk, 5, '0'))];
    return $out;
}

function base32_decode(string $b32): string
{
    $alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; $bits = ''; $out = '';
    foreach (str_split(strtoupper(rtrim($b32, '='))) as $c) {
        $i = strpos($alpha, $c);
        if ($i === false) continue;
        $bits .= str_pad(decbin($i), 5, '0', STR_PAD_LEFT);
    }
    foreach (str_split($bits, 8) as $byte) if (strlen($byte) === 8) $out .= chr(bindec($byte));
    return $out;
}

function totp_code(string $secret, int $step): string
{
    $hash = hash_hmac('sha1', pack('J', $step), base32_decode($secret), true);
    $o = ord($hash[19]) & 0xf;
    $num = ((ord($hash[$o]) & 0x7f) << 24) | (ord($hash[$o + 1]) << 16) | (ord($hash[$o + 2]) << 8) | ord($hash[$o + 3]);
    return str_pad((string) ($num % 1000000), 6, '0', STR_PAD_LEFT);
}

/** Check a code. Each code works once per admin. */
function totp_verify(int $adminId, string $secret, string $code): bool
{
    $code = preg_replace('/\D/', '', $code);
    if (strlen($code) !== 6) return false;
    $step = intdiv(time(), 30);
    for ($i = -1; $i <= 1; $i++) if (hash_equals(totp_code($secret, $step + $i), $code)) {
        q("DELETE FROM rate_limits WHERE bucket LIKE 'totp:%' AND window_start < NOW() - INTERVAL 1 HOUR");
        return q('INSERT IGNORE INTO rate_limits (bucket, hits, window_start) VALUES (?, 1, NOW())', ["totp:$adminId:" . hash('sha256', $secret . ($step + $i))])->rowCount() === 1;
    }
    return false;
}

/**
 * The code that replaces the phone when it is lost. It is derived from the two-factor key, so nothing extra is stored,
 * and using it removes that key, so it works once.
 */
function recovery_code(string $secret): string
{
    return implode('-', str_split(substr(base32_encode(hash_hmac('sha256', "recovery|$secret", $secret . config('app_key', ''), true)), 0, 16), 4));
}
