<p><a href="/admin/<?= e($key) ?>">← <?= e($r['title']) ?></a></p>
<?php if ($errors): ?><div class="flash flash-error" role="alert">Please fix the highlighted fields.</div><?php endif; ?>
<form method="post" enctype="multipart/form-data" class="panel narrow-panel" action="/admin/<?= e($key) ?>/<?= $id ? $id : 'new' ?>">
  <?= csrf_field() ?>
  <?php foreach ($r['fields'] as $f => [$label, $type, $required]):
      $val = (string) ($row[$f] ?? '');
      $err = $errors[$f] ?? null; ?>
    <div class="field<?= $err ? ' has-err' : '' ?>">
      <?php if ($type === 'bool'): ?>
        <label class="inline"><input type="checkbox" name="<?= e($f) ?>" value="1"<?= $val === '1' ? ' checked' : '' ?>> <?= e($label) ?></label>
      <?php elseif ($type === 'image'): ?>
        <label><?= e($label) ?><?= $required ? ' <span class="req">*</span>' : '' ?></label>
        <?php if ($val): ?>
          <img class="preview" src="<?= e(upload_url_sm($val)) ?>" alt="">
          <?php if (!$required): ?><label class="inline"><input type="checkbox" name="remove_<?= e($f) ?>" value="1"> Remove photo</label><?php endif; ?>
        <?php endif; ?>
        <input type="file" name="<?= e($f) ?>" accept="image/jpeg,image/png,image/webp,image/gif" aria-label="<?= e($label) ?>" data-preview<?= $required && !$val ? ' required' : '' ?>>
      <?php elseif ($type === 'textarea'): ?>
        <label><?= e($label) ?><?= $required ? ' <span class="req">*</span>' : '' ?>
          <textarea name="<?= e($f) ?>" rows="6"<?= $required ? ' required' : '' ?>><?= e($val) ?></textarea></label>
      <?php elseif ($type === 'number'): ?>
        <label><?= e($label) ?> <input type="number" name="<?= e($f) ?>" value="<?= e($val) ?>"></label>
      <?php else: ?>
        <label><?= e($label) ?><?= $required ? ' <span class="req">*</span>' : '' ?>
          <input name="<?= e($f) ?>" value="<?= e($val) ?>"<?= $required ? ' required' : '' ?>></label>
      <?php endif; ?>
      <?php if ($err): ?><p class="err"><?= e($err) ?></p><?php endif; ?>
    </div>
  <?php endforeach; ?>
  <div class="btn-row">
    <button class="btn btn-primary" type="submit">Save</button>
    <a class="btn" href="/admin/<?= e($key) ?>">Cancel</a>
  </div>
</form>
