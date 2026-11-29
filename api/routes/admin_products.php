<?php
/** Admin: products, product images, bulk actions, import/export, history. */
declare(strict_types=1);

const PRODUCT_RULES = [
    'name' => 'str|required|max:200', 'sku' => 'str|max:64', 'barcode' => 'str|max:64', 'slug' => 'slug|max:200',
    'category_id' => 'int', 'subcategory_id' => 'int', 'brand' => 'str|max:120', 'description' => 'text|max:20000',
    'purchase_price' => 'num|min:0|max:10000000', 'additional_expenses' => 'num|min:0|max:10000000',
    'mrp' => 'num|min:0|max:10000000', 'selling_price' => 'num|min:0|max:10000000',
    'stock' => 'int|min:0|max:1000000', 'min_stock' => 'int|min:0|max:100000', 'weight_grams' => 'int|min:0|max:1000000',
    'dimensions' => 'str|max:80', 'video_url' => 'url|max:255', 'status' => 'str|in:published,draft,unpublished',
    'publish_at' => 'date', 'is_featured' => 'bool', 'is_bestseller' => 'bool', 'is_new' => 'bool', 'emoji' => 'str|max:16',
    'age_group' => 'str|max:60', 'tags' => 'str|max:500', 'seo_title' => 'str|max:160', 'meta_description' => 'str|max:320',
    'seo_keywords' => 'str|max:320', 'og_image' => 'str|max:255',
];
const PRICE_FIELDS = ['purchase_price', 'additional_expenses', 'mrp', 'selling_price'];

function can_see_costs(): bool { return can('pricing.manage') || can('reports.financial') || can('inventory.manage'); }

/** Shape a product row for the admin UI. */
function admin_product(array $p, bool $withImages = true): array
{
    $p['id'] = (int) $p['id'];
    foreach (['category_id', 'subcategory_id', 'stock', 'opening_stock', 'min_stock', 'weight_grams', 'is_featured', 'is_bestseller', 'is_new'] as $k) {
        if ($p[$k] !== null) $p[$k] = (int) $p[$k];
    }
    foreach (PRICE_FIELDS as $k) $p[$k] = (float) $p[$k];
    $p['pricing'] = price_breakdown($p);
    $ep = effective_price($p);
    $p['live_price'] = $ep['price'];
    $p['active_offer'] = $ep['offer'];
    $p['is_live'] = is_live($p);
    $p['stock_state'] = $p['stock'] <= 0 ? 'out' : ($p['stock'] <= $p['min_stock'] ? 'low' : 'ok');
    if (!can_see_costs()) {
        unset($p['purchase_price'], $p['additional_expenses']);
        foreach (['purchase_cost', 'additional_expenses', 'landed_cost', 'gross_profit', 'profit_margin', 'markup_percent'] as $k) unset($p['pricing'][$k]);
    }
    if ($withImages) {
        $p['images'] = all('SELECT id, media_id, path, thumb_path, alt, sort_order, is_primary FROM product_images WHERE product_id = ? ORDER BY is_primary DESC, sort_order, id', [$p['id']]);
    }
    return $p;
}

function product_snapshot(int $id): ?array { return one('SELECT * FROM products WHERE id = ?', [$id]); }

