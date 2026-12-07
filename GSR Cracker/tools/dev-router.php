<?php
// Local development only:  php -S 127.0.0.1:8080 -t public_html tools/dev-router.php
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$file = __DIR__ . '/../public_html' . $path;
if (preg_match('#^/(app|uploads/.*\.php)#', $path)) {
    http_response_code(403);
    return true;
}
if ($path !== '/' && is_file($file)) {
    return false; // serve static file
}
require __DIR__ . '/../public_html/index.php';
