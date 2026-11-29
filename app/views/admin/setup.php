<form method="post" class="authbox">
  <?= csrf_field() ?>
  <h1>Set up your shop</h1>
  <p class="muted">Create the owner account. Only you will be able to log in to the admin panel with it.</p>
  <?php if ($error): ?><div class="alert alert-error"><?= e($error) ?></div><?php endif; ?>
  <label>Shop name<input name="shop_name" value="<?= e($_POST['shop_name'] ?? 'Sova Mart') ?>" required></label>
  <label>WhatsApp number for orders<input name="whatsapp" type="tel" placeholder="e.g. 98XXXXXXXX" value="<?= e($_POST['whatsapp'] ?? '') ?>"></label>
  <label>Admin username<input name="username" required autocomplete="username" value="<?= e($_POST['username'] ?? '') ?>"></label>
  <label>Password (at least 8 characters)<input name="password" type="password" required minlength="8" autocomplete="new-password"></label>
  <label>Repeat password<input name="password2" type="password" required minlength="8" autocomplete="new-password"></label>
  <button class="btn btn-primary btn-block">Create my admin account</button>
</form>
