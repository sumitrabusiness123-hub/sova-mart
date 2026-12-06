<?php
// SOVAMART admin panel: shop details, categories, videos, enquiries, password.
require dirname(__DIR__) . '/lib.php';
session_name('sm_admin');
session_set_cookie_params(['httponly' => true, 'samesite' => 'Strict', 'secure' => is_https(), 'path' => '/admin/']);
session_start();
header('X-Frame-Options: DENY');
header('X-Robots-Tag: noindex');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
header('Cache-Control: no-store');
header("Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");

const IDLE_LIMIT = 4 * 3600;  // log out after 4 hours without activity
const ABS_LIMIT = 24 * 3600;  // and always after 24 hours
$auth = read_json('auth.json', null);
$err = $ok = '';
if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(16));
$post = $_SERVER['REQUEST_METHOD'] === 'POST';
if ($post && !hash_equals($_SESSION['csrf'], (string)($_POST['csrf'] ?? ''))) { http_response_code(400); exit('Bad request'); }
$a = $_POST['a'] ?? '';

// Browsers that logged in before get a signed "trusted device" cookie (tied to the current password).
// They use their own attempt budget, so strangers who exhaust the shared limit cannot lock the owner out.
function td_sig(array $auth): string { return hash_hmac('sha256', 'trusted-device|' . ($auth['v'] ?? ''), secret()); }
function trusted_device(?array $auth): bool { return $auth && hash_equals(td_sig($auth), (string)($_COOKIE['sm_td'] ?? '')); }
function admin_login(array $auth): void {
    setcookie('sm_td', td_sig($auth), ['expires' => time() + 86400 * 180, 'path' => '/admin/', 'httponly' => true,
        'secure' => is_https(), 'samesite' => 'Strict']);
    session_regenerate_id(true);
    $_SESSION = ['ok' => 1, 'v' => $auth['v'] ?? '', 'since' => time(), 'seen' => time(), 'csrf' => bin2hex(random_bytes(16))];
    header('Location: ./'); exit;
}

// First run: setting the password needs the one-time setup code saved in sovamart-data/setup-code.txt
// (outside the website folder), so a stranger who opens /admin/ first cannot take over the panel.
if (!$auth) {
    $code = read_json('setup-code.json', null);
    if (!$code) { $code = ['code' => strtoupper(bin2hex(random_bytes(4)))]; write_json('setup-code.json', $code);
        file_put_contents(data_path('setup-code.txt'), "SOVAMART admin setup code: {$code['code']}\n"); }
    if ($post && $a === 'setup') {
        $p = (string)($_POST['p'] ?? '');
        if (!rate_ok('setup', 10, 50, 900)) $err = 'Too many attempts. Try again in 15 minutes.';
        elseif (!hash_equals($code['code'], strtoupper(trim((string)($_POST['code'] ?? ''))))) $err = 'Wrong setup code.';
        elseif (strlen($p) < 10 || $p !== ($_POST['p2'] ?? '')) $err = 'Password must be at least 10 characters and match.';
        else {
            $auth = ['hash' => password_hash($p, PASSWORD_DEFAULT), 'v' => bin2hex(random_bytes(8))];
            write_json('auth.json', $auth); @unlink(data_path('setup-code.txt')); @unlink(data_path('setup-code.json'));
            admin_login($auth);
        }
    }
    page('Set up admin', fn() => form('setup', '<p>Create the admin password (10+ characters).</p>'
        . '<p class="muted">For safety you also need the <b>setup code</b>. Open Hostinger → File Manager → the <code>sovamart-data</code> folder (next to <code>public_html</code>) → <code>setup-code.txt</code>.</p>'
        . '<label>Setup code<input name="code" required autocomplete="off"></label>'
        . pw('p', 'New password') . pw('p2', 'Repeat password') . '<button>Create</button>'), $err);
}
if ($post && $a === 'login') {
    // 5 wrong passwords per visitor and 30 for everyone per 15 minutes. A stranger can no longer
    // lock the owner out by failing on purpose, and guessing stays slow.
    $limited = trusted_device($auth) ? !rate_ok('login-td', 10, 60, 900) : !rate_ok('login', 5, 30, 900);
    if ($limited) $err = 'Too many attempts. Try again in 15 minutes.';
    elseif (password_verify((string)($_POST['p'] ?? ''), $auth['hash'])) {
        if (password_needs_rehash($auth['hash'], PASSWORD_DEFAULT)) { $auth['hash'] = password_hash((string)$_POST['p'], PASSWORD_DEFAULT); write_json('auth.json', $auth); }
        admin_log('Logged in'); admin_login($auth);
    } else { usleep(400000); admin_log('Failed login'); $err = 'Wrong password.'; }
}
if ($a === 'logout' && $post) { $_SESSION = []; session_destroy(); header('Location: ./'); exit; }
// Sessions end after inactivity, after 24 h, or when the password is changed.
if (!empty($_SESSION['ok']) && (time() - ($_SESSION['seen'] ?? 0) > IDLE_LIMIT || time() - ($_SESSION['since'] ?? 0) > ABS_LIMIT
    || !hash_equals((string)($auth['v'] ?? ''), (string)($_SESSION['v'] ?? '')))) { $_SESSION = ['csrf' => bin2hex(random_bytes(16))]; $err = 'Please log in again.'; }
