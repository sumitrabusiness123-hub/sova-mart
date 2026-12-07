<?php
// Admin dashboard pages for the online catalogue: dashboard, orders, products (with photos), catalogues and leads.
// Included by admin/index.php after login and CSRF checks.
if (!defined('DATA_DIR')) { http_response_code(404); exit; }

const ORDER_STATUS = ['new' => 'New', 'confirmed' => 'Confirmed', 'done' => 'Delivered', 'cancelled' => 'Cancelled'];

function cat_store_cats(): array { return catalogues(); }
function cat_store_products(): array { return products(); }
function cat_is_demo(): bool { return read_json('products.json', null) === null && read_json('catalogues.json', null) === null; }
function upload_one(string $field): ?string { // one uploaded photo → stored image name, null if none, throws if unreadable
    $f = $_FILES[$field] ?? null;
    if (!$f || ($f['error'] ?? 4) === UPLOAD_ERR_NO_FILE) return null;
    $img = ($f['error'] === UPLOAD_ERR_OK && is_uploaded_file($f['tmp_name'])) ? save_image($f['tmp_name']) : null;
    if (!$img) throw new RuntimeException('The picture could not be read. Use a JPG, PNG or WebP file under 10 MB.');
    return $img;
}

// Handles POST actions starting with "cat_". Returns a success message or throws on error.
function catalog_post(string $a): string {
    $cats = cat_store_cats(); $prods = cat_store_products();
    $save = function () use (&$cats, &$prods) { write_json('catalogues.json', array_values($cats)); write_json('products.json', array_values($prods)); };
    $catIdx = function (string $id) use (&$cats) { foreach ($cats as $i => $c) if ($c['id'] === $id) return $i; return null; };

    if ($a === 'cat_catone') { // add or edit one catalogue
        $id = (string)($_POST['id'] ?? ''); $i = $id !== '' ? $catIdx($id) : null;
        $title = trim(mb_substr((string)($_POST['title'] ?? ''), 0, 80));
        if ($title === '') throw new RuntimeException('Catalogue name is required.');
        $c = $i !== null ? $cats[$i] : ['id' => 'c' . new_id(4), 'slug' => '', 'order' => count($cats), 'cover' => null];
        if ($c['slug'] === '') { $slug = slugify($title); $base = $slug; $n = 2; $used = array_column($cats, 'slug');
            while (in_array($slug, $used, true)) $slug = $base . '-' . $n++; $c['slug'] = $slug; }
        $c['title'] = $title; $c['gated'] = !empty($_POST['gated']); $c['hidden'] = !empty($_POST['hidden']);
        if (!empty($_POST['nocover']) && !empty($c['coverimg'])) { delete_image($c['coverimg']); unset($c['coverimg']); }
        $img = upload_one('cover');
        if ($img) { if (!empty($c['coverimg'])) delete_image($c['coverimg']); $c['coverimg'] = $img; }
        if ($i !== null) $cats[$i] = $c; else $cats[] = $c;
        $save(); admin_log(($i === null ? 'Added' : 'Edited') . ' catalogue "' . $title . '"');
        header('Location: ?tab=catalogues&done=cat'); exit;
    }
    if ($a === 'cat_catmove') {
        $i = $catIdx((string)($_POST['id'] ?? '')); $j = $i === null ? null : $i + (($_POST['dir'] ?? '') === 'up' ? -1 : 1);
        if ($i !== null && isset($cats[$j])) { [$cats[$i], $cats[$j]] = [$cats[$j], $cats[$i]]; foreach ($cats as $k => &$c) $c['order'] = $k; unset($c); $save(); }
        return 'Order changed.';
    }
    if ($a === 'cat_catdel') {
        $i = $catIdx($id = (string)($_POST['id'] ?? ''));
        if ($i === null) return '';
        $title = $cats[$i]['title']; if (!empty($cats[$i]['coverimg'])) delete_image($cats[$i]['coverimg']);
        array_splice($cats, $i, 1);
        foreach ($prods as &$p) $p['cats'] = array_values(array_diff($p['cats'] ?? [], [$id])); unset($p);
        $save(); admin_log('Deleted catalogue "' . $title . '"');
        return 'Catalogue deleted. Its products are kept.';
    }
    if ($a === 'cat_product') {
        $id = (string)($_POST['id'] ?? ''); $do = $_POST['do'] ?? '';
        $idx = null; foreach ($prods as $i => $p) if ($p['id'] === $id) $idx = $i;
        if ($do === 'delete') {
            if ($idx !== null) { foreach ($prods[$idx]['imgs'] ?? [] as $f) delete_image($f); $name = $prods[$idx]['name']; array_splice($prods, $idx, 1);
                $save(); admin_log('Deleted product "' . $name . '"'); }
            return 'Product deleted.';
        }
        if ($do === 'stock') {
            $st = in_array($_POST['stock'] ?? '', ['in', 'out', 'hidden'], true) ? $_POST['stock'] : 'in';
            if ($idx !== null) { $prods[$idx]['stock'] = $st; $save(); admin_log('Stock of "' . $prods[$idx]['name'] . '" → ' . $st); }
            return 'Stock updated.';
        }
        if ($do === 'duplicate') {
            if ($idx === null) return '';
            $copy = $prods[$idx]; $copy['id'] = 'p' . new_id(5); $copy['name'] = mb_substr($copy['name'] . ' (copy)', 0, 120);
            $copy['imgs'] = array_values(array_filter($copy['imgs'] ?? [], fn($f) => str_starts_with($f, 'demo:'))); // photos belong to one product
            $copy['stock'] = 'hidden'; $copy['created'] = date('c');
            array_splice($prods, $idx + 1, 0, [$copy]); $save(); admin_log('Duplicated product "' . $prods[$idx]['name'] . '"');
            header('Location: ?tab=products&edit=' . rawurlencode($copy['id']) . '&dup=1'); exit;
        }
        $name = trim(mb_substr($_POST['name'] ?? '', 0, 120));
        if ($name === '') throw new RuntimeException('Product name is required.');
        $price = round((float)($_POST['price'] ?? 0), 2); $mrp = round((float)($_POST['mrp'] ?? 0), 2);
        if ($price <= 0) throw new RuntimeException('Price must be more than 0.');
        $validCats = array_column($cats, 'id');
        $p = $idx !== null ? $prods[$idx] : ['id' => 'p' . new_id(5), 'imgs' => [], 'created' => date('c')];
        // Keep existing photos in the chosen order, delete the ones marked for removal.
        $keep = [];
        foreach ($p['imgs'] as $i => $f) {
            if (!empty($_POST['delimg'][$i])) { delete_image($f); continue; }
            $keep[] = ['f' => $f, 'o' => (int)($_POST['imgorder'][$i] ?? $i)];
        }
        usort($keep, fn($x, $y) => $x['o'] <=> $y['o']);
        $imgs = array_column($keep, 'f'); $bad = 0;
        foreach ($_FILES['photos']['tmp_name'] ?? [] as $k => $tmp) {
            if (count($imgs) >= 10) break;
            if (($_FILES['photos']['error'][$k] ?? 1) !== UPLOAD_ERR_OK || !is_uploaded_file($tmp)) { if (($_FILES['photos']['error'][$k] ?? 4) !== UPLOAD_ERR_NO_FILE) $bad++; continue; }
            $f = save_image($tmp); $f ? $imgs[] = $f : $bad++;
        }
        $p = array_merge($p, ['name' => $name, 'price' => $price, 'mrp' => $mrp > $price ? $mrp : 0,
            'desc' => trim(mb_substr($_POST['desc'] ?? '', 0, 2000)),
            'stock' => in_array($_POST['stock'] ?? '', ['in', 'out', 'hidden'], true) ? $_POST['stock'] : 'in',
            'cats' => array_values(array_intersect($_POST['cats'] ?? [], $validCats)), 'imgs' => $imgs, 'updated' => date('c')]);
        $oldPrice = $idx !== null ? (float)$prods[$idx]['price'] : null;
        if ($idx !== null) $prods[$idx] = $p; else array_unshift($prods, $p);
        admin_log(($oldPrice === null ? 'Added' : 'Edited') . ' product "' . $name . '"' . ($oldPrice !== null && $oldPrice != $price ? " (price $oldPrice → $price)" : ''));
        $save();
        if (($_POST['after'] ?? '') === 'new') { header('Location: ?tab=products&edit=new&saved=1' . ($bad ? '&bad=' . $bad : '')); exit; }
        header('Location: ?tab=products&edit=' . rawurlencode($p['id']) . '&done=prod' . ($bad ? '&bad=' . $bad : '')); exit;
    }
    if ($a === 'cat_cleardemo') {
        $prods = array_values(array_filter($prods, fn($p) => !str_starts_with($p['id'], 'd') || !str_starts_with($p['imgs'][0] ?? '', 'demo:')));
        $save(); admin_log('Removed demo products');
        return 'Demo products removed. Your catalogues are kept.';
    }
    if ($a === 'cat_restoredemo') { // bring back the sample products (and their catalogues) that are missing
        $demo = demo_seed(); $have = array_column($prods, 'id'); $haveC = array_column($cats, 'id'); $added = 0;
        foreach ($demo['catalogues'] as $c) if (!in_array($c['id'], $haveC, true)) { $c['order'] = count($cats); $cats[] = $c; }
        foreach ($demo['products'] as $p) if (!in_array($p['id'], $have, true)) { $prods[] = $p; $added++; }
        $save(); admin_log("Restored $added demo products");
        return "$added demo products added back.";
    }
    if ($a === 'cat_order') {
        $no = (string)($_POST['no'] ?? ''); $del = ($_POST['do'] ?? '') === 'delete';
        $st = $_POST['status'] ?? '';
        update_json('orders.json', [], function (&$orders) use ($no, $del, $st) {
            if ($del) $orders = array_values(array_filter($orders, fn($o) => $o['no'] !== $no));
            else foreach ($orders as &$o) if ($o['no'] === $no)
                $o['status'] = isset(ORDER_STATUS[$st]) ? $st : (($o['status'] ?? 'new') === 'done' ? 'new' : 'done');
            unset($o);
        });
        admin_log(($del ? 'Deleted' : 'Changed status of') . " order $no" . (!$del && isset(ORDER_STATUS[$st]) ? ' → ' . ORDER_STATUS[$st] : ''));
        return 'Order updated.';
    }
    if ($a === 'cat_lead') {
        $ph = (string)($_POST['phone'] ?? '');
        update_json('leads.json', [], function (&$leads) use ($ph) { $leads = array_values(array_filter($leads, fn($l) => $l['phone'] !== $ph)); });
        admin_log('Deleted a lead');
        return 'Lead deleted.';
    }
    return '';
}

