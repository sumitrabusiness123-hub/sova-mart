<?php $err = fn(string $k) => isset($errors[$k]) ? '<p class="err">' . e($errors[$k]) . '</p>' : ''; ?>
<form method="post" class="panel narrow-panel" autocomplete="off">
  <?= csrf_field() ?>
  <p class="muted">Username: <strong><?= e($row['username']) ?></strong> · Last sign-in: <?= e(format_datetime($row['last_login_at'])) ?></p>
  <label>Your name <input name="name" maxlength="120" value="<?= e(post('name', $row['name'])) ?>"></label>
  <label>Email <input type="email" name="email" maxlength="190" value="<?= e(post('email', $row['email'])) ?>"><?= $err('email') ?></label>
  <h2>Change password</h2>
  <p class="muted small">Leave blank to keep your current password. Use at least 10 characters; a short sentence is easy to remember and hard to guess.</p>
  <label>New password <input type="password" name="new_password" autocomplete="new-password" maxlength="200"><?= $err('new_password') ?></label>
  <label>Repeat new password <input type="password" name="confirm_password" autocomplete="new-password" maxlength="200"><?= $err('confirm_password') ?></label>
  <hr>
  <label>Current password <span class="req">*</span> <small class="muted">(needed to save any change)</small>
    <input type="password" name="current_password" autocomplete="current-password" required maxlength="200"><?= $err('current_password') ?></label>
  <button class="btn btn-primary" type="submit">Save</button>
</form>
