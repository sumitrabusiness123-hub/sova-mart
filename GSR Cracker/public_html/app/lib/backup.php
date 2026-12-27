<?php
declare(strict_types=1);

const BACKUP_TABLES = ['admins', 'settings', 'categories', 'products', 'product_images', 'gallery', 'banners', 'faqs', 'festivals', 'enquiries'];

/** Plain SQL dump of all site tables (data only, plus the schema so it restores into an empty database). */
function database_dump(): string
{
    $out = "-- GSR Fireworks backup " . date('Y-m-d H:i:s') . "\n";
    $out .= "SET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\n\n";
    $out .= (string) file_get_contents(APP_ROOT . '/schema.sql') . "\n\n";
    $pdo = db();
    foreach (BACKUP_TABLES as $table) {
        $out .= "DELETE FROM `{$table}`;\n";
        $st = $pdo->query("SELECT * FROM `{$table}`");
        while ($row = $st->fetch(PDO::FETCH_ASSOC)) {
            $vals = array_map(fn($v) => $v === null ? 'NULL' : $pdo->quote((string) $v), array_values($row));
            $out .= "INSERT INTO `{$table}` (`" . implode('`,`', array_keys($row)) . '`) VALUES (' . implode(',', $vals) . ");\n";
        }
        $out .= "\n";
    }
    return $out . "SET FOREIGN_KEY_CHECKS=1;\n";
}

function zip_uploads(string $zipFile): int
{
    $zip = new ZipArchive();
    if ($zip->open($zipFile, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
        throw new RuntimeException('Cannot create zip');
    }
    $n = 0;
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator(UPLOAD_DIR, FilesystemIterator::SKIP_DOTS));
    foreach ($it as $file) {
        if ($file->isFile() && str_ends_with($file->getFilename(), '.webp')) {
            $zip->addFile($file->getPathname(), 'uploads/' . substr($file->getPathname(), strlen(UPLOAD_DIR) + 1));
            $n++;
        }
    }
    $zip->close();
    return $n;
}
