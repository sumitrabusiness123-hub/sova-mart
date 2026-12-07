<?php
// Catalogue API (all JSON). The phone gate is enforced here, on the server: products of a
// gated catalogue are only returned once the visitor has given a phone number.
require dirname(__DIR__) . '/lib.php';
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

const PAGE = 20;
function out($d, int $code = 200): void { http_response_code($code); echo json_encode($d, JSON_UNESCAPED_UNICODE); exit; }
function page_of(array $list): array {
    $page = max(0, (int)($_GET['page'] ?? 0));
    return ['items' => array_map('public_product', array_slice($list, $page * PAGE, PAGE)),
        'total' => count($list), 'next' => ($page + 1) * PAGE < count($list) ? $page + 1 : null];
}

$a = $_GET['a'] ?? '';
$vis = visitor();

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $products = products();
    if ($a === 'cat') {
        $cat = null;
        foreach (catalogues() as $c) if ($c['slug'] === ($_GET['slug'] ?? '') && empty($c['hidden'])) $cat = $c;
        if (!$cat) out(['error' => 'Catalogue not found'], 404);
        $list = array_values(array_filter($products, fn($p) => in_array($cat['id'], $p['cats'] ?? [], true)
            && (($p['stock'] ?? 'in') !== 'hidden')));
        if (!empty($cat['gated']) && !$vis) out(['locked' => true, 'title' => $cat['title'], 'total' => count($list)]);
        out(['locked' => false, 'title' => $cat['title']] + page_of($list));
    }
    if ($a === 'search') {
        $q = mb_strtolower(trim(mb_substr($_GET['q'] ?? '', 0, 60)));
        if ($q === '') out(['items' => [], 'total' => 0, 'next' => null]);
        $open = visible_ids($vis);
        $words = preg_split('/\s+/', $q);
        $list = array_values(array_filter($products, function ($p) use ($open, $words) {
            if (!array_intersect_key($open, array_flip($p['cats'] ?? []))) return false;
            $hay = mb_strtolower($p['name'] . ' ' . ($p['desc'] ?? ''));
            foreach ($words as $w) if (!str_contains($hay, $w)) return false;
            return true;
        }));
        out(page_of($list));
    }
    if ($a === 'products') { // details for the items in the buyer's list
        $ids = array_slice(explode(',', $_GET['ids'] ?? ''), 0, 200);
        $open = visible_ids($vis);
        $list = array_values(array_filter($products, fn($p) => in_array($p['id'], $ids, true)
            && array_intersect_key($open, array_flip($p['cats'] ?? []))));
        out(['items' => array_map('public_product', $list)]);
    }
    if ($a === 'me') out(['phone' => $vis['phone'] ?? null, 'name' => $vis['name'] ?? '']);
    out(['error' => 'Unknown action'], 400);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') out(['error' => 'Method not allowed'], 405);
require_same_origin_json();
$raw = file_get_contents('php://input', false, null, 0, 65536);
$in = json_decode($raw, true);
if (!is_array($in)) out(['ok' => false, 'error' => 'Invalid request.'], 400);
if (!empty($in['website'])) out(['ok' => true]); // honeypot

// Rate limit: 20 writes per visitor per hour, 600 per hour for the whole site.
if (!rate_ok('catalogue', 20, 600)) out(['ok' => false, 'error' => 'Too many requests. Please try again later.'], 429);

if ($a === 'identify') {
    if (otp_conf()) { // the number comes from the SMS-verified Firebase token, never from the form
        $phone = firebase_phone((string)($in['idToken'] ?? ''));
        if (!$phone) out(['ok' => false, 'error' => 'Could not verify the code. Please try again.'], 422);
    } else {
        $phone = clean_phone((string)($in['cc'] ?? '91'), (string)($in['phone'] ?? ''));
        if (!$phone) out(['ok' => false, 'error' => 'Please enter a valid mobile number.'], 422);
    }
    $name = trim(mb_substr((string)($in['name'] ?? ''), 0, 80));
    set_visitor(['phone' => $phone, 'name' => $name, 't' => time()] + (otp_conf() ? ['ver' => 1] : []));
    $cat = mb_substr((string)($in['catalogue'] ?? ''), 0, 80);
    update_json('leads.json', [], function (&$leads) use ($phone, $name, $cat) {
        $found = false;
        foreach ($leads as &$l) if ($l['phone'] === $phone) { $l['last'] = date('c'); $l['visits']++; if ($name) $l['name'] = $name; $found = true; }
        unset($l);
        if (!$found) array_unshift($leads, ['phone' => $phone, 'name' => $name, 'first' => date('c'), 'last' => date('c'), 'visits' => 1, 'catalogue' => $cat]);
        $leads = array_slice($leads, 0, 5000);
    });
    out(['ok' => true, 'phone' => $phone]);
}

if ($a === 'order') {
    if (otp_conf() && !$vis) out(['ok' => false, 'error' => 'Please verify your mobile number first.', 'verify' => true], 401);
    $phone = $vis['phone'] ?? clean_phone((string)($in['cc'] ?? '91'), (string)($in['phone'] ?? ''));
    $name = trim(mb_substr((string)($in['name'] ?? ''), 0, 80));
    if (!$phone || $name === '') out(['ok' => false, 'error' => 'Please enter your name and a valid mobile number.'], 422);
    if (!$vis) set_visitor(['phone' => $phone, 'name' => $name, 't' => time()]);
    $byId = []; foreach (products() as $p) $byId[$p['id']] = $p;
    $lines = []; $total = 0;
    foreach (array_slice((array)($in['items'] ?? []), 0, 200) as $it) {
        $p = $byId[$it['id'] ?? ''] ?? null; $qty = max(1, min(999, (int)($it['qty'] ?? 1)));
        if (!$p || ($p['stock'] ?? 'in') !== 'in') continue; // prices are always taken from the server
        $lines[] = ['id' => $p['id'], 'name' => $p['name'], 'qty' => $qty, 'price' => (float)$p['price']];
        $total += $qty * (float)$p['price'];
    }
    if (!$lines) out(['ok' => false, 'error' => 'Your list is empty or the items are no longer available.'], 422);
    $no = 'SM-' . date('ymd') . '-' . strtoupper(new_id(3));
    $order = ['no' => $no, 'time' => date('c'), 'name' => $name, 'phone' => $phone,
        'note' => trim(mb_substr((string)($in['note'] ?? ''), 0, 500)), 'lines' => $lines, 'total' => round($total, 2), 'status' => 'new'];
    update_json('orders.json', [], function (&$orders) use ($order) { array_unshift($orders, $order); $orders = array_slice($orders, 0, 5000); });
    out(['ok' => true, 'no' => $no, 'lines' => $lines, 'total' => $total]);
}
out(['error' => 'Unknown action'], 400);
