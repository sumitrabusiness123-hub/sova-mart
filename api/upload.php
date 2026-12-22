<?php
/** Serves /uploads/… files that are stored outside public_html (config `upload_dir`). */
declare(strict_types=1);

require __DIR__ . '/lib/core.php';

const SERVED_TYPES = ['jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'gif' => 'image/gif', 'mp4' => 'video/mp4', 'webm' => 'video/webm'];

$name = is_string($_GET['f'] ?? null) ? $_GET['f'] : '';
$type = SERVED_TYPES[strtolower(pathinfo($name, PATHINFO_EXTENSION))] ?? null;
$file = $type && !str_contains($name, "\0") ? realpath(UPLOAD_DIR . '/' . $name) : false;
if (!$file || !is_file($file) || !str_starts_with($file, realpath(UPLOAD_DIR) . '/')) {
    http_response_code(404);
    header('Cache-Control: no-store');
    header('Content-Type: text/plain; charset=utf-8');
    exit('Not found');
}

$size = filesize($file);
$etag = '"' . dechex(filemtime($file)) . '-' . dechex($size) . '"';
header('Content-Type: ' . $type);
header('X-Content-Type-Options: nosniff');
header('Cache-Control: public, max-age=2592000');
header('Last-Modified: ' . gmdate('D, d M Y H:i:s', filemtime($file)) . ' GMT');
header('ETag: ' . $etag);
header('Accept-Ranges: bytes');
if (trim($_SERVER['HTTP_IF_NONE_MATCH'] ?? '') === $etag) { http_response_code(304); exit; }

$start = 0; $end = $size - 1;
// Phones ask for videos in parts.
if (preg_match('/^bytes=(\d*)-(\d*)$/', $_SERVER['HTTP_RANGE'] ?? '', $m) && ($m[1] !== '' || $m[2] !== '')) {
    if ($m[1] === '') $start = max(0, $size - (int) $m[2]);
    else { $start = (int) $m[1]; if ($m[2] !== '') $end = min($end, (int) $m[2]); }
    if ($start > $end) { http_response_code(416); header("Content-Range: bytes */$size"); exit; }
    http_response_code(206);
    header("Content-Range: bytes $start-$end/$size");
}
header('Content-Length: ' . ($end - $start + 1));
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'HEAD') exit;
while (ob_get_level()) ob_end_clean();
$h = fopen($file, 'rb');
fseek($h, $start);
for ($left = $end - $start + 1; $left > 0 && !feof($h) && !connection_aborted(); $left -= strlen($chunk)) {
    $chunk = (string) fread($h, min(262144, $left));
    if ($chunk === '') break;
    echo $chunk;
}
