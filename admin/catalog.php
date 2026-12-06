<?php
// Admin tabs for the online catalogue: catalogues, products (with photos), orders and leads.
// Included by admin/index.php after login and CSRF checks.
if (!defined('DATA_DIR')) { http_response_code(404); exit; }

function cat_store_cats(): array { return catalogues(); }
function cat_store_products(): array { return products(); }
function cat_is_demo(): bool { return read_json('products.json', null) === null && read_json('catalogues.json', null) === null; }

// Handles POST actions starting with "cat_". Returns a success message or throws on error.
function catalog_post(string $a): string {
    $cats = cat_store_cats(); $prods = cat_store_products();
    if ($a === 'cat_cats') {
        $out = []; $slugs = [];
        foreach ($_POST['title'] ?? [] as $i => $t) {
            $t = trim(mb_substr($t, 0, 80)); $id = $_POST['id'][$i] ?? '';
            if ($t === '' || !empty($_POST['del'][$i])) {
                if ($id !== '') foreach ($prods as &$p) $p['cats'] = array_values(array_diff($p['cats'] ?? [], [$id]));
                unset($p); continue;
            }
            $old = null; foreach ($cats as $c) if ($c['id'] === $id) $old = $c;
            $slug = $old['slug'] ?? slugify($t);
            $base = $slug; $n = 2; while (isset($slugs[$slug])) $slug = $base . '-' . $n++;
            $slugs[$slug] = true;
            $out[] = ['id' => $old['id'] ?? 'c' . new_id(4), 'title' => $t, 'slug' => $slug, 'gated' => !empty($_POST['gated'][$i]),
                'hidden' => !empty($_POST['hidden'][$i]), 'order' => (int)($_POST['order'][$i] ?? $i), 'cover' => $old['cover'] ?? null];
        }
        usort($out, fn($x, $y) => $x['order'] <=> $y['order']);
        foreach ($out as $i => &$c) $c['order'] = $i; unset($c);
        write_json('catalogues.json', $out); write_json('products.json', $prods);
        admin_log('Saved catalogues (' . count($out) . ')');
        return 'Catalogues saved.';
    }
    if ($a === 'cat_product') {
        $id = $_POST['id'] ?? '';
        $idx = null; foreach ($prods as $i => $p) if ($p['id'] === $id) $idx = $i;
        if (($_POST['do'] ?? '') === 'delete') {
            if ($idx !== null) { foreach ($prods[$idx]['imgs'] ?? [] as $f) delete_image($f); array_splice($prods, $idx, 1); }
            write_json('products.json', $prods); write_json('catalogues.json', $cats);
            admin_log("Deleted product $id");
            return 'Product deleted.';
        }
        $name = trim(mb_substr($_POST['name'] ?? '', 0, 120));
        if ($name === '') throw new RuntimeException('Product name is required.');
        $price = round((float)($_POST['price'] ?? 0), 2); $mrp = round((float)($_POST['mrp'] ?? 0), 2);
        if ($price <= 0) throw new RuntimeException('Price must be more than 0.');
        $validCats = array_column($cats, 'id');
        $p = $idx !== null ? $prods[$idx] : ['id' => 'p' . new_id(5), 'imgs' => [], 'created' => date('c')];
        // Keep existing photos in the chosen order, delete the ticked ones.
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
        write_json('products.json', $prods); write_json('catalogues.json', $cats);
        return 'Product saved.' . ($bad ? " $bad photo(s) could not be read (use JPG, PNG or WebP)." : '');
    }
    if ($a === 'cat_cleardemo') {
        $prods = array_values(array_filter($prods, fn($p) => !str_starts_with($p['id'], 'd')
            || !str_starts_with($p['imgs'][0] ?? '', 'demo:')));
        write_json('products.json', $prods); write_json('catalogues.json', $cats);
        admin_log('Removed demo products');
        return 'Demo products removed. Your catalogues are kept.';
    }
    if ($a === 'cat_order') {
        $no = (string)($_POST['no'] ?? ''); $del = ($_POST['do'] ?? '') === 'delete';
        update_json('orders.json', [], function (&$orders) use ($no, $del) {
            if ($del) $orders = array_values(array_filter($orders, fn($o) => $o['no'] !== $no));
            else foreach ($orders as &$o) if ($o['no'] === $no) $o['status'] = $o['status'] === 'done' ? 'new' : 'done';
            unset($o);
        });
        admin_log(($del ? 'Deleted' : 'Changed status of') . " order $no");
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
            implode('; ', array_map(fn($l) => $l['name'] . ' x' . $l['qty'], $r['lines'])), $r['total'], $r['note'], $r['status']]));
    } else {
        fputcsv($o, ['Phone', 'Name', 'First visit', 'Last visit', 'Visits', 'First catalogue']);
        foreach (read_json('leads.json', []) as $r) fputcsv($o, $safe([$r['phone'], $r['name'], $r['first'], $r['last'], $r['visits'], $r['catalogue'] ?? '']));
    }
    exit;
}

