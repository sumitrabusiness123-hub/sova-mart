<?php
/**
 * Sova Mart API — core helpers: config, database, HTTP, validation,
 * settings, cache, audit log, notifications and error logging.
 */
declare(strict_types=1);

const APP_VERSION = '1.0.0';
header_remove('X-Powered-By');
define('ROOT_DIR', dirname(__DIR__, 2));          // public_html

final class HttpError extends Exception
{
    public array $extra;
    public function __construct(int $status, string $message, array $extra = [])
    {
        parent::__construct($message, $status);
        $this->extra = $extra;
    }
}

/* ---------------- config & database ---------------- */

/**
 * Other shops that run on these same files. Each has its own config one folder above public_html, in
 * <host>-config.php, with its own database, uploads and storage. Without that file the shop stays closed:
 * it must never open on the main shop's data.
 */
const OTHER_SHOPS = ['siliguritoys.online'];

/** Host name of this request, without www. and port. On the command line: SITE_HOST=siliguritoys.online php … */
function site_host(): string
{
    $h = strtolower((string) ($_SERVER['HTTP_HOST'] ?? getenv('SITE_HOST') ?: ''));
    return preg_replace('/^www\.|:\d+$|\.$/', '', $h);
}

function config_files(): array
{
    if (in_array(site_host(), OTHER_SHOPS, true)) return [dirname(ROOT_DIR) . '/' . site_host() . '-config.php'];
    return [dirname(ROOT_DIR) . '/sovamart-config.php', __DIR__ . '/../config.php'];
}

function config(?string $key = null, $default = null)
{
    static $cfg = null;
    if ($cfg === null) {
        foreach (config_files() as $file) {
            if (is_file($file)) { $cfg = require $file; break; }
        }
        if (!is_array($cfg)) {
            throw new HttpError(503, 'The store is not configured yet. Copy api/config.sample.php to api/config.php.');
        }
    }
    if ($key === null) return $cfg;
    $node = $cfg;
    foreach (explode('.', $key) as $part) {
        if (!is_array($node) || !array_key_exists($part, $node)) return $default;
        $node = $node[$part];
    }
    return $node;
}

/** Private files: cache and backups. Another shop sets `storage_dir` in its config, outside public_html. */
define('STORAGE_DIR', (function (): string {
    try { return rtrim((string) config('storage_dir', ''), '/') ?: ROOT_DIR . '/storage'; } catch (HttpError $e) { return ROOT_DIR . '/storage'; }
})());

/**
 * Public media, always addressed as /uploads/…. With `upload_dir` set in the config the files live
 * outside public_html, where a deployment cannot delete them, and api/upload.php serves them.
 */
define('UPLOAD_DIR', (function (): string {
    try { $dir = (string) config('upload_dir', ''); } catch (HttpError $e) { $dir = ''; }
    if ($dir === '') return ROOT_DIR . '/uploads';
    $dir = rtrim($dir, '/');
    if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) return ROOT_DIR . '/uploads';
    return $dir;
})());

/** File on disk for a stored "uploads/…" path. */
function upload_file(string $path): string { return UPLOAD_DIR . '/' . substr($path, strlen('uploads/')); }

/** Move files still in public_html/uploads to the protected folder. Never overwrites or deletes a file. */
function protect_uploads(): void
{
    $old = ROOT_DIR . '/uploads';
    // Those files belong to the main shop, so another shop on the same files never takes them.
    if (UPLOAD_DIR === $old || !is_dir($old) || in_array(site_host(), OTHER_SHOPS, true)) return;
    $move = function (string $from, string $to) use (&$move): void {
        if (!file_exists($to)) { @rename($from, $to); return; }
        if (is_dir($from) && is_dir($to)) {
            foreach (array_diff(scandir($from) ?: [], ['.', '..']) as $n) $move("$from/$n", "$to/$n");
            @rmdir($from); // only succeeds when empty
        }
    };
    foreach (glob($old . '/[0-9]*', GLOB_ONLYDIR) ?: [] as $year) $move($year, UPLOAD_DIR . '/' . basename($year));
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo) return $pdo;
    $c = config('db');
    $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $c['host'], $c['port'] ?? 3306, $c['name']);
    $pdo = new PDO($dsn, $c['user'], $c['pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_STRINGIFY_FETCHES => false,
    ]);
    $pdo->exec("SET time_zone = '+05:30'");
    return $pdo;
}

