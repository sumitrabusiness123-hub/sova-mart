<?php
declare(strict_types=1);

define('ROOT', dirname(__DIR__));
define('APP_VERSION', '1.0.0');

$config = is_file(ROOT . '/config.php') ? require ROOT . '/config.php' : [];
$config = array_replace_recursive([
    'db' => ['driver' => 'sqlite', 'path' => ROOT . '/data/sova.sqlite'],
    'debug' => false,
    'timezone' => 'Asia/Kolkata',
], is_array($config) ? $config : []);
$GLOBALS['config'] = $config;

date_default_timezone_set($config['timezone']);
error_reporting(E_ALL);
ini_set('display_errors', $config['debug'] ? '1' : '0');

// Base path, so the shop also works inside a sub-folder (e.g. example.com/shop).
$base = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/index.php'));
define('BASE', rtrim($base, '/.'));

$https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
define('IS_HTTPS', $https);

session_name('sovamart');
session_set_cookie_params([
    'lifetime' => 0,
    'path' => BASE === '' ? '/' : BASE . '/',
    'secure' => $https,
    'httponly' => true,
    'samesite' => 'Lax',
]);
session_start();

require ROOT . '/app/db.php';
require ROOT . '/app/helpers.php';

set_exception_handler(function (Throwable $e) use ($config) {
    error_log('[sova-mart] ' . $e);
    if (!headers_sent()) {
        http_response_code(500);
    }
    echo '<h1>Something went wrong</h1>';
    if ($config['debug']) {
        echo '<pre>' . htmlspecialchars((string)$e) . '</pre>';
    } else {
        echo '<p>Please try again in a moment.</p>';
    }
});
