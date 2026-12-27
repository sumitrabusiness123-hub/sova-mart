<?php
/**
 * Database backup and restore in pure PHP (works on shared hosting without shell access).
 * Backups are compressed SQL files in storage/backups/ (web access denied), encrypted with a key made from app_key.
 * A download is plain .sql.gz, so it can also be imported with phpMyAdmin, and is signed: only such a file can be uploaded again.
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

/** Null when app_key was never set: backups are then stored without encryption. */
function backup_key(string $use): ?string
{
    $k = (string) config('app_key', '');
    return strlen($k) >= 32 && !str_starts_with($k, 'CHANGE-ME') ? hash_hmac('sha256', "backup|$use", $k, true) : null;
}

const BACKUP_MAGIC = "SMBK1\n";

/** Write compressed SQL to a file, encrypted when a key is set. */
function write_backup(string $path, string $gz): void
{
    if ($key = backup_key('encrypt')) {
        $iv = random_bytes(12);
        $body = openssl_encrypt($gz, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag, BACKUP_MAGIC);
        if ($body === false) throw new HttpError(500, 'Could not encrypt the backup.');
        $gz = BACKUP_MAGIC . $iv . $tag . $body;
    }
    if (file_put_contents("$path.part", $gz) !== strlen($gz) || !rename("$path.part", $path)) throw new HttpError(500, 'Could not write the backup file.');
    @chmod($path, 0600);
}

/** The SQL in a backup file, encrypted or not. */
function read_backup(string $path): string
{
    $raw = (string) file_get_contents($path);
    if (str_starts_with($raw, BACKUP_MAGIC)) {
        $n = strlen(BACKUP_MAGIC);
        $raw = openssl_decrypt(substr($raw, $n + 28), 'aes-256-gcm', (string) backup_key('encrypt'), OPENSSL_RAW_DATA, substr($raw, $n, 12), substr($raw, $n + 12, 16), BACKUP_MAGIC);
        if ($raw === false) throw new HttpError(422, 'This backup is damaged or was made with another app_key.');
    }
    $sql = @gzdecode($raw);
    if ($sql === false || !str_contains($sql, '-- Sova Mart database backup') || !str_contains($sql, '-- END OF BACKUP')) {
        throw new HttpError(422, 'This is not a complete Sova Mart backup file.');
    }
    return $sql;
}

const BACKUP_SIGNATURE = '-- SIGNATURE ';

/** A backup as a file to keep: compressed, readable anywhere, signed. */
function export_backup(string $path): string
{
    $sql = read_backup($path);
    $key = backup_key('sign');
    return gzencode($sql . ($key ? BACKUP_SIGNATURE . hash_hmac('sha256', $sql, $key) . "\n" : ''), 6);
}

/** Uploaded files run as SQL, so only this shop's own downloads are accepted. */
function check_backup_signature(string $sql): void
{
    $at = strrpos($sql, BACKUP_SIGNATURE);
    $key = backup_key('sign');
    if (!$key || $at === false || !hash_equals(hash_hmac('sha256', substr($sql, 0, $at), $key), trim(substr($sql, $at + strlen(BACKUP_SIGNATURE))))) {
        throw new HttpError(422, 'This file was not downloaded from this shop, or it was changed. Older downloads can be imported with phpMyAdmin.');
    }
}

/** Create a backup. Returns its file name. */
function create_backup(string $label = 'manual'): string
{
    @set_time_limit(300);
    $name = 'sovamart-' . date('Ymd-His') . '-' . preg_replace('/[^a-z0-9]/', '', $label) . '.sql.gz' . (backup_key('encrypt') ? '.enc' : '');
    $path = backup_dir() . '/' . $name;
    // Compressed in memory, so readable data never touches the disk.
    $zip = deflate_init(ZLIB_ENCODING_GZIP, ['level' => 6]);
    $gz = '';
    $pdo = db();
    $gz .= deflate_add($zip, "-- Sova Mart database backup\n-- Created " . date('c') . "\n-- App version " . APP_VERSION . "\nSET FOREIGN_KEY_CHECKS=0;\nSET NAMES utf8mb4;\n\n", ZLIB_NO_FLUSH);
    foreach (backup_tables() as $t) {
        if (in_array($t, ['rate_limits', 'admin_sessions'], true)) continue;
        $create = one("SHOW CREATE TABLE `$t`")['Create Table'];
        $gz .= deflate_add($zip, "DROP TABLE IF EXISTS `$t`;\n$create;\n", ZLIB_NO_FLUSH);
        $st = $pdo->query("SELECT * FROM `$t`");
        $batch = [];
        while ($row = $st->fetch(PDO::FETCH_NUM)) {
            $batch[] = '(' . implode(',', array_map(fn($v) => $v === null ? 'NULL' : $pdo->quote((string) $v), $row)) . ')';
            if (count($batch) >= 200) { $gz .= deflate_add($zip, "INSERT INTO `$t` VALUES\n" . implode(",\n", $batch) . ";\n", ZLIB_NO_FLUSH); $batch = []; }
        }
        if ($batch) $gz .= deflate_add($zip, "INSERT INTO `$t` VALUES\n" . implode(",\n", $batch) . ";\n", ZLIB_NO_FLUSH);
        $gz .= deflate_add($zip, "\n", ZLIB_NO_FLUSH);
    }
    $gz .= deflate_add($zip, "SET FOREIGN_KEY_CHECKS=1;\n-- END OF BACKUP\n", ZLIB_NO_FLUSH);
    $gz .= deflate_add($zip, '', ZLIB_FINISH);
    write_backup($path, $gz);
    prune_backups(30);
    return $name;
}

function list_backups(): array
{
    $out = [];
    foreach (array_merge(glob(backup_dir() . '/sovamart-*.sql.gz') ?: [], glob(backup_dir() . '/sovamart-*.sql.gz.enc') ?: []) as $f) {
        $out[] = ['name' => basename($f), 'size' => filesize($f), 'created_at' => date('Y-m-d H:i:s', filemtime($f))];
    }
    usort($out, fn($a, $b) => strcmp($b['name'], $a['name']));
    return $out;
}

function backup_path(string $name): string
{
    if (!preg_match('/^sovamart-[0-9]{8}-[0-9]{6}-[a-z0-9]*\.sql\.gz(\.enc)?$/D', $name)) throw new HttpError(422, 'Invalid backup name.');
    $p = backup_dir() . '/' . $name;
    if (!is_file($p)) throw new HttpError(404, 'Backup not found.');
    return $p;
}

/** Short name for the audit log. */
function backup_id(string $path): string { return preg_replace('/\.sql\.gz(\.enc)?$/', '', basename($path)); }

function prune_backups(int $keep): void
{
    $files = list_backups();
    foreach (array_slice($files, $keep) as $f) @unlink(backup_dir() . '/' . $f['name']);
}

/** Restore from a backup file created by create_backup(). A safety backup is taken first. */
function restore_backup(string $path, bool $uploaded = false): void
{
    @set_time_limit(600);
    $sql = read_backup($path);
    if ($uploaded) check_backup_signature($sql);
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
