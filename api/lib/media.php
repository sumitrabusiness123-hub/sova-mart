<?php
/**
 * Secure media uploads: type sniffing, re-encoding (strips any embedded code/metadata),
 * resizing, compression and thumbnails. Files get random names under uploads/YYYY/MM/.
 */
declare(strict_types=1);

const MEDIA_FOLDERS = ['products', 'banners', 'sliders', 'categories', 'promotions', 'branding', 'general'];
const IMAGE_TYPES = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif'];
const VIDEO_TYPES = ['video/mp4' => 'mp4', 'video/webm' => 'webm'];

/** Normalise $_FILES[name] (single or multiple) into a flat list. */
function uploaded_files(string $field): array
{
    $f = $_FILES[$field] ?? null;
    if (!$f) return [];
    if (!is_array($f['name'])) return [$f];
    $out = [];
    foreach ($f['name'] as $i => $n) {
        $out[] = ['name' => $n, 'type' => $f['type'][$i], 'tmp_name' => $f['tmp_name'][$i], 'error' => $f['error'][$i], 'size' => $f['size'][$i]];
    }
    return $out;
}

/** Store one uploaded file. Returns the media row. */
function store_upload(array $file, string $folder = 'general', ?string $alt = null): array
{
    if (!in_array($folder, MEDIA_FOLDERS, true) && !preg_match('/^[a-z0-9-]{2,40}$/', $folder)) $folder = 'general';
    if ($file['error'] !== UPLOAD_ERR_OK) {
        $msg = in_array($file['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) ? 'File is too large.' : 'Upload failed. Please try again.';
        throw new HttpError(422, $msg);
    }
    if (!is_uploaded_file($file['tmp_name']) && !defined('SOVAMART_CLI')) throw new HttpError(400, 'Invalid upload.');
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($file['tmp_name']) ?: '';
    $dir = UPLOAD_DIR . '/' . date('Y/m');
    if (!is_dir($dir) && !mkdir($dir, 0755, true)) throw new HttpError(500, 'Upload folder is not writable.');
    $base = bin2hex(random_bytes(12));
    $rel = 'uploads/' . date('Y/m') . '/';

    if (isset(VIDEO_TYPES[$mime])) {
        if ($file['size'] > 40 * 1024 * 1024) throw new HttpError(422, 'Videos must be under 40 MB.');
        $name = $base . '.' . VIDEO_TYPES[$mime];
        if (!move_uploaded_file($file['tmp_name'], "$dir/$name") && !rename($file['tmp_name'], "$dir/$name")) throw new HttpError(500, 'Could not save the video.');
        return save_media_row($folder, $rel . $name, null, $file['name'], $mime, filesize("$dir/$name"), null, null, $alt);
    }
    if (!isset(IMAGE_TYPES[$mime])) throw new HttpError(422, 'Only JPG, PNG, WebP, GIF images or MP4/WebM videos are allowed.');
    if ($file['size'] > 15 * 1024 * 1024) throw new HttpError(422, 'Images must be under 15 MB.');
    $info = @getimagesize($file['tmp_name']);
    if (!$info || $info[0] < 1 || $info[1] < 1 || $info[0] * $info[1] > 50_000_000) throw new HttpError(422, 'This file is not a valid image.');

    $src = match ($mime) {
        'image/jpeg' => @imagecreatefromjpeg($file['tmp_name']),
        'image/png' => @imagecreatefrompng($file['tmp_name']),
        'image/webp' => function_exists('imagecreatefromwebp') ? @imagecreatefromwebp($file['tmp_name']) : false,
        'image/gif' => @imagecreatefromgif($file['tmp_name']),
    };
    if (!$src) throw new HttpError(422, 'This image could not be read.');
    if ($mime === 'image/jpeg' && function_exists('exif_read_data')) $src = auto_orient($src, $file['tmp_name']);
    $keepAlpha = in_array($mime, ['image/png', 'image/webp', 'image/gif'], true);
    $ext = $keepAlpha ? ($mime === 'image/gif' ? 'png' : ($mime === 'image/webp' && function_exists('imagewebp') ? 'webp' : 'png')) : 'jpg';

    $main = resize_image($src, 1600, $keepAlpha);
    write_image($main, "$dir/$base.$ext", $ext);
    $thumb = resize_image($src, 480, $keepAlpha);
    write_image($thumb, "$dir/{$base}_t.$ext", $ext);
    $w = imagesx($main); $h = imagesy($main);
    imagedestroy($src); imagedestroy($main); imagedestroy($thumb);
    return save_media_row($folder, "$rel$base.$ext", "$rel{$base}_t.$ext", $file['name'], 'image/' . ($ext === 'jpg' ? 'jpeg' : $ext),
        filesize("$dir/$base.$ext"), $w, $h, $alt);
}

function save_media_row(string $folder, string $path, ?string $thumb, string $orig, string $mime, int $size, ?int $w, ?int $h, ?string $alt): array
{
    $id = insert('media', ['folder' => $folder, 'path' => $path, 'thumb_path' => $thumb, 'original_name' => mb_substr(basename($orig), 0, 255),
        'mime' => $mime, 'size_bytes' => $size, 'width' => $w, 'height' => $h, 'alt' => $alt, 'uploaded_by' => current_admin()['id'] ?? null]);
    return one('SELECT * FROM media WHERE id = ?', [$id]);
}

function resize_image($src, int $max, bool $alpha)
{
    $w = imagesx($src); $h = imagesy($src);
    $scale = min(1, $max / max($w, $h));
    $nw = max(1, (int) round($w * $scale)); $nh = max(1, (int) round($h * $scale));
    $dst = imagecreatetruecolor($nw, $nh);
    if ($alpha) { imagealphablending($dst, false); imagesavealpha($dst, true); imagefill($dst, 0, 0, imagecolorallocatealpha($dst, 0, 0, 0, 127)); }
    else imagefill($dst, 0, 0, imagecolorallocate($dst, 255, 255, 255));
    imagecopyresampled($dst, $src, 0, 0, 0, 0, $nw, $nh, $w, $h);
    return $dst;
}

function write_image($img, string $path, string $ext): void
{
    $ok = match ($ext) {
        'jpg' => imagejpeg($img, $path, 82),
        'png' => imagepng($img, $path, 7),
        'webp' => imagewebp($img, $path, 82),
    };
    if (!$ok) throw new HttpError(500, 'Could not save the image.');
    @chmod($path, 0644);
}

function auto_orient($img, string $file)
{
    $exif = @exif_read_data($file);
    $o = $exif['Orientation'] ?? 1;
    return match ((int) $o) { 3 => imagerotate($img, 180, 0), 6 => imagerotate($img, -90, 0), 8 => imagerotate($img, 90, 0), default => $img };
}

/** Delete media files from disk if nothing else references them. */
function delete_media_files(string $path, ?string $thumb): void
{
    foreach ([$path, $thumb] as $p) {
        if (!$p || !str_starts_with($p, 'uploads/')) continue;
        $inUse = (int) val('SELECT COUNT(*) FROM product_images WHERE path = ? OR thumb_path = ?', [$p, $p])
            + (int) val('SELECT COUNT(*) FROM media WHERE path = ? OR thumb_path = ?', [$p, $p]);
        if ($inUse === 0) {
            $full = realpath(ROOT_DIR . '/' . $p);
            if ($full && str_starts_with($full, realpath(UPLOAD_DIR))) @unlink($full);
        }
    }
}
