<?php
/**
 * Fills the empty database of a second shop from the shop named in its config (`copy_from`): categories, products,
 * photos, offers, banners, settings and the Super Admin sign-in. Orders, customers, payments, staff accounts and
 * statistics are not copied. The source shop is only read. Refuses to run once the new shop has products or admins.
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
    if (val('SELECT COUNT(*) FROM products') || val('SELECT COUNT(*) FROM admin_users')) throw new HttpError(409, 'This shop already has data.');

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
        foreach ($admins as $r) insert('admin_users', $r);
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
    $out['files'] = copy_files(rtrim((string) ($from['upload_dir'] ?? ROOT_DIR . '/uploads'), '/'), UPLOAD_DIR);
    @mkdir(STORAGE_DIR, 0750, true);
    touch(STORAGE_DIR . '/installed.lock');
    cache_bust();
    return $out;
}

/** Hard links where possible: no extra disk space, and deleting a photo in one shop keeps it in the other. */
function copy_files(string $from, string $to): int
{
    $n = 0;
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($from, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::SELF_FIRST);
    foreach ($it as $f) {
        $dest = $to . substr($f->getPathname(), strlen($from));
        if ($f->isDir()) { if (!is_dir($dest)) mkdir($dest, 0755, true); continue; }
        if (file_exists($dest) || $f->getFilename()[0] === '.') continue;
        if (!@link($f->getPathname(), $dest) && !copy($f->getPathname(), $dest)) throw new HttpError(500, 'Could not copy a photo.');
        $n++;
    }
    return $n;
}
