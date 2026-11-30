<?php
declare(strict_types=1);

// Front controller: every request that is not a real file comes here (see .htaccess).
require __DIR__ . '/app/bootstrap.php';

$path = request_path();

if ($path === '/admin' || str_starts_with($path, '/admin/')) {
    require APP_ROOT . '/admin.php';
    admin_dispatch($path);
    exit;
}
if ($path === '/install') {
    require APP_ROOT . '/install.php';
    exit;
}

require APP_ROOT . '/site.php';
site_dispatch($path);
