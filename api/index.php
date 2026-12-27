<?php
/**
 * Sova Mart API — single entry point. All /api/* requests are routed here by .htaccess.
 */
declare(strict_types=1);

require __DIR__ . '/lib/core.php';
require __DIR__ . '/lib/auth.php';
require __DIR__ . '/lib/store.php';
require __DIR__ . '/lib/media.php';
require __DIR__ . '/lib/backup.php';
require __DIR__ . '/lib/indexnow.php';

$ROUTES = [];
function route(string $method, string $pattern, callable $handler): void
{
    $re = preg_replace(['#\{id\}#', '#\{(\w+)\}#'], ['(?P<id>\d+)', '(?P<$1>[^/]+)'], $pattern);
    $GLOBALS['ROUTES'][] = [$method, '#^' . $re . '$#', $handler];
}

foreach (glob(__DIR__ . '/routes/*.php') as $f) require $f;

set_error_handler(function (int $no, string $msg, string $file, int $line) {
    if (!(error_reporting() & $no)) return false;
    throw new ErrorException($msg, 0, $no, $file, $line);
});

security_headers();
date_default_timezone_set('Asia/Kolkata');

try {
    date_default_timezone_set((string) config('timezone', 'Asia/Kolkata'));
    $path = '/' . trim((string) ($_GET['__path'] ?? parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH)), '/');
    $path = preg_replace('#^/api#', '', $path) ?: '/';
    if ($path === '') $path = '/';
    protect_uploads();
    run_scheduler();

    $matched = null; $allowed = [];
    foreach ($ROUTES as [$m, $re, $h]) {
        if (preg_match($re, $path, $mm)) {
            if ($m !== method() && !($m === 'GET' && method() === 'HEAD')) { $allowed[] = $m; continue; }
            $matched = [$h, array_filter($mm, 'is_string', ARRAY_FILTER_USE_KEY)];
            break;
        }
    }
    if (!$matched) throw new HttpError($allowed ? 405 : 404, $allowed ? 'Method not allowed.' : 'Not found.');
    [$handler, $params] = $matched;
    $result = $handler($params);
    if ($result !== null) json_out($result);
} catch (HttpError $e) {
    json_out(['error' => $e->getMessage()] + $e->extra, $e->getCode() ?: 400);
} catch (Throwable $e) {
    $msg = $e instanceof PDOException ? 'Database error: ' . $e->getMessage() : $e->getMessage();
    log_error('error', $msg, $e->getFile(), $e->getLine(), implode("\n", array_map(fn($t) => ($t['file'] ?? '') . ':' . ($t['line'] ?? '') . ' ' . $t['function'], $e->getTrace())));
    $debug = config('debug', false);
    json_out(['error' => 'Something went wrong. The error was recorded for the administrator.'] + ($debug ? ['detail' => $msg] : []), 500);
}
