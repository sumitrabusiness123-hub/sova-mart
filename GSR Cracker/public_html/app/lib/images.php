<?php
declare(strict_types=1);

const IMAGE_MAX_BYTES = 10 * 1024 * 1024; // 10 MB per upload
const IMAGE_MAX_EDGE = 1800;               // longest side of the stored image
const IMAGE_SM_EDGE = 640;                 // thumbnail
const IMAGE_MAX_PIXELS = 40_000_000;       // refuse giant images (memory safety)

/**
 * Validate an uploaded image, re-encode it to WebP (which strips any hidden payload and metadata)
 * and store a full-size and a small version. Returns the relative path or throws with a friendly message.
 */
function store_uploaded_image(array $file, string $folder = 'images'): string
{
    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        throw new RuntimeException(match ($file['error'] ?? 0) {
            UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE => 'The image is too large.',
            UPLOAD_ERR_NO_FILE => 'No image was selected.',
            default => 'The upload failed. Please try again.',
        });
    }
    if (!is_uploaded_file($file['tmp_name']) && PHP_SAPI !== 'cli') {
        throw new RuntimeException('Invalid upload.');
    }
    if ($file['size'] > IMAGE_MAX_BYTES) {
        throw new RuntimeException('The image is larger than 10 MB.');
    }
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($file['tmp_name']);
    $allowed = ['image/jpeg' => 'jpeg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif'];
    if (!isset($allowed[$mime])) {
        throw new RuntimeException('Only JPG, PNG, WebP or GIF images are allowed.');
    }
    $info = @getimagesize($file['tmp_name']);
    if (!$info || $info[0] < 1 || $info[1] < 1) {
        throw new RuntimeException('This file is not a valid image.');
    }
    if ($info[0] * $info[1] > IMAGE_MAX_PIXELS) {
        throw new RuntimeException('The image resolution is too high. Please resize it below 40 megapixels.');
    }
    $src = match ($allowed[$mime]) {
        'jpeg' => @imagecreatefromjpeg($file['tmp_name']),
        'png' => @imagecreatefrompng($file['tmp_name']),
        'webp' => @imagecreatefromwebp($file['tmp_name']),
        'gif' => @imagecreatefromgif($file['tmp_name']),
    };
    if (!$src) {
        throw new RuntimeException('The image could not be read.');
    }
    if ($allowed[$mime] === 'jpeg' && function_exists('exif_read_data')) {
        $exif = @exif_read_data($file['tmp_name']);
        $src = apply_exif_orientation($src, (int) ($exif['Orientation'] ?? 1));
    }
    imagepalettetotruecolor($src);
    imagealphablending($src, true);
    imagesavealpha($src, true);

    $folder = preg_replace('/[^a-z0-9_-]/', '', strtolower($folder)) ?: 'images';
    $dir = $folder . '/' . date('Y/m');
    if (!is_dir(UPLOAD_DIR . '/' . $dir) && !mkdir(UPLOAD_DIR . '/' . $dir, 0755, true) && !is_dir(UPLOAD_DIR . '/' . $dir)) {
        throw new RuntimeException('The upload folder is not writable.');
    }
    $base = $dir . '/' . bin2hex(random_bytes(10));
    save_resized_webp($src, UPLOAD_DIR . '/' . $base . '.webp', IMAGE_MAX_EDGE, 82);
    save_resized_webp($src, UPLOAD_DIR . '/' . $base . '-sm.webp', IMAGE_SM_EDGE, 78);
    imagedestroy($src);
    return $base . '.webp';
}

function save_resized_webp(GdImage $src, string $dest, int $maxEdge, int $quality): void
{
    $w = imagesx($src);
    $h = imagesy($src);
    $scale = min(1, $maxEdge / max($w, $h));
    $nw = max(1, (int) round($w * $scale));
    $nh = max(1, (int) round($h * $scale));
    $dst = imagecreatetruecolor($nw, $nh);
    imagealphablending($dst, false);
    imagesavealpha($dst, true);
    imagefill($dst, 0, 0, imagecolorallocatealpha($dst, 0, 0, 0, 127));
    imagecopyresampled($dst, $src, 0, 0, 0, 0, $nw, $nh, $w, $h);
    if (!imagewebp($dst, $dest, $quality)) {
        imagedestroy($dst);
        throw new RuntimeException('The image could not be saved.');
    }
    imagedestroy($dst);
    @chmod($dest, 0644);
}

function apply_exif_orientation(GdImage $img, int $orientation): GdImage
{
    $rotated = match ($orientation) {
        3 => imagerotate($img, 180, 0),
        6 => imagerotate($img, -90, 0),
        8 => imagerotate($img, 90, 0),
        default => null,
    };
    if ($rotated instanceof GdImage) {
        imagedestroy($img);
        return $rotated;
    }
    return $img;
}

/** Delete an uploaded image and its thumbnail. Only paths inside the uploads folder are touched. */
function delete_uploaded_image(?string $path): void
{
    if (!$path || str_contains($path, '..') || !preg_match('#^[a-z0-9_/-]+\.webp$#', $path)) {
        return;
    }
    foreach ([$path, preg_replace('/\.webp$/', '-sm.webp', $path)] as $p) {
        $full = UPLOAD_DIR . '/' . $p;
        if (is_file($full)) {
            @unlink($full);
        }
    }
}

/** Process an optional file input. Returns new path, or null if nothing uploaded. */
function optional_image_upload(string $field, string $folder): ?string
{
    if (empty($_FILES[$field]) || ($_FILES[$field]['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
        return null;
    }
    return store_uploaded_image($_FILES[$field], $folder);
}

/** Normalise a multi-file input ($_FILES['x']['name'][i]...) into a list of single files. */
function uploaded_files_list(string $field): array
{
    if (empty($_FILES[$field]) || !is_array($_FILES[$field]['name'])) {
        return [];
    }
    $out = [];
    foreach ($_FILES[$field]['name'] as $i => $name) {
        if (($_FILES[$field]['error'][$i] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
            continue;
        }
        $out[] = [
            'name' => $name,
            'type' => $_FILES[$field]['type'][$i],
            'tmp_name' => $_FILES[$field]['tmp_name'][$i],
            'error' => $_FILES[$field]['error'][$i],
            'size' => $_FILES[$field]['size'][$i],
        ];
    }
    return $out;
}
