<?php
$qs = function (array $change) {
    $params = array_filter(array_merge($_GET, $change), fn($v) => $v !== '' && $v !== null && $v !== 1);
    return $params ? '?' . http_build_query($params) : '?';
};
?>
<div class="list-head">
  <div>
    <h1><?= e($heading) ?></h1>
    <?php if (!empty($intro)): ?><p class="muted"><?= e($intro) ?></p><?php endif; ?>
    <?php if ($total || !empty($q)): ?><p class="muted"><?= (int)$total ?> product<?= $total == 1 ? '' : 's' ?></p><?php endif; ?>
  </div>
  <?php if ($total > 1): ?>
  <form method="get" class="sort">
    <?php if (!empty($q)): ?><input type="hidden" name="q" value="<?= e($q) ?>"><?php endif; ?>
    <label>Sort
      <select name="sort" onchange="this.form.submit()">
        <option value="">Recommended</option>
        <option value="new"<?= $sort === 'new' ? ' selected' : '' ?>>Newest</option>
        <option value="price_asc"<?= $sort === 'price_asc' ? ' selected' : '' ?>>Price: low to high</option>
        <option value="price_desc"<?= $sort === 'price_desc' ? ' selected' : '' ?>>Price: high to low</option>
      </select>
    </label>
  </form>
  <?php endif; ?>
</div>

<?php if ($products): ?>
  <div class="grid"><?php foreach ($products as $p) { echo view('store/_card', ['p' => $p]); } ?></div>
  <?php if ($pages > 1): ?>
    <nav class="pager">
      <?php if ($page > 1): ?><a href="<?= e($qs(['page' => $page - 1])) ?>">← Previous</a><?php endif; ?>
      <span>Page <?= (int)$page ?> of <?= (int)$pages ?></span>
      <?php if ($page < $pages): ?><a href="<?= e($qs(['page' => $page + 1])) ?>">Next →</a><?php endif; ?>
    </nav>
  <?php endif; ?>
<?php else: ?>
  <div class="empty">
    <p><?= empty($q) && ($heading ?? '') === 'Search' ? 'Type something to search.' : 'No products found.' ?></p>
    <a class="btn" href="<?= e(url('/')) ?>">Continue shopping</a>
  </div>
<?php endif; ?>