/** Create or update a product. Records price history, stock movements and the audit log. */
function save_product(?int $id, array $raw, string $reason = 'Edited in admin'): array
{
    $in = validate($raw, PRODUCT_RULES, $id !== null);
    $before = $id ? product_snapshot($id) : null;
    if ($id && !$before) throw new HttpError(404, 'Product not found.');

    foreach (PRICE_FIELDS as $f) {
        if (array_key_exists($f, $in) && $in[$f] === null) $in[$f] = 0;
        $changed = array_key_exists($f, $in) && (!$before || (float) $before[$f] !== (float) $in[$f]);
        if ($changed && ($before || (float) $in[$f] > 0) && !can('pricing.manage')) throw new HttpError(403, 'You need pricing permission to change prices.');
    }
    $sell = $in['selling_price'] ?? ($before['selling_price'] ?? 0);
    $mrp = $in['mrp'] ?? ($before['mrp'] ?? 0);
    if ((float) $mrp > 0 && (float) $sell > (float) $mrp) throw new HttpError(422, 'Selling price cannot be higher than MRP.', ['errors' => ['selling_price' => 'Higher than MRP']]);
    if (isset($in['subcategory_id']) && $in['subcategory_id'] && !val('SELECT id FROM categories WHERE id = ?', [$in['subcategory_id']])) $in['subcategory_id'] = null;
    if (isset($in['category_id']) && $in['category_id'] && !val('SELECT id FROM categories WHERE id = ?', [$in['category_id']])) throw new HttpError(422, 'Choose a valid category.');

    $stockTarget = array_key_exists('stock', $in) ? (int) $in['stock'] : null;
    unset($in['stock']);
    if ($id && $stockTarget !== null && $stockTarget !== (int) $before['stock'] && !can('inventory.manage')) {
        throw new HttpError(403, 'You need inventory permission to change stock. Use Inventory → Stock entry.');
    }

    // Empty slug/SKU/status on an update means "keep the current value" (these columns are required).
    foreach (['slug', 'sku', 'status', 'name'] as $req) if (array_key_exists($req, $in) && ($in[$req] === null || $in[$req] === '')) unset($in[$req]);
    foreach (['min_stock' => 5] as $k => $def) if (array_key_exists($k, $in) && $in[$k] === null) $in[$k] = $def;
    if (array_key_exists('sku', $in)) {
        $in['sku'] = $in['sku'] ? strtoupper(preg_replace('/\s+/', '-', $in['sku'])) : null;
        if ($in['sku'] && val('SELECT id FROM products WHERE sku = ?' . ($id ? ' AND id <> ?' : ''), $id ? [$in['sku'], $id] : [$in['sku']])) {
            throw new HttpError(422, 'Another product already uses this SKU.', ['errors' => ['sku' => 'Already used']]);
        }
    }
    if (!$id && empty($in['sku'])) {
        do { $in['sku'] = 'SM-' . str_pad((string) random_int(1, 99999), 5, '0', STR_PAD_LEFT); } while (val('SELECT id FROM products WHERE sku = ?', [$in['sku']]));
    }
    if (isset($in['slug']) || !$id) $in['slug'] = unique_slug('products', $in['slug'] ?? $in['name'], $id);
    if (isset($in['tags'])) $in['tags'] = implode(', ', array_filter(array_map('trim', explode(',', (string) $in['tags']))));

    $admin = current_admin();
    return tx(function () use ($id, $in, $before, $stockTarget, $admin, $reason) {
        if ($id) {
            $in['updated_by'] = $admin['id'];
            update('products', $in, 'id = ?', [$id]);
        } else {
            $in += ['status' => 'draft'];
            $in['created_by'] = $in['updated_by'] = $admin['id'];
            $in['opening_stock'] = $stockTarget ?? 0;
            $id = insert('products', $in);
            if ($stockTarget) {
                q('UPDATE products SET stock = 0 WHERE id = ?', [$id]);
                move_stock($id, 'opening', $stockTarget, ['note' => 'Opening stock', 'unit_cost' => ($in['purchase_price'] ?? 0) + ($in['additional_expenses'] ?? 0)]);
            }
        }
        if ($before && $stockTarget !== null && $stockTarget !== (int) $before['stock']) {
            move_stock($id, 'adjustment', $stockTarget - (int) $before['stock'], ['note' => 'Changed from product form']);
        }
        $after = product_snapshot($id);
        $priceChanged = !$before || array_filter(PRICE_FIELDS, fn($f) => (float) $before[$f] !== (float) $after[$f]);
        if ($priceChanged && ($before || (float) $after['selling_price'] > 0)) {
            insert('price_history', ['product_id' => $id, 'old_purchase' => $before['purchase_price'] ?? null, 'new_purchase' => $after['purchase_price'],
                'old_mrp' => $before['mrp'] ?? null, 'new_mrp' => $after['mrp'], 'old_price' => $before['selling_price'] ?? null,
                'new_price' => $after['selling_price'], 'reason' => $before ? $reason : 'Initial price', 'admin_id' => $admin['id']]);
        }
        if ($before) {
            $diff = [];
            foreach ($after as $k => $v) if (!in_array($k, ['updated_at', 'updated_by'], true) && (string) $before[$k] !== (string) $v) $diff[$k] = [$before[$k], $v];
            if ($diff) {
                $summary = "Updated {$after['name']}: " . implode(', ', array_keys($diff));
                if (isset($diff['selling_price'])) $summary .= " (price ₹{$diff['selling_price'][0]} → ₹{$diff['selling_price'][1]})";
                audit(isset($diff['selling_price']) || isset($diff['mrp']) ? 'product.price_change' : 'product.update', 'product', $id, $summary,
                    array_map(fn($d) => $d[0], $diff), array_map(fn($d) => $d[1], $diff));
            }
        } else {
            audit('product.create', 'product', $id, "Created {$after['name']} ({$after['sku']})", null, $after);
        }
        cache_bust();
        $result = admin_product($after);
        if ($result['is_live'] && function_exists('indexnow_submit')) register_shutdown_function(function () use ($after) {
            if (function_exists('fastcgi_finish_request')) fastcgi_finish_request();
            try { indexnow_submit([site_base() . 'product.html?id=' . rawurlencode($after['slug'])], 4); } catch (Throwable $e) { /* best effort */ }
        });
        return $result;
    });
}

