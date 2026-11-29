<div class="narrow">
  <h1>Track your order</h1>
  <form method="post" class="panel">
    <?= csrf_field() ?>
    <label>Order number<input name="code" required placeholder="e.g. SM1001" autocapitalize="characters"></label>
    <label>Mobile number used for the order<input name="phone" type="tel" required inputmode="tel"></label>
    <button class="btn btn-primary btn-block">Find my order</button>
  </form>

  <?php if ($mine): ?>
    <h2>Orders from this device</h2>
    <div class="panel">
      <table class="items">
        <?php foreach ($mine as $o): ?>
          <tr>
            <td><a href="<?= e(url('order/' . $o['code'] . '?t=' . $o['token'])) ?>"><?= e($o['code']) ?></a><br><span class="muted small"><?= e(date('d M Y', strtotime($o['created_at']))) ?></span></td>
            <td><span class="status status-<?= e($o['status']) ?>"><?= e(status_label($o['status'])) ?></span></td>
            <td class="r"><?= e(money($o['total'])) ?></td>
          </tr>
        <?php endforeach; ?>
      </table>
    </div>
  <?php endif; ?>
</div>
