<?php
// Shared helpers. Admin-edited data is kept OUTSIDE the web root (and outside Git),
// so Git auto-deploys never overwrite it and visitors can't download it.
if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === 'lib.php') { http_response_code(404); exit; }

date_default_timezone_set('Asia/Kolkata');
define('DATA_DIR', getenv('SOVAMART_DATA_DIR') ?: dirname(__DIR__) . '/sovamart-data');

function data_path(string $name): string {
    if (!is_dir(DATA_DIR)) mkdir(DATA_DIR, 0750, true);
    return DATA_DIR . '/' . $name;
}
function read_json(string $name, $default) {
    $f = data_path($name);
    if (!is_file($f)) return $default;
    $d = json_decode(file_get_contents($f), true);
    return is_array($d) ? $d : $default;
}
function write_json(string $name, $data): void {
    $f = data_path($name);
    file_put_contents($f . '.tmp', json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), LOCK_EX);
    rename($f . '.tmp', $f);
}
function content(): array {
    $defaults = json_decode(file_get_contents(__DIR__ . '/data/defaults.json'), true);
    return read_json('content.json', $defaults);
}
function h($s): string { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }

// Read-modify-write a data file under an exclusive lock, so two requests at the same
// moment (two orders, two leads) cannot overwrite each other's changes.
function update_json(string $name, $default, callable $fn) {
    $lock = fopen(data_path($name . '.lock'), 'c');
    flock($lock, LOCK_EX);
    try {
        $data = read_json($name, $default);
        $result = $fn($data);
        write_json($name, $data);
        return $result;
    } finally { flock($lock, LOCK_UN); fclose($lock); }
}
// The site sits behind Hostinger's CDN. REMOTE_ADDR may be the CDN, so the first
// X-Forwarded-For hop is added to the key: real visitors are told apart, and a spoofed
// header only creates a new bucket (rate limits keep a global cap as well).
function client_key(): string {
    $fwd = trim(explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'] ?? '')[0]);
    return hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . '|' . substr($fwd, 0, 45));
}
// Counts hits for $bucket; returns false when the per-client or global limit is reached.
function rate_ok(string $bucket, int $perClient, int $global, int $window = 3600): bool {
    $key = client_key(); $now = time();
    return update_json("rl-$bucket.json", [], function (&$rl) use ($key, $now, $perClient, $global, $window) {
        $rl = array_values(array_filter($rl, fn($e) => $e[1] > $now - $window));
        $mine = count(array_filter($rl, fn($e) => $e[0] === $key));
        if ($mine >= $perClient || count($rl) >= $global) return false;
        $rl[] = [$key, $now];
        return true;
    });
}
// JSON endpoints only accept same-origin requests with a JSON body (blocks cross-site form posts).
function require_same_origin_json(): void {
    $site = $_SERVER['HTTP_SEC_FETCH_SITE'] ?? '';
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $host = $_SERVER['HTTP_HOST'] ?? '';
    $ct = strtolower($_SERVER['CONTENT_TYPE'] ?? '');
    $sameOrigin = $origin === '' ? in_array($site, ['', 'same-origin', 'none'], true)
        : (parse_url($origin, PHP_URL_HOST) === preg_replace('/:\d+$/', '', $host));
    if (!$sameOrigin || !str_starts_with($ct, 'application/json')) {
        http_response_code(403); header('Content-Type: application/json');
        echo '{"ok":false,"error":"Request blocked."}'; exit;
    }
}

