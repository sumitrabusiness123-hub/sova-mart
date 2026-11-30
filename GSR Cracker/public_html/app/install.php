<?php
declare(strict_types=1);

/*
 * One-time web installer for hosts without SSH.
 * Works only when (a) SETUP_KEY is set in .env (16+ characters) and (b) no admin account exists yet.
 * After creating the admin, remove SETUP_KEY from .env.
 */

require APP_ROOT . '/seed.php';

header('X-Robots-Tag: noindex, nofollow');
header('Cache-Control: no-store');

$setupKey = (string) env('SETUP_KEY', '');
$adminExists = false;
try {
    $adminExists = (int) db_value('SELECT COUNT(*) FROM admins') > 0;
} catch (PDOException) {
    $adminExists = false; // tables not created yet
}

if ($adminExists || strlen($setupKey) < 16) {
    http_response_code(404);
    echo view('site/404', ['meta' => ['title' => 'Page not found', 'noindex' => true]]);
    return;
}

$errors = [];
$done = false;
$prepared = false;
if (is_post()) {
    verify_csrf();
    $since = date('Y-m-d H:i:s', time() - 900);
    $fails = 0;
    try {
        $fails = (int) db_value('SELECT COUNT(*) FROM login_attempts WHERE ip_hash = ? AND success = 0 AND created_at > ?', [ip_hash(), $since]);
    } catch (PDOException) {
    }
    $username = mb_strtolower(post('username'));
    $password = (string) ($_POST['password'] ?? '');
    if ($fails >= 5) {
        $errors[] = 'Too many attempts. Wait 15 minutes.';
    } elseif (!hash_equals($setupKey, (string) ($_POST['setup_key'] ?? ''))) {
        $errors[] = 'The setup key is not correct.';
        try {
            db_insert('login_attempts', ['ip_hash' => ip_hash(), 'username' => '(setup)', 'success' => 0, 'created_at' => date('Y-m-d H:i:s')]);
        } catch (PDOException) {
        }
    }
    // "prepare" only creates the tables and starter content, so the public site works before the admin is created.
    $prepareOnly = post('action') === 'prepare';
    if (!$prepareOnly) {
        if (!preg_match('/^[a-z0-9._-]{3,60}$/', $username)) {
            $errors[] = 'Username: 3-60 letters, numbers, dots, dashes or underscores.';
        }
        if ($p = password_problem($password, $username)) {
            $errors[] = $p;
        } elseif ($password !== (string) ($_POST['password2'] ?? '')) {
            $errors[] = 'The passwords do not match.';
        }
    }
    if (!$errors) {
        $sql = (string) file_get_contents(APP_ROOT . '/schema.sql');
        $sql = preg_replace('/^--.*$/m', '', $sql) ?? $sql;
        foreach (array_filter(array_map('trim', explode(';', $sql))) as $stmt) {
            db()->exec($stmt);
        }
        seed_starter_content();
        if ($prepareOnly) {
            $prepared = true;
        } elseif ((int) db_value('SELECT COUNT(*) FROM admins') === 0) {
            create_admin($username, $password, mb_substr(post('name'), 0, 120));
            $done = true;
        }
    }
}
header('Content-Type: text/html; charset=utf-8');
?><!doctype html>
<html lang="en-IN">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Setup · GSR Fireworks</title><link rel="stylesheet" href="<?= e(asset('css/admin.css')) ?>"></head>
<body class="admin a-login-page">
<main class="a-login">
  <p class="a-brand a-brand-lg"><span class="a-brand-mark">✸</span> GSR Fireworks setup</p>
  <?php if ($done): ?>
    <div class="flash flash-success">Database is ready and your admin account has been created.</div>
    <p><strong>Important:</strong> now remove the <code>SETUP_KEY</code> line from your .env file.</p>
    <a class="btn btn-primary" href="/admin/login">Go to admin sign in</a>
  <?php else: ?>
    <h1>Create the database and admin</h1>
    <?php if ($prepared): ?><div class="flash flash-success">Database tables are ready. Now create the admin account.</div><?php endif; ?>
    <?php foreach ($errors as $er): ?><div class="flash flash-error"><?= e($er) ?></div><?php endforeach; ?>
    <form method="post" class="stack" autocomplete="off">
      <?= csrf_field() ?>
      <label>Setup key (from .env) <input type="password" name="setup_key" required></label>
      <label>Your name <input name="name" maxlength="120"></label>
      <label>Admin username <input name="username" required maxlength="60" value="<?= e(post('username')) ?>"></label>
      <label>Password (10+ characters) <input type="password" name="password" required autocomplete="new-password"></label>
      <label>Repeat password <input type="password" name="password2" required autocomplete="new-password"></label>
      <button class="btn btn-primary" type="submit">Install</button>
    </form>
  <?php endif; ?>
</main>
</body>
</html>
