<?php
// Shared helpers. Admin-edited data is kept OUTSIDE the web root (and outside Git),
// so Git auto-deploys never overwrite it and visitors can't download it.
if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === 'lib.php') { http_response_code(404); exit; }

date_default_timezone_set('Asia/Kolkata');
define('DATA_DIR', getenv('SOVAMART_DATA_DIR') ?: dirname(__DIR__) . '/sovamart-data');

function data_path(string $name): string {
    if (!is_dir(DATA_DIR)) mkdir(DATA_DIR, 0750, true);
    return DATA_DIR . '/' . $name;
}
function read_json(string $name, $default) {
    $f = data_path($name);
    if (!is_file($f)) return $default;
    $d = json_decode(file_get_contents($f), true);
    return is_array($d) ? $d : $default;
}
function write_json(string $name, $data): void {
    $f = data_path($name);
    file_put_contents($f . '.tmp', json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), LOCK_EX);
    rename($f . '.tmp', $f);
}
function content(): array {
    $defaults = json_decode(file_get_contents(__DIR__ . '/data/defaults.json'), true);
    return read_json('content.json', $defaults);
}
function h($s): string { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }
