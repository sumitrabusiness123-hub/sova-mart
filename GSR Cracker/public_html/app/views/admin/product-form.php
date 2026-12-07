<?php
$p = $product ?? ['availability' => 'available', 'is_published' => 1, 'sort_order' => 0, 'show_price' => 0];
$v = fn(string $k) => (string) ($p[$k] ?? '');
$err = fn(string $k) => isset($errors[$k]) ? '<p class="err">' . e($errors[$k]) . '</p>' : '';
$checked = fn(string $k) => !empty($p[$k]) ? ' checked' : '';
?>
<?php if ($errors): ?><div class="flash flash-error" role="alert">Please fix the highlighted fields.</div><?php endif; ?>
<form method="post" enctype="multipart/form-data" class="form-cols" action="<?= $id ? '/admin/products/' . $id : '/admin/products/new' ?>">
  <?= csrf_field() ?>
  <div class="col-main">
    <section class="panel">
      <label>Product name <span class="req">*</span>
        <input name="name" required maxlength="160" value="<?= e($v('name')) ?>"><?= $err('name') ?></label>
      <label>Short description <small class="muted">(shown under the name, max 300 characters)</small>
        <input name="short_description" maxlength="300" value="<?= e($v('short_description')) ?>"></label>
      <label>Full description
        <textarea name="description" rows="8" maxlength="20000"><?= e($v('description')) ?></textarea>
        <small class="muted">Blank line = new paragraph. Start a line with "- " for a bullet list, "## " for a heading.</small></label>
      <div class="row-2">
        <label>Pack size / quantity <input name="pack_size" maxlength="80" placeholder="e.g. 10 pieces, 1 box" value="<?= e($v('pack_size')) ?>"></label>
        <label>Category
          <select name="category_id">
            <option value="">No category</option>
            <?php foreach ($categories as $c): ?><option value="<?= (int) $c['id'] ?>"<?= (int) ($p['category_id'] ?? 0) === (int) $c['id'] ? ' selected' : '' ?>><?= e($c['name']) ?></option><?php endforeach; ?>
          </select><?= $err('category_id') ?></label>
      </div>
    </section>

    <section class="panel">
      <h2>Photos</h2>
      <div class="img-field">
        <?php if (!empty($p['image'])): ?>
          <img class="preview" src="<?= e(upload_url_sm($p['image'])) ?>" alt="Current main photo">
          <label class="inline"><input type="checkbox" name="remove_image" value="1"> Remove main photo</label>
        <?php endif; ?>
        <label>Main photo <small class="muted">(JPG, PNG or WebP, up to 10 MB. It is resized and optimised automatically.)</small>
          <input type="file" name="image" accept="image/jpeg,image/png,image/webp,image/gif" data-preview><?= $err('image') ?></label>
      </div>
      <?php if ($images): ?>
        <p><strong>More photos</strong> <small class="muted">tick to delete</small></p>
        <div class="img-grid">
          <?php foreach ($images as $img): ?>
            <label class="img-tile"><img src="<?= e(upload_url_sm($img['image'])) ?>" alt=""><span><input type="checkbox" name="delete_images[]" value="<?= (int) $img['id'] ?>"> Delete</span></label>
          <?php endforeach; ?>
        </div>
      <?php endif; ?>
      <label>Add more photos <small class="muted">(select several at once, up to 12)</small>
        <input type="file" name="gallery_images[]" accept="image/jpeg,image/png,image/webp,image/gif" multiple></label>
    </section>

    <section class="panel">
      <h2>Search engine (optional)</h2>
      <label>Web address (slug) <input name="slug" maxlength="180" value="<?= e($v('slug')) ?>" placeholder="created from the name"></label>
      <label>SEO title <input name="seo_title" maxlength="160" value="<?= e($v('seo_title')) ?>"></label>
      <label>SEO description <textarea name="seo_description" rows="2" maxlength="300"><?= e($v('seo_description')) ?></textarea></label>
    </section>
  </div>

  <aside class="col-side">
    <section class="panel">
      <h2>Visibility</h2>
      <label class="inline"><input type="checkbox" name="is_published" value="1"<?= $checked('is_published') ?>> Published (visible on website)</label>
      <label class="inline"><input type="checkbox" name="is_featured" value="1"<?= $checked('is_featured') ?>> Featured on homepage</label>
      <label class="inline"><input type="checkbox" name="is_green" value="1"<?= $checked('is_green') ?>> Green / eco-friendly product</label>
      <label>Availability
        <select name="availability">
          <?php foreach (availability_labels() as $k => $label): ?><option value="<?= e($k) ?>"<?= $v('availability') === $k ? ' selected' : '' ?>><?= e($label) ?></option><?php endforeach; ?>
        </select></label>
      <label>Display order <input type="number" name="sort_order" value="<?= e($v('sort_order') ?: '0') ?>"> <small class="muted">Smaller numbers show first.</small></label>
    </section>
    <section class="panel">
      <h2>Display price</h2>
      <p class="muted small">Only show prices where legally permitted. Prices also need "Show display prices" switched on under Website content → Catalogue &amp; prices<?= setting_bool('show_prices') ? ' (currently ON)' : ' (currently OFF)' ?>.</p>
      <div class="row-2">
        <label>Price (₹) <input name="price" inputmode="decimal" maxlength="11" value="<?= e($v('price')) ?>" placeholder="e.g. 250"><?= $err('price') ?></label>
        <label>Per <input name="price_unit" maxlength="40" value="<?= e($v('price_unit')) ?>" placeholder="box / packet"></label>
      </div>
      <label class="inline"><input type="checkbox" name="show_price" value="1"<?= $checked('show_price') ?>> Show this price on the website</label>
    </section>
    <div class="sticky-actions">
      <button class="btn btn-primary" type="submit">Save product</button>
      <button class="btn" type="submit" name="after" value="new">Save &amp; add another</button>
      <?php if ($id && !empty($p['is_published'])): ?><a class="btn" href="/product/<?= e($v('slug')) ?>" target="_blank" rel="noopener">View ↗</a><?php endif; ?>
    </div>
  </aside>
</form>
<?php if ($id): ?>
<form method="post" action="/admin/products/<?= $id ?>/delete" class="danger-zone" data-confirm="Delete this product and its photos permanently?">
  <?= csrf_field() ?>
  <button class="btn btn-danger" type="submit">Delete product</button>
</form>
<?php endif; ?>
