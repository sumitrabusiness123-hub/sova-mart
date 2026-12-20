<?php
// XML sitemap: the home page, the catalogue and every visible catalogue (served as /sitemap.xml via .htaccess).
require __DIR__ . '/lib.php';
header('Content-Type: application/xml; charset=utf-8');
header('X-Robots-Tag: noindex');
$host = preg_match('/^[a-z0-9.-]+\.[a-z]{2,}$/i', $_SERVER['HTTP_HOST'] ?? '') ? strtolower($_SERVER['HTTP_HOST']) : 'www.sovamart.in';
$base = 'https://' . $host;
$urls = [[$base . '/', '1.0', 'weekly'], [$base . '/catalogue/', '0.9', 'daily']];
foreach (catalogues() as $c) {
    if (!empty($c['hidden']) || empty($c['slug'])) continue;
    $urls[] = [$base . '/catalogue/?c=' . rawurlencode($c['slug']), !empty($c['gated']) ? '0.5' : '0.8', 'daily'];
}
echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n" . '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' . "\n";
foreach ($urls as [$loc, $pri, $freq]) echo '<url><loc>' . h($loc) . '</loc><changefreq>' . $freq . '</changefreq><priority>' . $pri . "</priority></url>\n";
echo "</urlset>\n";
