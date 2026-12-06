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
    return is_array($v) && !empty($v['phone']) ? $v : null;
}
function set_visitor(array $v): void {
    $b = rtrim(strtr(base64_encode(json_encode($v, JSON_UNESCAPED_UNICODE)), '+/', '-_'), '=');
    setcookie('sm_v', $b . '.' . hash_hmac('sha256', $b, secret()), [
        'expires' => time() + 86400 * 365, 'path' => '/', 'httponly' => true,
        'secure' => !empty($_SERVER['HTTPS']), 'samesite' => 'Lax']);
}
function clean_phone(string $cc, string $num): ?string {
    $cc = preg_replace('/\D/', '', $cc); $num = preg_replace('/\D/', '', $num);
    if (!in_array($cc, ['91', '977', '975', '880'], true)) return null;
    if ($cc === '91' && !preg_match('/^[6-9]\d{9}$/', $num)) return null;
    if (strlen($num) < 7 || strlen($num) > 12) return null;
    return '+' . $cc . $num;
}
// A product is visible if it is in at least one open catalogue, or the visitor passed the phone gate.
function visible_ids(?array $vis): array {
    $open = []; foreach (catalogues() as $c) if (empty($c['hidden']) && ($vis || empty($c['gated']))) $open[$c['id']] = true;
    return $open;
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
    $info = @getimagesize($tmp);
    if (!$info || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP, IMAGETYPE_GIF], true)) return null;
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
