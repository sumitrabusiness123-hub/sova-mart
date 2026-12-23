<?php
declare(strict_types=1);

function is_https(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || ($_SERVER['SERVER_PORT'] ?? '') === '443'
        || strtolower($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
}

function start_secure_session(): void
{
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.cookie_httponly', '1');
    session_name('gsr_sid');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => is_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

function send_security_headers(): void
{
    $ga = setting('ga4_id') !== '' ? ' https://www.googletagmanager.com' : '';
    $gaConnect = setting('ga4_id') !== '' ? ' https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com' : '';
    $csp = implode('; ', [
        "default-src 'self'",
        "script-src 'self'" . $ga,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https://*.google-analytics.com https://www.googletagmanager.com",
        "font-src 'self'",
        "connect-src 'self'" . $gaConnect,
        "frame-src https://www.google.com https://maps.google.com",
        "form-action 'self'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "object-src 'none'",
    ]);
    header('Content-Security-Policy: ' . $csp);
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()');
    if (is_https()) {
        header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
    }
    header_remove('X-Powered-By');
}

function csrf_token(): string
{
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf'];
}

function csrf_field(): string
{
    return '<input type="hidden" name="_csrf" value="' . e(csrf_token()) . '">';
}

/** Reject POSTs with a missing/wrong CSRF token or a foreign Origin header. */
function verify_csrf(): void
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '' && $origin !== 'null') {
        $originHost = strtolower((string) parse_url($origin, PHP_URL_HOST));
        $ownHost = strtolower(explode(':', (string) ($_SERVER['HTTP_HOST'] ?? ''))[0]);
        if ($originHost === '' || $originHost !== $ownHost) {
            http_response_code(403);
            exit('Request blocked (origin mismatch). Please go back, reload the page and try again.');
        }
    }
    $token = $_POST['_csrf'] ?? '';
    if (!is_string($token) || empty($_SESSION['csrf']) || !hash_equals($_SESSION['csrf'], $token)) {
        http_response_code(419);
        exit('Your session expired. Please go back, reload the page and try again.');
    }
}

/** A signed timestamp put in public forms; submissions that arrive too fast are bots. */
function form_time_token(): string
{
    $t = (string) time();
    return $t . '.' . substr(hash_hmac('sha256', $t, APP_SECRET), 0, 24);
}

function form_time_ok(string $token, int $minSeconds = 3, int $maxSeconds = 86400): bool
{
    $parts = explode('.', $token, 2);
    if (count($parts) !== 2 || !ctype_digit($parts[0])) {
        return false;
    }
    if (!hash_equals(substr(hash_hmac('sha256', $parts[0], APP_SECRET), 0, 24), $parts[1])) {
        return false;
    }
    $age = time() - (int) $parts[0];
    return $age >= $minSeconds && $age <= $maxSeconds;
}

/** Validate an Indian mobile number; returns 10 digits or null. */
function normalise_mobile(string $input): ?string
{
    $d = digits_only($input);
    if (strlen($d) === 12 && str_starts_with($d, '91')) {
        $d = substr($d, 2);
    } elseif (strlen($d) === 11 && $d[0] === '0') {
        $d = substr($d, 1);
    }
    return preg_match('/^[6-9]\d{9}$/', $d) ? $d : null;
}

/** Only allow http(s) URLs or site-relative paths in admin-entered links. */
function safe_url(string $url): string
{
    $url = trim($url);
    if ($url === '') {
        return '';
    }
    if (str_starts_with($url, '/') && !str_starts_with($url, '//')) {
        return $url;
    }
    return preg_match('#^https?://[^\s<>"]+$#i', $url) ? $url : '';
}
