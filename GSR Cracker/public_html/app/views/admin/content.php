<div class="tabs tabs-wrap">
  <?php foreach ($groups as $k => $g): ?><a href="/admin/content/<?= e($k) ?>"<?= $k === $groupKey ? ' aria-current="page"' : '' ?>><?= e($g['label']) ?></a><?php endforeach; ?>
</div>
<?php if ($groupKey === 'legal'): ?>
  <div class="flash flash-info">Only enter licence details that you have checked against your actual licence document. Fields left blank are not shown on the website.</div>
<?php endif; ?>
<?php if ($groupKey === 'catalogue'): ?>
  <div class="flash flash-info">Switch on display prices only where it is legally permitted. The website never takes orders or payments.</div>
<?php endif; ?>
<form method="post" enctype="multipart/form-data" class="panel">
  <?= csrf_field() ?>
  <?php foreach ($group['fields'] as $key => $field):
      [$label, $type, $default] = $field;
      $val = setting($key);
      $err = $errors[$key] ?? null; ?>
    <div class="field<?= $err ? ' has-err' : '' ?>">
      <?php if ($type === 'bool'): ?>
        <label class="inline"><input type="checkbox" name="<?= e($key) ?>" value="1"<?= $val === '1' ? ' checked' : '' ?>> <?= e($label) ?></label>
      <?php elseif ($type === 'select'): ?>
        <label><?= e($label) ?>
          <select name="<?= e($key) ?>">
            <?php foreach ($field[3] ?? [] as $optValue => $optLabel): ?><option value="<?= e($optValue) ?>"<?= (string) $optValue === $val ? ' selected' : '' ?>><?= e($optLabel) ?></option><?php endforeach; ?>
          </select></label>
        <?php if ($key === 'hero_video'): ?><p class="muted small">Four 10-second fireworks loops made with HyperFrames. When a video is on, it replaces the banner photos behind the headline. Visitors who prefer reduced motion, or whose phone is in data-saver mode, see a still image instead.</p><?php endif; ?>
      <?php elseif ($type === 'image'): ?>
        <label><?= e($label) ?></label>
        <?php if ($val): ?>
          <img class="preview" src="<?= e(upload_url_sm($val)) ?>" alt="">
          <label class="inline"><input type="checkbox" name="remove_<?= e($key) ?>" value="1"> Remove</label>
        <?php endif; ?>
        <input type="file" name="<?= e($key) ?>" accept="image/jpeg,image/png,image/webp,image/gif" aria-label="<?= e($label) ?>" data-preview>
      <?php elseif ($type === 'textarea'): ?>
        <label><?= e($label) ?>
          <textarea name="<?= e($key) ?>" rows="<?= max(3, min(18, substr_count($val, "\n") + 3)) ?>"><?= e($val) ?></textarea></label>
      <?php else: ?>
        <label><?= e($label) ?> <input name="<?= e($key) ?>" value="<?= e($val) ?>" maxlength="500"></label>
      <?php endif; ?>
      <?php if ($err): ?><p class="err"><?= e($err) ?></p><?php endif; ?>
    </div>
  <?php endforeach; ?>
  <div class="sticky-actions"><button class="btn btn-primary" type="submit">Save <?= e(strtolower($group['label'])) ?></button></div>
</form>