if (empty($_SESSION['ok'])) page('Admin login', fn() => form('login', pw('p', 'Password') . '<button>Log in</button>'), $err);
$_SESSION['seen'] = time();

// ---- Logged in ----
$c = content();
$enq = read_json('enquiries.json', []);
require __DIR__ . '/catalog.php';
if ($post) {
    if (str_starts_with($a, 'cat_')) {
        try { $ok = catalog_post($a); } catch (RuntimeException $x) { $err = $x->getMessage(); }
    } elseif ($a === 'shop') {
        foreach (['address', 'phone', 'whatsapp', 'email', 'hours'] as $k) $c['shop'][$k] = trim(mb_substr($_POST[$k] ?? '', 0, 200));
        $c['shop']['whatsapp'] = preg_replace('/\D/', '', $c['shop']['whatsapp']);
        write_json('content.json', $c); admin_log('Changed shop details'); $ok = 'Shop details saved.';
    } elseif ($a === 'otp') {
        $o = ['on' => !empty($_POST['on']), 'apiKey' => trim((string)($_POST['apiKey'] ?? '')),
            'authDomain' => strtolower(trim((string)($_POST['authDomain'] ?? ''))), 'projectId' => strtolower(trim((string)($_POST['projectId'] ?? '')))];
        if (!preg_match('/^[A-Za-z0-9_-]{20,60}$/', $o['apiKey']) || !preg_match('/^[a-z0-9-]{4,40}$/', $o['projectId'])
            || !preg_match('/^[a-z0-9.-]{4,100}$/', $o['authDomain'])) {
            if ($o['on']) $err = 'Please fill in apiKey, authDomain and projectId exactly as Firebase shows them.';
            $o['on'] = false;
        }
        if (!$err) { write_json('otp.json', $o); admin_log('SMS OTP ' . ($o['on'] ? 'switched on' : 'switched off or changed')); $ok = 'SMS OTP settings saved.'; }
    } elseif ($a === 'cats') {
        $cats = [];
        foreach ($_POST['name'] ?? [] as $i => $n) {
            if (trim($n) === '' || !empty($_POST['del'][$i])) continue;
            $color = preg_match('/^#[0-9a-fA-F]{6}$/', $_POST['color'][$i] ?? '') ? $_POST['color'][$i] : '#eeeeee';
            $cats[] = ['name' => trim(mb_substr($n, 0, 60)), 'desc' => trim(mb_substr($_POST['desc'][$i] ?? '', 0, 160)),
                'icon' => mb_substr(trim($_POST['icon'][$i] ?? '🎁'), 0, 4), 'tag' => ($_POST['tag'][$i] ?? '') === 'occasion' ? 'occasion' : 'kids',
                'color' => $color, 'order' => (int)($_POST['order'][$i] ?? $i)];
        }
        usort($cats, fn($x, $y) => $x['order'] <=> $y['order']);
        $c['categories'] = array_map(function ($x) { unset($x['order']); return $x; }, $cats);
        write_json('content.json', $c); admin_log('Changed home categories'); $ok = 'Categories saved.';
    } elseif ($a === 'vids') {
        $vids = []; $bad = [];
        foreach ($_POST['src'] ?? [] as $i => $src) {
            $src = trim($src);
            if ($src === '' || !empty($_POST['del'][$i])) continue;
            $v = parse_video($src);
            if (!$v) { $bad[] = $src; continue; }
            $vids[] = $v + ['title' => trim(mb_substr($_POST['title'][$i] ?? '', 0, 80)), 'order' => (int)($_POST['order'][$i] ?? $i)];
        }
        usort($vids, fn($x, $y) => $x['order'] <=> $y['order']);
        $c['videos'] = array_map(function ($x) { unset($x['order']); return $x; }, $vids);
        write_json('content.json', $c); admin_log('Changed videos');
        if ($bad) $err = 'Not recognised (skipped): ' . implode(', ', array_map(fn($b) => mb_substr($b, 0, 60), $bad));
        else $ok = 'Videos saved.';
    } elseif ($a === 'enq') {
        $id = (string)($_POST['id'] ?? ''); $del = ($_POST['do'] ?? '') === 'delete';
        $enq = update_json('enquiries.json', [], function (&$list) use ($id, $del) {
            if ($del) $list = array_values(array_filter($list, fn($e) => $e['id'] !== $id));
            else foreach ($list as &$e) if ($e['id'] === $id) $e['done'] = !$e['done'];
            unset($e); return $list;
        });
        admin_log(($del ? 'Deleted' : 'Changed status of') . ' an enquiry'); $ok = 'Enquiry updated.';
    } elseif ($a === 'pw') {
        $p = $_POST['p'] ?? '';
        if (!password_verify($_POST['old'] ?? '', $auth['hash'])) $err = 'Current password is wrong.';
        elseif (strlen($p) < 10 || $p !== ($_POST['p2'] ?? '')) $err = 'New password must be 10+ characters and match.';
        else { $auth = ['hash' => password_hash($p, PASSWORD_DEFAULT), 'v' => bin2hex(random_bytes(8))]; write_json('auth.json', $auth);
            session_regenerate_id(true); $_SESSION['v'] = $auth['v'];
            setcookie('sm_td', td_sig($auth), ['expires' => time() + 86400 * 180, 'path' => '/admin/', 'httponly' => true, 'secure' => is_https(), 'samesite' => 'Strict']);
            admin_log('Changed admin password'); $ok = 'Password changed. Other devices are logged out.'; }
    }
}
if (in_array($_GET['csv'] ?? '', ['orders', 'leads'], true)) catalog_csv($_GET['csv']);
if (($_GET['export'] ?? '') === 'csv') {
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="sovamart-enquiries.csv"');
    $o = fopen('php://output', 'w'); fwrite($o, "\xEF\xBB\xBF");
    fputcsv($o, ['Time', 'Name', 'Phone', 'Looking for', 'Message', 'Done']);
    foreach ($enq as $e) fputcsv($o, array_map(fn($v) => preg_match('/^[=+\-@]/', (string)$v) ? "'" . $v : $v,
        [$e['time'], $e['name'], $e['phone'], $e['item'], $e['msg'], $e['done'] ? 'yes' : 'no']));
    exit;
}