// ---------------- Catalogue (QuickSell-style storefront) ----------------
function catalogues(): array {
    $c = read_json('catalogues.json', null);
    if ($c === null) { $c = demo_seed()['catalogues']; }
    usort($c, fn($a, $b) => ($a['order'] ?? 0) <=> ($b['order'] ?? 0));
    return $c;
}
function products(): array {
    $p = read_json('products.json', null);
    return $p === null ? demo_seed()['products'] : $p;
}
function demo_seed(): array {
    static $d = null;
    if ($d === null) $d = json_decode(file_get_contents(__DIR__ . '/data/catalogue-demo.json'), true) ?: ['catalogues' => [], 'products' => []];
    return $d;
}
function new_id(int $bytes = 6): string { return bin2hex(random_bytes($bytes)); }
function slugify(string $s): string {
    $s = strtolower(trim(preg_replace('/[^A-Za-z0-9]+/', '-', $s), '-'));
    return $s !== '' ? substr($s, 0, 60) : 'catalogue';
}
function secret(): string {
    $s = read_json('secret.json', null);
    if (!$s) { $s = ['k' => bin2hex(random_bytes(32))]; write_json('secret.json', $s); }
    return $s['k'];
}
// Signed visitor cookie: proves the buyer gave a phone number (the "phone gate").
function visitor(): ?array {
    $raw = $_COOKIE['sm_v'] ?? '';
    if (!str_contains($raw, '.')) return null;
    [$b, $sig] = explode('.', $raw, 2);
    if (!hash_equals(hash_hmac('sha256', $b, secret()), $sig)) return null;
    $v = json_decode(base64_decode(strtr($b, '-_', '+/')), true);
    if (!is_array($v) || empty($v['phone'])) return null;
    // With OTP switched on, only numbers confirmed by SMS count.
    return otp_conf() && empty($v['ver']) ? null : $v;
}
function set_visitor(array $v): void {
    $b = rtrim(strtr(base64_encode(json_encode($v, JSON_UNESCAPED_UNICODE)), '+/', '-_'), '=');
    setcookie('sm_v', $b . '.' . hash_hmac('sha256', $b, secret()), [
        'expires' => time() + 86400 * 365, 'path' => '/', 'httponly' => true,
        'secure' => is_https(), 'samesite' => 'Lax']);
}
function is_https(): bool {
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || strtolower($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
}
function clean_phone(string $cc, string $num): ?string {
    $cc = preg_replace('/\D/', '', $cc); $num = preg_replace('/\D/', '', $num);
    if (!in_array($cc, ['91', '977', '975', '880'], true)) return null;
    if ($cc === '91' && !preg_match('/^[6-9]\d{9}$/', $num)) return null;
    if (strlen($num) < 7 || strlen($num) > 12) return null;
    return '+' . $cc . $num;
}
// ---------- SMS OTP (Firebase Phone Auth) ----------
// The owner enters the Firebase web config in admin → OTP. These values are public (they are sent to
// every browser); security comes from checking Google's signature on the ID token below.
function otp_conf(): ?array {
    static $c = false;
    if ($c === false) {
        $c = read_json('otp.json', null);
        if (!is_array($c) || empty($c['on']) || !preg_match('/^[a-z0-9-]{4,40}$/', $c['projectId'] ?? '')
            || !preg_match('/^[A-Za-z0-9_-]{20,60}$/', $c['apiKey'] ?? '') || !preg_match('/^[a-z0-9.-]{4,100}$/', $c['authDomain'] ?? '')) $c = null;
    }
    return $c;
}
function b64url_dec(string $s): string { return (string)base64_decode(strtr($s, '-_', '+/') . str_repeat('=', (4 - strlen($s) % 4) % 4)); }
// Google's public certificates for Firebase ID tokens, cached for as long as Google allows.
function firebase_certs(): array {
    if ($f = getenv('SOVAMART_FIREBASE_CERTS')) return json_decode((string)@file_get_contents($f), true) ?: []; // tests only
    $cache = read_json('firebase-certs.json', null);
    if ($cache && ($cache['exp'] ?? 0) > time()) return $cache['certs'];
    $ch = curl_init('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
    $maxAge = 3600;
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8, CURLOPT_HEADERFUNCTION => function ($c, $line) use (&$maxAge) {
        if (preg_match('/max-age=(\d+)/i', $line, $m)) $maxAge = max(300, min(86400, (int)$m[1]));
        return strlen($line);
    }]);
    $body = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
    $certs = $code === 200 ? json_decode((string)$body, true) : null;
    if (!is_array($certs) || !$certs) return $cache['certs'] ?? [];
    write_json('firebase-certs.json', ['exp' => time() + $maxAge, 'certs' => $certs]);
    return $certs;
}
// Checks a Firebase ID token and returns the verified phone number (E.164), or null.
function firebase_phone(string $jwt): ?string {
    $conf = otp_conf(); if (!$conf || strlen($jwt) > 4096) return null;
    $parts = explode('.', $jwt); if (count($parts) !== 3) return null;
    [$h, $c, $s] = $parts;
    $head = json_decode(b64url_dec($h), true); $claims = json_decode(b64url_dec($c), true);
    if (!is_array($head) || !is_array($claims) || ($head['alg'] ?? '') !== 'RS256') return null;
    $pem = firebase_certs()[$head['kid'] ?? ''] ?? null;
    if (!$pem || openssl_verify("$h.$c", b64url_dec($s), $pem, OPENSSL_ALGO_SHA256) !== 1) return null;
    $pid = $conf['projectId']; $now = time();
    if (($claims['aud'] ?? '') !== $pid || ($claims['iss'] ?? '') !== "https://securetoken.google.com/$pid") return null;
    if (empty($claims['sub']) || (int)($claims['exp'] ?? 0) < $now || (int)($claims['iat'] ?? PHP_INT_MAX) > $now + 300) return null;
    $auth = (int)($claims['auth_time'] ?? 0);
    if ($auth > $now + 300 || $now - $auth > 900) return null; // the code must have been entered in the last 15 minutes
    $ph = (string)($claims['phone_number'] ?? '');
    foreach (['91', '977', '975', '880'] as $cc)
        if (str_starts_with($ph, '+' . $cc)) return clean_phone($cc, substr($ph, strlen($cc) + 1));
    return null;
}