function catalog_csv(string $what): void {
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="sovamart-' . $what . '.csv"');
    $o = fopen('php://output', 'w'); fwrite($o, "\xEF\xBB\xBF");
    $safe = fn($row) => array_map(fn($v) => preg_match('/^[=+\-@]/', (string)$v) ? "'" . $v : $v, $row);
    if ($what === 'orders') {
        fputcsv($o, ['Order', 'Time', 'Name', 'Phone', 'Items', 'Total', 'Note', 'Status']);
        foreach (read_json('orders.json', []) as $r) fputcsv($o, $safe([$r['no'], $r['time'], $r['name'], $r['phone'],
            implode('; ', array_map(fn($l) => $l['name'] . ' x' . $l['qty'], $r['lines'])), $r['total'], $r['note'], ORDER_STATUS[$r['status'] ?? 'new'] ?? $r['status']]));
    } else {
        fputcsv($o, ['Phone', 'Name', 'First visit', 'Last visit', 'Visits', 'First catalogue']);
        foreach (read_json('leads.json', []) as $r) fputcsv($o, $safe([$r['phone'], $r['name'], $r['first'], $r['last'], $r['visits'], $r['catalogue'] ?? '']));
    }
    exit;
}

function money_in(float $n): string { return '₹' . number_format($n, $n == floor($n) ? 0 : 2); }
function thumb(string $f, string $cls = 'th'): string {
    if (str_starts_with($f, 'demo:')) { [, $e, $c] = array_pad(explode(':', $f), 3, '#eee'); return '<span class="' . $cls . '" style="background:' . h(preg_match('/^#[0-9a-f]{3,6}$/i', $c) ? $c : '#eee') . '">' . h($e) . '</span>'; }
    return '<img class="' . $cls . '" src="' . h(img_url($f)) . '" alt="" loading="lazy">';
}
function wa_link(string $phone): string { return 'https://wa.me/' . preg_replace('/\D/', '', $phone); }
function status_pill(string $s): string { return '<span class="pill ' . h($s) . '">' . h(ORDER_STATUS[$s] ?? $s) . '</span>'; }
function stock_pill(string $s): string { return $s === 'in' ? '<span class="pill done">In stock</span>' : ($s === 'out' ? '<span class="pill red">Out of stock</span>' : '<span class="pill grey">Hidden</span>'); }
function hidden_csrf(string $a): string { return '<input type="hidden" name="csrf" value="' . h($_SESSION['csrf']) . '"><input type="hidden" name="a" value="' . h($a) . '">'; }
function head_bar(string $right, string $left = ''): string { return '<div class="page-head"><div class="grow">' . $left . '</div>' . $right . '</div>'; }
function demo_banner(array $prods): string {
    if (!$prods) return '<div class="card empty"><b>No products yet</b>Add your first product with photos, or load the sample products to see how the catalogue looks.'
        . '<div class="row" style="justify-content:center;margin-top:14px"><a class="btn" href="?tab=products&amp;edit=new">+ Add product</a>'
        . form('cat_restoredemo', '<button class="ghost" data-confirm="Add the 26 sample (demo) products back to the catalogue?">Load sample products</button>', true) . '</div></div>';
    if (array_filter($prods, fn($p) => str_starts_with($p['imgs'][0] ?? '', 'demo:')))
        return '<p class="msg note">The catalogue shows <b>sample products</b> (emoji pictures). Add your own products, then remove the samples. '
            . form('cat_cleardemo', '<button class="link danger" data-confirm="Remove all sample products?">Remove sample products</button>', true) . '</p>';
    return '';
}

