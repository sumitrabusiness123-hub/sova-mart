<?php
/**
 * Scheduled jobs: scheduled prices and publishing, offer start/end cache refresh, daily backup.
 * Hostinger hPanel → Advanced → Cron Jobs → every 5 minutes:
 *   php /home/USER/domains/sovamart.in/public_html/api/cron.php
 * The site also runs these jobs automatically during normal traffic, so cron is a safety net.
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli') { http_response_code(403); exit('CLI only'); }
define('SOVAMART_CLI', true);
require __DIR__ . '/lib/core.php';
require __DIR__ . '/lib/auth.php';
require __DIR__ . '/lib/store.php';
require __DIR__ . '/lib/backup.php';

date_default_timezone_set((string) config('timezone', 'Asia/Kolkata'));
$ran = run_scheduler(true);
$backup = maybe_auto_backup();
echo date('c') . ' scheduler: ' . ($ran ? implode(', ', $ran) : 'nothing due') . ($backup ? " · backup $backup" : '') . "\n";
