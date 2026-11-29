<div class="head">
  <h1><?= e($title) ?></h1>
  <div class="actions"><a class="btn" href="<?= e(url('admin/categories')) ?>">← All categories</a></div>
</div>
<?php foreach ($errors as $err): ?><div class="alert alert-error"><?= e($err) ?></div><?php endforeach; ?>

<form method="post" enctype="multipart/form-data" class="card narrow-card">
  <?= csrf_field() ?>
  <label>Name *<input name="name" required maxlength="200" value="<?= e($c['name'] ?? '') ?>" autofocus></label>
  <label>Web address <small class="muted">optional, made from the name if empty</small><input name="slug" maxlength="80" value="<?= e($c['slug'] ?? '') ?>" placeholder="e.g. remote-toys"></label>
  <label>Short description <small class="muted">optional</small><textarea name="description" rows="2"><?= e($c['description'] ?? '') ?></textarea></label>
  <label>Position <small class="muted">lower shows first</small><input name="sort_order" type="number" value="<?= (int)($c['sort_order'] ?? 0) ?>"></label>
  <label class="check"><input type="checkbox" name="active" <?= ($c === null || !empty($c['active'])) ? 'checked' : '' ?>> Show in shop</label>
  <h2>Tile picture</h2>
  <?php if (!empty($c['image'])): ?>
    <div class="photos"><div class="photo"><img src="<?= e(img($c['image'])) ?>" alt=""><label class="check small"><input type="checkbox" name="remove_image"> Remove</label></div></div>
  <?php endif; ?>
  <label class="drop"><input type="file" name="image" accept="image/*" data-preview><span>Choose a square picture</span></label>
  <div class="photos" data-preview-box></div>
  <div class="formbar">
    <button class="btn btn-primary">Save category</button>
    <?php if ($id): ?>
      <button class="btn btn-danger" formaction="<?= e(url('admin/categories/' . $id . '/delete')) ?>" formnovalidate data-confirm="Delete this category? Its products will be kept but become uncategorised.">Delete</button>
    <?php endif; ?>
  </div>
</form>
