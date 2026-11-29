<div class="head">
  <h1>Import / export products</h1>
  <div class="actions"><a class="btn" href="<?= e(url('admin/products')) ?>">← All products</a></div>
</div>

<?php if ($report): ?>
  <div class="alert alert-success">
    Import finished: <?= $report['created'] ?> added, <?= $report['updated'] ?> updated<?= $report['cats'] ? ', ' . $report['cats'] . ' new categories created' : '' ?>.
  </div>
  <?php if ($report['skipped']): ?>
    <div class="alert alert-error"><b><?= count($report['skipped']) ?> rows skipped:</b><br><?= implode('<br>', array_map('e', array_slice($report['skipped'], 0, 50))) ?></div>
  <?php endif; ?>
<?php endif; ?>

<div class="cols">
  <div class="card">
    <h2>1. Export</h2>
    <p>Download all your products as a spreadsheet (CSV). Open it in Excel or Google Sheets to change prices or stock in bulk, then import it back.</p>
    <p><a class="btn" href="<?= e(url('admin/products/export')) ?>">Download all products</a>
       <a class="btn" href="<?= e(url('admin/products/export?template=1')) ?>">Download blank template</a></p>
  </div>
  <div class="card">
    <h2>2. Import</h2>
    <form method="post" enctype="multipart/form-data">
      <?= csrf_field() ?>
      <label>CSV file<input type="file" name="csv" accept=".csv,text/csv" required></label>
      <button class="btn btn-primary">Import</button>
    </form>
  </div>
</div>

<div class="card">
  <h2>How the import works</h2>
  <ul>
    <li>Columns: <code><?= e(implode(', ', CSV_COLUMNS)) ?></code>. Only <code>name</code> and <code>price</code> are required; leave out columns you don't want to change.</li>
    <li>A row with an existing <code>id</code> (or an existing <code>sku</code>) <b>updates</b> that product. Otherwise a new product is added.</li>
    <li><code>category</code> is the category name. A category that doesn't exist yet is created.</li>
    <li><code>stock</code> empty means unlimited. <code>active</code> and <code>featured</code> are 1 (yes) or 0 (no).</li>
    <li>Photos are not part of the CSV. Add them on each product's page afterwards.</li>
    <li>In Excel, save as <b>CSV UTF-8</b> so ₹ and Bengali text stay correct.</li>
  </ul>
</div>
