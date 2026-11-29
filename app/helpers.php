<?php
declare(strict_types=1);

const ORDER_STATUSES = [
    'new' => 'New',
    'confirmed' => 'Confirmed',
    'paid' => 'Paid',
    'packed' => 'Packed',
    'shipped' => 'Shipped',
    'delivered' => 'Delivered',
    'cancelled' => 'Cancelled',
];

const PAYMENT_METHODS = [
    'cod' => 'Cash on delivery / pay at shop',
    'upi' => 'UPI (GPay, PhonePe, Paytm)',
];

function setting_defaults(): array
{
    return [
        'shop_name' => 'Sova Mart',
        'tagline' => 'Gifts & Toys',
        'phone' => '',
        'whatsapp' => '',
        'email' => '',
        'address' => 'Dhupguri, West Bengal',
        'logo' => '',
        'theme_color' => '#e11d48',
        'banner_title' => 'Gifts & toys for every smile',
        'banner_text' => 'Order online and get it delivered, or pick up from our shop in Dhupguri.',
        'banner_image' => '',
        'currency' => '₹',
        'min_order' => '0',
        'shipping_fee' => '0',
        'free_shipping_above' => '0',
        'require_address' => '1',
        'allow_cod' => '1',
        'allow_upi' => '1',
        'upi_id' => '',
        'upi_name' => '',
        'allow_backorder' => '0',
        'show_out_of_stock' => '1',
        'order_message' => 'Thank you for your order! We will confirm it on WhatsApp shortly.',
        'footer_text' => '',
        'meta_description' => 'Sova Mart: gifts and toys shop in Dhupguri, West Bengal. Order online.',
        'instagram' => '',
        'facebook' => '',
    ];
}

function setting(string $key, ?string $default = null): string
{
    static $cache = null;
    if ($key === '__reset') {
        $cache = null;
        return '';
    }
    if ($cache === null) {
        $cache = [];
        foreach (all('SELECT skey, svalue FROM settings') as $r) {
            $cache[$r['skey']] = (string)$r['svalue'];
        }
    }
    if (array_key_exists($key, $cache)) {
        return $cache[$key];
    }
    return $default ?? (setting_defaults()[$key] ?? '');
}

