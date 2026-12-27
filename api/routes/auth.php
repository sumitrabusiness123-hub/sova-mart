<?php
/** Admin sign-in, sign-out, profile, password and two-factor authentication. */
declare(strict_types=1);

function me_payload(array $a): array
{
    return ['user' => ['id' => (int) $a['id'], 'name' => $a['name'], 'email' => $a['email'], 'role' => $a['role_name'], 'role_slug' => $a['role_slug'],
        'totp_enabled' => (bool) $a['totp_enabled'], 'must_change_password' => (bool) $a['must_change_password'],
        'is_super' => $a['is_super'], 'two_factor_setup' => needs_two_factor($a)],
        'permissions' => $a['permissions'], 'csrf' => $a['csrf_token'], 'version' => APP_VERSION];
}

route('POST', '/auth/login', function () {
    rate_limit('login:' . client_ip(), 30, 900);
    $in = validate(body(), ['email' => 'email|required', 'password' => 'text|required|max:200', 'code' => 'str|max:30']);
    $u = one('SELECT * FROM admin_users WHERE email = ?', [$in['email']]);
    assert_not_locked($in['email'], $u);
    // Hashing takes as long as checking, so timing doesn't reveal which emails exist.
    if (!($u ? password_verify($in['password'], $u['password_hash']) : hash_password($in['password']) === '')) {
        record_login($in['email'], $u['id'] ?? null, false, $u ? 'wrong_password' : 'unknown_email');
        $fails = (int) val('SELECT COUNT(*) FROM login_attempts WHERE email = ? AND success = 0 AND created_at > NOW() - INTERVAL 15 MINUTE', [$in['email']]);
        if ($fails >= 3) notify('security', 'Repeated failed sign-ins', "$fails failed attempts for {$in['email']} from " . client_ip(), '#/audit', 'audit.view', 'fail:' . $in['email'] . ':' . date('YmdH'));
        throw new HttpError(401, 'Email or password is incorrect.');
    }
    if ($u['status'] !== 'active') { record_login($in['email'], (int) $u['id'], false, 'disabled'); throw new HttpError(403, 'This account is disabled.'); }
    if ($u['totp_enabled']) {
        if (empty($in['code'])) return ['two_factor_required' => true];
        if (hash_equals(str_replace('-', '', recovery_code($u['totp_secret'])), preg_replace('/[^A-Z2-7]/', '', strtoupper($in['code'])))) {
            update('admin_users', ['totp_enabled' => 0, 'totp_secret' => null], 'id = ?', [$u['id']]);
            notify('security', 'Recovery code used', "{$u['email']} from " . client_ip(), '#/audit', 'audit.view');
            $recovered = true;
        } elseif (!totp_verify((int) $u['id'], $u['totp_secret'], $in['code'])) { record_login($in['email'], (int) $u['id'], false, 'wrong_2fa'); throw new HttpError(401, 'The 6-digit code is incorrect.'); }
    }
    if (password_needs_rehash($u['password_hash'], defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT)) {
        $u['password_hash'] = hash_password($in['password']);
        update('admin_users', ['password_hash' => $u['password_hash']], 'id = ?', [$u['id']]);
    }
    record_login($in['email'], (int) $u['id'], true, 'ok');
    update('admin_users', ['last_login_at' => now(), 'last_login_ip' => client_ip()], 'id = ?', [$u['id']]);
    start_session($u);
    remember_device($u);
    $GLOBALS['__admin'] = ['id' => (int) $u['id'], 'name' => $u['name']];
    audit('auth.login', 'admin', $u['id'], "{$u['name']} signed in" . (isset($recovered) ? ' with the recovery code' : ''));
    unset($GLOBALS['__admin']);
    return ['ok' => true];
});

route('POST', '/auth/logout', function () {
    $a = load_session();
    if ($a) audit('auth.logout', 'admin', $a['id'], "{$a['name']} signed out");
    end_session();
    return ['ok' => true];
});

route('GET', '/auth/me', function () {
    $a = load_session();
    if (!$a) throw new HttpError(401, 'Please sign in.');
    if (can('system.manage')) maybe_auto_backup();
    return me_payload($a);
});

route('POST', '/auth/password', function () {
    $a = require_perm('self');
    $in = validate(body(), ['current' => 'text|required|max:200', 'password' => 'text|required|max:200']);
    confirm_password($a, $in['current'], 'Current password is incorrect.', 'current');
    check_password_strength($in['password']);
    $hash = hash_password($in['password']);
    update('admin_users', ['password_hash' => $hash, 'must_change_password' => 0], 'id = ?', [$a['id']]);
    remember_device(['id' => $a['id'], 'password_hash' => $hash]);
    q('DELETE FROM admin_sessions WHERE admin_id = ? AND id <> ?', [$a['id'], $a['sid']]);
    audit('auth.password_change', 'admin', $a['id'], "{$a['name']} changed their password");
    return ['ok' => true];
});

route('PUT', '/auth/profile', function () {
    $a = require_perm('self');
    $in = validate(body(), ['name' => 'str|required|max:120']);
    update('admin_users', ['name' => $in['name']], 'id = ?', [$a['id']]);
    return ['ok' => true];
});

/* Changing two-factor sign-in needs the password again. This only proposes a key. Nothing is saved, and a key already in use keeps working, until /auth/2fa/enable accepts a code from the new one. */
route('POST', '/auth/2fa/setup', function () {
    $a = require_perm('self');
    $in = validate(body(), ['password' => 'text|required|max:200']);
    confirm_password($a, $in['password']);
    $secret = base32_encode(random_bytes(20));
    $issuer = rawurlencode(setting('general.store_name') . ' Admin');
    return ['secret' => $secret, 'otpauth' => "otpauth://totp/$issuer:" . rawurlencode($a['email']) . "?secret=$secret&issuer=$issuer&digits=6&period=30"];
});

route('POST', '/auth/2fa/enable', function () {
    $a = require_perm('self');
    $in = validate(body(), ['code' => 'str|required|max:10', 'secret' => 'str|required|max:64', 'password' => 'text|required|max:200']);
    confirm_password($a, $in['password']);
    if (!preg_match('/^[A-Z2-7]{32}$/D', $in['secret']) || !totp_verify((int) $a['id'], $in['secret'], $in['code'])) throw new HttpError(422, 'The code is incorrect. Check the time on your phone and try again.');
    update('admin_users', ['totp_secret' => $in['secret'], 'totp_enabled' => 1], 'id = ?', [$a['id']]);
    audit('auth.2fa_enable', 'admin', $a['id'], "{$a['name']} turned on two-factor sign-in");
    return ['ok' => true, 'recovery_code' => recovery_code($in['secret'])];
});

route('POST', '/auth/2fa/disable', function () {
    $a = require_perm('self');
    $in = validate(body(), ['password' => 'text|required|max:200']);
    confirm_password($a, $in['password']);
    if ($a['is_super']) throw new HttpError(422, 'A Super Admin needs two-factor sign-in. To change phones, set it up again.');
    update('admin_users', ['totp_enabled' => 0, 'totp_secret' => null], 'id = ?', [$a['id']]);
    audit('auth.2fa_disable', 'admin', $a['id'], "{$a['name']} turned off two-factor sign-in");
    return ['ok' => true];
});
