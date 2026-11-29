<div class="head">
  <h1>Categories</h1>
  <div class="actions"><a class="btn btn-primary" href="<?= e(url('admin/categories/new')) ?>">+ Add category</a></div>
</div>

<?php if ($rows): ?>
<form method="post" class="card">
  <?= csrf_field() ?>
  <div class="tbl-wrap">
  <table class="tbl">
    <thead><tr><th></th><th>Name</th><th class="r">Products</th><th>Status</th><th>Position</th><th></th></tr></thead>
    <tbody>
    <?php foreach ($rows as $c): ?>
      <tr class="<?= $c['active'] ? '' : 'dim' ?>">
        <td><img class="thumb" src="<?= e(img($c['image'])) ?>" alt=""></td>
        <td><a href="<?= e(url('admin/categories/' . $c['id'])) ?>"><b><?= e($c['name']) ?></b></a><br><small class="muted">/c/<?= e($c['slug']) ?></small></td>
        <td class="r"><a href="<?= e(url('admin/products?cat=' . $c['id'])) ?>"><?= (int)$c['n'] ?></a></td>
        <td><?= $c['active'] ? '<span class="status status-paid">Visible</span>' : '<span class="status status-cancelled">Hidden</span>' ?></td>
        <td><input class="num" type="number" name="order[<?= (int)$c['id'] ?>]" value="<?= (int)$c['sort_order'] ?>"></td>
        <td class="r"><a class="btn btn-sm" href="<?= e(url('admin/products/new?cat=' . $c['id'])) ?>">+ Product</a></td>
      </tr>
    <?php endforeach; ?>
    </tbody>
  </table>
  </div>
  <p><button class="btn">Save positions</button> <small class="muted">Lower numbers show first in the shop.</small></p>
</form>
<?php if ($uncategorised): ?><p class="muted"><a href="<?= e(url('admin/products?cat=none')) ?>"><?= $uncategorised ?> products</a> have no category. They still appear in search and “New arrivals”.</p><?php endif; ?>
<?php else: ?>
  <div class="card empty">
    <p>No categories yet. Categories are the tiles on your shop's home page, for example “Toys below ₹200”, “Remote toys”, “Soft toys”, “Gift sets”.</p>
    <a class="btn btn-primary" href="<?= e(url('admin/categories/new')) ?>">+ Add your first category</a>
  </div>
<?php endif; ?>
