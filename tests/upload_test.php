<?php
// Unit tests for save_image(): run with SOVAMART_DATA_DIR set to a scratch folder.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; } // command line only
require dirname(__DIR__) . '/lib.php';
$tmp = sys_get_temp_dir(); $pass = 0; $n = 0;
function t($name, $ok) { global $pass, $n; $n++; if ($ok) $pass++; echo ($ok ? 'PASS ' : 'FAIL ') . "$name\n"; }

// 1. normal JPEG is stored, resized to 400/1000
$im = imagecreatetruecolor(1600, 1200); $f = "$tmp/ok.jpg"; imagejpeg($im, $f);
$id = save_image($f);
t('Valid 1600x1200 JPEG accepted', $id && preg_match('/^[0-9a-f]{16}\.(webp|jpg)$/', $id));
[$w] = getimagesize(data_path('img/' . str_replace('.', '_1000.', $id)));
t('Large copy resized to 1000 px wide', $w === 1000);

// 2. PHP code disguised as a GIF: re-encoded, so no PHP survives in the stored file
$f = "$tmp/evil.gif"; $g = imagecreatetruecolor(10, 10); imagegif($g, $f);
file_put_contents($f, '<?php system($_GET["c"]); ?>', FILE_APPEND);
$id = save_image($f);
$stored = $id ? file_get_contents(data_path('img/' . str_replace('.', '_400.', $id))) : '';
t('GIF with appended PHP is re-encoded (no PHP code kept)', $id && !str_contains($stored, '<?php'));

// 3. not an image
$f = "$tmp/x.php"; file_put_contents($f, '<?php phpinfo();');
t('PHP file rejected', save_image($f) === null);

// 4. decompression bomb: PNG header claiming 20000x20000 pixels
$f = "$tmp/bomb.png"; $s = imagecreatetruecolor(1, 1); imagepng($s, $f);
$png = file_get_contents($f);
$ihdr = substr($png, 12, 4) . pack('NN', 20000, 20000) . substr($png, 24, 5);
$png = substr($png, 0, 12) . $ihdr . pack('N', crc32($ihdr)) . substr($png, 33);
file_put_contents($f, $png);
t('20000x20000 PNG (400 MP) rejected before decoding', save_image($f) === null);

// 5. over 10 MB
$f = "$tmp/big.jpg"; copy("$tmp/ok.jpg", $f); file_put_contents($f, str_repeat("\0", 11 * 1024 * 1024), FILE_APPEND);
t('File over 10 MB rejected', save_image($f) === null);

// 6. delete_image ignores path tricks
touch(data_path('keep.txt')); delete_image('../keep.txt'); delete_image('../../lib.php');
t('delete_image ignores path traversal', is_file(data_path('keep.txt')));
echo "\n$pass/$n passed\n"; exit($pass === $n ? 0 : 1);
