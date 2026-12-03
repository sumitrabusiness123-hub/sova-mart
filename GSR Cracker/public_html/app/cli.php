<?php
declare(strict_types=1);

/*
 * GSR Fireworks command-line tools (run over SSH from the public_html folder):
 *
 *   php app/cli.php install                      create tables + starter categories/FAQs/festivals
 *   php app/cli.php create-admin <username>      create an admin (asks for the password)
 *   php app/cli.php reset-password <username>    set a new password for an admin
 *   php app/cli.php backup [folder]              write a database backup (.sql.gz) and an uploads archive
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require __DIR__ . '/bootstrap.php';
require __DIR__ . '/seed.php';
require __DIR__ . '/lib/backup.php';

$cmd = $argv[1] ?? 'help';

function ask_password(string $prompt): string
{
    if ($env = getenv('GSR_ADMIN_PASSWORD')) {
        return $env; // for automated setups
    }
    echo $prompt;
    if (DIRECTORY_SEPARATOR === '/') {
        system('stty -echo');
    }
    $p = trim((string) fgets(STDIN));
    if (DIRECTORY_SEPARATOR === '/') {
        system('stty echo');
    }
    echo PHP_EOL;
    return $p;
}

function run_schema(): void
{
    $sql = (string) file_get_contents(__DIR__ . '/schema.sql');
    $sql = preg_replace('/^--.*$/m', '', $sql) ?? $sql;
    foreach (array_filter(array_map('trim', explode(';', $sql))) as $stmt) {
        db()->exec($stmt);
    }
}

switch ($cmd) {
    case 'install':
        run_schema();
        $seeded = seed_starter_content();
        echo 'Database tables are ready.' . PHP_EOL;
        echo $seeded ? 'Added starter content: ' . implode(', ', $seeded) . '.' . PHP_EOL : 'Existing content kept (nothing seeded).' . PHP_EOL;
        $admins = (int) db_value('SELECT COUNT(*) FROM admins');
        if ($admins === 0) {
            echo 'Next: create the admin account with  php app/cli.php create-admin <username>' . PHP_EOL;
        }
        break;

    case 'create-admin':
    case 'reset-password':
        $username = mb_strtolower(trim($argv[2] ?? ''));
        if (!preg_match('/^[a-z0-9._-]{3,60}$/', $username)) {
            fwrite(STDERR, "Give a username of 3-60 letters, numbers, dots, dashes or underscores.\n");
            exit(1);
        }
        $existing = db_one('SELECT id FROM admins WHERE username = ?', [$username]);
        if ($cmd === 'create-admin' && $existing) {
            fwrite(STDERR, "That admin already exists. Use reset-password instead.\n");
            exit(1);
        }
        if ($cmd === 'reset-password' && !$existing) {
            fwrite(STDERR, "No admin with that username.\n");
            exit(1);
        }
        $p1 = ask_password('New password (10+ characters): ');
        if ($problem = password_problem($p1, $username)) {
            fwrite(STDERR, $problem . PHP_EOL);
            exit(1);
        }
        if (!getenv('GSR_ADMIN_PASSWORD') && ask_password('Repeat password: ') !== $p1) {
            fwrite(STDERR, "Passwords do not match.\n");
            exit(1);
        }
        if ($existing) {
            db_exec('UPDATE admins SET password_hash = ?, password_changed_at = ? WHERE id = ?', [password_hash($p1, PASSWORD_DEFAULT), date('Y-m-d H:i:s'), $existing['id']]);
            echo "Password updated for {$username}." . PHP_EOL;
        } else {
            create_admin($username, $p1);
            echo "Admin {$username} created. Sign in at " . APP_URL . '/admin' . PHP_EOL;
        }
        break;

    case 'backup':
        $dir = rtrim($argv[2] ?? dirname(PUBLIC_ROOT) . '/gsr-backups', '/');
        if (!is_dir($dir) && !mkdir($dir, 0700, true)) {
            fwrite(STDERR, "Cannot create {$dir}\n");
            exit(1);
        }
        $stamp = date('Ymd-His');
        $sqlFile = "{$dir}/gsr-db-{$stamp}.sql.gz";
        file_put_contents($sqlFile, gzencode(database_dump(), 9));
        echo "Database backup: {$sqlFile}" . PHP_EOL;
        if (class_exists('ZipArchive')) {
            $zipFile = "{$dir}/gsr-uploads-{$stamp}.zip";
            $n = zip_uploads($zipFile);
            echo "Uploads backup ({$n} files): {$zipFile}" . PHP_EOL;
        } else {
            echo 'ZipArchive not available; back up the uploads/ folder with File Manager.' . PHP_EOL;
        }
        // keep the 10 newest backups of each kind
        foreach (['gsr-db-*.sql.gz', 'gsr-uploads-*.zip'] as $pattern) {
            $files = glob("{$dir}/{$pattern}") ?: [];
            rsort($files);
            foreach (array_slice($files, 10) as $old) {
                @unlink($old);
            }
        }
        break;

    default:
        echo "Commands: install | create-admin <username> | reset-password <username> | backup [folder]\n";
}
