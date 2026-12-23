<?php
declare(strict_types=1);

const ADMIN_IDLE_TIMEOUT = 7200;      // 2 hours of inactivity logs the admin out
const LOGIN_MAX_FAILS_IP = 10;        // per IP in the window
const LOGIN_MAX_FAILS_USER = 5;       // per username in the window
const LOGIN_WINDOW_MINUTES = 15;

function current_admin(): ?array
{
    static $admin = false;
    if ($admin !== false) {
        return $admin;
    }
    $admin = null;
    $id = $_SESSION['admin_id'] ?? null;
    if (!$id) {
        return null;
    }
    if (time() - (int) ($_SESSION['admin_seen'] ?? 0) > ADMIN_IDLE_TIMEOUT) {
        logout_admin();
        flash('info', 'You were signed out after a period of inactivity.');
        return null;
    }
    $row = db_one('SELECT id, username, name, email, password_changed_at FROM admins WHERE id = ?', [$id]);
    // A password change elsewhere invalidates older sessions.
    if (!$row || (string) $row['password_changed_at'] !== (string) ($_SESSION['admin_pwd_at'] ?? '')) {
        logout_admin();
        return null;
    }
    $_SESSION['admin_seen'] = time();
    $admin = $row;
    return $admin;
}

function require_admin(): array
{
    $admin = current_admin();
    if (!$admin) {
        redirect('/admin/login');
    }
    header('X-Robots-Tag: noindex, nofollow');
    header('Cache-Control: no-store');
    return $admin;
}

function login_blocked(string $username): bool
{
    $since = date('Y-m-d H:i:s', time() - LOGIN_WINDOW_MINUTES * 60);
    $ipFails = (int) db_value('SELECT COUNT(*) FROM login_attempts WHERE ip_hash = ? AND success = 0 AND created_at > ?', [ip_hash(), $since]);
    $userFails = (int) db_value('SELECT COUNT(*) FROM login_attempts WHERE username = ? AND success = 0 AND created_at > ?', [mb_strtolower($username), $since]);
    return $ipFails >= LOGIN_MAX_FAILS_IP || $userFails >= LOGIN_MAX_FAILS_USER;
}

function attempt_login(string $username, string $password): bool
{
    $username = mb_strtolower(trim($username));
    $row = db_one('SELECT * FROM admins WHERE username = ?', [$username]);
    // Always run a hash check so response time does not reveal whether the user exists.
    $hash = $row['password_hash'] ?? password_hash(random_bytes(16), PASSWORD_DEFAULT);
    $ok = password_verify($password, $hash) && $row !== null;
    db_insert('login_attempts', ['ip_hash' => ip_hash(), 'username' => $username, 'success' => $ok ? 1 : 0, 'created_at' => date('Y-m-d H:i:s')]);
    if (!$ok) {
        return false;
    }
    if (password_needs_rehash($row['password_hash'], PASSWORD_DEFAULT)) {
        db_exec('UPDATE admins SET password_hash = ? WHERE id = ?', [password_hash($password, PASSWORD_DEFAULT), $row['id']]);
    }
    session_regenerate_id(true);
    $_SESSION['admin_id'] = (int) $row['id'];
    $_SESSION['admin_seen'] = time();
    $_SESSION['admin_pwd_at'] = (string) $row['password_changed_at'];
    unset($_SESSION['csrf']);
    db_exec('UPDATE admins SET last_login_at = NOW() WHERE id = ?', [$row['id']]);
    // Housekeeping: keep the attempts table small.
    db_exec('DELETE FROM login_attempts WHERE created_at < ?', [date('Y-m-d H:i:s', time() - 30 * 86400)]);
    return true;
}

function logout_admin(): void
{
    unset($_SESSION['admin_id'], $_SESSION['admin_seen'], $_SESSION['admin_pwd_at'], $_SESSION['csrf']);
    session_regenerate_id(true);
}

function password_problem(string $password, string $username = ''): ?string
{
    if (mb_strlen($password) < 10) {
        return 'Password must be at least 10 characters.';
    }
    if (mb_strlen($password) > 200) {
        return 'Password is too long.';
    }
    if ($username !== '' && stripos($password, $username) !== false) {
        return 'Password must not contain the username.';
    }
    if (preg_match('/^(.)\1+$/', $password) || in_array(strtolower($password), ['password123', '1234567890', 'qwertyuiop', 'gsrfireworks', 'gsrfireworks1'], true)) {
        return 'Password is too easy to guess.';
    }
    return null;
}

function create_admin(string $username, string $password, string $name = '', string $email = ''): int
{
    return db_insert('admins', [
        'username' => mb_strtolower(trim($username)),
        'name' => $name,
        'email' => $email,
        'password_hash' => password_hash($password, PASSWORD_DEFAULT),
        'password_changed_at' => date('Y-m-d H:i:s'),
        'created_at' => date('Y-m-d H:i:s'),
    ]);
}
