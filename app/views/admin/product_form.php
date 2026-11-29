<?php
$v = fn(string $k, $d = '') => $p[$k] ?? $d;
$stockVal = array_key_exists('stock_raw', $p ?? []) ? $p['stock_raw'] : ($p['stock'] ?? '');
$curCat = (int)($p['category_id'] ?? $defaultCat);
?>
<div class="head">
  <h1><?= e($title) ?></h1>
  <div class="actions">
    <?php if ($id && !empty($p['active'])): ?><a class="btn" target="_blank" href="<?= e(url('p/' . $id . '-' . $p['slug'])) ?>">View in shop ↗</a><?php endif; ?>
    <a class="btn" href="<?= e(url('admin/products')) ?>">← All products</a>
  </div>
</div>

<?php foreach ($errors as $err): ?><div class="alert alert-error"><?= e($err) ?></div><?php endforeach; ?>

<form method="post" enctype="multipart/form-data" class="form-grid">
  <?= csrf_field() ?>
  <div class="card">
    <label>Product name *<input name="name" required maxlength="255" value="<?= e($v('name')) ?>" autofocus></label>
    <div class="row3">
      <label>Selling price (₹) *<input name="price" required inputmode="decimal" value="<?= e($p ? (string)(float)$v('price') : '') ?>"></label>
      <label>MRP (₹) <small class="muted">shows a discount</small><input name="mrp" inputmode="decimal" value="<?= e($v('mrp') !== '' && $v('mrp') !== null ? (string)(float)$v('mrp') : '') ?>"></label>
      <label>Stock <small class="muted">empty = unlimited</small><input name="stock" inputmode="numeric" value="<?= e((string)$stockVal) ?>"></label>
    </div>
    <div class="row3">
      <label>Category
        <select name="category_id">
          <option value="0">(No category)</option>
          <?php foreach ($cats as $c): ?><option value="<?= (int)$c['id'] ?>"<?= $curCat === (int)$c['id'] ? ' selected' : '' ?>><?= e($c['name']) ?></option><?php endforeach; ?>
        </select>
      </label>
      <label>Product code / SKU<input name="sku" maxlength="100" value="<?= e($v('sku')) ?>"></label>
      <label>Sort order <small class="muted">lower shows first</small><input name="sort_order" type="number" value="<?= e((string)$v('sort_order', 0)) ?>"></label>
    </div>
    <label>Description<textarea name="description" rows="6"><?= e($v('description')) ?></textarea></label>
    <div class="checks">
      <label class="check"><input type="checkbox" name="active" <?= ($p === null || !empty($p['active'])) ? 'checked' : '' ?>> Show in shop</label>
      <label class="check"><input type="checkbox" name="featured" <?= !empty($p['featured']) ? 'checked' : '' ?>> Featured on home page</label>
    </div>
  </div>

  <div class="card">
    <h2>Photos</h2>
    <?php if ($images): ?>
      <div class="photos">
        <?php foreach ($images as $i => $im): ?>
          <div class="photo">
            <img src="<?= e(img($im['path'])) ?>" alt="">
            <?php if ($i === 0): ?><span class="tag">Main</span><?php else: ?>
              <button class="linkbtn" formaction="<?= e(url('admin/images/' . $im['id'] . '/main')) ?>" formnovalidate>Make main</button>
            <?php endif; ?>
            <button class="linkbtn danger" formaction="<?= e(url('admin/images/' . $im['id'] . '/delete')) ?>" formnovalidate data-confirm="Remove this photo?">Remove</button>
          </div>
        <?php endforeach; ?>
      </div>
    <?php endif; ?>
    <label class="drop">
      <input type="file" name="images[]" accept="image/*" multiple data-preview>
      <span>Tap to add photos (you can pick several). They are resized automatically.</span>
    </label>
    <div class="photos" data-preview-box></div>
  </div>

  <div class="formbar">
    <button class="btn btn-primary" name="save">Save product</button>
    <button class="btn" name="save_new" value="1">Save &amp; add another</button>
    <?php if ($id): ?>
      <button class="btn btn-danger" formaction="<?= e(url('admin/products/' . $id . '/delete')) ?>" formnovalidate data-confirm="Delete this product permanently?">Delete</button>
    <?php endif; ?>
  </div>
</form>
