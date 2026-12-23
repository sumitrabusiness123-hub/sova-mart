<!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Sign in · <?= e(setting('site_name')) ?> admin</title>
<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="<?= e(asset('css/admin.css')) ?>">
</head>
<body class="admin a-login-page">
<main class="a-login">
  <p class="a-brand a-brand-lg"><span class="a-brand-mark">✸</span> <?= e(setting('site_name')) ?></p>
  <h1>Admin sign in</h1>
  <?php foreach (take_flashes() as $f): ?><div class="flash flash-<?= e($f['type']) ?>"><?= e($f['message']) ?></div><?php endforeach; ?>
  <?php if ($error): ?><div class="flash flash-error" role="alert"><?= e($error) ?></div><?php endif; ?>
  <?php if ($noAdmins): ?>
    <div class="flash flash-info">No admin account exists yet. Create one with <code>php app/cli.php create-admin yourname</code> over SSH, or use the <a href="/install">one-time setup page</a> (needs the SETUP_KEY from your .env file).</div>
  <?php endif; ?>
  <form method="post" action="/admin/login" class="stack">
    <?= csrf_field() ?>
    <label>Username <input name="username" autocomplete="username" required maxlength="60" autofocus></label>
    <label>Password <input name="password" type="password" autocomplete="current-password" required maxlength="200"></label>
    <button class="btn btn-primary" type="submit">Sign in</button>
  </form>
  <p class="muted small"><a href="/">← Back to website</a></p>
</main>
</body>
</html>
