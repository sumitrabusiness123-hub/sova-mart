<?php
$back = 'admin/products' . (($_SERVER['QUERY_STRING'] ?? '') !== '' ? '?' . $_SERVER['QUERY_STRING'] : '');
$pageUrl = fn(int $n) => url('admin/products') . '?' . http_build_query(array_merge($_GET, ['page' => $n]));
?>
<div class="head">
  <h1>Products <small class="muted">(<?= $total ?>)</small></h1>
  <div class="actions">
    <a class="btn" href="<?= e(url('admin/products/import')) ?>">Import / export</a>
    <a class="btn btn-primary" href="<?= e(url('admin/products/new')) ?>">+ Add product</a>
  </div>
</div>

<form class="filters" method="get">
  <input type="search" name="q" value="<?= e($_GET['q'] ?? '') ?>" placeholder="Search name or code">
  <select name="cat">
    <option value="">All categories</option>
    <option value="none"<?= ($_GET['cat'] ?? '') === 'none' ? ' selected' : '' ?>>Uncategorised</option>
    <?php foreach ($cats as $c): ?><option value="<?= (int)$c['id'] ?>"<?= ($_GET['cat'] ?? '') === (string)$c['id'] ? ' selected' : '' ?>><?= e($c['name']) ?></option><?php endforeach; ?>
  </select>
  <select name="state">
    <?php foreach (['' => 'Any status', 'active' => 'Visible', 'hidden' => 'Hidden', 'out' => 'Out of stock', 'featured' => 'Featured'] as $k => $l): ?>
      <option value="<?= e($k) ?>"<?= ($_GET['state'] ?? '') === $k ? ' selected' : '' ?>><?= e($l) ?></option>
    <?php endforeach; ?>
  </select>
  <button class="btn">Filter</button>
</form>

<?php if ($rows): ?>
<form method="post" action="<?= e(url('admin/products/bulk')) ?>" data-bulk>
  <?= csrf_field() ?>
  <input type="hidden" name="back" value="<?= e($back) ?>">
  <div class="bulkbar">
    <label class="check"><input type="checkbox" data-check-all> Select all</label>
    <select name="action">
      <option value="">With selected…</option>
      <option value="show">Show in shop</option>
      <option value="hide">Hide from shop</option>
      <option value="feature">Mark featured</option>
      <option value="unfeature">Remove featured</option>
      <option value="out">Set out of stock</option>
      <option value="unlimited">Set unlimited stock</option>
      <optgroup label="Move to category">
        <option value="move:0">(No category)</option>
        <?php foreach ($cats as $c): ?><option value="move:<?= (int)$c['id'] ?>"><?= e($c['name']) ?></option><?php endforeach; ?>
      </optgroup>
      <option value="delete">Delete permanently</option>
    </select>
    <button class="btn">Apply</button>
  </div>
  <div class="tbl-wrap">
  <table class="tbl products">
    <thead><tr><th></th><th></th><th>Product</th><th>Category</th><th class="r">Price</th><th class="r">Stock</th><th>Status</th></tr></thead>
    <tbody>
    <?php foreach ($rows as $p): ?>
      <tr class="<?= $p['active'] ? '' : 'dim' ?>">
        <td><input type="checkbox" name="ids[]" value="<?= (int)$p['id'] ?>"></td>
        <td><img class="thumb" src="<?= e(img($p['image'])) ?>" alt="" loading="lazy"></td>
        <td><a href="<?= e(url('admin/products/' . $p['id'])) ?>"><b><?= e($p['name']) ?></b></a><?php if ($p['sku']): ?><br><small class="muted"><?= e($p['sku']) ?></small><?php endif; ?><?php if ($p['featured']): ?> <span class="tag">★ Featured</span><?php endif; ?></td>
        <td><?= e($catNames[$p['category_id']] ?? '—') ?></td>
        <td class="r"><?= e(money($p['price'])) ?><?php if ($p['mrp']): ?><br><s class="muted small"><?= e(money($p['mrp'])) ?></s><?php endif; ?></td>
        <td class="r"><?= $p['stock'] === null ? '<span class="muted">∞</span>' : '<b class="' . ((int)$p['stock'] <= 0 ? 'danger' : ((int)$p['stock'] <= 5 ? 'warn' : '')) . '">' . (int)$p['stock'] . '</b>' ?></td>
        <td><?= $p['active'] ? '<span class="status status-paid">Visible</span>' : '<span class="status status-cancelled">Hidden</span>' ?></td>
      </tr>
    <?php endforeach; ?>
    </tbody>
  </table>
  </div>
</form>
<?php if ($pages > 1): ?>
  <nav class="pager">
    <?php if ($page > 1): ?><a class="btn" href="<?= e($pageUrl($page - 1)) ?>">← Prev</a><?php endif; ?>
    <span>Page <?= $page ?> / <?= $pages ?></span>
    <?php if ($page < $pages): ?><a class="btn" href="<?= e($pageUrl($page + 1)) ?>">Next →</a><?php endif; ?>
  </nav>
<?php endif; ?>
<?php else: ?>
  <div class="card empty"><p>No products found.</p><a class="btn btn-primary" href="<?= e(url('admin/products/new')) ?>">+ Add your first product</a></div>
<?php endif; ?>
