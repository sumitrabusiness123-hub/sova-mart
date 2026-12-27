<?php
declare(strict_types=1);

/** HTML-escape for output. */
function e(mixed $value): string
{
    return htmlspecialchars((string) ($value ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function redirect(string $to, int $code = 303): never
{
    header('Location: ' . $to, true, $code);
    exit;
}

function request_path(): string
{
    $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $path = '/' . trim(rawurldecode($path), '/');
    return $path === '/' ? '/' : $path;
}

function is_post(): bool
{
    return ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST';
}

function post(string $key, string $default = ''): string
{
    $v = $_POST[$key] ?? $default;
    return is_string($v) ? trim($v) : $default;
}

function query(string $key, string $default = ''): string
{
    $v = $_GET[$key] ?? $default;
    return is_string($v) ? trim($v) : $default;
}

function slugify(string $text): string
{
    $text = strtolower(trim($text));
    $text = preg_replace('/[^a-z0-9]+/', '-', $text) ?? '';
    $text = trim($text, '-');
    return $text !== '' ? substr($text, 0, 120) : 'item-' . bin2hex(random_bytes(3));
}

function abs_url(string $path = '/'): string
{
    if (preg_match('#^https?://#i', $path)) {
        return $path;
    }
    return APP_URL . '/' . ltrim($path, '/');
}

function asset(string $path): string
{
    $file = PUBLIC_ROOT . '/assets/' . ltrim($path, '/');
    $v = is_file($file) ? substr((string) filemtime($file), -6) : APP_VERSION;
    return '/assets/' . ltrim($path, '/') . '?v=' . $v;
}

function upload_url(?string $path): string
{
    return $path ? UPLOAD_URL . '/' . ltrim($path, '/') : '';
}

/** Path of the small (thumbnail) version of an uploaded image. */
function upload_url_sm(?string $path): string
{
    if (!$path) {
        return '';
    }
    $sm = preg_replace('/\.webp$/', '-sm.webp', $path);
    return is_file(UPLOAD_DIR . '/' . $sm) ? upload_url($sm) : upload_url($path);
}

function flash(string $type, string $message): void
{
    $_SESSION['flash'][] = ['type' => $type, 'message' => $message];
}

function take_flashes(): array
{
    $f = $_SESSION['flash'] ?? [];
    unset($_SESSION['flash']);
    return $f;
}

/** Keep submitted form values across a redirect after a validation error. */
function remember_old(array $data): void
{
    $_SESSION['old'] = $data;
}

function old(string $key, string $default = ''): string
{
    return isset($_SESSION['old'][$key]) && is_string($_SESSION['old'][$key]) ? $_SESSION['old'][$key] : $default;
}

function clear_old(): void
{
    unset($_SESSION['old']);
}

/** Render a view file with variables; returns the HTML. */
function view(string $name, array $vars = []): string
{
    $file = APP_ROOT . '/views/' . $name . '.php';
    if (!is_file($file)) {
        throw new RuntimeException('View not found: ' . $name);
    }
    extract($vars, EXTR_SKIP);
    ob_start();
    require $file;
    return (string) ob_get_clean();
}

function digits_only(string $s): string
{
    return preg_replace('/\D+/', '', $s) ?? '';
}

/** Format an Indian phone number for display: +91 93325 00230 */
function format_phone(string $phone): string
{
    $d = digits_only($phone);
    if (strlen($d) === 12 && str_starts_with($d, '91')) {
        return '+91 ' . substr($d, 2, 5) . ' ' . substr($d, 7);
    }
    if (strlen($d) === 10) {
        return '+91 ' . substr($d, 0, 5) . ' ' . substr($d, 5);
    }
    return $phone;
}

function tel_href(string $phone): string
{
    $d = digits_only($phone);
    if (strlen($d) === 10) {
        $d = '91' . $d;
    }
    return 'tel:+' . $d;
}

/** wa.me link with an optional pre-filled message. */
function whatsapp_link(?string $message = null): string
{
    $num = digits_only(setting('whatsapp_number'));
    if (strlen($num) === 10) {
        $num = '91' . $num;
    }
    $url = 'https://wa.me/' . $num;
    $message ??= setting('whatsapp_message');
    if ($message !== '') {
        $url .= '?text=' . rawurlencode($message);
    }
    return $url;
}

function format_price(?string $price): string
{
    if ($price === null || $price === '') {
        return '';
    }
    $n = (float) $price;
    $whole = floor($n) == $n;
    // Indian digit grouping (12,34,567)
    $int = (string) (int) floor($n);
    $last3 = substr($int, -3);
    $rest = substr($int, 0, -3);
    if ($rest !== '') {
        $rest = preg_replace('/\B(?=(\d{2})+(?!\d))/', ',', $rest);
        $int = $rest . ',' . $last3;
    }
    return '₹' . $int . ($whole ? '' : '.' . str_pad((string) round(($n - floor($n)) * 100), 2, '0', STR_PAD_LEFT));
}

function format_datetime(?string $dt): string
{
    if (!$dt) {
        return '';
    }
    $t = strtotime($dt);
    return $t ? date('d M Y, h:i A', $t) : '';
}

function truncate(string $text, int $len): string
{
    $text = trim(preg_replace('/\s+/', ' ', $text) ?? '');
    return mb_strlen($text) > $len ? rtrim(mb_substr($text, 0, $len - 1)) . '…' : $text;
}

function client_ip(): string
{
    // Behind Hostinger's proxy REMOTE_ADDR is the real client. Do not trust X-Forwarded-For from clients.
    return (string) ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
}

function ip_hash(): string
{
    return hash_hmac('sha256', client_ip(), APP_SECRET);
}

function not_found(): never
{
    http_response_code(404);
    echo view('site/404', ['meta' => ['title' => 'Page not found', 'noindex' => true]]);
    exit;
}

function availability_labels(): array
{
    return [
        'available' => 'Available',
        'limited' => 'Limited stock',
        'seasonal' => 'Seasonal',
        'on_request' => 'On request',
        'out_of_stock' => 'Currently unavailable',
    ];
}

function enquiry_statuses(): array
{
    return ['new' => 'New', 'in_progress' => 'In progress', 'closed' => 'Closed', 'spam' => 'Spam'];
}
