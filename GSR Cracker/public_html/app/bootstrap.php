<?php
declare(strict_types=1);

/*
 * GSR Fireworks: application bootstrap.
 * Loads configuration, opens the database, starts the session and loads helpers.
 */

define('APP_ROOT', __DIR__);
define('PUBLIC_ROOT', dirname(__DIR__));
define('UPLOAD_DIR', PUBLIC_ROOT . '/uploads');
define('UPLOAD_URL', '/uploads');
define('APP_VERSION', '1.0.0');

require APP_ROOT . '/lib/env.php';
load_env_files([
    dirname(PUBLIC_ROOT) . '/gsr-private/.env', // preferred: outside the web root
    APP_ROOT . '/.env',                          // fallback: inside app/ (blocked by .htaccess)
]);

define('APP_ENV', env('APP_ENV', 'production'));
define('APP_DEBUG', APP_ENV !== 'production' && env('APP_DEBUG', '0') === '1');
define('APP_URL', rtrim((string) env('APP_URL', 'https://gsrfireworks.in'), '/'));
define('APP_SECRET', (string) env('APP_SECRET', ''));

error_reporting(E_ALL);
ini_set('display_errors', APP_DEBUG ? '1' : '0');
ini_set('log_errors', '1');
date_default_timezone_set('Asia/Kolkata');
mb_internal_encoding('UTF-8');

require APP_ROOT . '/lib/helpers.php';
require APP_ROOT . '/lib/db.php';
require APP_ROOT . '/lib/settings.php';
require APP_ROOT . '/lib/security.php';
require APP_ROOT . '/lib/auth.php';
require APP_ROOT . '/lib/images.php';
require APP_ROOT . '/lib/text.php';

if (PHP_SAPI !== 'cli') {
    if (strlen(APP_SECRET) < 32) {
        http_response_code(500);
        exit('Configuration error: APP_SECRET must be set (32+ characters). See README.');
    }
    start_secure_session();
    send_security_headers();
}
