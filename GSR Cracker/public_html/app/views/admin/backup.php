<div class="grid-2">
  <section class="panel">
    <h2>Download a backup</h2>
    <p>Keep a copy of your website data on your computer or Google Drive. Do this before big changes and at least once a month.</p>
    <form method="post" class="btn-row">
      <?= csrf_field() ?>
      <button class="btn btn-primary" type="submit" name="what" value="database">Download database (.sql.gz)</button>
      <?php if ($zip): ?><button class="btn" type="submit" name="what" value="uploads">Download photos (.zip)</button><?php endif; ?>
    </form>
    <p class="muted small">The database file contains products, categories, website text, enquiries and admin accounts (passwords are stored only as secure hashes). Keep it private.</p>
  </section>
  <section class="panel">
    <h2>Automatic backups</h2>
    <ul>
      <li>Hostinger keeps automatic backups of your files and database. Restore them from hPanel → Files → Backups.</li>
      <li>Over SSH you can run <code>php app/cli.php backup</code>; it keeps the 10 newest backups in the <code>gsr-backups</code> folder outside the website.</li>
      <li>To restore a database file: hPanel → Databases → phpMyAdmin → Import.</li>
    </ul>
  </section>
</div>