function catalog_tab(string $tab, array $enq = []): void {
    $cats = cat_store_cats(); $prods = cat_store_products();
    $count = []; foreach ($prods as $p) foreach ($p['cats'] ?? [] as $c) $count[$c] = ($count[$c] ?? 0) + 1;

    // ---------------- Dashboard ----------------
    if ($tab === 'dash') {
        $orders = read_json('orders.json', []); $leads = read_json('leads.json', []);
        $today = date('Y-m-d'); $month = date('Y-m'); $live = fn($o) => ($o['status'] ?? 'new') !== 'cancelled';
        $oToday = array_filter($orders, fn($o) => substr($o['time'], 0, 10) === $today && $live($o));
        $oMonth = array_filter($orders, fn($o) => substr($o['time'], 0, 7) === $month && $live($o));
        $new = count(array_filter($orders, fn($o) => ($o['status'] ?? 'new') === 'new'));
        $leadsWeek = count(array_filter($leads, fn($l) => strtotime($l['first']) > time() - 7 * 86400));
        $inStock = count(array_filter($prods, fn($p) => ($p['stock'] ?? 'in') === 'in'));
        $stat = fn($label, $val, $sub, $href, $hl = false) => '<a class="stat' . ($hl ? ' hl' : '') . '" href="' . $href . '"><span>' . $label . '</span><b>' . $val . '</b><small>' . $sub . '</small></a>';
        echo '<div class="stats">' . $stat('Sales this month', money_in(array_sum(array_column($oMonth, 'total'))), count($oMonth) . (count($oMonth) === 1 ? ' order' : ' orders'), '?tab=orders', true)
            . $stat('Orders today', count($oToday), money_in(array_sum(array_column($oToday, 'total'))), '?tab=orders')
            . $stat('New orders', $new, 'waiting for you', '?tab=orders&amp;st=new')
            . $stat('New leads', $leadsWeek, 'last 7 days · ' . count($leads) . ' total', '?tab=leads')
            . $stat('Products', count($prods), $inStock . ' in stock', '?tab=products')
            . $stat('Catalogues', count($cats), count(array_filter($cats, fn($c) => empty($c['hidden']))) . ' visible', '?tab=catalogues') . '</div>';
        echo demo_banner($prods);
        // orders per day, last 14 days
        $days = []; for ($i = 13; $i >= 0; $i--) $days[date('Y-m-d', strtotime("-$i days"))] = 0;
        foreach ($orders as $o) { $d = substr($o['time'], 0, 10); if (isset($days[$d]) && $live($o)) $days[$d] += (float)$o['total']; }
        $max = max(1, max($days)); $bars = '';
        foreach ($days as $d => $v) $bars .= '<div title="' . h(date('d M', strtotime($d)) . ': ' . money_in($v)) . '"><i class="' . ($v ? 'has' : '') . '" style="height:' . max(2, round($v / $max * 100)) . '%"></i><small>' . date('j', strtotime($d)) . '</small></div>';
        $recent = '';
        foreach (array_slice($orders, 0, 6) as $o) $recent .= '<tr><td><b>' . h($o['no']) . '</b><br><small class="muted">' . h(date('d M, H:i', strtotime($o['time']))) . '</small></td><td>' . h($o['name'])
            . '</td><td>' . money_in((float)$o['total']) . '</td><td>' . status_pill($o['status'] ?? 'new') . '</td></tr>';
        // best sellers
        $sold = []; foreach ($orders as $o) if ($live($o)) foreach ($o['lines'] as $l) $sold[$l['name']] = ($sold[$l['name']] ?? 0) + $l['qty'];
        arsort($sold); $best = '';
        foreach (array_slice($sold, 0, 5, true) as $n => $q) $best .= '<tr><td>' . h($n) . '</td><td style="text-align:right"><b>' . (int)$q . '</b> sold</td></tr>';
        $openEnq = count(array_filter($enq, fn($e) => !$e['done']));
        echo '<div class="dash"><div class="card"><div class="card-head"><h2>Sales · last 14 days</h2><small class="muted">' . money_in(array_sum($days)) . '</small></div><div class="chart">' . $bars . '</div></div>'
            . '<div class="card"><h2>Quick actions</h2><div class="quick"><a href="?tab=products&amp;edit=new"><i>' . icon('plus') . '</i>Add a product</a><a href="?tab=catalogues&amp;edit=new"><i>' . icon('catalogues') . '</i>New catalogue</a>'
            . '<a href="?tab=look"><i>' . icon('look') . '</i>Change colours &amp; logo</a><a href="?tab=enq"><i>' . icon('enq') . '</i>Enquiries' . ($openEnq ? ' <span class="pill new">' . $openEnq . ' new</span>' : '') . '</a></div></div>'
            . '<div class="card"><div class="card-head"><h2>Recent orders</h2><a href="?tab=orders">View all →</a></div>'
            . ($recent ? '<div class="scroll-x"><table class="table"><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th></tr>' . $recent . '</table></div>' : '<p class="muted">No orders yet. Orders sent from the catalogue appear here.</p>') . '</div>'
            . '<div class="card"><h2>Best sellers</h2>' . ($best ? '<table class="table">' . $best . '</table>' : '<p class="muted">Shown after your first orders.</p>') . '</div></div>';
        return;
    }

    // ---------------- Catalogues ----------------
    if ($tab === 'catalogues') {
        $byId = []; foreach ($prods as $p) $byId[$p['id']] = $p;
        $cover = function ($c) use ($prods) {
            if (!empty($c['coverimg'])) return thumb($c['coverimg'], '');
            foreach ($prods as $p) if (in_array($c['id'], $p['cats'] ?? [], true) && !empty($p['imgs'])) return thumb($p['imgs'][0], '');
            return '<span>▤</span>';
        };
        $edit = $_GET['edit'] ?? '';
        if ($edit !== '') {
            $c = ['id' => '', 'title' => '', 'gated' => false, 'hidden' => false, 'slug' => ''];
            foreach ($cats as $x) if ($x['id'] === $edit) $c = $x;
            echo head_bar('', '<a href="?tab=catalogues">← All catalogues</a>');
            echo '<form method="post" enctype="multipart/form-data">' . hidden_csrf('cat_catone') . '<input type="hidden" name="id" value="' . h($c['id']) . '">'
                . '<div class="editor"><div class="card stack"><h2>' . ($c['id'] ? 'Edit catalogue' : 'New catalogue') . '</h2>'
                . '<label>Catalogue name<input name="title" value="' . h($c['title']) . '" maxlength="80" required placeholder="e.g. Toys below ₹200"></label>'
                . '<label class="chk"><input type="checkbox" name="gated" value="1"' . (!empty($c['gated']) ? ' checked' : '') . '> Phone number required to view (saves the buyer as a lead)</label>'
                . '<label class="chk"><input type="checkbox" name="hidden" value="1"' . (!empty($c['hidden']) ? ' checked' : '') . '> Hidden from the catalogue page</label>'
                . ($c['slug'] ? '<p class="muted" style="margin:0">Link: <a href="../catalogue/?c=' . h(rawurlencode($c['slug'])) . '" target="_blank">/catalogue/?c=' . h($c['slug']) . '</a></p>' : '')
                . '</div><div class="card stack"><h2>Cover picture</h2><div class="cover-pick" data-cover-prev>' . ($c['id'] ? $cover($c) : '<span>▤</span>') . '</div>'
                . '<label class="drop" data-drop><input type="file" name="cover" accept="image/jpeg,image/png,image/webp" data-single-preview><b>Upload a cover picture</b><small>Without one, the first product photo is used.</small></label>'
                . (!empty($c['coverimg']) ? '<label class="chk"><input type="checkbox" name="nocover" value="1"> Remove the uploaded cover</label>' : '') . '</div></div>'
                . '<div class="savebar"><button>Save catalogue</button><a class="btn ghost" href="?tab=catalogues">Cancel</a></div></form>';
            if ($c['id']) echo '<p>' . form('cat_catdel', '<input type="hidden" name="id" value="' . h($c['id']) . '"><button class="link danger" data-confirm="Delete this catalogue? Its products are kept.">Delete this catalogue</button>', true) . '</p>';
            return;
        }
        echo head_bar('<a class="btn" href="?tab=catalogues&amp;edit=new">+ New catalogue</a>', '<span class="muted">Each catalogue is a tile on <a href="../catalogue/" target="_blank">/catalogue/</a>. Use the arrows to change the order.</span>');
        echo '<div class="cgrid">';
        $n = count($cats);
        foreach ($cats as $i => $c) {
            $mv = fn($dir, $lbl) => form('cat_catmove', '<input type="hidden" name="id" value="' . h($c['id']) . '"><input type="hidden" name="dir" value="' . $dir . '"><button class="sm ghost" aria-label="Move ' . $dir . '">' . $lbl . '</button>', true);
            echo '<div class="ccard"><div class="cv">' . $cover($c) . '</div><div class="cb"><h2>' . h($c['title']) . '</h2><div class="chips">'
                . '<span class="pill">' . ($count[$c['id']] ?? 0) . ' items</span>' . (!empty($c['gated']) ? '<span class="pill new">Phone required</span>' : '')
                . (!empty($c['hidden']) ? '<span class="pill grey">Hidden</span>' : '') . '</div></div><div class="ca">'
                . '<a class="btn sm" href="?tab=catalogues&amp;edit=' . h(rawurlencode($c['id'])) . '">Edit</a>'
                . '<a class="btn sm ghost" href="?tab=products&amp;cat=' . h(rawurlencode($c['id'])) . '">Products</a><span style="flex:1"></span>'
                . ($i > 0 ? $mv('up', '←') : '') . ($i < $n - 1 ? $mv('down', '→') : '') . '</div></div>';
        }
        echo '</div>';
        if (!$cats) echo '<div class="card empty"><b>No catalogues yet</b>Create one to start.</div>';
        return;
    }

    // ---------------- Products ----------------
    if ($tab === 'products') {
        $edit = $_GET['edit'] ?? '';
        if ($edit !== '') {
            $p = ['id' => '', 'name' => '', 'price' => '', 'mrp' => '', 'desc' => '', 'stock' => 'in', 'cats' => [$_GET['cat'] ?? ''], 'imgs' => []];
            foreach ($prods as $x) if ($x['id'] === $edit) $p = $x;
            $slug = ''; foreach ($cats as $c) if (in_array($c['id'], $p['cats'] ?? [], true)) { $slug = $c['slug']; break; }
            echo head_bar($p['id'] && $slug ? '<a class="btn ghost sm" href="../catalogue/?c=' . h(rawurlencode($slug)) . '" target="_blank">View in catalogue ↗</a>' : '', '<a href="?tab=products">← All products</a>');
            if (!empty($_GET['saved'])) echo '<p class="msg ok">Product saved. Add the next one below.</p>';
            if (!empty($_GET['dup'])) echo '<p class="msg ok">Copy made (hidden until you save it as “In stock”). Change the name and add photos.</p>';
            $photos = '';
            foreach ($p['imgs'] as $i => $f) $photos .= '<div class="photo" data-photo>' . thumb($f) . '<input type="hidden" name="imgorder[' . $i . ']" value="' . $i . '" data-order>'
                . '<input type="hidden" name="delimg[' . $i . ']" value="" data-del><div class="tools"><button type="button" data-move="-1" aria-label="Move left" title="Move left">' . icon('left') . '</button>'
                . '<button type="button" data-cover aria-label="Make cover" title="Make cover">' . icon('star') . '</button><button type="button" data-remove aria-label="Remove" title="Remove">' . icon('x') . icon('undo') . '</button>'
                . '<button type="button" data-move="1" aria-label="Move right" title="Move right">' . icon('right') . '</button></div></div>';
            $cb = '';
            foreach ($cats as $c) $cb .= '<label><input type="checkbox" name="cats[]" value="' . h($c['id']) . '"' . (in_array($c['id'], $p['cats'] ?? [], true) ? ' checked' : '') . '> ' . h($c['title']) . '</label>';
            $st = '';
            foreach (['in' => 'In stock', 'out' => 'Out of stock (shown, cannot be ordered)', 'hidden' => 'Hidden'] as $k => $l) $st .= '<option value="' . $k . '"' . (($p['stock'] ?? 'in') === $k ? ' selected' : '') . '>' . $l . '</option>';
            $first = $p['imgs'][0] ?? '';
            echo '<form method="post" enctype="multipart/form-data" id="pform">' . hidden_csrf('cat_product') . '<input type="hidden" name="id" value="' . h($p['id']) . '">'
                . '<div class="editor"><div class="stack"><div class="card stack"><h2>Details</h2>'
                . '<label>Product name<input name="name" value="' . h($p['name']) . '" required maxlength="120" data-pv="name" placeholder="e.g. Remote control racing car"></label>'
                . '<div class="grid2"><label>Selling price (₹)<input type="number" name="price" step="0.01" min="0" value="' . h($p['price']) . '" required data-pv="price"></label>'
                . '<label>MRP (₹, optional, shows % OFF)<input type="number" name="mrp" step="0.01" min="0" value="' . h($p['mrp'] ?: '') . '" data-pv="mrp"></label></div>'
                . '<label>Description<textarea name="desc" rows="5" maxlength="2000" placeholder="Size, age group, colours, battery…">' . h($p['desc'] ?? '') . '</textarea></label>'
                . '<label>Stock<select name="stock">' . $st . '</select></label></div>'
                . '<div class="card stack"><h2>Photos <small class="muted">(up to 10 · the first one is the cover)</small></h2>'
                . ($photos ? '<div class="photos" data-photos>' . $photos . '</div>' : '')
                . '<label class="drop" data-drop><input type="file" name="photos[]" accept="image/jpeg,image/png,image/webp" multiple data-multi-preview><b>Drop photos here or tap to choose</b><small>JPG, PNG or WebP · they are resized automatically</small></label><div class="new-previews" data-new-previews></div></div>'
                . '<div class="card stack"><h2>Show in catalogues</h2><div class="catbox">' . ($cb ?: '<span class="muted">No catalogues yet.</span>') . '</div></div></div>'
                . '<div class="sticky"><div class="pv-wrap"><h2>Preview <small class="muted">· how buyers see it</small></h2><div class="preview-card"><div class="pv-img" data-pv-img>' . ($first ? thumb($first, '') : '📦') . '</div>'
                . '<div class="pv-b"><b data-pv-out="name">' . h($p['name'] ?: 'Product name') . '</b><div class="price"><span data-pv-out="price">' . ($p['price'] ? money_in((float)$p['price']) : '₹0') . '</span><s data-pv-out="mrp">' . (!empty($p['mrp']) ? money_in((float)$p['mrp']) : '') . '</s></div></div></div></div></div></div>'
                . '<div class="savebar"><button>Save product</button>' . ($p['id'] ? '' : '<button class="ghost" name="after" value="new">Save &amp; add another</button>') . '<a class="btn ghost" href="?tab=products">Cancel</a></div></form>';
            if ($p['id'] !== '') echo '<div class="row" style="margin-top:12px">'
                . form('cat_product', '<input type="hidden" name="id" value="' . h($p['id']) . '"><input type="hidden" name="do" value="duplicate"><button class="ghost sm">Duplicate</button>', true)
                . form('cat_product', '<input type="hidden" name="id" value="' . h($p['id']) . '"><input type="hidden" name="do" value="delete"><button class="link danger" data-confirm="Delete this product and its photos?">Delete this product</button>', true) . '</div>';
            return;
        }
        $fc = $_GET['cat'] ?? ''; $q = mb_strtolower(trim($_GET['q'] ?? '')); $fs = $_GET['stock'] ?? '';
        $list = array_values(array_filter($prods, fn($p) => ($fc === '' || in_array($fc, $p['cats'] ?? [], true))
            && ($fs === '' || ($p['stock'] ?? 'in') === $fs) && ($q === '' || str_contains(mb_strtolower($p['name']), $q))));
        $opts = '<option value="">All catalogues</option>';
        foreach ($cats as $c) $opts .= '<option value="' . h($c['id']) . '"' . ($fc === $c['id'] ? ' selected' : '') . '>' . h($c['title']) . ' (' . ($count[$c['id']] ?? 0) . ')</option>';
        $sopt = ''; foreach (['' => 'Any stock', 'in' => 'In stock', 'out' => 'Out of stock', 'hidden' => 'Hidden'] as $k => $l) $sopt .= '<option value="' . $k . '"' . ($fs === $k ? ' selected' : '') . '>' . $l . '</option>';
        echo head_bar('<a class="btn" href="?tab=products&amp;edit=new' . ($fc ? '&amp;cat=' . h(rawurlencode($fc)) : '') . '">+ Add product</a>',
            '<form method="get" class="toolbar" style="margin:0"><input type="hidden" name="tab" value="products"><input type="search" name="q" value="' . h($_GET['q'] ?? '') . '" placeholder="Search products…">'
            . '<select name="cat" data-autosubmit>' . $opts . '</select><select name="stock" data-autosubmit>' . $sopt . '</select><button class="ghost">Filter</button></form>');
        echo demo_banner($prods);
        if ($prods && !$list) echo '<div class="card empty"><b>No products match</b>Try another search or filter.</div>';
        $page = max(0, (int)($_GET['page'] ?? 0)); $names = array_column($cats, 'title', 'id');
        echo '<p class="muted">' . count($list) . ' products</p><div class="pgrid">';
        foreach (array_slice($list, $page * 48, 48) as $p) {
            $s = $p['stock'] ?? 'in'; $id = h($p['id']);
            $next = $s === 'in' ? 'out' : 'in';
            echo '<div class="pcard"><a class="ph" href="?tab=products&amp;edit=' . h(rawurlencode($p['id'])) . '">' . thumb($p['imgs'][0] ?? 'demo:📦:#f1f3f5', '') . stock_pill($s) . '</a>'
                . '<div class="pc"><b>' . h($p['name']) . '</b><span class="price">' . money_in((float)$p['price']) . (!empty($p['mrp']) ? '<s>' . money_in((float)$p['mrp']) . '</s>' : '') . '</span>'
                . '<small class="muted">' . h(implode(', ', array_filter(array_map(fn($c) => $names[$c] ?? '', $p['cats'] ?? [])))) . '</small></div>'
                . '<div class="pa"><a class="btn sm" href="?tab=products&amp;edit=' . h(rawurlencode($p['id'])) . '">Edit</a>'
                . form('cat_product', '<input type="hidden" name="id" value="' . $id . '"><input type="hidden" name="do" value="stock"><input type="hidden" name="stock" value="' . $next . '"><button class="sm ghost">' . ($s === 'in' ? 'Mark out of stock' : 'Mark in stock') . '</button>', true)
                . '</div></div>';
        }
        echo '</div>';
        $qs = fn($pg) => '?tab=products&amp;cat=' . h(rawurlencode($fc)) . '&amp;stock=' . h(rawurlencode($fs)) . '&amp;q=' . h(rawurlencode($_GET['q'] ?? '')) . '&amp;page=' . $pg;
        echo '<p class="row">' . ($page > 0 ? '<a class="btn ghost sm" href="' . $qs($page - 1) . '">← Previous</a>' : '') . (($page + 1) * 48 < count($list) ? ' <a class="btn ghost sm" href="' . $qs($page + 1) . '">Next →</a>' : '') . '</p>';
        return;
    }

    // ---------------- Orders ----------------
    if ($tab === 'orders') {
        $orders = read_json('orders.json', []); $fs = $_GET['st'] ?? ''; $q = mb_strtolower(trim($_GET['q'] ?? ''));
        $n = []; foreach ($orders as $o) $n[$o['status'] ?? 'new'] = ($n[$o['status'] ?? 'new'] ?? 0) + 1;
        $list = array_filter($orders, fn($o) => ($fs === '' || ($o['status'] ?? 'new') === $fs)
            && ($q === '' || str_contains(mb_strtolower($o['no'] . ' ' . $o['name'] . ' ' . $o['phone']), $q)));
        $chips = '<a href="?tab=orders"' . ($fs === '' ? ' class="on"' : '') . '>All ' . count($orders) . '</a>';
        foreach (ORDER_STATUS as $k => $l) $chips .= '<a href="?tab=orders&amp;st=' . $k . '"' . ($fs === $k ? ' class="on"' : '') . '>' . $l . ' ' . ($n[$k] ?? 0) . '</a>';
        echo head_bar('<a class="btn ghost" href="?tab=orders&amp;csv=orders">Download CSV</a>', '<div class="chips">' . $chips . '</div>');
        echo '<form method="get" class="toolbar"><input type="hidden" name="tab" value="orders"><input type="hidden" name="st" value="' . h($fs) . '"><input type="search" name="q" value="' . h($_GET['q'] ?? '') . '" placeholder="Search order no, name or phone…"><button class="ghost">Search</button></form>';
        if (!$list) echo '<div class="card empty"><b>' . ($orders ? 'No orders here' : 'No orders yet') . '</b>Orders sent from the catalogue appear here.</div>';
        foreach (array_slice($list, 0, 200) as $o) {
            $s = $o['status'] ?? 'new';
            $rows = ''; foreach ($o['lines'] as $l) $rows .= '<tr><td>' . h($l['name']) . '</td><td>× ' . (int)$l['qty'] . '</td><td style="text-align:right">' . money_in($l['price'] * $l['qty']) . '</td></tr>';
            $sel = ''; foreach (ORDER_STATUS as $k => $l) $sel .= '<option value="' . $k . '"' . ($s === $k ? ' selected' : '') . '>' . $l . '</option>';
            echo '<div class="order ' . h($s) . '"><div class="order-top"><b>' . h($o['no']) . '</b>' . status_pill($s) . '<span class="grow"></span><small class="muted">' . h(date('d M Y, H:i', strtotime($o['time']))) . '</small></div>'
                . '<div class="order-top" style="margin-top:6px"><span>' . h($o['name']) . ' · <a href="tel:' . h($o['phone']) . '">' . h($o['phone']) . '</a></span></div>'
                . '<div class="scroll-x"><table class="table">' . $rows . '<tr><th colspan="2">Total</th><th style="text-align:right">' . money_in((float)$o['total']) . '</th></tr></table></div>'
                . ($o['note'] !== '' ? '<p class="msg note" style="margin:10px 0 0">Note: ' . nl2br(h($o['note'])) . '</p>' : '')
                . '<div class="order-actions"><a class="btn sm" href="' . h(wa_link($o['phone'])) . '" target="_blank" rel="noopener">WhatsApp customer</a>'
                . form('cat_order', '<input type="hidden" name="no" value="' . h($o['no']) . '"><select name="status" data-autosubmit aria-label="Status">' . $sel . '</select><noscript><button class="sm">Save</button></noscript>', true)
                . '<span class="grow" style="flex:1"></span>'
                . form('cat_order', '<input type="hidden" name="no" value="' . h($o['no']) . '"><input type="hidden" name="do" value="delete"><button class="link danger" data-confirm="Delete this order?">Delete</button>', true) . '</div></div>';
        }
        return;
    }

    // ---------------- Leads ----------------
    if ($tab === 'leads') {
        $leads = read_json('leads.json', []);
        echo head_bar('<a class="btn ghost" href="?tab=leads&amp;csv=leads">Download CSV</a>', '<span class="muted">Phone numbers buyers entered to open a “Phone required” catalogue.</span>');
        if (!$leads) { echo '<div class="card empty"><b>No leads yet</b>Tick “Phone number required” on a catalogue to collect them.</div>'; return; }
        echo '<div class="card scroll-x"><table class="table"><tr><th>Phone</th><th>Name</th><th>First visit</th><th>Last visit</th><th>Visits</th><th></th></tr>';
        foreach ($leads as $l) {
            echo '<tr><td><b>' . h($l['phone']) . '</b></td><td>' . h($l['name'] ?: '—') . '</td><td>' . h(date('d M Y', strtotime($l['first']))) . '</td><td>' . h(date('d M Y, H:i', strtotime($l['last']))) . '</td><td>' . (int)$l['visits'] . '</td>'
                . '<td style="white-space:nowrap"><a class="btn sm" href="' . h(wa_link($l['phone'])) . '" target="_blank" rel="noopener">WhatsApp</a> '
                . form('cat_lead', '<input type="hidden" name="phone" value="' . h($l['phone']) . '"><button class="link danger" data-confirm="Delete this lead?">Delete</button>', true) . '</td></tr>';
        }
        echo '</table></div>';
    }
}
