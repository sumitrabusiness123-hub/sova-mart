<?php
/** Admin: users, roles & permissions, audit log, login activity, errors, health, backups, cache. */
declare(strict_types=1);

/* ---------------- admin users ---------------- */

route('GET', '/admin/users', function () {
    require_perm('users.manage');
    return all('SELECT a.id, a.name, a.email, a.status, a.totp_enabled, a.must_change_password, a.last_login_at, a.last_login_ip, a.created_at, a.role_id, r.name AS role_name, r.slug AS role_slug
                FROM admin_users a JOIN roles r ON r.id = a.role_id ORDER BY a.id');
});

function super_admin_count(): int
{
    return (int) val("SELECT COUNT(*) FROM admin_users a JOIN roles r ON r.id = a.role_id WHERE r.permissions LIKE '%\"*\"%' AND a.status = 'active'");
}

/**
 * Only a Super Admin may give or manage every right. Other admins with users.manage can handle only roles and
 * people whose rights they have themselves.
 */
function assert_within_rights(array $me, array $permissions): void
{
    if (!$me['is_super'] && array_diff($permissions, $me['permissions'])) throw new HttpError(403, 'Only a Super Admin can do this: it involves rights you do not have.');
}

function role_permissions(int $roleId): array
{
    return json_decode((string) val('SELECT permissions FROM roles WHERE id = ?', [$roleId]), true) ?: [];
}

route('POST', '/admin/users', function () {
    $me = require_perm('users.manage');
    $in = validate(body(), ['name' => 'str|required|max:120', 'email' => 'email|required', 'role_id' => 'int|required', 'password' => 'text|required|max:200']);
    if (val('SELECT id FROM admin_users WHERE email = ?', [$in['email']])) throw new HttpError(422, 'An admin with this email already exists.', ['errors' => ['email' => 'Already exists']]);
    if (!val('SELECT id FROM roles WHERE id = ?', [$in['role_id']])) throw new HttpError(422, 'Choose a role.');
    assert_within_rights($me, role_permissions((int) $in['role_id']));
    check_password_strength($in['password']);
    $id = insert('admin_users', ['name' => $in['name'], 'email' => $in['email'], 'role_id' => $in['role_id'], 'password_hash' => hash_password($in['password']), 'must_change_password' => 1]);
    audit('user.create', 'admin', $id, "Created admin {$in['name']} ({$in['email']})");
    return ['id' => $id];
});

route('PUT', '/admin/users/{id}', function ($p) {
    $me = require_perm('users.manage');
    $id = (int) $p['id'];
    $in = validate(body(), ['name' => 'str|max:120', 'email' => 'email', 'role_id' => 'int', 'status' => 'str|in:active,disabled', 'password' => 'text|max:200', 'reset_2fa' => 'bool'], true);
    $before = one('SELECT a.*, r.permissions FROM admin_users a JOIN roles r ON r.id = a.role_id WHERE a.id = ?', [$id]);
    if (!$before) throw new HttpError(404, 'Admin not found.');
    assert_within_rights($me, json_decode($before['permissions'], true) ?: []);
    if (isset($in['role_id'])) assert_within_rights($me, role_permissions((int) $in['role_id']));
    $isSuper = str_contains($before['permissions'], '"*"');
    $demoting = (isset($in['role_id']) && (int) $in['role_id'] !== (int) $before['role_id'] && !str_contains((string) val('SELECT permissions FROM roles WHERE id = ?', [$in['role_id']]), '"*"'))
        || (($in['status'] ?? 'active') === 'disabled');
    if ($isSuper && $demoting && super_admin_count() <= 1) throw new HttpError(409, 'You cannot remove the last active Super Admin.');
    if ($id === (int) $me['id'] && ($in['status'] ?? 'active') === 'disabled') throw new HttpError(409, 'You cannot disable your own account.');
    $upd = array_intersect_key($in, array_flip(['name', 'email', 'role_id', 'status']));
    if (!empty($in['password'])) { check_password_strength($in['password']); $upd['password_hash'] = hash_password($in['password']); $upd['must_change_password'] = 1; }
    if (!empty($in['reset_2fa'])) { $upd['totp_enabled'] = 0; $upd['totp_secret'] = null; }
    if (isset($upd['email']) && val('SELECT id FROM admin_users WHERE email = ? AND id <> ?', [$upd['email'], $id])) throw new HttpError(422, 'Email already used.');
    update('admin_users', $upd, 'id = ?', [$id]);
    if (isset($upd['password_hash']) || ($upd['status'] ?? '') === 'disabled' || isset($upd['role_id'])) q('DELETE FROM admin_sessions WHERE admin_id = ?', [$id]);
    $changes = array_keys($upd); $changes = array_map(fn($k) => $k === 'password_hash' ? 'password' : $k, $changes);
    audit('user.update', 'admin', $id, "Updated admin {$before['name']}: " . implode(', ', $changes));
    return ['ok' => true];
});

route('DELETE', '/admin/users/{id}', function ($p) {
    $me = require_perm('users.manage');
    $id = (int) $p['id'];
    if ($id === (int) $me['id']) throw new HttpError(409, 'You cannot delete your own account.');
    $u = one('SELECT a.*, r.permissions FROM admin_users a JOIN roles r ON r.id = a.role_id WHERE a.id = ?', [$id]);
    if (!$u) throw new HttpError(404, 'Admin not found.');
    assert_within_rights($me, json_decode($u['permissions'], true) ?: []);
    if (str_contains($u['permissions'], '"*"') && super_admin_count() <= 1) throw new HttpError(409, 'You cannot delete the last Super Admin.');
    q('DELETE FROM admin_users WHERE id = ?', [$id]);
    audit('user.delete', 'admin', $id, "Deleted admin {$u['name']} ({$u['email']})");
    return ['ok' => true];
});

/* ---------------- roles ---------------- */

route('GET', '/admin/roles', function () {
    require_perm('users.manage');
    $roles = all('SELECT r.*, (SELECT COUNT(*) FROM admin_users a WHERE a.role_id = r.id) AS users FROM roles r ORDER BY r.id');
    foreach ($roles as &$r) $r['permissions'] = json_decode($r['permissions'], true) ?: [];
    return ['roles' => $roles, 'catalog' => permission_catalog()];
});

route('POST', '/admin/roles', function () {
    $me = require_perm('users.manage');
    $in = validate(body(), ['name' => 'str|required|max:100', 'description' => 'str|max:255', 'permissions' => 'json|required']);
    $perms = array_values(array_intersect($in['permissions'], all_permissions()));
    assert_within_rights($me, $perms);
    $id = insert('roles', ['slug' => unique_role_slug($in['name']), 'name' => $in['name'], 'description' => $in['description'] ?? null, 'permissions' => json_encode($perms)]);
    audit('role.create', 'role', $id, "Created role {$in['name']}", null, $perms);
    return ['id' => $id];
});

function unique_role_slug(string $name): string
{
    $base = str_replace('-', '_', slugify($name)) ?: 'role'; $s = $base; $i = 2;
    while (val('SELECT id FROM roles WHERE slug = ?', [$s])) $s = $base . '_' . $i++;
    return $s;
}

route('PUT', '/admin/roles/{id}', function ($p) {
    $me = require_perm('users.manage');
    $r = one('SELECT * FROM roles WHERE id = ?', [(int) $p['id']]);
    if (!$r) throw new HttpError(404, 'Role not found.');
    assert_within_rights($me, json_decode($r['permissions'], true) ?: []);
    $in = validate(body(), ['name' => 'str|max:100', 'description' => 'str|max:255', 'permissions' => 'json'], true);
    if (str_contains($r['permissions'], '"*"') && isset($in['permissions'])) throw new HttpError(409, 'The Super Admin role always has full access and cannot be changed.');
    $upd = array_intersect_key($in, array_flip(['name', 'description']));
    if (isset($in['permissions'])) {
        $perms = array_values(array_intersect($in['permissions'], all_permissions()));
        assert_within_rights($me, $perms);
        $upd['permissions'] = json_encode($perms);
    }
    update('roles', $upd, 'id = ?', [$r['id']]);
    audit('role.update', 'role', $r['id'], "Updated role {$r['name']}", json_decode($r['permissions'], true), isset($upd['permissions']) ? json_decode($upd['permissions'], true) : null);
    return ['ok' => true];
});

route('DELETE', '/admin/roles/{id}', function ($p) {
    $me = require_perm('users.manage');
    $r = one('SELECT * FROM roles WHERE id = ?', [(int) $p['id']]);
    if (!$r) throw new HttpError(404, 'Role not found.');
    assert_within_rights($me, json_decode($r['permissions'], true) ?: []);
    if ($r['is_system']) throw new HttpError(409, 'Built-in roles cannot be deleted. You can change their permissions instead.');
    if (val('SELECT COUNT(*) FROM admin_users WHERE role_id = ?', [$r['id']])) throw new HttpError(409, 'Move the admins using this role to another role first.');
    q('DELETE FROM roles WHERE id = ?', [$r['id']]);
    audit('role.delete', 'role', $r['id'], "Deleted role {$r['name']}");
    return ['ok' => true];
});

/* ---------------- audit log & login activity ---------------- */

route('GET', '/admin/audit', function () {
    require_perm('audit.view');
    $where = ['1=1']; $args = [];
    if ($s = qp('q')) { $where[] = '(summary LIKE ? OR action LIKE ? OR admin_name LIKE ?)'; array_push($args, "%$s%", "%$s%", "%$s%"); }
    if ($a = qp('admin_id')) { $where[] = 'admin_id = ?'; $args[] = (int) $a; }
    if ($e = qp('entity_type')) { $where[] = 'entity_type = ?'; $args[] = $e; }
    if ($ac = qp('action')) { $where[] = 'action LIKE ?'; $args[] = $ac . '%'; }
    if ($f = qp('from')) { $where[] = 'created_at >= ?'; $args[] = $f . ' 00:00:00'; }
    if ($t = qp('to')) { $where[] = 'created_at <= ?'; $args[] = $t . ' 23:59:59'; }
    $per = min(500, max(1, (int) qp('per_page', 50))); $page = max(1, (int) qp('page', 1));
    $w = implode(' AND ', $where);
    return ['total' => (int) val("SELECT COUNT(*) FROM audit_logs WHERE $w", $args),
        'items' => all("SELECT * FROM audit_logs WHERE $w ORDER BY id DESC LIMIT $per OFFSET " . (($page - 1) * $per), $args)];
});

route('GET', '/admin/login-activity', function () {
    require_perm('audit.view');
    return ['items' => all('SELECT l.*, a.name AS admin_name FROM login_attempts l LEFT JOIN admin_users a ON a.id = l.admin_id ORDER BY l.id DESC LIMIT 300'),
        'failed_24h' => (int) val('SELECT COUNT(*) FROM login_attempts WHERE success = 0 AND created_at > NOW() - INTERVAL 1 DAY'),
        'top_failed_ips' => all('SELECT ip, COUNT(*) n FROM login_attempts WHERE success = 0 AND created_at > NOW() - INTERVAL 7 DAY GROUP BY ip ORDER BY n DESC LIMIT 10'),
        'sessions' => all('SELECT s.created_at, s.last_seen_at, s.ip, s.user_agent, a.name FROM admin_sessions s JOIN admin_users a ON a.id = s.admin_id WHERE s.expires_at > NOW() ORDER BY s.last_seen_at DESC')];
});

/* ---------------- system health, errors, cache ---------------- */

route('GET', '/admin/system/health', function () {
    require_perm('system.manage');
    $checks = [];
    $t = microtime(true); val('SELECT 1'); $checks[] = ['name' => 'Database', 'ok' => true, 'detail' => 'Connected (' . round((microtime(true) - $t) * 1000, 1) . ' ms) · ' . val('SELECT VERSION()')];
    $checks[] = ['name' => 'PHP', 'ok' => version_compare(PHP_VERSION, '8.1', '>='), 'detail' => PHP_VERSION];
    foreach (['gd' => 'Image processing (GD)', 'pdo_mysql' => 'MySQL driver', 'zlib' => 'Backup compression', 'fileinfo' => 'File type checking'] as $ext => $label) {
        $checks[] = ['name' => $label, 'ok' => extension_loaded($ext), 'detail' => extension_loaded($ext) ? 'Available' : 'Missing'];
    }
    $checks[] = ['name' => 'Uploads folder', 'ok' => is_writable(UPLOAD_DIR), 'detail' => is_writable(UPLOAD_DIR) ? 'Writable' : 'Not writable'];
    $checks[] = ['name' => 'Storage folder', 'ok' => is_writable(STORAGE_DIR), 'detail' => is_writable(STORAGE_DIR) ? 'Writable' : 'Not writable'];
    $backups = list_backups();
    $lastB = $backups[0]['created_at'] ?? null;
    $checks[] = ['name' => 'Latest backup', 'ok' => $lastB && strtotime($lastB) > time() - 2 * 86400, 'detail' => $lastB ?: 'No backups yet'];
    $err24 = (int) val('SELECT COUNT(*) FROM error_logs WHERE created_at > NOW() - INTERVAL 1 DAY');
    $checks[] = ['name' => 'Errors (24 h)', 'ok' => $err24 === 0, 'detail' => $err24 . ' recorded'];
    $free = @disk_free_space(ROOT_DIR);
    $mig = all('SELECT version, applied_at FROM schema_migrations ORDER BY version');
    $uploadsSize = 0;
    foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator(UPLOAD_DIR, FilesystemIterator::SKIP_DOTS)) as $f) $uploadsSize += $f->getSize();
    return ['checks' => $checks, 'app_version' => APP_VERSION, 'php' => PHP_VERSION, 'server_time' => now(), 'disk_free' => $free ?: null, 'uploads_size' => $uploadsSize,
        'db_size' => (int) val('SELECT SUM(data_length + index_length) FROM information_schema.tables WHERE table_schema = DATABASE()'),
        'migrations' => $mig, 'limits' => ['upload_max' => ini_get('upload_max_filesize'), 'memory' => ini_get('memory_limit'), 'max_execution' => ini_get('max_execution_time')],
        'maintenance' => (bool) setting('maintenance.enabled')];
});