function e($s): string
{
    return htmlspecialchars((string)$s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function url(string $path = '/'): string
{
    return BASE . '/' . ltrim($path, '/');
}

function abs_url(string $path = '/'): string
{
    $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
    return (IS_HTTPS ? 'https://' : 'http://') . $host . url($path);
}

function asset(string $path): string
{
    $file = ROOT . '/' . ltrim($path, '/');
    $v = is_file($file) ? filemtime($file) : APP_VERSION;
    return url($path) . '?v=' . $v;
}

/** URL for an uploaded image, or a placeholder. */
function img(?string $path): string
{
    return $path ? url($path) : url('assets/img/placeholder.svg');
}

function money($n): string
{
    $n = (float)$n;
    $neg = $n < 0;
    [$int, $dec] = explode('.', number_format(abs($n), 2, '.', ''));
    $last3 = substr($int, -3);
    $rest = substr($int, 0, -3);
    if ($rest !== '') {
        $rest = preg_replace('/\B(?=(\d{2})+(?!\d))/', ',', $rest) . ',';
    }
    $s = $rest . $last3 . ($dec !== '00' ? '.' . $dec : '');
    return ($neg ? '-' : '') . setting('currency') . $s;
}

function discount_pct($price, $mrp): int
{
    $price = (float)$price;
    $mrp = (float)$mrp;
    return ($mrp > $price && $mrp > 0) ? (int)round(($mrp - $price) * 100 / $mrp) : 0;
}

function slugify(string $s, string $fallback = 'item'): string
{
    $s = strtolower(trim($s));
    $s = preg_replace('/[^a-z0-9]+/', '-', $s);
    $s = trim((string)$s, '-');
    return $s === '' ? $fallback : substr($s, 0, 80);
}

function now(): string
{
    return date('Y-m-d H:i:s');
}

function is_post(): bool
{
    return ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST';
}

function redirect(string $path): never
{
    header('Location: ' . (preg_match('#^https?://#', $path) ? $path : url($path)));
    exit;
}

function flash(string $type, string $msg): void
{
    $_SESSION['flash'][] = [$type, $msg];
}

function flashes(): array
{
    $f = $_SESSION['flash'] ?? [];
    unset($_SESSION['flash']);
    return $f;
}

function old(string $key, string $default = ''): string
{
    return (string)($_SESSION['old'][$key] ?? $default);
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

function csrf_check(): void
{
    $t = $_POST['_csrf'] ?? '';
    if (!is_string($t) || !hash_equals(csrf_token(), $t)) {
        http_response_code(419);
        exit('Your session expired. Please go back, refresh the page and try again.');
    }
}

function view(string $name, array $vars = []): string
{
    extract($vars, EXTR_SKIP);
    ob_start();
    require ROOT . '/app/views/' . $name . '.php';
    return (string)ob_get_clean();
}

function render(string $name, array $vars = [], string $layout = 'store/layout'): void
{
    $vars['content'] = view($name, $vars);
    echo view($layout, $vars);
}

function json_out($data, int $code = 200): never
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function not_found(): never
{
    http_response_code(404);
    render('store/404', ['title' => 'Page not found']);
    exit;
}

function digits(string $s): string
{
    return preg_replace('/\D+/', '', $s) ?? '';
}

/** Normalise an Indian phone number to 91XXXXXXXXXX for wa.me links. */
function wa_number(string $phone): string
{
    $d = digits($phone);
    if (strlen($d) === 10) {
        $d = '91' . $d;
    } elseif (strlen($d) === 11 && $d[0] === '0') {
        $d = '91' . substr($d, 1);
    }
    return $d;
}

function whatsapp_link(string $phone, string $text = ''): string
{
    $n = wa_number($phone);
    return 'https://wa.me/' . $n . ($text !== '' ? '?text=' . rawurlencode($text) : '');
}

function upi_link(float $amount, string $note): string
{
    $params = [
        'pa' => setting('upi_id'),
        'pn' => setting('upi_name') ?: setting('shop_name'),
        'am' => number_format($amount, 2, '.', ''),
        'cu' => 'INR',
        'tn' => $note,
    ];
    return 'upi://pay?' . http_build_query($params, '', '&', PHP_QUERY_RFC3986);
}

function client_ip(): string
{
    return substr((string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'), 0, 64);
}

/** Product rows with their first image as `image`. */
function product_select(): string
{
    return 'SELECT p.*, (SELECT path FROM product_images i WHERE i.product_id = p.id ORDER BY i.sort_order, i.id LIMIT 1) AS image FROM products p';
}

function product_url(array $p): string
{
    return url('p/' . $p['id'] . '-' . $p['slug']);
}

function in_stock(array $p): bool
{
    return $p['stock'] === null || (int)$p['stock'] > 0 || setting('allow_backorder') === '1';
}

function categories_active(): array
{
    static $cats = null;
    if ($cats === null) {
        $cats = all('SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.active = 1) AS product_count
                     FROM categories c WHERE c.active = 1 ORDER BY c.sort_order, c.name');
    }
    return $cats;
}

function status_label(string $s): string
{
    return ORDER_STATUSES[$s] ?? ucfirst($s);
}

/**
 * Save an uploaded image: verifies it really is an image, fixes phone-camera
 * rotation, shrinks it to $max px and re-encodes it (which strips anything hidden in the file).
 * Returns the path relative to the site root, or null when no file was sent.
 */
function save_upload(array $f, string $folder, int $max = 1200): ?string
{
    if (($f['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
        return null;
    }
    if ($f['error'] !== UPLOAD_ERR_OK) {
        throw new RuntimeException('Image upload failed (error ' . $f['error'] . '). The file may be too large.');
    }
    if ($f['size'] > 12 * 1024 * 1024) {
        throw new RuntimeException('Image is too large (maximum 12 MB).');
    }
    $info = @getimagesize($f['tmp_name']);
    if (!$info) {
        throw new RuntimeException('"' . ($f['name'] ?? 'file') . '" is not an image.');
    }
    $src = match ($info[2]) {
        IMAGETYPE_JPEG => @imagecreatefromjpeg($f['tmp_name']),
        IMAGETYPE_PNG => @imagecreatefrompng($f['tmp_name']),
        IMAGETYPE_GIF => @imagecreatefromgif($f['tmp_name']),
        IMAGETYPE_WEBP => function_exists('imagecreatefromwebp') ? @imagecreatefromwebp($f['tmp_name']) : false,
        default => false,
    };
    if (!$src) {
        throw new RuntimeException('Unsupported image type. Use JPG, PNG, WEBP or GIF.');
    }
    if ($info[2] === IMAGETYPE_JPEG && function_exists('exif_read_data')) {
        $exif = @exif_read_data($f['tmp_name']);
        $rot = [3 => 180, 6 => -90, 8 => 90][$exif['Orientation'] ?? 1] ?? 0;
        if ($rot) {
            $src = imagerotate($src, $rot, 0);
        }
    }
    $w = imagesx($src);
    $h = imagesy($src);
    $scale = min(1, $max / max($w, $h));
    $nw = max(1, (int)round($w * $scale));
    $nh = max(1, (int)round($h * $scale));
    $dst = imagecreatetruecolor($nw, $nh);
    $webp = function_exists('imagewebp');
    if ($webp) {
        imagealphablending($dst, false);
        imagesavealpha($dst, true);
        imagefill($dst, 0, 0, imagecolorallocatealpha($dst, 255, 255, 255, 127));
    } else {
        imagefill($dst, 0, 0, imagecolorallocate($dst, 255, 255, 255));
    }
    imagecopyresampled($dst, $src, 0, 0, 0, 0, $nw, $nh, $w, $h);

    $rel = 'uploads/' . $folder . '/' . date('Y/m');
    $dir = ROOT . '/' . $rel;
    if (!is_dir($dir) && !mkdir($dir, 0775, true) && !is_dir($dir)) {
        throw new RuntimeException('Cannot create the uploads folder. Check folder permissions.');
    }
    $name = bin2hex(random_bytes(8)) . ($webp ? '.webp' : '.jpg');
    $ok = $webp ? imagewebp($dst, "$dir/$name", 82) : imagejpeg($dst, "$dir/$name", 85);
    imagedestroy($src);
    imagedestroy($dst);
    if (!$ok) {
        throw new RuntimeException('Could not save the image.');
    }
    return "$rel/$name";
}

/** Turn a multi-file input (name="x[]") into a list of single-file arrays. */
function files_list(string $field): array
{
    $f = $_FILES[$field] ?? null;
    if (!$f || !is_array($f['name'])) {
        return $f ? [$f] : [];
    }
    $out = [];
    foreach ($f['name'] as $i => $n) {
        $out[] = ['name' => $n, 'type' => $f['type'][$i], 'tmp_name' => $f['tmp_name'][$i], 'error' => $f['error'][$i], 'size' => $f['size'][$i]];
    }
    return $out;
}

function delete_upload(?string $path): void
{
    if ($path && str_starts_with($path, 'uploads/') && !str_contains($path, '..')) {
        @unlink(ROOT . '/' . $path);
    }
}

/** Change an order's status, adjusting stock when an order is cancelled or restored. */
function order_set_status(int $orderId, string $status): void
{
    $order = one('SELECT * FROM orders WHERE id = ?', [$orderId]);
    if (!$order || !isset(ORDER_STATUSES[$status]) || $order['status'] === $status) {
        return;
    }
    $pdo = db();
    $pdo->beginTransaction();
    try {
        $wasCancelled = $order['status'] === 'cancelled';
        $nowCancelled = $status === 'cancelled';
        if ($wasCancelled !== $nowCancelled) {
            $sign = $nowCancelled ? '+' : '-';
            foreach (all('SELECT product_id, qty FROM order_items WHERE order_id = ?', [$orderId]) as $it) {
                if ($it['product_id']) {
                    q("UPDATE products SET stock = stock $sign ? WHERE id = ? AND stock IS NOT NULL", [(int)$it['qty'], (int)$it['product_id']]);
                }
            }
        }
        q('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?', [$status, now(), $orderId]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}

function order_whatsapp_text(array $order, array $items): string
{
    $lines = ['*New order ' . $order['code'] . '* from ' . setting('shop_name'), ''];
    $lines[] = 'Name: ' . $order['customer_name'];
    $lines[] = 'Phone: ' . $order['phone'];
    $addr = trim(implode(', ', array_filter([$order['address'], $order['city'], $order['pincode']])));
    if ($addr !== '') {
        $lines[] = 'Address: ' . $addr;
    }
    $lines[] = '';
    foreach ($items as $i => $it) {
        $lines[] = ($i + 1) . '. ' . $it['name'] . ' × ' . $it['qty'] . ' = ' . money($it['line_total']);
    }
    $lines[] = '';
    $lines[] = 'Subtotal: ' . money($order['subtotal']);
    if ((float)$order['shipping'] > 0) {
        $lines[] = 'Delivery: ' . money($order['shipping']);
    }
    $lines[] = '*Total: ' . money($order['total']) . '*';
    $lines[] = 'Payment: ' . (PAYMENT_METHODS[$order['payment_method']] ?? $order['payment_method']);
    if (!empty($order['note'])) {
        $lines[] = 'Note: ' . $order['note'];
    }
    return implode("\n", $lines);
}