$tab = $_GET['tab'] ?? 'orders';
page('SOVAMART admin', function () use ($c, $enq, $tab) {
    $open = count(array_filter($enq, fn($e) => !$e['done']));
    $newOrders = count(array_filter(read_json('orders.json', []), fn($o) => $o['status'] !== 'done'));
    echo '<nav>';
    foreach (['orders' => "Orders ($newOrders new)", 'products' => 'Products', 'catalogues' => 'Catalogues', 'leads' => 'Leads',
        'enq' => "Enquiries ($open new)", 'shop' => 'Shop details', 'otp' => 'SMS OTP', 'cats' => 'Home categories', 'vids' => 'Videos', 'pw' => 'Password', 'log' => 'Activity log'] as $k => $l)
        echo '<a href="?tab=' . $k . '"' . ($tab === $k ? ' class="on"' : '') . '>' . h($l) . '</a>';
    echo form('logout', '<button class="link">Log out</button>', true) . '</nav>';

    if (in_array($tab, ['orders', 'products', 'catalogues', 'leads'], true)) {
        catalog_tab($tab);
    } elseif ($tab === 'shop') {
        $s = $c['shop'];
        echo form('shop', field('address', 'Address', $s['address']) . field('phone', 'Phone (shown on site)', $s['phone'])
            . field('whatsapp', 'WhatsApp number (with 91, digits only)', $s['whatsapp']) . field('email', 'Email', $s['email'])
            . field('hours', 'Opening hours', $s['hours']) . '<button>Save</button>');
    } elseif ($tab === 'cats') {
        $rows = '';
        foreach (array_merge($c['categories'], [['name' => '', 'desc' => '', 'icon' => '🎁', 'tag' => 'kids', 'color' => '#eeeeee']]) as $i => $x) {
            $new = $x['name'] === '';
            $rows .= '<fieldset><legend>' . ($new ? 'Add new category' : h($x['name'])) . '</legend>'
                . '<div class="row"><label>Icon<input name="icon[]" value="' . h($x['icon']) . '" class="sm"></label>'
                . '<label>Colour<input type="color" name="color[]" value="' . h($x['color']) . '"></label>'
                . '<label>Order<input type="number" name="order[]" value="' . $i . '" class="sm"></label>'
                . '<label>Filter<select name="tag[]"><option value="kids"' . ($x['tag'] === 'kids' ? ' selected' : '') . '>For kids</option>'
                . '<option value="occasion"' . ($x['tag'] === 'occasion' ? ' selected' : '') . '>Occasions</option></select></label></div>'
                . '<label>Name<input name="name[]" value="' . h($x['name']) . '"></label>'
                . '<label>Description<input name="desc[]" value="' . h($x['desc']) . '"></label>'
                . ($new ? '' : '<label class="chk"><input type="checkbox" name="del[' . $i . ']" value="1"> Delete this category</label>')
                . '</fieldset>';
        }
        echo form('cats', $rows . '<button>Save categories</button>');
    } elseif ($tab === 'vids') {
        echo '<p class="muted">Show your CapCut videos on the website. In each box paste a YouTube / YouTube Shorts link, an Instagram reel link, '
            . 'or the file name of an MP4 you put in the <code>assets/videos/</code> folder of the GitHub repo (e.g. <code>diwali-decor.mp4</code>). '
            . 'Vertical (9:16) videos look best. The section stays hidden while the list is empty.</p>';
        $rows = '';
        foreach (array_merge($c['videos'] ?? [], [['type' => '', 'id' => '', 'title' => '']]) as $i => $x) {
            $new = $x['id'] === '';
            $rows .= '<fieldset><legend>' . ($new ? 'Add new video' : h($x['title'] !== '' ? $x['title'] : 'Video ' . ($i + 1))) . '</legend>'
                . '<label>Link or file name<input name="src[]" value="' . h($new ? '' : video_src($x)) . '"></label>'
                . '<div class="row"><label>Title (optional)<input name="title[]" value="' . h($x['title']) . '"></label>'
                . '<label>Order<input type="number" name="order[]" value="' . $i . '" class="sm"></label></div>'
                . ($new ? '' : '<label class="chk"><input type="checkbox" name="del[' . $i . ']" value="1"> Remove this video</label>')
                . '</fieldset>';
        }
        echo form('vids', $rows . '<button>Save videos</button>');
    } elseif ($tab === 'otp') {
        $o = read_json('otp.json', []) + ['on' => false, 'apiKey' => '', 'authDomain' => '', 'projectId' => ''];
        echo '<p>When switched on, buyers must enter a 6-digit code sent by SMS (Firebase Phone Auth) before they can open a phone-required catalogue or send an order.</p>'
            . '<ol class="muted"><li>Firebase console → your project → Build → Authentication → Sign-in method → enable <b>Phone</b>.</li>'
            . '<li>Authentication → Settings → Authorized domains → add this website\'s domain.</li>'
            . '<li>Authentication → Settings → SMS region policy → <b>Allow</b> only India, Nepal, Bhutan, Bangladesh (stops SMS fraud).</li>'
            . '<li>Upgrade the project to the Blaze plan (SMS are paid per message).</li>'
            . '<li>Project settings → Your apps → Web app → copy <code>apiKey</code>, <code>authDomain</code> and <code>projectId</code> below.</li></ol>'
            . '<p class="muted">These three values are public (every visitor\'s browser receives them); they are not passwords.</p>';
        echo form('otp', field('apiKey', 'apiKey', $o['apiKey']) . field('authDomain', 'authDomain (e.g. your-project.firebaseapp.com)', $o['authDomain'])
            . field('projectId', 'projectId', $o['projectId'])
            . '<label class="chk"><input type="checkbox" name="on" value="1"' . ($o['on'] ? ' checked' : '') . '> Require SMS code (OTP)</label><button>Save</button>');
    } elseif ($tab === 'log') {
        echo '<p class="muted">The last 2000 admin actions. The code identifies a device without storing its IP address.</p><table style="width:100%;font-size:.9rem">';
        foreach (read_json('audit-log.json', []) as $r) echo '<tr><td>' . h(date('d M Y, H:i', strtotime($r['t']))) . '</td><td>' . h($r['what']) . '</td><td class="muted">' . h($r['ip']) . '</td></tr>';
        echo '</table>';
    } elseif ($tab === 'pw') {
        echo form('pw', pw('old', 'Current password') . pw('p', 'New password') . pw('p2', 'Repeat new password') . '<button>Change password</button>');
    } else {
        echo '<p><a class="btn2" href="?export=csv">Download CSV</a></p>';
        if (!$enq) echo '<p class="muted">No enquiries yet.</p>';
        foreach ($enq as $e) {
            $wa = 'https://wa.me/' . preg_replace('/\D/', '', strlen(preg_replace('/\D/', '', $e['phone'])) === 10 ? '91' . $e['phone'] : $e['phone']);
            echo '<div class="enq' . ($e['done'] ? ' done' : '') . '"><b>' . h($e['name']) . '</b> · <a href="tel:' . h($e['phone']) . '">' . h($e['phone'])
                . '</a> · <a href="' . h($wa) . '" target="_blank" rel="noopener">WhatsApp</a><br><small>' . h(date('d M Y, H:i', strtotime($e['time'])))
                . ' · ' . h($e['item']) . '</small>' . ($e['msg'] !== '' ? '<p>' . nl2br(h($e['msg'])) . '</p>' : '')
                . '<div class="row">' . form('enq', '<input type="hidden" name="id" value="' . h($e['id']) . '"><button class="link">' . ($e['done'] ? 'Mark as new' : 'Mark as done') . '</button>', true)
                . form('enq', '<input type="hidden" name="id" value="' . h($e['id']) . '"><input type="hidden" name="do" value="delete"><button class="link danger" data-confirm="Delete this enquiry?">Delete</button>', true)
                . '</div></div>';
        }
    }
}, $err, $ok);