function q(string $sql, array $params = []): PDOStatement
{
    $st = db()->prepare($sql);
    $st->execute($params);
    return $st;
}
function one(string $sql, array $params = []): ?array
{
    $r = q($sql, $params)->fetch();
    return $r === false ? null : $r;
}
function all(string $sql, array $params = []): array { return q($sql, $params)->fetchAll(); }
function val(string $sql, array $params = []) { $v = q($sql, $params)->fetchColumn(); return $v === false ? null : $v; }

function insert(string $table, array $data): int
{
    $cols = array_keys($data);
    $sql = sprintf('INSERT INTO `%s` (%s) VALUES (%s)', $table,
        implode(',', array_map(fn($c) => "`$c`", $cols)), implode(',', array_fill(0, count($cols), '?')));
    q($sql, array_values($data));
    return (int) db()->lastInsertId();
}

function update(string $table, array $data, string $where, array $params = []): int
{
    if (!$data) return 0;
    $set = implode(',', array_map(fn($c) => "`$c` = ?", array_keys($data)));
    return q("UPDATE `$table` SET $set WHERE $where", array_merge(array_values($data), $params))->rowCount();
}

/** Run $fn inside a transaction; rolls back on any exception. */
function tx(callable $fn, int $tries = 1)
{
    $pdo = db();
    if ($pdo->inTransaction()) return $fn();
    while (true) {
        $pdo->beginTransaction();
        try {
            $r = $fn();
            $pdo->commit();
            return $r;
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            // The database ended this one so that a simultaneous one could finish. Nothing was saved, so it can run again.
            if (--$tries < 1 || !($e instanceof PDOException && $e->getCode() === '40001')) throw $e;
        }
    }
}

/** Build "IN (?,?,?)" placeholders for a list. */
function in_list(array $ids): string { return implode(',', array_fill(0, max(1, count($ids)), '?')); }

/* ---------------- HTTP ---------------- */