route('GET', '/admin/system/errors', function () {
    require_perm('system.manage');
    return all('SELECT * FROM error_logs ORDER BY id DESC LIMIT 200');
});
route('DELETE', '/admin/system/errors', function () {
    require_perm('system.manage');
    q('DELETE FROM error_logs');
    audit('system.errors_clear', 'system', null, 'Cleared the error log');
    return ['ok' => true];
});

/* Browser-side errors from the admin or website are reported here. */
route('POST', '/client-error', function () {
    rate_limit('clienterr:' . client_ip(), 20, 600);
    $in = validate(body(), ['message' => 'str|required|max:500', 'source' => 'str|max:255', 'line' => 'int', 'page' => 'str|max:255']);
    log_error('client', $in['message'], $in['source'] ?? null, $in['line'] ?? null, ['page' => $in['page'] ?? null, 'ua' => user_agent()]);
    return ['ok' => true];
});

route('POST', '/admin/system/cache-clear', function () {
    require_perm('system.manage');
    cache_bust();
    audit('system.cache_clear', 'system', null, 'Cleared the website cache');
    return ['ok' => true];
});

route('POST', '/admin/system/scheduler', function () {
    require_perm('system.manage');
    return ['ran' => run_scheduler(true)];
});

/* ---------------- backups ---------------- */

