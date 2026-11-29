<form method="post" class="authbox">
  <?= csrf_field() ?>
  <h1><?= e(setting('shop_name')) ?> admin</h1>
  <?php if ($error): ?><div class="alert alert-error"><?= e($error) ?></div><?php endif; ?>
  <label>Username<input name="username" required autocomplete="username" autofocus></label>
  <label>Password<input name="password" type="password" required autocomplete="current-password"></label>
  <button class="btn btn-primary btn-block">Log in</button>
  <p class="muted small"><a href="<?= e(url('/')) ?>">← Back to shop</a></p>
</form>