function client_ip(): string { return substr($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0', 0, 45); }
function user_agent(): string { return substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 255); }
function method(): string { return strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET'); }

function body(): array
{
    static $data = null;
    if ($data !== null) return $data;
    $ct = $_SERVER['CONTENT_TYPE'] ?? '';
    if (stripos($ct, 'application/json') !== false) {
        $raw = file_get_contents('php://input');
        if (strlen($raw) > 8 * 1024 * 1024) throw new HttpError(413, 'Request is too large.');
        $data = $raw === '' ? [] : json_decode($raw, true);
        if (!is_array($data)) throw new HttpError(400, 'Invalid JSON body.');
    } else {
        $data = $_POST;
    }
    return $data;
}

function qp(string $key, $default = null) { return isset($_GET[$key]) && $_GET[$key] !== '' ? $_GET[$key] : $default; }

function json_out($data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION);
}

function security_headers(): void
{
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: strict-origin-when-cross-origin');
}

/* ---------------- validation ---------------- */

/**
 * Validate and normalise input. Rules per field: "type|required|max:N|min:N|in:a,b".
 * Types: str, text, int, num, bool, email, phone, date, json, slug, url.
 * Only fields listed in $rules are returned (mass-assignment protection).
 */
/** A link typed by staff: a page of this site, or a web, email or phone address. Nothing a browser would run as a script. */
function is_safe_link(string $v): bool
{
    if (preg_match('/[\x00-\x1F\x7F]/', $v)) return false;
    return !preg_match('/^\s*([a-z][a-z0-9+.-]*):/i', $v, $m) || in_array(strtolower($m[1]), ['http', 'https', 'mailto', 'tel'], true);
}

/** A picture chosen in the settings: a file of this site (uploads/…, assets/…) or an https address. Nothing that could end an HTML attribute. */
function is_image_path(string $v): bool
{
    return !str_contains($v, '..') && preg_match('#^(https://|/)?[A-Za-z0-9][A-Za-z0-9 _./%-]*$#D', $v) === 1;
}

function validate(array $in, array $rules, bool $partial = false): array
{
    $out = []; $errors = [];
    foreach ($rules as $field => $spec) {
        $parts = explode('|', $spec);
        $type = array_shift($parts);
        $opts = [];
        foreach ($parts as $p) { [$k, $v] = array_pad(explode(':', $p, 2), 2, true); $opts[$k] = $v; }
        $present = array_key_exists($field, $in);
        if (!$present) {
            if (!$partial && isset($opts['required'])) $errors[$field] = 'This field is required.';
            continue;
        }
        $v = $in[$field];
        if (is_string($v)) $v = trim($v);
        if ($v === '' || $v === null) {
            if (isset($opts['required'])) { $errors[$field] = 'This field is required.'; continue; }
            $out[$field] = $type === 'bool' ? 0 : null;
            continue;
        }
        switch ($type) {
            case 'int':
                if (!is_numeric($v) || (int)$v != $v) { $errors[$field] = 'Must be a whole number.'; continue 2; }
                $v = (int) $v; break;
            case 'num':
                if (!is_numeric($v)) { $errors[$field] = 'Must be a number.'; continue 2; }
                $v = round((float) $v, 2); break;
            case 'bool':
                $v = filter_var($v, FILTER_VALIDATE_BOOLEAN) ? 1 : 0; break;
            case 'email':
                if (!filter_var($v, FILTER_VALIDATE_EMAIL)) { $errors[$field] = 'Enter a valid email address.'; continue 2; }
                $v = strtolower($v); break;
            case 'phone':
                $d = preg_replace('/\D/', '', (string) $v);
                if (strlen($d) === 12 && str_starts_with($d, '91')) $d = substr($d, 2);
                if (!preg_match('/^[6-9]\d{9}$/', $d)) { $errors[$field] = 'Enter a valid 10-digit mobile number.'; continue 2; }
                $v = $d; break;
            case 'date':
                $ts = strtotime((string) $v);
                if ($ts === false) { $errors[$field] = 'Enter a valid date.'; continue 2; }
                $v = date('Y-m-d H:i:s', $ts); break;
            case 'slug':
                $v = slugify((string) $v);
                if ($v === '') { $errors[$field] = 'Use letters and numbers.'; continue 2; }
                break;
            case 'url':
                $v = (string) $v;
                if (!preg_match('#^(https?://|/|\#|[a-z0-9_\-./?=&]+$)#i', $v) || preg_match('#^\s*javascript:#i', $v)) { $errors[$field] = 'Enter a valid link.'; continue 2; }
                break;
            case 'json':
                if (is_string($v)) { $v = json_decode($v, true); }
                if (!is_array($v)) { $errors[$field] = 'Invalid data.'; continue 2; }
                break;
            case 'text':
            case 'str':
            default:
                if (!is_scalar($v)) { $errors[$field] = 'Invalid value.'; continue 2; }
                $v = (string) $v;
                if ($type === 'str') $v = preg_replace('/[\x00-\x1F\x7F]/u', '', $v);
        }
        if (isset($opts['max']) && is_string($v) && mb_strlen($v) > (int) $opts['max']) { $errors[$field] = "Maximum {$opts['max']} characters."; continue; }
        if (isset($opts['max']) && is_numeric($v) && !is_string($v) && $v > (float) $opts['max']) { $errors[$field] = "Maximum {$opts['max']}."; continue; }
        if (isset($opts['min']) && is_numeric($v) && !is_string($v) && $v < (float) $opts['min']) { $errors[$field] = "Minimum {$opts['min']}."; continue; }
        if (isset($opts['in']) && !in_array((string) $v, explode(',', $opts['in']), true)) { $errors[$field] = 'Invalid choice.'; continue; }
        $out[$field] = $v;
    }
    if ($errors) throw new HttpError(422, 'Please fix the highlighted fields.', ['errors' => $errors]);
    return $out;
}

function slugify(string $s): string
{
    $s = strtolower(trim($s));
    $s = preg_replace('/[^a-z0-9]+/', '-', $s);
    return trim(substr($s, 0, 200), '-');
}

function unique_slug(string $table, string $base, ?int $exceptId = null): string
{
    $base = slugify($base) ?: 'item';
    $slug = $base; $i = 2;
    while (val("SELECT id FROM `$table` WHERE slug = ?" . ($exceptId ? ' AND id <> ?' : ''), $exceptId ? [$slug, $exceptId] : [$slug])) {
        $slug = $base . '-' . $i++;
    }
    return $slug;
}

function now(): string { return date('Y-m-d H:i:s'); }
function money_round($n): float { return round((float) $n, 2); }

/* ---------------- settings ---------------- */

function settings_defaults(): array
{
    return [
        'general' => [
            'store_name' => 'Sova Mart', 'legal_name' => 'SOVA GIFT & TOYS',
            'tagline' => 'Gifts & toys that make every day special',
            'site_title' => 'Sova Mart — Gifts & Toys Store in Dhupguri',
            'site_description' => "Shop toys, gifts, stationery, novelty items, household products, baby products, artificial flowers, RC cars and party items at Sova Mart, Dhupguri. Cash on Delivery and UPI.",
            'currency' => '₹', 'timezone' => 'Asia/Kolkata',
        ],
        'contact' => [
            'phone' => '+91 93325 00230', 'whatsapp' => '919332500230', 'email' => 'hello@sovamart.in',
            'address' => 'Dhupguri, Jalpaiguri, West Bengal 735210', 'city' => 'Dhupguri, West Bengal',
            'hours' => 'Open every day, 10:00 AM – 9:00 PM', 'whatsapp_button' => true,
        ],
        'social' => ['instagram' => '', 'facebook' => '', 'youtube' => '', 'google_review' => ''],
        'design' => [
            'theme' => 'cinematic', 'cinematic' => true, 'logo' => '', 'favicon' => '', 'brand_color' => '#e8456b', 'accent_color' => '#ffb400', 'ink_color' => '#1f2235',
            'font' => 'Poppins', 'announcement' => '🚚 Free delivery on orders above ₹499 · Cash on Delivery available',
            'announcement_enabled' => true, 'footer_text' => 'Proudly serving Dhupguri and delivering across India.',
            'menu_extra' => [['label' => 'About', 'url' => 'about.html'], ['label' => 'Contact', 'url' => 'contact.html']],
        ],
        'home' => [
            'hero_title' => 'Gifts & toys that make', 'hero_highlight' => 'every day special',
            'hero_text' => 'Toys, gifts, stationery, decor and party supplies, handpicked in Dhupguri and delivered to your door.',
            'hero_emojis' => '🧸 🎁 🚗 🎈 🧩 🦄',
            'sections' => [
                ['key' => 'hero', 'label' => 'Hero banner / slider', 'enabled' => true],
                ['key' => 'perks', 'label' => 'Delivery & payment perks', 'enabled' => true],
                ['key' => 'categories', 'label' => 'Shop by category', 'enabled' => true],
                ['key' => 'characters', 'label' => 'Shop by character', 'enabled' => true],
                ['key' => 'featured', 'label' => 'Featured products', 'enabled' => true],
                ['key' => 'offers', 'label' => 'Current offers', 'enabled' => true],
                ['key' => 'bestsellers', 'label' => 'Bestsellers', 'enabled' => true],
                ['key' => 'promos', 'label' => 'Promotional banners', 'enabled' => true],
                ['key' => 'new', 'label' => 'New arrivals', 'enabled' => true],
            ],
            'products_per_section' => 8,
            'brand_hero' => true,
            'hero_video' => 'assets/video/sova-promo.mp4', 'hero_video_poster' => 'assets/video/sova-promo.jpg', 'hero_only_banners' => true, 'hero_banner_1' => 'assets/img/banners/sova-banner-1.webp', 'hero_banner_1_link' => 'shop.html?sort=new', 'hero_banner_2' => 'assets/img/banners/sova-banner-2.webp', 'hero_banner_2_link' => 'shop.html?cat=toys', 'hero_banner_3' => '', 'hero_banner_3_link' => '', 'hero_video_2' => 'assets/video/sova-playtime.mp4', 'hero_video_2_poster' => 'assets/video/sova-playtime.jpg',
        ],
        'shipping' => ['free_above' => 499, 'fee' => 49, 'cod_fee' => 0],
        'payment' => [
            'cod_enabled' => true, 'upi_enabled' => true, 'upi_id' => '9332500230@okbizaxis', 'upi_name' => 'SOVA GIFT & TOYS',
            'upi_qr' => 'assets/img/upi-qr.png', 'online_enabled' => false, 'online_provider' => '', 'online_note' => '',
        ],
        'seo' => [
            'og_image' => 'assets/img/og-image.png', 'robots_index' => true, 'robots_extra' => '',
            'sitemap_products' => true, 'sitemap_categories' => true,
            'ga4_id' => '', 'meta_pixel_id' => '', 'google_verification' => '',
        ],
        'maintenance' => ['enabled' => false, 'message' => "We're updating our store. Please check back soon!"],
    ];
}

/** Settings sections and the permission needed to edit each. */
function settings_permissions(): array
{
    return [
        'general' => 'design.manage', 'contact' => 'design.manage', 'social' => 'design.manage', 'design' => 'design.manage',
        'home' => 'design.manage', 'shipping' => 'payments.manage', 'payment' => 'payments.manage', 'seo' => 'seo.manage',
        'maintenance' => 'system.manage',
    ];
}

function settings_all(bool $draft = false): array
{
    static $cache = [];
    $k = $draft ? 'd' : 'p';
    if (isset($cache[$k])) return $cache[$k];
    $out = settings_defaults();
    foreach (all('SELECT skey, value_json, draft_json FROM settings') as $row) {
        $json = $draft && $row['draft_json'] !== null ? $row['draft_json'] : $row['value_json'];
        $v = json_decode($json, true);
        if (is_array($v) && isset($out[$row['skey']])) $out[$row['skey']] = array_replace($out[$row['skey']], $v);
    }
    // Sections added in later versions appear in older saved homepage layouts too.
    $keys = array_column($out['home']['sections'], 'key');
    foreach (settings_defaults()['home']['sections'] as $i => $def) {
        if (!in_array($def['key'], $keys, true)) { array_splice($out['home']['sections'], min($i, count($out['home']['sections'])), 0, [$def]); $keys[] = $def['key']; }
    }
    return $cache[$k] = $out;
}

function setting(string $path, $default = null)
{
    $node = settings_all();
    foreach (explode('.', $path) as $p) { if (!is_array($node) || !array_key_exists($p, $node)) return $default; $node = $node[$p]; }
    return $node;
}

/* ---------------- cache (store bootstrap) ---------------- */

function cache_file(string $name): string { return STORAGE_DIR . '/cache/' . preg_replace('/[^a-z0-9_-]/', '', $name) . '.json'; }

function cache_get(string $name, int $ttl)
{
    $f = cache_file($name);
    if (is_file($f) && filemtime($f) > time() - $ttl) {
        $d = json_decode((string) file_get_contents($f), true);
        if (is_array($d)) return $d;
    }
    return null;
}

function cache_put(string $name, array $data): void
{
    @mkdir(STORAGE_DIR . '/cache', 0750, true);
    $tmp = cache_file($name) . '.' . bin2hex(random_bytes(4));
    file_put_contents($tmp, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    rename($tmp, cache_file($name));
}

/** Invalidate the public store cache — call after any change that affects the website. */
function cache_bust(): void
{
    foreach (glob(STORAGE_DIR . '/cache/*.json') ?: [] as $f) @unlink($f);
}

/* ---------------- audit, notifications, errors ---------------- */

function audit(string $action, ?string $entityType = null, $entityId = null, ?string $summary = null, $before = null, $after = null): void
{
    $u = current_admin();
    insert('audit_logs', [
        'admin_id' => $u['id'] ?? null, 'admin_name' => $u['name'] ?? 'system', 'action' => $action,
        'entity_type' => $entityType, 'entity_id' => $entityId === null ? null : (string) $entityId,
        'summary' => $summary ? mb_substr($summary, 0, 500) : null,
        'before_json' => $before === null ? null : json_encode($before, JSON_UNESCAPED_UNICODE),
        'after_json' => $after === null ? null : json_encode($after, JSON_UNESCAPED_UNICODE),
        'ip' => client_ip(), 'user_agent' => user_agent(),
    ]);
}

function notify(string $type, string $title, ?string $body = null, ?string $link = null, ?string $permission = null, ?string $dedupe = null): void
{
    try {
        q('INSERT IGNORE INTO notifications (type, title, body, link, permission, dedupe_key) VALUES (?,?,?,?,?,?)',
            [$type, mb_substr($title, 0, 200), $body ? mb_substr($body, 0, 500) : null, $link, $permission, $dedupe]);
    } catch (Throwable $e) { /* never break the request over a notification */ }
}

function log_error(string $level, string $message, ?string $file = null, ?int $line = null, $context = null): void
{
    try {
        insert('error_logs', [
            'level' => $level, 'message' => mb_substr($message, 0, 1000), 'file' => $file ? substr($file, -255) : null, 'line' => $line,
            'url' => substr(($_SERVER['REQUEST_METHOD'] ?? '') . ' ' . ($_SERVER['REQUEST_URI'] ?? 'cli'), 0, 500),
            'context' => $context === null ? null : mb_substr(is_string($context) ? $context : json_encode($context), 0, 5000),
        ]);
        if ($level === 'error' || $level === 'critical') {
            notify('error', 'System error recorded', mb_substr($message, 0, 160), '#/system', 'system.manage', 'err:' . md5($message . date('Y-m-d-H')));
        }
    } catch (Throwable $e) {
        error_log('[sovamart] ' . $message);
    }
}