route('GET', '/admin/backups', function () { require_perm('system.manage'); return list_backups(); });

route('POST', '/admin/backups', function () {
    require_perm('system.manage');
    $name = create_backup('manual');
    audit('backup.create', 'backup', backup_id($name), "Created backup $name");
    return ['name' => $name];
});

/* The whole database, customers included: Super Admin and password only. */
route('POST', '/admin/backups/download', function () {
    $a = require_super();
    $in = validate(body(), ['name' => 'str|required|max:120', 'password' => 'text|required|max:200']);
    $path = backup_path($in['name']);
    confirm_password($a, $in['password']);
    $gz = export_backup($path);
    audit('backup.download', 'backup', backup_id($path), 'Downloaded backup ' . basename($path));
    header('Content-Type: application/gzip');
    header('Content-Disposition: attachment; filename="' . basename($path, '.enc') . '"');
    header('Cache-Control: no-store');
    echo $gz;
    return null;
});

route('POST', '/admin/backups/restore', function () {
    $a = require_super();
    confirm_password($a, (string) ($_POST['password'] ?? body()['password'] ?? ''), 'Password is incorrect. Restore cancelled.');
    $file = uploaded_files('file')[0] ?? null;
    if ($file) {
        if ($file['error'] !== UPLOAD_ERR_OK) throw new HttpError(422, 'Upload failed.');
        $tmp = backup_dir() . '/upload-' . bin2hex(random_bytes(4)) . '.sql.gz';
        move_uploaded_file($file['tmp_name'], $tmp) || rename($file['tmp_name'], $tmp);
        try { restore_backup($tmp, true); } finally { @unlink($tmp); }
        $label = 'uploaded file ' . $file['name'];
    } else {
        $name = (string) ($_POST['name'] ?? body()['name'] ?? '');
        restore_backup(backup_path($name));
        $label = $name;
    }
    $GLOBALS['__admin'] = ['id' => $a['id'], 'name' => $a['name']];
    audit('backup.restore', 'backup', null, "Restored database from $label");
    return ['ok' => true];
});

route('DELETE', '/admin/backups', function () {
    require_super();
    $path = backup_path((string) qp('name'));
    unlink($path);
    audit('backup.delete', 'backup', backup_id($path), 'Deleted backup ' . basename($path));
    return ['ok' => true];
});
