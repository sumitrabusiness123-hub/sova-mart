<?php
// Serves product photos stored outside the web root (sovamart-data/img).
require __DIR__ . '/lib.php';
$f = $_GET['f'] ?? ''; $w = ($_GET['w'] ?? '400') === '1000' ? 1000 : 400;
if (!preg_match('/^([0-9a-f]{16})\.(webp|jpg)$/', $f, $m)) { http_response_code(404); exit; }
$path = data_path("img/{$m[1]}_$w.{$m[2]}");
if (!is_file($path)) { http_response_code(404); exit; }
header('Content-Type: ' . ($m[2] === 'webp' ? 'image/webp' : 'image/jpeg'));
header('Cache-Control: public, max-age=31536000, immutable');
header('X-Content-Type-Options: nosniff');
header('Content-Length: ' . filesize($path));
readfile($path);
