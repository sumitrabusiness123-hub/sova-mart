<?php
/**
 * Fills the empty database of a second shop from the shop named in its config (`copy_from`): categories, products,
 * photos, offers, banners, settings and the Super Admins, who get new temporary passwords. Orders, customers, payments, staff accounts and
 * statistics are not copied. The source shop is only read. The database is filled once only; photos are copied in
 * rounds of about 25 seconds, so repeat the request until `files_left` is 0. Existing files are never replaced.
 */
declare(strict_types=1);

const COPIED_TABLES = ['roles', 'categories', 'media', 'products', 'product_images', 'offers', 'banners', 'settings'];

function copy_shop(): array
{
    $file = (string) config('copy_from', '');
    if ($file === '' || !is_file($file)) throw new HttpError(422, 'copy_from is not set in this shop\'s config.');
    $from = require $file;
    if ($from['db']['name'] === config('db.name')) throw new HttpError(409, 'Both shops point to the same database.');
    if (UPLOAD_DIR === rtrim((string) ($from['upload_dir'] ?? ROOT_DIR . '/uploads'), '/')) throw new HttpError(409, 'Both shops point to the same uploads folder.');
    if (STORAGE_DIR === ROOT_DIR . '/storage') throw new HttpError(409, 'storage_dir is not set in this shop\'s config.');

    run_migrations();
    $uploads = rtrim((string) ($from['upload_dir'] ?? ROOT_DIR . '/uploads'), '/');
    if (is_file(STORAGE_DIR . '/installed.lock')) throw new HttpError(409, 'This shop is already set up.');
    if (val('SELECT COUNT(*) FROM products') || val('SELECT COUNT(*) FROM admin_users')) return copy_photos($uploads);

    $c = $from['db'];
    $src = new PDO(sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $c['host'], $c['port'] ?? 3306, $c['name']), $c['user'], $c['pass'],
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false]);

    $out = [];
    db()->exec('SET FOREIGN_KEY_CHECKS = 0');
    db()->beginTransaction();
    try {
        foreach (COPIED_TABLES as $t) {
            db()->exec("DELETE FROM `$t`");
            $rows = $src->query("SELECT * FROM `$t`")->fetchAll();
            foreach ($rows as $r) insert($t, $r);
            $out[$t] = count($rows);
        }
        $admins = $src->query("SELECT a.* FROM admin_users a JOIN roles r ON r.id = a.role_id WHERE r.slug = 'super_admin' AND a.status = 'active'")->fetchAll();
        // Never the other shop's password or two-factor key: one stolen sign-in must not open both shops.
        foreach ($admins as $r) {
            $pw = generate_password();
            insert('admin_users', array_replace($r, ['password_hash' => hash_password($pw), 'must_change_password' => 1, 'totp_enabled' => 0, 'totp_secret' => null]));
            $out['temporary_passwords'][$r['email']] = $pw;
        }
        $out['admins'] = count($admins);
        // The new shop's own name, contact and payment details replace the copied ones.
        foreach ((array) config('first_settings', []) as $key => $values) {
            $old = json_decode((string) val('SELECT value_json FROM settings WHERE skey = ?', [$key]), true) ?: [];
            q('REPLACE INTO settings (skey, value_json) VALUES (?, ?)', [$key, json_encode(array_replace($old, $values), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
        }
        q('UPDATE settings SET draft_json = NULL');
        db()->commit();
    } catch (Throwable $e) {
        db()->rollBack();
        throw $e;
    } finally {
        db()->exec('SET FOREIGN_KEY_CHECKS = 1');
    }
    cache_bust();
    return $out + copy_photos($uploads);
}

/** Copies missing photos until the time is up. The lock file, written when none is left, ends the setup. */
function copy_photos(string $from): array
{
    @set_time_limit(60);
    $stop = microtime(true) + 25;
    $done = $left = 0;
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($from, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::SELF_FIRST);
    foreach ($it as $f) {
        $dest = UPLOAD_DIR . substr($f->getPathname(), strlen($from));
        if ($f->isDir()) { if (!is_dir($dest)) mkdir($dest, 0755, true); continue; }
        if ($f->getFilename()[0] === '.' || is_file($dest)) continue;
        if (microtime(true) > $stop) { $left++; continue; }
        // Renamed when complete, so an interrupted copy is never taken for a finished photo.
        if (!copy($f->getPathname(), "$dest.part") || filesize("$dest.part") !== $f->getSize() || !rename("$dest.part", $dest)) throw new HttpError(500, 'Could not copy a photo.');
        $done++;
    }
    if (!$left) { @mkdir(STORAGE_DIR, 0750, true); touch(STORAGE_DIR . '/installed.lock'); }
    return ['files' => $done, 'files_left' => $left];
}
