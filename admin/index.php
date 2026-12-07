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
header("Content-Security-Policy: default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");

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
    page('Set up admin', fn() => form('setup', '<div class="stack"><p>Create the admin password (10+ characters).</p>'
        . '<p class="muted">For safety you also need the <b>setup code</b>. Open Hostinger → File Manager → the <code>sovamart-data</code> folder (next to <code>public_html</code>) → <code>setup-code.txt</code>.</p>'
        . '<label>Setup code<input name="code" required autocomplete="off"></label>'
        . pw('p', 'New password') . pw('p2', 'Repeat password') . '<button>Create</button></div>'), $err);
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
if (empty($_SESSION['ok'])) page('Admin login', fn() => form('login', '<div class="stack">' . pw('p', 'Password') . '<button>Log in</button></div>'), $err);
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
    } elseif ($a === 'theme') {
        $t = theme(); $new = $t;
        foreach (['primary', 'page', 'header', 'price'] as $k) { $v = strtolower((string)($_POST[$k] ?? '')); if (preg_match('/^#[0-9a-f]{6}$/', $v)) $new[$k] = $v; }
        $new['name'] = trim(mb_substr((string)($_POST['name'] ?? ''), 0, 40)) ?: 'SOVAMART';
        if (!empty($_POST['nologo']) && $t['logo']) { delete_image($t['logo']); $new['logo'] = null; }
        $f = $_FILES['logo'] ?? null;
        if ($f && ($f['error'] ?? 4) !== UPLOAD_ERR_NO_FILE) {
            $img = ($f['error'] === UPLOAD_ERR_OK && is_uploaded_file($f['tmp_name'])) ? save_image($f['tmp_name']) : null;
            if ($img) { if ($new['logo']) delete_image($new['logo']); $new['logo'] = $img; } else $err = 'The logo could not be read. Use a JPG, PNG or WebP picture.';
        }
        write_json('theme.json', $new); admin_log('Changed catalogue appearance'); if (!$err) $ok = 'Appearance saved. Open the catalogue to see it.';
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

const TAB_TITLES = ['dash' => 'Dashboard', 'orders' => 'Orders', 'products' => 'Products', 'catalogues' => 'Catalogues', 'leads' => 'Leads',
    'enq' => 'Enquiries', 'look' => 'Appearance', 'shop' => 'Shop details', 'cats' => 'Home categories', 'vids' => 'Videos', 'otp' => 'SMS OTP', 'pw' => 'Password', 'log' => 'Activity log'];
if (!$ok && !$err && isset($_GET['done'])) $ok = ['cat' => 'Catalogue saved.', 'prod' => 'Product saved.'][$_GET['done']] ?? '';
if (!empty($_GET['bad'])) $err = (int)$_GET['bad'] . ' photo(s) could not be read. Use JPG, PNG or WebP files under 10 MB.';
$tabs = ['dash', 'orders', 'products', 'catalogues', 'leads', 'enq', 'look', 'shop', 'cats', 'vids', 'otp', 'pw', 'log'];
$tab = in_array($_GET['tab'] ?? '', $tabs, true) ? $_GET['tab'] : 'dash';
page(TAB_TITLES[$tab], function () use ($c, $enq, $tab) {
    if (in_array($tab, ['orders', 'products', 'catalogues', 'leads', 'dash'], true)) { catalog_tab($tab, $enq); return; }
    if ($tab === 'look') { look_tab(); return; }
    if ($tab === 'shop') {
        $s = $c['shop'];
        echo '<div class="card" style="max-width:720px">' . form('shop', '<div class="stack">' . field('address', 'Address', $s['address'])
            . '<div class="grid2">' . field('phone', 'Phone (shown on the website)', $s['phone'])
            . field('whatsapp', 'WhatsApp number (with 91, digits only)', $s['whatsapp']) . '</div><div class="grid2">' . field('email', 'Email', $s['email'])
            . field('hours', 'Opening hours', $s['hours']) . '</div><div><button>Save shop details</button></div></div>') . '</div>';
    } elseif ($tab === 'cats') {
        $rows = '';
        foreach (array_merge($c['categories'], [['name' => '', 'desc' => '', 'icon' => '🎁', 'tag' => 'kids', 'color' => '#eeeeee']]) as $i => $x) {
            $new = $x['name'] === '';
            $rows .= '<fieldset><legend>' . ($new ? '+ Add new category' : h($x['icon'] . ' ' . $x['name'])) . '</legend>'
                . '<div class="row"><label>Icon<input name="icon[]" value="' . h($x['icon']) . '" class="sm-in"></label>'
                . '<label>Colour<input type="color" name="color[]" value="' . h($x['color']) . '"></label>'
                . '<label>Order<input type="number" name="order[]" value="' . $i . '" class="sm-in"></label>'
                . '<label>Filter<select name="tag[]"><option value="kids"' . ($x['tag'] === 'kids' ? ' selected' : '') . '>For kids</option>'
                . '<option value="occasion"' . ($x['tag'] === 'occasion' ? ' selected' : '') . '>Occasions</option></select></label></div>'
                . '<div class="grid2"><label>Name<input name="name[]" value="' . h($x['name']) . '"></label>'
                . '<label>Description<input name="desc[]" value="' . h($x['desc']) . '"></label></div>'
                . ($new ? '' : '<label class="chk"><input type="checkbox" name="del[' . $i . ']" value="1"> Delete this category</label>')
                . '</fieldset>';
        }
        echo '<p class="muted">The category cards on the home page (<a href="../" target="_blank">sovamart website</a>).</p>'
            . '<div class="card">' . form('cats', '<div class="stack">' . $rows . '<div><button>Save categories</button></div></div>') . '</div>';
    } elseif ($tab === 'vids') {
        $rows = '';
        foreach (array_merge($c['videos'] ?? [], [['type' => '', 'id' => '', 'title' => '']]) as $i => $x) {
            $new = $x['id'] === '';
            $rows .= '<fieldset><legend>' . ($new ? '+ Add new video' : h($x['title'] !== '' ? $x['title'] : 'Video ' . ($i + 1))) . '</legend>'
                . '<label>Link or file name<input name="src[]" value="' . h($new ? '' : video_src($x)) . '"></label>'
                . '<div class="row"><label>Title (optional)<input name="title[]" value="' . h($x['title']) . '"></label>'
                . '<label>Order<input type="number" name="order[]" value="' . $i . '" class="sm-in"></label></div>'
                . ($new ? '' : '<label class="chk"><input type="checkbox" name="del[' . $i . ']" value="1"> Remove this video</label>')
                . '</fieldset>';
        }
        echo '<p class="muted">Show your CapCut videos on the <a href="../#videos" target="_blank">website</a>. Paste a YouTube / YouTube Shorts link, an Instagram reel link, '
            . 'or the file name of an MP4 in the <b>assets/videos/</b> folder of the GitHub repo (e.g. diwali-decor.mp4). '
            . 'Vertical (9:16) videos look best. The section stays hidden while the list is empty.</p>'
            . '<div class="card">' . form('vids', '<div class="stack">' . $rows . '<div><button>Save videos</button></div></div>') . '</div>';
    } elseif ($tab === 'log') {
        echo '<div class="card"><p class="muted" style="margin-top:0">The last 2000 admin actions. The code identifies a device without storing its IP address.</p><div class="scroll-x"><table class="table log"><tr><th>Time</th><th>Action</th><th>Device</th></tr>';
        foreach (read_json('audit-log.json', []) as $r) echo '<tr><td>' . h(date('d M Y, H:i', strtotime($r['t']))) . '</td><td>' . h($r['what']) . '</td><td class="muted">' . h($r['ip']) . '</td></tr>';
        echo '</table></div></div>';
    } elseif ($tab === 'pw') {
        echo '<div class="card" style="max-width:480px">' . form('pw', '<div class="stack">' . pw('old', 'Current password') . pw('p', 'New password (10+ characters)') . pw('p2', 'Repeat new password') . '<div><button>Change password</button></div></div>') . '</div>';
    } elseif ($tab === 'otp') {
        $o = read_json('otp.json', []) + ['on' => false, 'apiKey' => '', 'authDomain' => '', 'projectId' => ''];
        echo '<div class="card" style="max-width:820px"><p style="margin-top:0">' . ($o['on'] && otp_conf() ? '<span class="pill done">ON</span>' : '<span class="pill grey">OFF</span>')
            . ' When switched on, buyers must enter a 6-digit code sent by SMS (Firebase Phone Auth) before they can open a phone-required catalogue or send an order.</p>'
            . '<ol class="muted"><li>Firebase console → your project → Build → Authentication → Sign-in method → enable <b>Phone</b>.</li>'
            . '<li>Authentication → Settings → Authorized domains → add this website\'s domain.</li>'
            . '<li>Authentication → Settings → SMS region policy → <b>Allow</b> only India, Nepal, Bhutan, Bangladesh (stops SMS fraud).</li>'
            . '<li>Upgrade the project to the Blaze plan (SMS are paid per message).</li>'
            . '<li>Project settings → Your apps → Web app → copy <code>apiKey</code>, <code>authDomain</code> and <code>projectId</code> below.</li></ol>'
            . '<p class="muted">These three values are public (every visitor\'s browser receives them); they are not passwords.</p>'
            . form('otp', '<div class="stack">' . field('apiKey', 'apiKey', $o['apiKey']) . '<div class="grid2">' . field('authDomain', 'authDomain (e.g. your-project.firebaseapp.com)', $o['authDomain'])
            . field('projectId', 'projectId', $o['projectId']) . '</div>'
            . '<label class="chk"><input type="checkbox" name="on" value="1"' . ($o['on'] ? ' checked' : '') . '> Require SMS code (OTP)</label><div><button>Save</button></div></div>') . '</div>';
    } else { // enquiries from the home page form
        echo '<div class="toolbar"><a class="btn ghost" href="?export=csv">Download CSV</a></div><div class="enq-list">';
        if (!$enq) echo '<div class="card empty"><b>No enquiries yet</b>Messages sent from the form on the home page appear here.</div>';
        foreach ($enq as $e) {
            $wa = 'https://wa.me/' . preg_replace('/\D/', '', strlen(preg_replace('/\D/', '', $e['phone'])) === 10 ? '91' . $e['phone'] : $e['phone']);
            echo '<div class="order' . ($e['done'] ? ' cancelled' : '') . '"><div class="order-top"><b>' . h($e['name']) . '</b>'
                . ($e['done'] ? '<span class="pill done">Done</span>' : '<span class="pill new">New</span>') . '<span class="grow"></span>'
                . '<small class="muted">' . h(date('d M Y, H:i', strtotime($e['time']))) . '</small></div>'
                . '<p><a href="tel:' . h($e['phone']) . '">' . h($e['phone']) . '</a> · Looking for: <b>' . h($e['item']) . '</b></p>'
                . ($e['msg'] !== '' ? '<p>' . nl2br(h($e['msg'])) . '</p>' : '')
                . '<div class="order-actions"><a class="btn sm" href="' . h($wa) . '" target="_blank" rel="noopener">WhatsApp</a>'
                . form('enq', '<input type="hidden" name="id" value="' . h($e['id']) . '"><button class="sm ghost">' . ($e['done'] ? 'Mark as new' : 'Mark as done') . '</button>', true)
                . form('enq', '<input type="hidden" name="id" value="' . h($e['id']) . '"><input type="hidden" name="do" value="delete"><button class="link danger" data-confirm="Delete this enquiry?">Delete</button>', true)
                . '</div></div>';
        }
        echo '</div>';
    }
}, $err, $ok, $tab);

// ---- Appearance: colours, shop name and logo of the online catalogue ----
function look_tab(): void {
    $t = theme();
    $presets = ['Night blue' => ['#2a333b', '#1f262b', '#506fd4', '#2f5ec6'], 'Clean white' => ['#f6f7fb', '#ffffff', '#3b5bdb', '#1c7ed6'],
        'Forest green' => ['#1e2b24', '#14201a', '#2f9e44', '#2b8a3e'], 'Royal maroon' => ['#2d1b24', '#21121a', '#c2255c', '#a61e4d'],
        'Sunny orange' => ['#fff8f0', '#ffffff', '#f76707', '#e8590c'], 'Purple' => ['#241f35', '#1a1628', '#7048e8', '#6741d9']];
    $pb = '';
    foreach ($presets as $n => [$pg, $hd, $pr, $pc]) $pb .= '<button type="button" class="preset" data-preset="' . h("$pg,$hd,$pr,$pc") . '"><span class="sw"><i style="background:' . $pg . '"></i><i style="background:' . $hd . '"></i><i style="background:' . $pr . '"></i></span>' . h($n) . '</button>';
    $col = fn($k, $l, $d) => '<label><input type="color" name="' . $k . '" value="' . h($t[$k]) . '" data-var="' . $k . '"><span>' . $l . '<small class="muted">' . $d . '</small></span></label>';
    $logo = $t['logo'] ? img_url($t['logo']) : '../assets/favicon.svg';
    $form = '<div class="stack"><div class="card"><h2>Ready-made themes</h2><div class="presets">' . $pb . '</div></div>'
        . '<div class="card"><h2>Colours</h2><div class="colors">' . $col('page', 'Background', 'Page behind the products') . $col('header', 'Top bar', 'Header on catalogue pages')
        . $col('primary', 'Buttons', '“Add to list”, order bar') . $col('price', 'Price', 'Product prices') . '</div></div>'
        . '<div class="card"><h2>Shop name &amp; logo</h2><div class="stack"><label>Shop name (shown on the catalogue)<input name="name" value="' . h($t['name']) . '" maxlength="40" data-name></label>'
        . '<div class="row"><img src="' . h($logo) . '" alt="" class="th" style="width:64px;height:64px;background:#fff;border:1px solid var(--line);object-fit:contain" data-logo-prev>'
        . '<label style="flex:1">New logo (square JPG, PNG or WebP)<input type="file" name="logo" accept="image/jpeg,image/png,image/webp" data-logo></label></div>'
        . ($t['logo'] ? '<label class="chk"><input type="checkbox" name="nologo" value="1"> Use the default logo again</label>' : '') . '</div></div>'
        . '<div class="savebar"><button>Save appearance</button><a class="btn ghost" href="../catalogue/" target="_blank">Open catalogue ↗</a></div></div>';
    $prev = '<div class="phone-prev" id="pv"><div class="pv-bar">← Toys below ₹200</div><div class="pv-co"><img src="' . h($logo) . '" alt="" data-logo-img><b data-name-out>' . h($t['name']) . '</b><small>11 catalogues</small></div>'
        . '<div class="pv-search">Search for products</div><div class="pv-grid"><div><i></i><p>Bubble wand</p><b>₹49</b></div><div><i></i><p>Pull-back car</p><b>₹99</b></div></div>'
        . '<div class="pv-btn">2 items · ₹148 · Review list →</div></div><p class="muted" style="text-align:center">Live preview</p>';
    echo '<form method="post" enctype="multipart/form-data"><input type="hidden" name="csrf" value="' . h($_SESSION['csrf']) . '"><input type="hidden" name="a" value="theme">'
        . '<div class="editor"><div>' . $form . '</div><div class="sticky">' . $prev . '</div></div></form>';
}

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
function icon(string $n): string {
    $p = ['dash' => '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
        'orders' => '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>',
        'products' => '<path d="M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z"/><path d="M3.3 7 12 12l8.7-5M12 22V12"/>',
        'catalogues' => '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15z"/><path d="M6.5 17A2.5 2.5 0 0 0 4 19.5 2.5 2.5 0 0 0 6.5 22H20v-5"/>',
        'leads' => '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
        'enq' => '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
        'look' => '<circle cx="13.5" cy="6.5" r="1.5"/><circle cx="17.5" cy="10.5" r="1.5"/><circle cx="8.5" cy="7.5" r="1.5"/><circle cx="6.5" cy="12.5" r="1.5"/><path d="M12 2a10 10 0 0 0 0 20c1 0 1.6-.8 1.6-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7H16a6 6 0 0 0 6-6c0-4.4-4.5-8.2-10-8.2z"/>',
        'shop' => '<path d="M3 9l1-5h16l1 5M3 9h18v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM9 21v-6h6v6"/>',
        'cats' => '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
        'vids' => '<rect x="2" y="5" width="15" height="14" rx="2"/><path d="m17 10 5-3v10l-5-3z"/>',
        'otp' => '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>',
        'pw' => '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
        'log' => '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>'];
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' . ($p[$n] ?? '') . '</svg>';
}
function page($title, $body, $err = '', $ok = '', $tab = null) {
    $t = theme(); $logo = $t['logo'] ? img_url($t['logo']) : '../assets/favicon.svg';
    ?><!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title><?= h($title) ?> · <?= h($t['name']) ?> admin</title><link rel="icon" href="../assets/favicon.svg">
<link rel="stylesheet" href="admin.css?v=3"><script src="admin.js?v=2" defer></script></head><body>
<?php if ($tab === null) { // login and first-run setup ?>
<div class="login"><div class="card"><div class="brand"><img src="<?= h($logo) ?>" alt=""><?= h($t['name']) ?> admin</div><h1><?= h($title) ?></h1>
<?php if ($err) echo '<p class="msg err" role="alert">' . h($err) . '</p>'; $r = $body(); if (is_string($r)) echo $r; ?></div></div></body></html><?php exit; }
    $orders = read_json('orders.json', []); $newO = count(array_filter($orders, fn($o) => ($o['status'] ?? 'new') === 'new'));
    $newE = count(array_filter(read_json('enquiries.json', []), fn($e) => !$e['done']));
    $groups = ['' => ['dash' => 'Dashboard'], 'Shop' => ['orders' => 'Orders', 'products' => 'Products', 'catalogues' => 'Catalogues', 'leads' => 'Leads'],
        'Website' => ['enq' => 'Enquiries', 'look' => 'Appearance', 'shop' => 'Shop details', 'cats' => 'Home categories', 'vids' => 'Videos'],
        'Settings' => ['otp' => 'SMS OTP', 'pw' => 'Password', 'log' => 'Activity log']];
    $badge = ['orders' => $newO, 'enq' => $newE];
    ?><div class="app"><aside class="side" id="side"><a class="brand" href="./"><img src="<?= h($logo) ?>" alt=""><?= h($t['name']) ?></a>
<?php foreach ($groups as $g => $items) { if ($g) echo '<h4>' . h($g) . '</h4>';
        foreach ($items as $k => $l) echo '<a class="nav' . ($tab === $k ? ' on' : '') . '" href="?tab=' . $k . '">' . icon($k) . h($l) . (!empty($badge[$k]) ? '<span class="count">' . (int)$badge[$k] . '</span>' : '') . '</a>'; } ?>
<h4>Links</h4><a class="nav" href="../catalogue/" target="_blank" rel="noopener"><?= icon('catalogues') ?>Open catalogue ↗</a><a class="nav" href="../" target="_blank" rel="noopener"><?= icon('shop') ?>Open website ↗</a>
</aside><div class="main"><header class="top"><button class="menu-btn" id="menu-btn" aria-label="Menu"><svg viewBox="0 0 24 24"><path d="M3 6h18M3 12h18M3 18h18"/></svg></button>
<h1><?= h($title) ?></h1><span class="grow"></span><a class="btn ghost sm view-cat" href="../catalogue/" target="_blank" rel="noopener">View catalogue ↗</a>
<?= form('logout', '<button class="sm ghost">Log out</button>', true) ?></header><div class="content">
<?php if ($err) echo '<p class="msg err" role="alert">' . h($err) . '</p>'; if ($ok) echo '<p class="msg ok" role="status">' . h($ok) . '</p>'; $r = $body(); if (is_string($r)) echo $r; ?>
</div></div></div></body></html><?php
    exit;
}
