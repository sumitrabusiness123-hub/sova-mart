<?php
/** Admin: website settings with draft → preview → publish. */
declare(strict_types=1);

/** Coerce submitted values to the types of the defaults; drop unknown keys. */
function sanitize_section(string $section, array $in): array
{
    $defaults = settings_defaults()[$section];
    $out = [];
    foreach ($defaults as $k => $def) {
        if (!array_key_exists($k, $in)) continue;
        $v = $in[$k];
        if (is_bool($def)) $out[$k] = filter_var($v, FILTER_VALIDATE_BOOLEAN);
        elseif (is_int($def) || is_float($def)) { if (!is_numeric($v) || $v < 0) throw new HttpError(422, "“{$k}” must be a positive number."); $out[$k] = $v + 0; }
        elseif (is_array($def)) {
            if (!is_array($v)) throw new HttpError(422, "Invalid value for “{$k}”.");
            $clean = [];
            foreach (array_slice($v, 0, 30) as $item) {
                if (!is_array($item)) continue;
                $clean[] = array_map(fn($x) => is_bool($x) ? $x : mb_substr(trim((string) $x), 0, 200), array_intersect_key($item, array_flip(['key', 'label', 'url', 'enabled'])));
            }
            foreach ($clean as $item) if (isset($item['url']) && !is_safe_link((string) $item['url'])) throw new HttpError(422, 'Links must be a page of this website or start with https://.');
            $out[$k] = $clean;
        } else {
            $s = trim((string) $v);
            if (mb_strlen($s) > 2000) throw new HttpError(422, "“{$k}” is too long.");
            if (str_ends_with($k, '_color') && $s !== '' && !preg_match('/^#[0-9a-f]{3,8}$/i', $s)) throw new HttpError(422, 'Colours must be hex values like #1f4fd1.');
            if (in_array($k, ['ga4_id'], true) && $s !== '' && !preg_match('/^G-[A-Z0-9]{4,20}$/', $s)) throw new HttpError(422, 'Google Analytics ID looks like G-XXXXXXXXXX.');
            if ($k === 'meta_pixel_id' && $s !== '' && !preg_match('/^\d{6,20}$/', $s)) throw new HttpError(422, 'Meta Pixel ID is a number.');
            if ($k === 'google_verification' && $s !== '' && !preg_match('/^[A-Za-z0-9_-]{10,100}$/', $s)) throw new HttpError(422, 'Paste only the verification code (letters and numbers).');
            if ($k === 'whatsapp' && $s !== '' && !preg_match('/^\d{10,15}$/', $s)) throw new HttpError(422, 'WhatsApp number must be digits with country code, e.g. 919332500230.');
            if ($k === 'theme' && !in_array($s, ['playful', 'cinematic', 'classic'], true)) throw new HttpError(422, 'Choose a theme from the list.');
            if ($k === 'font' &&!in_array($s, ['Poppins', 'Inter', 'Nunito', 'Montserrat', 'Lato', 'Roboto', 'Baloo 2', 'Quicksand'], true)) throw new HttpError(422, 'Choose a font from the list.');
            if (($section === 'social' || str_ends_with($k, '_link')) && !is_safe_link($s)) throw new HttpError(422, 'Links must be a page of this website or start with https://.');
            if (in_array($k, ['logo', 'favicon', 'og_image', 'upi_qr'], true) && $s !== '' && !is_image_path($s)) throw new HttpError(422, 'Choose the picture from the media library.');
            $out[$k] = $s;
        }
    }
    return $out;
}

route('GET', '/admin/settings', function () {
    require_admin();
    $rows = array_column(all('SELECT skey, draft_json IS NOT NULL AS has_draft, updated_at FROM settings'), null, 'skey');
    $editable = array_keys(array_filter(settings_permissions(), fn($p) => can($p)));
    // Drafts only for the sections this admin may edit.
    $mine = array_flip($editable);
    $published = settings_all(false);
    if (!isset($mine['payment'])) unset($published['payment']['online_note']);
    return ['published' => $published, 'draft' => array_replace($published, array_intersect_key(settings_all(true), $mine)), 'editable' => $editable,
        'drafts' => array_keys(array_filter(array_intersect_key($rows, $mine), fn($r) => (int) $r['has_draft'] === 1))];
});