function delete_product(int $id): void
{
    $p = product_snapshot($id);
    if (!$p) throw new HttpError(404, 'Product not found.');
    $imgs = all('SELECT path, thumb_path FROM product_images WHERE product_id = ?', [$id]);
    tx(function () use ($id, $p) {
        q('DELETE FROM products WHERE id = ?', [$id]);
        audit('product.delete', 'product', $id, "Deleted {$p['name']} ({$p['sku']})", $p, null);
    });
    foreach ($imgs as $i) delete_media_files($i['path'], $i['thumb_path']);
    cache_bust();
}

/* ---------- list & read ---------- */

route('GET', '/admin/products', function () {
    require_perm('products.view');
    $where = ['1=1']; $args = [];
    if ($s = qp('q')) { $where[] = '(p.name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ? OR p.brand LIKE ?)'; array_push($args, "%$s%", "%$s%", "%$s%", "%$s%"); }
    if ($c = qp('category')) { $where[] = '(p.category_id = ? OR p.subcategory_id = ?)'; array_push($args, (int) $c, (int) $c); }
    if ($st = qp('status')) { if (in_array($st, ['published', 'draft', 'unpublished'], true)) { $where[] = 'p.status = ?'; $args[] = $st; } if ($st === 'scheduled') $where[] = "p.status = 'draft' AND p.publish_at > NOW()"; }
    $stock = qp('stock');
    if ($stock === 'out') $where[] = 'p.stock <= 0';
    if ($stock === 'low') $where[] = 'p.stock > 0 AND p.stock <= p.min_stock';
    if ($stock === 'in') $where[] = 'p.stock > 0';
    foreach (['featured' => 'is_featured', 'bestseller' => 'is_bestseller', 'new' => 'is_new'] as $k => $col) if (qp($k) === '1') $where[] = "p.$col = 1";
    $sorts = ['updated' => 'p.updated_at DESC', 'name' => 'p.name ASC', 'price_low' => 'p.selling_price ASC', 'price_high' => 'p.selling_price DESC',
        'stock_low' => 'p.stock ASC', 'created' => 'p.created_at DESC', 'sku' => 'p.sku ASC'];
    $order = $sorts[qp('sort', 'updated')] ?? $sorts['updated'];
    $per = min(500, max(1, (int) qp('per_page', 25))); $page = max(1, (int) qp('page', 1));
    $w = implode(' AND ', $where);
    $total = (int) val("SELECT COUNT(*) FROM products p WHERE $w", $args);
    $rows = all("SELECT p.*, c.name AS category_name, sc.name AS subcategory_name,
                   (SELECT COALESCE(thumb_path, path) FROM product_images i WHERE i.product_id = p.id ORDER BY is_primary DESC, sort_order, id LIMIT 1) AS thumb
                 FROM products p LEFT JOIN categories c ON c.id = p.category_id LEFT JOIN categories sc ON sc.id = p.subcategory_id
                 WHERE $w ORDER BY $order LIMIT $per OFFSET " . (($page - 1) * $per), $args);
    return ['total' => $total, 'page' => $page, 'per_page' => $per, 'items' => array_map(fn($r) => admin_product($r, false), $rows)];
});

route('GET', '/admin/products/{id}', function ($p) {
    require_perm('products.view');
    $row = one('SELECT p.*, c.name AS category_name FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.id = ?', [(int) $p['id']]);
    if (!$row) throw new HttpError(404, 'Product not found.');
    $out = admin_product($row);
    $out['price_history'] = can_see_costs() || can('pricing.manage')
        ? all('SELECT h.*, a.name AS admin_name FROM price_history h LEFT JOIN admin_users a ON a.id = h.admin_id WHERE product_id = ? ORDER BY h.id DESC LIMIT 50', [$row['id']]) : [];
    $out['movements'] = can('inventory.view') ? all('SELECT m.*, a.name AS admin_name FROM stock_movements m LEFT JOIN admin_users a ON a.id = m.admin_id WHERE product_id = ? ORDER BY m.id DESC LIMIT 50', [$row['id']]) : [];
    $out['activity'] = all("SELECT action, summary, admin_name, created_at FROM audit_logs WHERE entity_type = 'product' AND entity_id = ? ORDER BY id DESC LIMIT 50", [(string) $row['id']]);
    $out['scheduled_prices'] = all("SELECT * FROM scheduled_price_changes WHERE product_id = ? AND status = 'scheduled' ORDER BY run_at", [$row['id']]);
    $out['sales'] = one('SELECT COALESCE(SUM(oi.qty),0) AS units, COALESCE(SUM(oi.line_total),0) AS revenue FROM order_items oi JOIN orders o ON o.id = oi.order_id
                         WHERE oi.product_id = ? AND o.status IN ("confirmed","processing","packed","shipped","delivered")', [$row['id']]);
    return $out;
});

/* ---------- create / update / delete / duplicate ---------- */

route('POST', '/admin/products', function () { require_perm('products.edit'); return save_product(null, body()); });
route('PUT', '/admin/products/{id}', function ($p) { require_perm('products.edit'); return save_product((int) $p['id'], body()); });
route('DELETE', '/admin/products/{id}', function ($p) { require_perm('products.delete'); delete_product((int) $p['id']); return ['ok' => true]; });

route('POST', '/admin/products/{id}/duplicate', function ($p) {
    require_perm('products.edit');
    $src = product_snapshot((int) $p['id']);
    if (!$src) throw new HttpError(404, 'Product not found.');
    $data = array_intersect_key($src, PRODUCT_RULES);
    unset($data['slug'], $data['stock'], $data['publish_at']);
    $data['name'] = $src['name'] . ' (copy)';
    $n = 2; do { $data['sku'] = $src['sku'] . '-C' . $n++; } while (val('SELECT id FROM products WHERE sku = ?', [$data['sku']]));
    $data['status'] = 'draft';
    if (!can('pricing.manage')) foreach (PRICE_FIELDS as $f) unset($data[$f]);
    $copy = save_product(null, $data, 'Duplicated');
    if (!can('pricing.manage')) {
        update('products', array_intersect_key($src, array_flip(PRICE_FIELDS)), 'id = ?', [$copy['id']]);
    }
    foreach (all('SELECT media_id, path, thumb_path, alt, sort_order, is_primary FROM product_images WHERE product_id = ?', [$src['id']]) as $img) {
        insert('product_images', $img + ['product_id' => $copy['id']]);
    }
    audit('product.duplicate', 'product', $copy['id'], "Duplicated {$src['name']} → {$data['name']}");
    cache_bust();
    return admin_product(product_snapshot($copy['id']));
});

/* ---------- bulk actions ---------- */

route('POST', '/admin/products/bulk', function () {
    require_perm('products.edit');
    $in = validate(body(), ['ids' => 'json|required', 'action' => 'str|required|max:40', 'value' => 'str|max:200']);
    $ids = array_values(array_unique(array_filter(array_map('intval', $in['ids']))));
    if (!$ids || count($ids) > 1000) throw new HttpError(422, 'Select between 1 and 1000 products.');
    $a = $in['action']; $v = $in['value'] ?? null;
    $flags = ['publish' => ['status', 'published'], 'unpublish' => ['status', 'unpublished'], 'draft' => ['status', 'draft'],
        'feature' => ['is_featured', 1], 'unfeature' => ['is_featured', 0], 'bestseller' => ['is_bestseller', 1], 'unbestseller' => ['is_bestseller', 0],
        'new' => ['is_new', 1], 'unnew' => ['is_new', 0]];
    $count = 0;
    if (isset($flags[$a])) {
        [$col, $val] = $flags[$a];
        $count = q("UPDATE products SET `$col` = ?, updated_by = ? WHERE id IN (" . in_list($ids) . ')', array_merge([$val, current_admin()['id']], $ids))->rowCount();
    } elseif ($a === 'delete') {
        require_perm('products.delete');
        foreach ($ids as $id) { delete_product($id); $count++; }
    } elseif ($a === 'category') {
        $cid = (int) $v;
        if (!val('SELECT id FROM categories WHERE id = ?', [$cid])) throw new HttpError(422, 'Choose a valid category.');
        $count = q('UPDATE products SET category_id = ? WHERE id IN (' . in_list($ids) . ')', array_merge([$cid], $ids))->rowCount();
    } elseif ($a === 'min_stock') {
        $count = q('UPDATE products SET min_stock = ? WHERE id IN (' . in_list($ids) . ')', array_merge([max(0, (int) $v)], $ids))->rowCount();
    } else {
        throw new HttpError(422, 'Unknown bulk action.');
    }
    audit('product.bulk_' . $a, 'product', implode(',', array_slice($ids, 0, 20)), "Bulk $a on " . count($ids) . ' product(s)' . ($v !== null ? " ($v)" : ''));
    cache_bust();
    return ['updated' => $count];
});

/* Spreadsheet-style bulk edit: [{id, field: value, ...}, ...] */
route('POST', '/admin/products/bulk-edit', function () {
    require_perm('products.edit');
    $rows = body()['rows'] ?? null;
    if (!is_array($rows) || count($rows) > 500) throw new HttpError(422, 'Send up to 500 rows.');
    $results = [];
    foreach ($rows as $i => $r) {
        $id = (int) ($r['id'] ?? 0); unset($r['id']);
        try { save_product($id, $r, 'Bulk edit'); $results[] = ['row' => $i, 'ok' => true]; }
        catch (HttpError $e) { $results[] = ['row' => $i, 'ok' => false, 'error' => $e->getMessage(), 'errors' => $e->extra['errors'] ?? null]; }
    }
    return ['results' => $results];
});

/* ---------- import / export ---------- */

route('GET', '/admin/products/export', function () {
    require_perm('products.import');
    $rows = all('SELECT p.*, c.name AS category, sc.name AS subcategory FROM products p LEFT JOIN categories c ON c.id = p.category_id LEFT JOIN categories sc ON sc.id = p.subcategory_id ORDER BY p.id');
    $cols = ['sku', 'name', 'category', 'subcategory', 'brand', 'barcode', 'description', 'mrp', 'selling_price', 'stock', 'min_stock',
        'weight_grams', 'dimensions', 'status', 'is_featured', 'is_bestseller', 'is_new', 'tags', 'emoji', 'age_group', 'slug', 'seo_title', 'meta_description', 'seo_keywords'];
    if (can_see_costs()) array_splice($cols, 7, 0, ['purchase_price', 'additional_expenses']);
    audit('product.export', 'product', null, 'Exported ' . count($rows) . ' products');
    return ['columns' => $cols, 'rows' => array_map(fn($r) => array_map(fn($c) => $r[$c] ?? null, array_combine($cols, $cols)), $rows)];
});

route('POST', '/admin/products/import', function () {
    require_perm('products.import', 'products.edit');
    $in = body();
    $rows = $in['rows'] ?? null; $dry = !empty($in['dry_run']);
    if (!is_array($rows) || !$rows || count($rows) > 2000) throw new HttpError(422, 'Send between 1 and 2000 rows.');
    $catByName = [];
    foreach (all('SELECT id, name, slug, parent_id FROM categories') as $c) { $catByName[strtolower($c['name'])] = (int) $c['id']; $catByName[$c['slug']] = (int) $c['id']; }
    $resolveCat = function (?string $name, ?int $parent) use (&$catByName, $dry) {
        $name = trim((string) $name);
        if ($name === '') return null;
        $k = strtolower($name);
        if (isset($catByName[$k])) return $catByName[$k];
        if ($dry) return -1;
        $id = insert('categories', ['name' => $name, 'slug' => unique_slug('categories', $name), 'parent_id' => $parent]);
        audit('category.create', 'category', $id, "Created category $name during import");
        return $catByName[$k] = $id;
    };
    $res = ['created' => 0, 'updated' => 0, 'errors' => []];
    foreach ($rows as $i => $r) {
        $r = array_change_key_case(array_map(fn($v) => is_string($v) ? trim($v) : $v, (array) $r), CASE_LOWER);
        try {
            if (empty($r['name']) && empty($r['sku'])) continue;
            $data = array_intersect_key($r, PRODUCT_RULES);
            foreach (['is_featured' => ['featured'], 'is_bestseller' => ['bestseller'], 'is_new' => ['new', 'new_arrival']] as $col => $aliases) {
                foreach ($aliases as $al) if (isset($r[$al]) && !isset($data[$col])) $data[$col] = $r[$al];
            }
            if (isset($r['price']) && !isset($data['selling_price'])) $data['selling_price'] = $r['price'];
            if (isset($r['category'])) { $cid = $resolveCat($r['category'], null); $data['category_id'] = $cid > 0 ? $cid : null; }
            if (isset($r['subcategory'])) { $sid = $resolveCat($r['subcategory'], $data['category_id'] ?? null); $data['subcategory_id'] = $sid > 0 ? $sid : null; }
            if (isset($data['status'])) $data['status'] = strtolower((string) $data['status']);
            $existing = !empty($r['sku']) ? val('SELECT id FROM products WHERE sku = ?', [strtoupper((string) $r['sku'])]) : null;
            if ($existing && !isset($data['name'])) $data['name'] = val('SELECT name FROM products WHERE id = ?', [$existing]);
            if ($existing && !can('inventory.manage')) unset($data['stock']);
            if ($dry) {
                $v = validate($data, PRODUCT_RULES, (bool) $existing);
                $mrp = $v['mrp'] ?? ($existing ? (float) val('SELECT mrp FROM products WHERE id = ?', [$existing]) : 0);
                if (isset($v['selling_price']) && $mrp > 0 && $v['selling_price'] > $mrp) throw new HttpError(422, 'Selling price cannot be higher than MRP.');
                $existing ? $res['updated']++ : $res['created']++;
                continue;
            }
            save_product($existing ? (int) $existing : null, $data, 'Imported from file');
            $existing ? $res['updated']++ : $res['created']++;
        } catch (HttpError $e) {
            $res['errors'][] = ['row' => $i + 2, 'sku' => $r['sku'] ?? '', 'error' => $e->getMessage() . (isset($e->extra['errors']) ? ' ' . json_encode($e->extra['errors']) : '')];
        }
    }
    if (!$dry) audit('product.import', 'product', null, "Imported products: {$res['created']} created, {$res['updated']} updated, " . count($res['errors']) . ' errors');
    return $res + ['dry_run' => $dry];
});

/* ---------- product images ---------- */

function reindex_images(int $productId): void
{
    $imgs = all('SELECT id, is_primary FROM product_images WHERE product_id = ? ORDER BY is_primary DESC, sort_order, id', [$productId]);
    foreach ($imgs as $i => $img) update('product_images', ['sort_order' => $i, 'is_primary' => $i === 0 ? 1 : 0], 'id = ?', [$img['id']]);
}

route('POST', '/admin/products/{id}/images', function ($p) {
    require_perm('products.edit', 'media.manage');
    $pid = (int) $p['id'];
    $prod = product_snapshot($pid);
    if (!$prod) throw new HttpError(404, 'Product not found.');
    $files = uploaded_files('files');
    $mediaIds = array_filter(array_map('intval', (array) (body()['media_ids'] ?? [])));
    if (!$files && !$mediaIds) throw new HttpError(422, 'Choose at least one image.');
    $next = (int) val('SELECT COALESCE(MAX(sort_order), -1) + 1 FROM product_images WHERE product_id = ?', [$pid]);
    $hasPrimary = (bool) val('SELECT id FROM product_images WHERE product_id = ? AND is_primary = 1', [$pid]);
    $added = [];
    foreach ($files as $f) {
        $m = store_upload($f, 'products', $prod['name']);
        if (!str_starts_with($m['mime'], 'image/')) {
            update('products', ['video_url' => $m['path']], 'id = ?', [$pid]);
            $added[] = ['video' => $m['path']];
            continue;
        }
        $added[] = $m;
    }
    foreach ($mediaIds as $mid) { $m = one('SELECT * FROM media WHERE id = ?', [$mid]); if ($m && str_starts_with($m['mime'], 'image/')) $added[] = $m; }
    foreach ($added as $m) {
        if (isset($m['video'])) continue;
        insert('product_images', ['product_id' => $pid, 'media_id' => $m['id'], 'path' => $m['path'], 'thumb_path' => $m['thumb_path'], 'alt' => $prod['name'],
            'sort_order' => $next++, 'is_primary' => $hasPrimary ? 0 : 1]);
        $hasPrimary = true;
    }
    audit('product.images_add', 'product', $pid, 'Added ' . count($added) . " image(s) to {$prod['name']}");
    cache_bust();
    return admin_product(product_snapshot($pid));
});

route('PUT', '/admin/products/{id}/images/order', function ($p) {
    require_perm('products.edit');
    $pid = (int) $p['id'];
    $ids = array_map('intval', (array) (body()['ids'] ?? []));
    foreach ($ids as $i => $imgId) update('product_images', ['sort_order' => $i, 'is_primary' => $i === 0 ? 1 : 0], 'id = ? AND product_id = ?', [$imgId, $pid]);
    reindex_images($pid);
    audit('product.images_reorder', 'product', $pid, 'Reordered product images');
    cache_bust();
    return admin_product(product_snapshot($pid));
});

route('POST', '/admin/product-images/{id}/primary', function ($p) {
    require_perm('products.edit');
    $img = one('SELECT * FROM product_images WHERE id = ?', [(int) $p['id']]);
    if (!$img) throw new HttpError(404, 'Image not found.');
    q('UPDATE product_images SET is_primary = (id = ?) WHERE product_id = ?', [$img['id'], $img['product_id']]);
    reindex_images((int) $img['product_id']);
    audit('product.image_primary', 'product', $img['product_id'], 'Changed primary image');
    cache_bust();
    return admin_product(product_snapshot((int) $img['product_id']));
});

route('POST', '/admin/product-images/{id}/replace', function ($p) {
    require_perm('products.edit', 'media.manage');
    $img = one('SELECT * FROM product_images WHERE id = ?', [(int) $p['id']]);
    if (!$img) throw new HttpError(404, 'Image not found.');
    $f = uploaded_files('file')[0] ?? null;
    if (!$f) throw new HttpError(422, 'Choose an image.');
    $m = store_upload($f, 'products', $img['alt']);
    if (!str_starts_with($m['mime'], 'image/')) throw new HttpError(422, 'Please choose an image file.');
    update('product_images', ['media_id' => $m['id'], 'path' => $m['path'], 'thumb_path' => $m['thumb_path']], 'id = ?', [$img['id']]);
    delete_media_files($img['path'], $img['thumb_path']);
    audit('product.image_replace', 'product', $img['product_id'], 'Replaced a product image');
    cache_bust();
    return admin_product(product_snapshot((int) $img['product_id']));
});

route('DELETE', '/admin/product-images/{id}', function ($p) {
    require_perm('products.edit');
    $img = one('SELECT * FROM product_images WHERE id = ?', [(int) $p['id']]);
    if (!$img) throw new HttpError(404, 'Image not found.');
    q('DELETE FROM product_images WHERE id = ?', [$img['id']]);
    reindex_images((int) $img['product_id']);
    delete_media_files($img['path'], $img['thumb_path']);
    audit('product.image_delete', 'product', $img['product_id'], 'Removed a product image');
    cache_bust();
    return admin_product(product_snapshot((int) $img['product_id']));
});
