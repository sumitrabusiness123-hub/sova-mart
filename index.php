<?php
declare(strict_types=1);

// Local testing with PHP's built-in server: `php -S localhost:8000 index.php`
if (PHP_SAPI === 'cli-server') {
    $file = __DIR__ . (parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/');
    if (is_file($file) && preg_match('#^/(assets|uploads)/#', substr($file, strlen(__DIR__))) && !str_ends_with($file, '.php')) {
        return false;
    }
}

require __DIR__ . '/app/bootstrap.php';

$path = rawurldecode(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/');
if (BASE !== '' && str_starts_with($path, BASE)) {
    $path = substr($path, strlen(BASE));
}
if ($path === '/index.php' || $path === '') {
    $path = '/';
}
$path = $path === '/' ? '/' : rtrim($path, '/');

if ($path === '/admin' || str_starts_with($path, '/admin/')) {
    require ROOT . '/app/admin.php';
    admin_dispatch($path);
} else {
    require ROOT . '/app/store.php';
    store_dispatch($path);
}
