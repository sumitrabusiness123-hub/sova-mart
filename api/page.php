<?php
/**
 * Serves the static pages and admin scripts of a second shop (see OTHER_SHOPS in lib/core.php) with that shop's own
 * name, address and logo in place of the Sova Mart ones written in the files. Routed from .htaccess.
 */
declare(strict_types=1);

require __DIR__ . '/lib/core.php';

$f = (string) ($_GET['f'] ?? '');
if ($f === '' || str_ends_with($f, '/')) $f .= 'index.html';
if (!preg_match('#^(catalogue/index|admin/index|about|contact|policies|cart|checkout|order-success|404)\.html$|^admin/js/[a-z]+\.js$#', $f) || !is_file(ROOT_DIR . "/$f")) {
    http_response_code(404);
    exit('Not found');
}
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-cache');
$js = str_ends_with($f, '.js');
header('Content-Type: ' . ($js ? 'application/javascript' : 'text/html') . '; charset=utf-8');
try {
    $s = settings_all();
    $g = $s['general']; $c = $s['contact'];
    $base = rtrim((string) config('site_url'), '/');
    $e = fn(string $v): string => $js ? addcslashes($v, "\\\"'`\$\r\n") : htmlspecialchars($v, ENT_QUOTES, 'UTF-8');
    $swap = [
        'https://www.sovamart.in/assets/img/og-image.png' => $base . '/' . ltrim($s['seo']['og_image'], '/'),
        'https://www.sovamart.in' => $base,
        'Sova Mart' => $e($g['store_name']), 'SOVA GIFT &amp; TOYS' => $e($g['legal_name']), 'SOVA GIFT & TOYS' => $e($g['legal_name']),
        'hello@sovamart.in' => $e($c['email']), '+91 93325 00230' => $e($c['phone']),
        'Dhupguri, Jalpaiguri, West Bengal 735210' => $e($c['address']), 'Dhupguri, West Bengal' => $e($c['city']),
        'Dhupguri' => $e(trim(explode(',', $c['city'])[0])),
    ];
    if ($s['design']['favicon'] !== '') foreach (['"/favicon.png"', '"favicon.png"', '"favicon.ico"', '"../favicon.png"', '"/assets/img/apple-touch-icon.png"', '"assets/img/apple-touch-icon.png"'] as $icon) $swap[$icon] = '"/' . ltrim($s['design']['favicon'], '/') . '"';
    echo strtr((string) file_get_contents(ROOT_DIR . "/$f"), $swap);
} catch (Throwable $x) {
    http_response_code(503);
    echo $js ? '' : '<!doctype html><title>Back soon</title><p>This shop is not open yet. Please check back soon.</p>';
}