// ---- Helpers ----
// Turn a pasted link / file name into ['type' => yt|ig|file, 'id' => ...], or null if not recognised.
function parse_video(string $s): ?array {
    if (preg_match('~^(?:https?://)?(?:www\.|m\.)?(?:youtube\.com/(?:watch\?(?:.*&)?v=|shorts/|embed/|live/)|youtu\.be/)([\w-]{11})~i', $s, $m)) return ['type' => 'yt', 'id' => $m[1]];
    if (preg_match('~^(?:https?://)?(?:www\.)?instagram\.com/(?:[\w.]+/)?(?:reels?|p)/([\w-]{5,40})~i', $s, $m)) return ['type' => 'ig', 'id' => $m[1]];
    $f = preg_replace('~^/?(?:assets/videos/)~', '', $s);
    if (preg_match('/^[\w.-]+\.(mp4|webm)$/i', $f) && !str_contains($f, '..')) return ['type' => 'file', 'id' => $f];
    return null;
}
function video_src(array $v): string {
    return ['yt' => 'https://youtu.be/', 'ig' => 'https://www.instagram.com/reel/', 'file' => ''][$v['type']] . $v['id'];
}
function form($a, $inner, $inline = false) {
    return '<form method="post"' . ($inline ? ' class="inline"' : '') . '><input type="hidden" name="csrf" value="' . h($_SESSION['csrf']) . '"><input type="hidden" name="a" value="' . $a . '">' . $inner . '</form>';
}
function pw($n, $l) { return '<label>' . $l . '<input type="password" name="' . $n . '" required autocomplete="' . ($n === 'p' && !read_json('auth.json', null) ? 'new-password' : 'current-password') . '"></label>'; }
function field($n, $l, $v) { return '<label>' . $l . '<input name="' . $n . '" value="' . h($v) . '"></label>'; }
function page($title, $body, $err = '', $ok = '') {
    ?><!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title><?= h($title) ?></title><link rel="icon" href="../assets/favicon.svg"><script src="admin.js" defer></script>
<style>
body{margin:0;font-family:system-ui,sans-serif;background:#fffdf8;color:#22263a}main{max-width:760px;margin:auto;padding:16px}
h1{color:#2b3a67;font-size:1.4rem}nav{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px;align-items:center}
nav a{padding:8px 12px;border-radius:999px;background:#fff;border:1px solid #ece6da;color:#22263a;text-decoration:none;font-weight:600;font-size:.9rem}
nav a.on{background:#2b3a67;color:#fff}form{display:grid;gap:12px}form.inline{display:inline}label{display:grid;gap:4px;font-weight:600;font-size:.9rem}
code{background:#f3efe6;padding:1px 5px;border-radius:5px}input,select{font:inherit;padding:10px;border:1px solid #cfc8ba;border-radius:10px;background:#fff}input[type=color]{padding:2px;height:42px;width:60px}
.sm{width:70px}.row{display:flex;gap:10px;flex-wrap:wrap;align-items:end}.chk{display:flex;gap:6px;align-items:center;font-weight:400}
button{font:inherit;font-weight:700;background:#2b3a67;color:#fff;border:0;border-radius:999px;padding:12px 20px;cursor:pointer}
button.link{background:none;color:#2b3a67;padding:4px 0;text-decoration:underline}.danger{color:#c0392b!important}
fieldset{border:1px solid #ece6da;border-radius:14px;display:grid;gap:10px;background:#fff}legend{font-weight:700;color:#2b3a67}
.msg{padding:10px 14px;border-radius:10px;font-weight:600}.err{background:#fde2e0;color:#922}.ok{background:#e1f5e6;color:#1e6b33}
.enq{background:#fff;border:1px solid #ece6da;border-radius:14px;padding:12px;margin-bottom:10px}.enq.done{opacity:.55}.enq p{margin:6px 0}
.muted{color:#5d6478}.btn2{display:inline-block;padding:8px 14px;border:1px solid #2b3a67;border-radius:999px;color:#2b3a67;text-decoration:none;font-weight:600}
</style></head><body><main><h1><?= h($title) ?></h1>
<?php if ($err) echo '<p class="msg err" role="alert">' . h($err) . '</p>'; if ($ok) echo '<p class="msg ok" role="status">' . h($ok) . '</p>';
    $r = $body(); if (is_string($r)) echo $r; ?>
<p class="muted"><a href="../">← View website</a> · <a href="../catalogue/">View catalogue</a></p></main></body></html><?php
    exit;
}
