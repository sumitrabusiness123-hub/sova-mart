<?php
// Admin API. Every action except login/setup/me needs a signed-in admin; changes also need the CSRF token.
require __DIR__ . '/lib.php';

$action = (string)($_GET['action'] ?? '');
$method = $_SERVER['REQUEST_METHOD'];

function need_post(): void { if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail('Method not allowed', 405); }

/** Recursively clean submitted content: strings trimmed and stripped of control characters. */
function clean_content($v, int $depth = 0) {
    if ($depth > 6) fail('Content is nested too deeply.');
    if (is_array($v)) {
        if (count($v) > 500) fail('Too many items in one list.');
        $out = [];
        foreach ($v as $k => $x) {
            if (is_string($k) && !preg_match('/^[A-Za-z][A-Za-z0-9_-]{0,40}$/', $k)) continue;
            $out[$k] = clean_content($x, $depth + 1);
        }
        return $out;
    }
    if (is_bool($v) || is_int($v) || is_float($v) || $v === null) return $v;
    return clean_text($v, 5000);
}

function valid_password(string $p): bool { return strlen($p) >= 10; }

switch ($action) {
    case 'me': {
        $u = current_admin();
        if (!$u) {
            $hasAdmin = (int)db()->query('SELECT COUNT(*) FROM admins')->fetchColumn() > 0;
            json_out(['ok' => false, 'needsSetup' => !$hasAdmin, 'setupEnabled' => SETUP_KEY !== ''], 401);
        }
        json_out(['ok' => true, 'user' => $u, 'csrf' => csrf_token()]);
    }

    case 'setup': {
        need_post();
        $d = body_json();
        if ((int)db()->query('SELECT COUNT(*) FROM admins')->fetchColumn() > 0) fail('An admin account already exists.', 403);
        if (SETUP_KEY === '' || strlen(SETUP_KEY) < 16) fail('Setup is disabled. Set SETUP_KEY (16+ characters) in api/config.php first.', 403);
        if (!rate_ok('login', LOGIN_ATTEMPTS_PER_15_MIN, 900)) fail('Too many attempts. Try again in 15 minutes.', 429);
        if (!hash_equals(SETUP_KEY, (string)($d['key'] ?? ''))) { rate_hit('login'); fail('Wrong setup key.', 403); }
        $user = clean_text($d['username'] ?? '', 40);
        $pass = (string)($d['password'] ?? '');
        if (!preg_match('/^[A-Za-z0-9_.-]{3,40}$/', $user)) fail('Username: 3-40 letters, numbers, dot, dash or underscore.');
        if (!valid_password($pass)) fail('Password must be at least 10 characters.');
        db()->prepare('INSERT INTO admins (username, password_hash, created_at) VALUES (?,?,?)')->execute([$user, password_hash($pass, PASSWORD_DEFAULT), gmdate('c')]);
        json_out(['ok' => true, 'message' => 'Admin created. Now clear SETUP_KEY in api/config.php and sign in.']);
    }

    case 'login': {
        need_post();
        $d = body_json();
        if (!rate_ok('login', LOGIN_ATTEMPTS_PER_15_MIN, 900)) fail('Too many attempts. Try again in 15 minutes.', 429);
        $st = db()->prepare('SELECT username, password_hash FROM admins WHERE username = ?');
        $st->execute([(string)($d['username'] ?? '')]);
        $row = $st->fetch();
        // Verify against a dummy hash when the user does not exist, so timing does not reveal usernames.
        $hash = $row['password_hash'] ?? password_hash(random_bytes(16), PASSWORD_DEFAULT);
        if (!password_verify((string)($d['password'] ?? ''), $hash) || !$row) { rate_hit('login'); fail('Wrong username or password.', 401); }
        start_session();
        session_regenerate_id(true);
        $_SESSION = ['admin' => $row['username'], 'seen' => time()];
        if (password_needs_rehash($row['password_hash'], PASSWORD_DEFAULT)) {
            db()->prepare('UPDATE admins SET password_hash = ? WHERE username = ?')->execute([password_hash((string)$d['password'], PASSWORD_DEFAULT), $row['username']]);
        }
        json_out(['ok' => true, 'user' => $row['username'], 'csrf' => csrf_token()]);
    }

    case 'logout': {
        need_post();
        require_admin();
        $_SESSION = [];
        session_destroy();
        json_out(['ok' => true]);
    }

    case 'password': {
        need_post();
        $u = require_admin();
        $d = body_json();
        $st = db()->prepare('SELECT password_hash FROM admins WHERE username = ?');
        $st->execute([$u]);
        if (!password_verify((string)($d['current'] ?? ''), (string)$st->fetchColumn())) fail('Current password is wrong.');
        if (!valid_password((string)($d['next'] ?? ''))) fail('New password must be at least 10 characters.');
        db()->prepare('UPDATE admins SET password_hash = ? WHERE username = ?')->execute([password_hash((string)$d['next'], PASSWORD_DEFAULT), $u]);
        json_out(['ok' => true]);
    }

    case 'content': {
        if ($method === 'GET') { require_admin(false); json_out(['ok' => true, 'content' => read_content()]); }
        need_post();
        require_admin();
        $raw = file_get_contents('php://input', false, null, 0, 1024 * 1024 + 1) ?: '';
        if (strlen($raw) > 1024 * 1024) fail('Content is too large.');
        $d = json_decode($raw, true);
        if (!is_array($d) || !is_array($d['content'] ?? null)) fail('Invalid content.');
        $c = clean_content($d['content']);
        foreach (['site', 'seo', 'hero', 'services', 'packages', 'gallery'] as $k) if (!isset($c[$k])) fail("Missing section: $k");
        write_content($c);
        json_out(['ok' => true]);
    }

    case 'upload': {
        need_post();
        require_admin();
        $f = $_FILES['file'] ?? null;
        if (!$f || ($f['error'] ?? 1) !== UPLOAD_ERR_OK) fail('Upload failed. Choose a JPG, PNG or WebP image under 8 MB.');
        if ($f['size'] > MAX_UPLOAD_BYTES) fail('Image is larger than 8 MB.');
        $mime = (new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']);
        if (!in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true)) fail('Only JPG, PNG or WebP images are allowed.');
        $info = @getimagesize($f['tmp_name']);
        if (!$info || $info[0] < 50 || $info[1] < 50 || $info[0] * $info[1] > 40000000) fail('That file is not a usable image.');
        // Re-encode to WebP: strips metadata and anything hidden in the file, and resizes large photos.
        $src = @imagecreatefromstring((string)file_get_contents($f['tmp_name']));
        if (!$src) fail('Could not read that image.');
        if ($mime === 'image/jpeg' && function_exists('exif_read_data')) {
            $o = (int)(@exif_read_data($f['tmp_name'])['Orientation'] ?? 1);
            if ($o === 3) $src = imagerotate($src, 180, 0); elseif ($o === 6) $src = imagerotate($src, -90, 0); elseif ($o === 8) $src = imagerotate($src, 90, 0);
        }
        $w = imagesx($src); $h = imagesy($src);
        $scale = min(1, MAX_IMAGE_SIDE / max($w, $h));
        if ($scale < 1) {
            $nw = (int)round($w * $scale); $nh = (int)round($h * $scale);
            $dst = imagecreatetruecolor($nw, $nh);
            imagealphablending($dst, false); imagesavealpha($dst, true);
            imagecopyresampled($dst, $src, 0, 0, 0, 0, $nw, $nh, $w, $h);
            imagedestroy($src); $src = $dst;
        }
        if (!is_dir(UPLOAD_DIR)) mkdir(UPLOAD_DIR, 0755, true);
        $name = date('Ymd') . '-' . bin2hex(random_bytes(6)) . '.webp';
        if (!imagewebp($src, UPLOAD_DIR . '/' . $name, 82)) fail('Could not save the image. Check that assets/images/uploads is writable.', 500);
        imagedestroy($src);
        json_out(['ok' => true, 'src' => UPLOAD_URL . '/' . $name]);
    }

    case 'delete-image': {
        need_post();
        require_admin();
        $src = (string)(body_json()['src'] ?? '');
        // Only uploaded files can be deleted; the bundled photos stay.
        if (!preg_match('#^assets/images/uploads/[A-Za-z0-9_-]+\.webp$#', $src)) fail('Only uploaded images can be deleted.');
        $path = SITE_ROOT . '/' . $src;
        if (is_file($path)) unlink($path);
        json_out(['ok' => true]);
    }

    case 'bookings': {
        require_admin(false);
        $where = []; $args = [];
        $q = clean_text($_GET['q'] ?? '', 80);
        if ($q !== '') { $where[] = '(name LIKE ? OR phone LIKE ?)'; $args[] = "%$q%"; $args[] = "%$q%"; }
        foreach (['from' => '>=', 'to' => '<='] as $k => $op) {
            $v = (string)($_GET[$k] ?? '');
            if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $v)) { $where[] = "event_date $op ?"; $args[] = $v; }
        }
        $status = (string)($_GET['status'] ?? '');
        if (in_array($status, BOOKING_STATUSES, true)) { $where[] = 'status = ?'; $args[] = $status; }
        $sql = 'SELECT id, created_at, name, phone, email, event_date, location, service, message, status FROM bookings'
            . ($where ? ' WHERE ' . implode(' AND ', $where) : '') . ' ORDER BY created_at DESC LIMIT 2000';
        $st = db()->prepare($sql); $st->execute($args);
        $rows = $st->fetchAll();
        if (($_GET['format'] ?? '') === 'csv') {
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="bookings-' . date('Y-m-d') . '.csv"');
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, ['ID', 'Received (UTC)', 'Name', 'Mobile', 'Email', 'Event date', 'Location', 'Service', 'Message', 'Status']);
            foreach ($rows as $r) {
                // Prevent spreadsheet formula injection.
                $r = array_map(fn($v) => is_string($v) && preg_match('/^[=+\-@\t\r]/', $v) ? "'" . $v : $v, $r);
                fputcsv($out, array_values($r));
            }
            exit;
        }
        json_out(['ok' => true, 'bookings' => $rows, 'statuses' => BOOKING_STATUSES]);
    }

    case 'booking-status': {
        need_post();
        require_admin();
        $d = body_json();
        if (!in_array($d['status'] ?? '', BOOKING_STATUSES, true)) fail('Unknown status.');
        db()->prepare('UPDATE bookings SET status = ? WHERE id = ?')->execute([$d['status'], (int)($d['id'] ?? 0)]);
        json_out(['ok' => true]);
    }

    default:
        fail('Unknown action.', 404);
}
