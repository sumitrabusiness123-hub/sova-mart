<?php
/** Admin: categories, media library, banners and sliders. */
declare(strict_types=1);

/* ---------------- categories ---------------- */

const CATEGORY_RULES = [
    'name' => 'str|required|max:120', 'slug' => 'slug|max:140', 'parent_id' => 'int', 'description' => 'text|max:5000',
    'image' => 'str|max:255', 'emoji' => 'str|max:16', 'color' => 'str|max:16', 'sort_order' => 'int', 'is_active' => 'bool',
    'show_in_menu' => 'bool', 'seo_title' => 'str|max:160', 'meta_description' => 'str|max:320',
];

route('GET', '/admin/categories', function () {
    require_admin();
    $rows = all('SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id OR p.subcategory_id = c.id) AS product_count,
                   (SELECT COUNT(*) FROM products p WHERE (p.category_id = c.id OR p.subcategory_id = c.id) AND p.status = "published") AS live_count
                 FROM categories c ORDER BY (c.parent_id IS NOT NULL), c.sort_order, c.name');
    foreach ($rows as &$r) foreach (['id', 'parent_id', 'sort_order', 'is_active', 'show_in_menu', 'product_count', 'live_count'] as $k) $r[$k] = $r[$k] === null ? null : (int) $r[$k];
    return $rows;
});

function save_category(?int $id, array $raw): array
{
    $in = validate($raw, CATEGORY_RULES, $id !== null);
    if (isset($in['color']) && $in['color'] && !preg_match('/^#[0-9a-f]{3,8}$/i', $in['color'])) throw new HttpError(422, 'Colour must be a hex value like #ffe1e8.');
    if (!empty($in['parent_id'])) {
        if ($id && (int) $in['parent_id'] === $id) throw new HttpError(422, 'A category cannot be its own parent.');
        if (!val('SELECT id FROM categories WHERE id = ?', [$in['parent_id']])) throw new HttpError(422, 'Parent category not found.');
    }
    if (isset($in['slug']) || !$id) $in['slug'] = unique_slug('categories', $in['slug'] ?? $in['name'], $id);
    $before = $id ? one('SELECT * FROM categories WHERE id = ?', [$id]) : null;
    if ($id && !$before) throw new HttpError(404, 'Category not found.');
    if ($id) update('categories', $in, 'id = ?', [$id]);
    else { $in['sort_order'] ??= (int) val('SELECT COALESCE(MAX(sort_order),0)+1 FROM categories'); $id = insert('categories', $in); }
    $after = one('SELECT * FROM categories WHERE id = ?', [$id]);
    audit($before ? 'category.update' : 'category.create', 'category', $id, ($before ? 'Updated' : 'Created') . " category {$after['name']}", $before, $after);
    cache_bust();
    return $after;
}

route('POST', '/admin/categories', function () { require_perm('categories.manage'); return save_category(null, body()); });
route('PUT', '/admin/categories/{id}', function ($p) { require_perm('categories.manage'); return save_category((int) $p['id'], body()); });

route('DELETE', '/admin/categories/{id}', function ($p) {
    require_perm('categories.manage');
    $c = one('SELECT * FROM categories WHERE id = ?', [(int) $p['id']]);
    if (!$c) throw new HttpError(404, 'Category not found.');
    $n = (int) val('SELECT COUNT(*) FROM products WHERE category_id = ? OR subcategory_id = ?', [$c['id'], $c['id']]);
    $move = (int) (qp('move_to') ?? 0);
    if ($n && !$move) throw new HttpError(409, "$n product(s) use this category. Choose a category to move them to first.", ['product_count' => $n]);
    tx(function () use ($c, $move) {
        if ($move) {
            q('UPDATE products SET category_id = ? WHERE category_id = ?', [$move, $c['id']]);
            q('UPDATE products SET subcategory_id = NULL WHERE subcategory_id = ?', [$c['id']]);
        }
        q('UPDATE categories SET parent_id = NULL WHERE parent_id = ?', [$c['id']]);
        q('DELETE FROM categories WHERE id = ?', [$c['id']]);
        audit('category.delete', 'category', $c['id'], "Deleted category {$c['name']}" . ($move ? " (products moved to #$move)" : ''), $c, null);
    });
    cache_bust();
    return ['ok' => true];
});

route('PUT', '/admin/categories-order', function () {
    require_perm('categories.manage');
    $ids = array_map('intval', (array) (body()['ids'] ?? []));
    foreach ($ids as $i => $id) update('categories', ['sort_order' => $i + 1], 'id = ?', [$id]);
    audit('category.reorder', 'category', null, 'Reordered categories');
    cache_bust();
    return ['ok' => true];
});

/* ---------------- media library ---------------- */

route('GET', '/admin/media', function () {
    require_admin();
    $where = ['1=1']; $args = [];
    if ($f = qp('folder')) { $where[] = 'folder = ?'; $args[] = $f; }
    if ($s = qp('q')) { $where[] = '(original_name LIKE ? OR alt LIKE ?)'; array_push($args, "%$s%", "%$s%"); }
    if (qp('type') === 'image') $where[] = "mime LIKE 'image/%'";
    $per = min(200, max(1, (int) qp('per_page', 60))); $page = max(1, (int) qp('page', 1));
    $w = implode(' AND ', $where);
    $folders = array_values(array_unique(array_merge(MEDIA_FOLDERS, array_column(all('SELECT DISTINCT folder FROM media'), 'folder'))));
    $counts = array_column(all('SELECT folder, COUNT(*) n FROM media GROUP BY folder'), 'n', 'folder');
    return ['total' => (int) val("SELECT COUNT(*) FROM media WHERE $w", $args),
        'items' => all("SELECT m.*, (SELECT COUNT(*) FROM product_images pi WHERE pi.media_id = m.id) AS used_by FROM media m WHERE $w ORDER BY id DESC LIMIT $per OFFSET " . (($page - 1) * $per), $args),
        'folders' => array_map(fn($f) => ['name' => $f, 'count' => (int) ($counts[$f] ?? 0)], $folders),
        'limits' => ['upload_max' => ini_get('upload_max_filesize'), 'post_max' => ini_get('post_max_size')]];
});

route('POST', '/admin/media', function () {
    require_perm('media.manage');
    $folder = slugify((string) ($_POST['folder'] ?? 'general')) ?: 'general';
    $files = uploaded_files('files');
    if (!$files) throw new HttpError(422, 'Choose at least one file. If the file is large it may exceed the upload limit of ' . ini_get('upload_max_filesize') . '.');
    $out = [];
    foreach ($files as $f) $out[] = store_upload($f, $folder);
    audit('media.upload', 'media', null, 'Uploaded ' . count($out) . " file(s) to $folder");
    return $out;
});

route('PUT', '/admin/media/{id}', function ($p) {
    require_perm('media.manage');
    $in = validate(body(), ['alt' => 'str|max:200', 'folder' => 'slug|max:40'], true);
    update('media', $in, 'id = ?', [(int) $p['id']]);
    return one('SELECT * FROM media WHERE id = ?', [(int) $p['id']]);
});

route('DELETE', '/admin/media/{id}', function ($p) {
    require_perm('media.manage');
    $m = one('SELECT * FROM media WHERE id = ?', [(int) $p['id']]);
    if (!$m) throw new HttpError(404, 'File not found.');
    $used = (int) val('SELECT COUNT(*) FROM product_images WHERE media_id = ? OR path = ?', [$m['id'], $m['path']])
        + (int) val('SELECT COUNT(*) FROM banners WHERE image = ?', [$m['path']]) + (int) val('SELECT COUNT(*) FROM categories WHERE image = ?', [$m['path']]);
    if ($used && qp('force') !== '1') throw new HttpError(409, "This file is used in $used place(s) on the website. Remove it there first.", ['used' => $used]);
    q('DELETE FROM media WHERE id = ?', [$m['id']]);
    delete_media_files($m['path'], $m['thumb_path']);
    audit('media.delete', 'media', $m['id'], "Deleted {$m['original_name']}");
    cache_bust();
    return ['ok' => true];
});

/* ---------------- banners & sliders ---------------- */

const BANNER_RULES = [
    'placement' => 'str|required|in:hero,promo,category', 'title' => 'str|required|max:200', 'subtitle' => 'str|max:300', 'image' => 'str|max:255',
    'link_url' => 'url|max:255', 'button_text' => 'str|max:60', 'bg_color' => 'str|max:60', 'sort_order' => 'int', 'is_active' => 'bool',
    'starts_at' => 'date', 'ends_at' => 'date',
];

route('GET', '/admin/banners', function () {
    require_admin();
    return all('SELECT * FROM banners ORDER BY placement, sort_order, id');
});

function save_banner(?int $id, array $raw): array
{
    $in = validate($raw, BANNER_RULES, $id !== null);
    if (isset($in['bg_color']) && $in['bg_color'] && !preg_match('/^(#[0-9a-f]{3,8}|linear-gradient\([#0-9a-z ,.%()-]+\))$/i', $in['bg_color'])) throw new HttpError(422, 'Background must be a colour like #e8456b.');
    if (!empty($in['image']) && preg_match('/["\'()<>\\\\\s]/', $in['image'])) throw new HttpError(422, 'Choose the picture from the media library. Its address cannot contain spaces, quotes or brackets.');
    $before = $id ? one('SELECT * FROM banners WHERE id = ?', [$id]) : null;
    if ($id) update('banners', $in, 'id = ?', [$id]); else $id = insert('banners', $in);
    $after = one('SELECT * FROM banners WHERE id = ?', [$id]);
    audit($before ? 'banner.update' : 'banner.create', 'banner', $id, ($before ? 'Updated' : 'Created') . " {$after['placement']} banner “{$after['title']}”", $before, $after);
    cache_bust();
    return $after;
}

route('POST', '/admin/banners', function () { require_perm('design.manage'); return save_banner(null, body()); });
route('PUT', '/admin/banners/{id}', function ($p) { require_perm('design.manage'); return save_banner((int) $p['id'], body()); });
route('DELETE', '/admin/banners/{id}', function ($p) {
    require_perm('design.manage');
    $b = one('SELECT * FROM banners WHERE id = ?', [(int) $p['id']]);
    if (!$b) throw new HttpError(404, 'Banner not found.');
    q('DELETE FROM banners WHERE id = ?', [$b['id']]);
    audit('banner.delete', 'banner', $b['id'], "Deleted banner “{$b['title']}”", $b, null);
    cache_bust();
    return ['ok' => true];
});
route('PUT', '/admin/banners-order', function () {
    require_perm('design.manage');
    foreach (array_map('intval', (array) (body()['ids'] ?? [])) as $i => $id) update('banners', ['sort_order' => $i], 'id = ?', [$id]);
    cache_bust();
    return ['ok' => true];
});