/* Save a section as draft (publish=false) or publish immediately. */
route('PUT', '/admin/settings/{section}', function ($p) {
    $section = $p['section'];
    $perm = settings_permissions()[$section] ?? null;
    if (!$perm) throw new HttpError(404, 'Unknown settings section.');
    $a = require_perm($perm);
    $in = body();
    $data = sanitize_section($section, (array) ($in['data'] ?? []));
    $publish = !empty($in['publish']);
    $row = one('SELECT * FROM settings WHERE skey = ?', [$section]);
    $current = $row ? (json_decode($row['draft_json'] ?? $row['value_json'], true) ?: []) : [];
    $merged = array_replace(settings_defaults()[$section], json_decode($row['value_json'] ?? '{}', true) ?: [], $current, $data);
    $json = json_encode($merged, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($publish) {
        q('INSERT INTO settings (skey, value_json, draft_json, updated_by) VALUES (?,?,NULL,?) ON DUPLICATE KEY UPDATE value_json = VALUES(value_json), draft_json = NULL, updated_by = VALUES(updated_by)', [$section, $json, $a['id']]);
        cache_bust();
    } else {
        q('INSERT INTO settings (skey, value_json, draft_json, updated_by) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE draft_json = VALUES(draft_json), updated_by = VALUES(updated_by)',
            [$section, json_encode(array_replace(settings_defaults()[$section], json_decode($row['value_json'] ?? '{}', true) ?: []), JSON_UNESCAPED_UNICODE), $json, $a['id']]);
    }
    $before = $row ? json_decode($row['value_json'], true) : null;
    audit($publish ? 'settings.publish' : 'settings.draft', 'settings', $section, ($publish ? 'Published' : 'Saved draft of') . " $section settings: " . implode(', ', array_keys($data)), $before, $merged);
    return ['ok' => true, 'published' => $publish];
});

/* Publish every draft section the admin is allowed to edit. */
route('POST', '/admin/settings/publish', function () {
    require_admin();
    $done = [];
    foreach (all('SELECT skey FROM settings WHERE draft_json IS NOT NULL') as $r) {
        $perm = settings_permissions()[$r['skey']] ?? 'system.manage';
        if (!can($perm)) continue;
        q('UPDATE settings SET value_json = draft_json, draft_json = NULL, updated_by = ? WHERE skey = ?', [current_admin()['id'], $r['skey']]);
        $done[] = $r['skey'];
    }
    if ($done) { audit('settings.publish', 'settings', implode(',', $done), 'Published website changes: ' . implode(', ', $done)); cache_bust(); }
    return ['published' => $done];
});

route('POST', '/admin/settings/discard', function () {
    require_admin();
    $done = [];
    foreach (all('SELECT skey FROM settings WHERE draft_json IS NOT NULL') as $r) {
        if (!can(settings_permissions()[$r['skey']] ?? 'system.manage')) continue;
        q('UPDATE settings SET draft_json = NULL WHERE skey = ?', [$r['skey']]);
        $done[] = $r['skey'];
    }
    if ($done) audit('settings.discard', 'settings', implode(',', $done), 'Discarded draft changes: ' . implode(', ', $done));
    return ['discarded' => $done];
});

/* Tell search engines (IndexNow: Bing, Yahoo, DuckDuckGo, Yandex…) about every public page right now. */
route('POST', '/admin/seo/indexnow', function () {
    require_perm('seo.manage');
    $urls = public_urls();
    $code = indexnow_submit($urls, 15);
    audit('seo.indexnow', 'seo', null, 'Submitted ' . count($urls) . " URLs to IndexNow (HTTP $code)");
    if ($code !== 200 && $code !== 202) throw new HttpError(502, "Search engines did not accept the submission (HTTP $code). Try again in a few minutes.");
    return ['submitted' => count($urls), 'status' => $code];
});
