<?php
/**
 * Database backup and restore in pure PHP (works on shared hosting without shell access).
 * Backups are gzip-compressed SQL files in storage/backups/ (web access denied).
 */
declare(strict_types=1);

function backup_dir(): string
{
    $d = STORAGE_DIR . '/backups';
    if (!is_dir($d)) mkdir($d, 0750, true);
    return $d;
}

function backup_tables(): array
{
    return array_map(fn($r) => array_values($r)[0], all('SHOW FULL TABLES WHERE Table_type = "BASE TABLE"'));
}

/** Create a backup. Returns its file name. */
function create_backup(string $label = 'manual'): string
{
    @set_time_limit(300);
    $name = 'sovamart-' . date('Ymd-His') . '-' . preg_replace('/[^a-z0-9]/', '', $label) . '.sql.gz';
    $path = backup_dir() . '/' . $name;
    $gz = gzopen($path . '.part', 'wb6');
    if (!$gz) throw new HttpError(500, 'Could not write the backup file.');
    $pdo = db();
    gzwrite($gz, "-- Sova Mart database backup\n-- Created " . date('c') . "\n-- App version " . APP_VERSION . "\nSET FOREIGN_KEY_CHECKS=0;\nSET NAMES utf8mb4;\n\n");
    foreach (backup_tables() as $t) {
        if (in_array($t, ['rate_limits', 'admin_sessions'], true)) continue;
        $create = one("SHOW CREATE TABLE `$t`")['Create Table'];
        gzwrite($gz, "DROP TABLE IF EXISTS `$t`;\n$create;\n");
        $st = $pdo->query("SELECT * FROM `$t`");
        $batch = [];
        while ($row = $st->fetch(PDO::FETCH_NUM)) {
            $batch[] = '(' . implode(',', array_map(fn($v) => $v === null ? 'NULL' : $pdo->quote((string) $v), $row)) . ')';
            if (count($batch) >= 200) { gzwrite($gz, "INSERT INTO `$t` VALUES\n" . implode(",\n", $batch) . ";\n"); $batch = []; }
        }
        if ($batch) gzwrite($gz, "INSERT INTO `$t` VALUES\n" . implode(",\n", $batch) . ";\n");
        gzwrite($gz, "\n");
    }
    gzwrite($gz, "SET FOREIGN_KEY_CHECKS=1;\n-- END OF BACKUP\n");
    gzclose($gz);
    rename($path . '.part', $path);
    prune_backups(30);
    return $name;
}

function list_backups(): array
{
    $out = [];
    foreach (glob(backup_dir() . '/sovamart-*.sql.gz') ?: [] as $f) {
        $out[] = ['name' => basename($f), 'size' => filesize($f), 'created_at' => date('Y-m-d H:i:s', filemtime($f))];
    }
    usort($out, fn($a, $b) => strcmp($b['name'], $a['name']));
    return $out;
}

function backup_path(string $name): string
{
    if (!preg_match('/^sovamart-[0-9]{8}-[0-9]{6}-[a-z0-9]*\.sql\.gz$/', $name)) throw new HttpError(422, 'Invalid backup name.');
    $p = backup_dir() . '/' . $name;
    if (!is_file($p)) throw new HttpError(404, 'Backup not found.');
    return $p;
}

function prune_backups(int $keep): void
{
    $files = list_backups();
    foreach (array_slice($files, $keep) as $f) @unlink(backup_dir() . '/' . $f['name']);
}

/** Restore from a backup file created by create_backup(). A safety backup is taken first. */
function restore_backup(string $path): void
{
    @set_time_limit(600);
    $sql = gzdecode((string) file_get_contents($path));
    if ($sql === false || !str_contains($sql, '-- Sova Mart database backup') || !str_contains($sql, '-- END OF BACKUP')) {
        throw new HttpError(422, 'This is not a complete Sova Mart backup file.');
    }
    create_backup('pre-restore');
    $pdo = db();
    // Statements are separated by ";\n" at line end; values never contain a raw newline+semicolon pattern because quote() escapes them.
    $stmts = preg_split('/;\n(?=(?:DROP|CREATE|INSERT|SET|--|\n|$))/', $sql);
    foreach ($stmts as $s) {
        $s = trim(preg_replace('/^--.*$/m', '', $s));
        if ($s !== '') $pdo->exec($s);
    }
    cache_bust();
}

/** Daily automatic backup, run by cron or lazily on admin activity. */
function maybe_auto_backup(): ?string
{
    $last = list_backups();
    foreach ($last as $b) {
        if (str_contains($b['name'], '-auto') && strtotime($b['created_at']) > time() - 86400) return null;
    }
    try {
        $n = create_backup('auto');
        notify('backup', 'Automatic backup created', $n, '#/system', 'system.manage', 'backup:' . date('Y-m-d'));
        return $n;
    } catch (Throwable $e) {
        log_error('error', 'Automatic backup failed: ' . $e->getMessage());
        return null;
    }
}
