<div class="head"><h1>Account &amp; staff</h1></div>

<div class="cols">
  <form method="post" class="card">
    <?= csrf_field() ?>
    <input type="hidden" name="action" value="password">
    <h2>Change my password</h2>
    <p class="muted">Signed in as <b><?= e($me['username']) ?></b></p>
    <label>Current password<input type="password" name="current" required autocomplete="current-password"></label>
    <label>New password (8+ characters)<input type="password" name="password" required minlength="8" autocomplete="new-password"></label>
    <label>Repeat new password<input type="password" name="password2" required minlength="8" autocomplete="new-password"></label>
    <button class="btn btn-primary">Change password</button>
  </form>

  <div class="card">
    <h2>Admins</h2>
    <table class="tbl">
      <?php foreach ($admins as $a): ?>
        <tr>
          <td><b><?= e($a['username']) ?></b><?= (int)$a['id'] === (int)$me['id'] ? ' <span class="tag">you</span>' : '' ?><br><small class="muted">since <?= e(date('d M Y', strtotime($a['created_at']))) ?></small></td>
          <td class="r"><?php if ((int)$a['id'] !== (int)$me['id']): ?>
            <form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="remove"><input type="hidden" name="id" value="<?= (int)$a['id'] ?>"><button class="linkbtn danger" data-confirm="Remove admin <?= e($a['username']) ?>?">Remove</button></form>
          <?php endif; ?></td>
        </tr>
      <?php endforeach; ?>
    </table>
    <form method="post">
      <?= csrf_field() ?>
      <input type="hidden" name="action" value="add">
      <h2>Add a staff login</h2>
      <label>Username<input name="username" required autocomplete="off"></label>
      <label>Password (8+ characters)<input type="password" name="password" required minlength="8" autocomplete="new-password"></label>
      <label>Repeat password<input type="password" name="password2" required minlength="8" autocomplete="new-password"></label>
      <button class="btn">Add admin</button>
    </form>
  </div>
</div>

<div class="card">
  <h2>Backup</h2>
  <p>Download all products, categories, orders and settings as one file. Keep it safe; do this every week or so. Product photos are in the <code>uploads</code> folder on your hosting.</p>
  <a class="btn" href="<?= e(url('admin/backup')) ?>">Download backup</a>
  <a class="btn" href="<?= e(url('admin/orders/export')) ?>">Orders as Excel (CSV)</a>
  <a class="btn" href="<?= e(url('admin/products/export')) ?>">Products as Excel (CSV)</a>
</div>
