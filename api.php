<?php
// Public API: GET -> site content; POST -> save an enquiry.
require __DIR__ . '/lib.php';
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    header('Cache-Control: no-cache');
    echo json_encode(content(), JSON_UNESCAPED_UNICODE);
    exit;
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); exit; }

$in = json_decode(file_get_contents('php://input'), true) ?: [];
if (!empty($in['website'])) { echo '{"ok":true}'; exit; } // honeypot: bots fill hidden field
$name  = trim(mb_substr((string)($in['name'] ?? ''), 0, 80));
$phone = trim(mb_substr((string)($in['phone'] ?? ''), 0, 20));
$item  = trim(mb_substr((string)($in['item'] ?? ''), 0, 80));
$msg   = trim(mb_substr((string)($in['msg'] ?? ''), 0, 1000));
if ($name === '' || !preg_match('/^[0-9+ ]{10,15}$/', $phone)) {
    http_response_code(422); echo '{"ok":false,"error":"Name and a valid phone are required."}'; exit;
}

// Simple rate limit: max 5 enquiries per IP per hour.
$ip = hash('sha256', $_SERVER['REMOTE_ADDR'] ?? '');
$rl = read_json('ratelimit.json', []);
$now = time();
$rl = array_filter($rl, fn($t) => $t > $now - 3600);
$recent = array_filter($rl, fn($t, $k) => str_starts_with($k, $ip), ARRAY_FILTER_USE_BOTH);
if (count($recent) >= 5) { http_response_code(429); echo '{"ok":false,"error":"Too many enquiries. Please try later."}'; exit; }
$rl[$ip . ':' . $now . ':' . mt_rand()] = $now;
write_json('ratelimit.json', $rl);

$list = read_json('enquiries.json', []);
array_unshift($list, ['id' => bin2hex(random_bytes(6)), 'time' => date('c'), 'name' => $name,
    'phone' => $phone, 'item' => $item, 'msg' => $msg, 'done' => false]);
write_json('enquiries.json', array_slice($list, 0, 2000));
echo '{"ok":true}';