function money_in(float $n): string { return '₹' . number_format($n, $n == floor($n) ? 0 : 2); }
function thumb(string $f): string {
    if (str_starts_with($f, 'demo:')) { [, $e, $c] = explode(':', $f); return '<span class="th" style="background:' . h($c) . '">' . h($e) . '</span>'; }
    return '<img class="th" src="' . h(img_url($f)) . '" alt="">';
}
function wa_link(string $phone): string { return 'https://wa.me/' . preg_replace('/\D/', '', $phone); }

function catalog_tab(string $tab): void {
    $cats = cat_store_cats(); $prods = cat_store_products();
    echo '<style>.th{width:56px;height:56px;border-radius:8px;object-fit:cover;display:inline-grid;place-items:center;font-size:28px;flex:none;border:1px solid #ece6da}
.prow{display:flex;gap:10px;align-items:center;background:#fff;border:1px solid #ece6da;border-radius:12px;padding:8px;margin-bottom:8px}
.prow div{flex:1;min-width:0}.prow small{color:#5d6478}.grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.cbx{display:flex;flex-wrap:wrap;gap:6px 14px}.cbx label{display:flex;gap:6px;align-items:center;font-weight:400}
.imgs{display:flex;flex-wrap:wrap;gap:10px}.imgs fieldset{padding:6px;gap:4px}.tag{font-size:.75rem;padding:2px 8px;border-radius:999px;background:#eef1f8;color:#2b3a67;margin-left:4px}
.tag.red{background:#fde2e0;color:#922}table{width:100%;border-collapse:collapse;font-size:.9rem}td,th{padding:4px 6px;border-bottom:1px solid #ece6da;text-align:left}</style>';
    if (cat_is_demo() || array_filter($prods, fn($p) => str_starts_with($p['imgs'][0] ?? '', 'demo:'))) {
        echo '<p class="msg" style="background:#fff6dd">The catalogue is showing <b>demo products</b> (emoji pictures). Add your own products, then remove the demo ones. '
            . form('cat_cleardemo', '<button class="link danger" data-confirm="Remove all demo products?">Remove demo products</button>', true) . '</p>';
    }

    if ($tab === 'catalogues') {
        echo '<p class="muted">Each catalogue is a tile on <a href="../catalogue/" target="_blank">/catalogue/</a>. '
            . '“Phone required” shows a phone-number box before buyers can see the products, and saves the number under Leads.</p>';
        $count = []; foreach ($prods as $p) foreach ($p['cats'] ?? [] as $c) $count[$c] = ($count[$c] ?? 0) + 1;
        $rows = '';
        foreach (array_merge($cats, [['id' => '', 'title' => '', 'gated' => false, 'hidden' => false]]) as $i => $c) {
            $new = $c['id'] === '';
            $rows .= '<fieldset><legend>' . ($new ? 'Add new catalogue' : h($c['title']) . ' <span class="tag">' . ($count[$c['id']] ?? 0) . ' items</span>') . '</legend>'
                . '<input type="hidden" name="id[]" value="' . h($c['id']) . '">'
                . '<label>Title<input name="title[]" value="' . h($c['title']) . '" maxlength="80"></label>'
                . '<div class="row"><label>Order<input type="number" name="order[]" value="' . $i . '" class="sm"></label>'
                . '<label class="chk"><input type="checkbox" name="gated[' . $i . ']" value="1"' . (!empty($c['gated']) ? ' checked' : '') . '> Phone required</label>'
                . '<label class="chk"><input type="checkbox" name="hidden[' . $i . ']" value="1"' . (!empty($c['hidden']) ? ' checked' : '') . '> Hidden</label>'
                . ($new ? '' : '<label class="chk"><input type="checkbox" name="del[' . $i . ']" value="1"> Delete</label>') . '</div>'
                . ($new ? '' : '<small class="muted">Link: /catalogue/?c=' . h($c['slug']) . '</small>') . '</fieldset>';
        }
        echo form('cat_cats', $rows . '<button>Save catalogues</button>');
        return;
    }

    if ($tab === 'products') {
        $edit = $_GET['edit'] ?? '';
        if ($edit !== '') {
            $p = ['id' => '', 'name' => '', 'price' => '', 'mrp' => '', 'desc' => '', 'stock' => 'in', 'cats' => [$_GET['cat'] ?? ''], 'imgs' => []];
            foreach ($prods as $x) if ($x['id'] === $edit) $p = $x;
            echo '<p><a href="?tab=products">← All products</a></p>';
            $imgs = '';
            foreach ($p['imgs'] as $i => $f) $imgs .= '<fieldset>' . thumb($f) . '<label>Order<input type="number" name="imgorder[' . $i . ']" value="' . $i . '" class="sm"></label>'
                . '<label class="chk"><input type="checkbox" name="delimg[' . $i . ']" value="1"> Remove</label></fieldset>';
            $cb = '';
            foreach ($cats as $c) $cb .= '<label><input type="checkbox" name="cats[]" value="' . h($c['id']) . '"' . (in_array($c['id'], $p['cats'] ?? [], true) ? ' checked' : '') . '> ' . h($c['title']) . '</label>';
            $st = '';
            foreach (['in' => 'In stock', 'out' => 'Out of stock (shown, cannot be ordered)', 'hidden' => 'Hidden'] as $k => $l) $st .= '<option value="' . $k . '"' . (($p['stock'] ?? 'in') === $k ? ' selected' : '') . '>' . $l . '</option>';
            echo '<form method="post" enctype="multipart/form-data"><input type="hidden" name="csrf" value="' . h($_SESSION['csrf']) . '"><input type="hidden" name="a" value="cat_product"><input type="hidden" name="id" value="' . h($p['id']) . '">'
                . '<label>Product name<input name="name" value="' . h($p['name']) . '" required maxlength="120"></label>'
                . '<div class="grid2"><label>Price (₹)<input type="number" name="price" step="0.01" min="0" value="' . h($p['price']) . '" required></label>'
                . '<label>MRP (₹, optional — shows a discount)<input type="number" name="mrp" step="0.01" min="0" value="' . h($p['mrp'] ?: '') . '"></label></div>'
                . '<label>Description<textarea name="desc" rows="4" maxlength="2000" style="font:inherit;padding:10px;border:1px solid #cfc8ba;border-radius:10px">' . h($p['desc'] ?? '') . '</textarea></label>'
                . '<label>Stock<select name="stock">' . $st . '</select></label>'
                . '<fieldset><legend>Show in catalogues</legend><div class="cbx">' . $cb . '</div></fieldset>'
                . ($imgs ? '<fieldset><legend>Photos (the first one is the cover)</legend><div class="imgs">' . $imgs . '</div></fieldset>' : '')
                . '<label>Add photos (JPG, PNG or WebP, up to 10)<input type="file" name="photos[]" accept="image/jpeg,image/png,image/webp" multiple></label>'
                . '<button>Save product</button></form>';
            if ($p['id'] !== '') echo '<p>' . form('cat_product', '<input type="hidden" name="id" value="' . h($p['id']) . '"><input type="hidden" name="do" value="delete"><button class="link danger" data-confirm="Delete this product?">Delete this product</button>', true) . '</p>';
            return;
        }
        $fc = $_GET['cat'] ?? ''; $q = mb_strtolower(trim($_GET['q'] ?? ''));
        $list = array_values(array_filter($prods, fn($p) => ($fc === '' || in_array($fc, $p['cats'] ?? [], true))
            && ($q === '' || str_contains(mb_strtolower($p['name']), $q))));
        $opts = '<option value="">All catalogues</option>';
        foreach ($cats as $c) $opts .= '<option value="' . h($c['id']) . '"' . ($fc === $c['id'] ? ' selected' : '') . '>' . h($c['title']) . '</option>';
        echo '<p><a class="btn2" href="?tab=products&amp;edit=new' . ($fc ? '&amp;cat=' . h(rawurlencode($fc)) : '') . '">+ Add product</a></p>'
            . '<form method="get" class="row"><input type="hidden" name="tab" value="products"><select name="cat">' . $opts . '</select>'
            . '<input name="q" value="' . h($_GET['q'] ?? '') . '" placeholder="Search name"><button>Filter</button></form><p class="muted">' . count($list) . ' products</p>';
        $page = max(0, (int)($_GET['page'] ?? 0)); $names = array_column($cats, 'title', 'id');
        foreach (array_slice($list, $page * 50, 50) as $p) {
            echo '<div class="prow">' . thumb($p['imgs'][0] ?? 'demo:📦:#eeeeee') . '<div><b>' . h($p['name']) . '</b>'
                . (($p['stock'] ?? 'in') !== 'in' ? '<span class="tag red">' . h($p['stock'] === 'out' ? 'Out of stock' : 'Hidden') . '</span>' : '')
                . '<br><small>' . money_in((float)$p['price']) . ' · ' . h(implode(', ', array_map(fn($c) => $names[$c] ?? '', $p['cats'] ?? []))) . '</small></div>'
                . '<a class="btn2" href="?tab=products&amp;edit=' . h(rawurlencode($p['id'])) . '">Edit</a></div>';
        }
        $qs = fn($pg) => '?tab=products&amp;cat=' . h(rawurlencode($fc)) . '&amp;q=' . h(rawurlencode($_GET['q'] ?? '')) . '&amp;page=' . $pg;
        echo '<p class="row">' . ($page > 0 ? '<a href="' . $qs($page - 1) . '">← Previous</a>' : '') . (($page + 1) * 50 < count($list) ? ' <a href="' . $qs($page + 1) . '">Next →</a>' : '') . '</p>';
        return;
    }

    if ($tab === 'orders') {
        $orders = read_json('orders.json', []);
        echo '<p><a class="btn2" href="?tab=orders&amp;csv=orders">Download CSV</a></p>';
        if (!$orders) echo '<p class="muted">No orders yet. Orders sent from the catalogue appear here.</p>';
        foreach ($orders as $o) {
            $rows = ''; foreach ($o['lines'] as $l) $rows .= '<tr><td>' . h($l['name']) . '</td><td>' . (int)$l['qty'] . '</td><td>' . money_in($l['price'] * $l['qty']) . '</td></tr>';
            echo '<div class="enq' . ($o['status'] === 'done' ? ' done' : '') . '"><b>' . h($o['no']) . '</b> · ' . h($o['name']) . ' · <a href="tel:' . h($o['phone']) . '">' . h($o['phone']) . '</a> · '
                . '<a href="' . h(wa_link($o['phone'])) . '" target="_blank" rel="noopener">WhatsApp</a><br><small>' . h(date('d M Y, H:i', strtotime($o['time']))) . '</small>'
                . '<table><tr><th>Item</th><th>Qty</th><th>Amount</th></tr>' . $rows . '<tr><th colspan="2">Total</th><th>' . money_in((float)$o['total']) . '</th></tr></table>'
                . ($o['note'] !== '' ? '<p>Note: ' . nl2br(h($o['note'])) . '</p>' : '')
                . '<div class="row">' . form('cat_order', '<input type="hidden" name="no" value="' . h($o['no']) . '"><button class="link">' . ($o['status'] === 'done' ? 'Mark as new' : 'Mark as done') . '</button>', true)
                . form('cat_order', '<input type="hidden" name="no" value="' . h($o['no']) . '"><input type="hidden" name="do" value="delete"><button class="link danger" data-confirm="Delete this order?">Delete</button>', true) . '</div></div>';
        }
        return;
    }

    if ($tab === 'leads') {
        $leads = read_json('leads.json', []);
        echo '<p class="muted">Phone numbers buyers entered to open a “Phone required” catalogue.</p><p><a class="btn2" href="?tab=leads&amp;csv=leads">Download CSV</a></p>';
        if (!$leads) echo '<p class="muted">No leads yet.</p>';
        foreach ($leads as $l) {
            echo '<div class="enq"><b>' . h($l['phone']) . '</b>' . ($l['name'] ? ' · ' . h($l['name']) : '') . ' · <a href="' . h(wa_link($l['phone'])) . '" target="_blank" rel="noopener">WhatsApp</a>'
                . '<br><small>First: ' . h(date('d M Y, H:i', strtotime($l['first']))) . ' · Last: ' . h(date('d M Y, H:i', strtotime($l['last']))) . ' · ' . (int)$l['visits'] . ' visit(s)'
                . (!empty($l['catalogue']) ? ' · ' . h($l['catalogue']) : '') . '</small>'
                . '<div class="row">' . form('cat_lead', '<input type="hidden" name="phone" value="' . h($l['phone']) . '"><button class="link danger" data-confirm="Delete this lead?">Delete</button>', true) . '</div></div>';
        }
    }
}