// A product is visible if it is in at least one open catalogue, or the visitor passed the phone gate.
function visible_ids(?array $vis): array {
    $open = []; foreach (catalogues() as $c) if (empty($c['hidden']) && ($vis || empty($c['gated']))) $open[$c['id']] = true;
    return $open;
}
// ---------- Catalogue look (admin → Appearance) ----------
const THEME_DEFAULT = ['name' => 'SOVAMART', 'primary' => '#506fd4', 'page' => '#2a333b', 'header' => '#1f262b', 'price' => '#2f5ec6', 'logo' => null];
function theme(): array {
    $t = read_json('theme.json', []) + THEME_DEFAULT;
    foreach (['primary', 'page', 'header', 'price'] as $k) if (!preg_match('/^#[0-9a-f]{6}$/', $t[$k])) $t[$k] = THEME_DEFAULT[$k];
    if (!is_string($t['logo']) || !preg_match('/^[0-9a-f]{16}\.(webp|jpg)$/', $t['logo'])) $t['logo'] = null;
    $t['name'] = trim((string)$t['name']) !== '' ? mb_substr(trim((string)$t['name']), 0, 40) : 'SOVAMART';
    return $t;
}
function hex_rgb(string $h): array { return [hexdec(substr($h, 1, 2)), hexdec(substr($h, 3, 2)), hexdec(substr($h, 5, 2))]; }
function hex_mix(string $h, string $with, float $amt): string {
    [$r, $g, $b] = hex_rgb($h); [$r2, $g2, $b2] = hex_rgb($with);
    return sprintf('#%02x%02x%02x', round($r + ($r2 - $r) * $amt), round($g + ($g2 - $g) * $amt), round($b + ($b2 - $b) * $amt));
}
function hex_light(string $h): bool { [$r, $g, $b] = hex_rgb($h); return (0.299 * $r + 0.587 * $g + 0.114 * $b) / 255 > 0.6; }
// WCAG contrast ratio between two #rrggbb colours.
function hex_contrast(string $a, string $b): float {
    $lum = function (string $h): float {
        $c = array_map(fn($v) => ($v /= 255) <= 0.03928 ? $v / 12.92 : (($v + 0.055) / 1.055) ** 2.4, hex_rgb($h));
        return 0.2126 * $c[0] + 0.7152 * $c[1] + 0.0722 * $c[2];
    };
    [$x, $y] = [$lum($a), $lum($b)];
    return (max($x, $y) + 0.05) / (min($x, $y) + 0.05);
}

// The chosen primary, darkened just enough that white button text stays readable (4.5:1).
function hex_button(string $h): string {
    for ($i = 0, $c = $h; $i < 20 && hex_contrast($c, '#ffffff') < 4.5; $i++) $c = hex_mix($h, '#000000', ($i + 1) * 0.05);
    return $c;
}

