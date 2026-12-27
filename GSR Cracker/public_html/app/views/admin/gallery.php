<section class="panel">
  <h2>Upload photos</h2>
  <form method="post" enctype="multipart/form-data" class="row-upload">
    <?= csrf_field() ?>
    <input type="hidden" name="action" value="upload">
    <label>Photos <small class="muted">(select up to 30 at once)</small>
      <input type="file" name="images[]" accept="image/jpeg,image/png,image/webp,image/gif" multiple required></label>
    <label>Album <small class="muted">(optional, e.g. Diwali 2026, Shop, Products)</small>
      <input name="album" maxlength="80" list="albums"></label>
    <datalist id="albums"><?php foreach ($albums as $a): ?><option value="<?= e($a) ?>"><?php endforeach; ?></datalist>
    <label class="inline"><input type="checkbox" name="use_filenames" value="1" checked> Use file names as captions</label>
    <button class="btn btn-primary" type="submit">Upload</button>
  </form>
</section>

<?php if ($items): ?>
<form method="post" id="gallery-save">
  <?= csrf_field() ?>
  <input type="hidden" name="action" value="save">
  <div class="gallery-admin">
    <?php foreach ($items as $g): ?>
      <div class="g-card">
        <img src="<?= e(upload_url_sm($g['image'])) ?>" alt="" loading="lazy">
        <label>Caption <input name="items[<?= (int) $g['id'] ?>][title]" maxlength="160" value="<?= e($g['title']) ?>"></label>
        <div class="row-2">
          <label>Album <input name="items[<?= (int) $g['id'] ?>][album]" maxlength="80" value="<?= e($g['album']) ?>" list="albums"></label>
          <label>Order <input type="number" name="items[<?= (int) $g['id'] ?>][sort_order]" value="<?= (int) $g['sort_order'] ?>"></label>
        </div>
        <div class="g-foot">
          <label class="inline"><input type="checkbox" name="items[<?= (int) $g['id'] ?>][is_published]" value="1"<?= (int) $g['is_published'] ? ' checked' : '' ?>> Published</label>
          <button class="btn btn-sm btn-danger" type="submit" form="del-<?= (int) $g['id'] ?>">Delete</button>
        </div>
      </div>
    <?php endforeach; ?>
  </div>
  <div class="sticky-actions"><button class="btn btn-primary" type="submit">Save changes</button></div>
</form>
<?php foreach ($items as $g): ?>
  <form id="del-<?= (int) $g['id'] ?>" method="post" hidden data-confirm="Delete this photo permanently?"><?= csrf_field() ?><input type="hidden" name="action" value="delete"><input type="hidden" name="id" value="<?= (int) $g['id'] ?>"></form>
<?php endforeach; ?>
<?php else: ?>
  <div class="panel empty"><p>No gallery photos yet. Upload photos of your shop, products and celebrations.</p></div>
<?php endif; ?>
