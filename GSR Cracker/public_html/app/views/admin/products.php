<?php
$labels = availability_labels();
$back = '/admin/products' . ($_SERVER['QUERY_STRING'] ?? '' ? '?' . $_SERVER['QUERY_STRING'] : '');
?>
<div class="toolbar">
  <form class="filters" method="get" action="/admin/products">
    <input type="search" name="q" value="<?= e($q) ?>" placeholder="Search by name" aria-label="Search products">
    <select name="category" aria-label="Category">
      <option value="">All categories</option>
      <?php foreach ($categories as $c): ?><option value="<?= (int) $c['id'] ?>"<?= $cat === (int) $c['id'] ? ' selected' : '' ?>><?= e($c['name']) ?></option><?php endforeach; ?>
    </select>
    <select name="status" aria-label="Status">
      <option value="">Any status</option>
      <?php foreach (['published' => 'Published', 'unpublished' => 'Unpublished', 'featured' => 'Featured', 'unavailable' => 'Unavailable'] as $k => $v): ?><option value="<?= $k ?>"<?= $status === $k ? ' selected' : '' ?>><?= $v ?></option><?php endforeach; ?>
    </select>
    <button class="btn" type="submit">Filter</button>
  </form>
  <a class="btn btn-primary" href="/admin/products/new">+ Add product</a>
</div>

<?php if ($products): ?>
<form method="post" action="/admin/products/bulk" data-bulk>
  <?= csrf_field() ?>
  <input type="hidden" name="back" value="<?= e($back) ?>">
  <div class="bulk-bar">
    <label class="inline"><input type="checkbox" data-check-all> Select all</label>
    <select name="action" aria-label="Bulk action">
      <option value="">With selected…</option>
      <option value="publish">Publish</option>
      <option value="unpublish">Unpublish</option>
      <option value="feature">Feature on homepage</option>
      <option value="unfeature">Remove from featured</option>
      <option value="available">Mark available</option>
      <option value="unavailable">Mark unavailable</option>
      <option value="delete">Delete</option>
    </select>
    <button class="btn" type="submit">Apply</button>
  </div>
  <div class="table-wrap"><table class="table">
    <thead><tr><th class="w-check"><span class="sr-only">Select</span></th><th>Photo</th><th>Name</th><th>Category</th><th>Price</th><th>Availability</th><th>Published</th><th>Featured</th><th></th></tr></thead>
    <tbody>
    <?php foreach ($products as $p): ?>
      <tr>
        <td><input type="checkbox" name="ids[]" value="<?= (int) $p['id'] ?>" aria-label="Select <?= e($p['name']) ?>"></td>
        <td><img class="thumb" src="<?= e($p['image'] ? upload_url_sm($p['image']) : '/assets/img/product-placeholder.svg') ?>" alt="" loading="lazy" width="56" height="56"></td>
        <td><a href="/admin/products/<?= (int) $p['id'] ?>"><strong><?= e($p['name']) ?></strong></a><?php if ($p['pack_size']): ?><br><small class="muted"><?= e($p['pack_size']) ?></small><?php endif; ?></td>
        <td><?= e($p['category_name'] ?? '-') ?></td>
        <td class="nowrap"><?= $p['price'] !== null ? e(format_price($p['price'])) . ((int) $p['show_price'] ? '' : ' <small class="muted">(hidden)</small>') : '<span class="muted">-</span>' ?></td>
        <td><?= e($labels[$p['availability']] ?? '') ?></td>
        <td><button class="toggle <?= (int) $p['is_published'] ? 'on' : '' ?>" form="t-pub-<?= (int) $p['id'] ?>" type="submit" aria-label="<?= (int) $p['is_published'] ? 'Unpublish' : 'Publish' ?> <?= e($p['name']) ?>"><?= (int) $p['is_published'] ? 'Yes' : 'No' ?></button></td>
        <td><button class="toggle <?= (int) $p['is_featured'] ? 'on' : '' ?>" form="t-feat-<?= (int) $p['id'] ?>" type="submit" aria-label="Toggle featured for <?= e($p['name']) ?>"><?= (int) $p['is_featured'] ? '★' : '☆' ?></button></td>
        <td class="nowrap"><a class="btn btn-sm" href="/admin/products/<?= (int) $p['id'] ?>">Edit</a><?php if ((int) $p['is_published']): ?> <a class="btn btn-sm" href="/product/<?= e($p['slug']) ?>" target="_blank" rel="noopener">View ↗</a><?php endif; ?></td>
      </tr>
    <?php endforeach; ?>
    </tbody>
  </table></div>
</form>
<?php foreach ($products as $p): ?>
  <form id="t-pub-<?= (int) $p['id'] ?>" method="post" action="/admin/products/<?= (int) $p['id'] ?>/toggle" hidden><?= csrf_field() ?><input type="hidden" name="field" value="is_published"><input type="hidden" name="back" value="<?= e($back) ?>"></form>
  <form id="t-feat-<?= (int) $p['id'] ?>" method="post" action="/admin/products/<?= (int) $p['id'] ?>/toggle" hidden><?= csrf_field() ?><input type="hidden" name="field" value="is_featured"><input type="hidden" name="back" value="<?= e($back) ?>"></form>
<?php endforeach; ?>
<?php else: ?>
  <div class="panel empty">
    <p><?= $q || $cat || $status ? 'No products match these filters.' : 'No products yet. Add your first product with its photo, name and description.' ?></p>
    <a class="btn btn-primary" href="/admin/products/new">+ Add product</a>
  </div>
<?php endif; ?>