function theme_css(array $t): string {
    $lightPage = hex_light($t['page']); $btn = hex_button($t['primary']);
    $v = ['--page' => $t['page'], '--header' => $t['header'], '--tile' => hex_mix($t['page'], $lightPage ? '#ffffff' : '#000000', .25),
        '--text' => $lightPage ? '#22263a' : '#ffffff', '--bar-text' => hex_light($t['header']) ? '#22263a' : '#ffffff',
        '--muted' => $lightPage ? '#5d6478' : '#8a96a3', '--primary' => $t['primary'], '--price' => $t['price'],
        '--btn' => $btn,
        '--primary-grad' => 'linear-gradient(-179deg,' . hex_mix($btn, '#ffffff', $btn === $t['primary'] ? .22 : .08) . ' 3%,' . hex_mix($btn, '#000000', .2) . ' 100%)',
        '--primary-hover' => 'linear-gradient(-179deg,' . hex_mix($btn, '#000000', .1) . ' 3%,' . hex_mix($btn, '#ffffff', .1) . ' 100%)',
        '--search-bg' => $lightPage ? 'rgba(0,0,0,.06)' : 'rgba(0,0,0,.3)', '--search-text' => $lightPage ? '#22263a' : '#f4f4f4'];
    $css = ':root{'; foreach ($v as $k => $x) $css .= "$k:$x;"; return $css . '}.bar{color:var(--bar-text)}';
}

function img_url(string $f, int $w = 400): string {
    if (str_starts_with($f, 'demo:')) return $f; // rendered as a coloured emoji tile by the front end
    return '/img.php?f=' . rawurlencode($f) . '&w=' . ($w > 400 ? 1000 : 400);
}
function public_product(array $p): array {
    return ['id' => $p['id'], 'name' => $p['name'], 'price' => (float)$p['price'], 'mrp' => (float)($p['mrp'] ?? 0),
        'desc' => $p['desc'] ?? '', 'stock' => $p['stock'] ?? 'in',
        'imgs' => array_map(fn($f) => img_url($f), $p['imgs'] ?? []),
        'big' => array_map(fn($f) => img_url($f, 1000), $p['imgs'] ?? [])];
}
// Save an uploaded photo as 400px and 1000px versions (WebP when the server supports it).
function save_image(string $tmp): ?string {
    if (!is_file($tmp) || filesize($tmp) > 10 * 1024 * 1024) return null; // 10 MB max
    $info = @getimagesize($tmp);
    if (!$info || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP, IMAGETYPE_GIF], true)) return null;
    if ($info[0] < 1 || $info[1] < 1 || $info[0] * $info[1] > 40000000) return null; // max 40 MP (memory safety)
    $src = @imagecreatefromstring(file_get_contents($tmp));
    if (!$src) return null;
    $dir = data_path('img'); if (!is_dir($dir)) mkdir($dir, 0750, true);
    $id = new_id(8); $webp = function_exists('imagewebp');
    foreach ([400, 1000] as $w) {
        $sw = imagesx($src); $sh = imagesy($src); $nw = min($w, $sw); $nh = (int)round($sh * $nw / $sw);
        $dst = imagecreatetruecolor($nw, $nh);
        imagefill($dst, 0, 0, imagecolorallocate($dst, 255, 255, 255));
        imagecopyresampled($dst, $src, 0, 0, 0, 0, $nw, $nh, $sw, $sh);
        $file = "$dir/{$id}_$w." . ($webp ? 'webp' : 'jpg');
        $webp ? imagewebp($dst, $file, 82) : imagejpeg($dst, $file, 82);
        imagedestroy($dst);
    }
    imagedestroy($src);
    return $id . ($webp ? '.webp' : '.jpg');
}
function delete_image(string $f): void {
    if (!preg_match('/^([0-9a-f]{16})\.(webp|jpg)$/', $f, $m)) return;
    foreach ([400, 1000] as $w) @unlink(data_path("img/{$m[1]}_$w.{$m[2]}"));
}

// Audit log of admin actions (who/what/when), kept outside the web root. No passwords are logged.
function admin_log(string $what): void {
    $row = ['t' => date('c'), 'what' => mb_substr($what, 0, 200), 'ip' => substr(client_key(), 0, 12)];
    update_json('audit-log.json', [], function (&$log) use ($row) { array_unshift($log, $row); $log = array_slice($log, 0, 2000); });
}
