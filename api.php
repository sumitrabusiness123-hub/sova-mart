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
require_same_origin_json();

$in = json_decode(file_get_contents('php://input', false, null, 0, 65536), true);
if (!is_array($in)) { http_response_code(400); echo '{"ok":false,"error":"Invalid request."}'; exit; }
if (!empty($in['website'])) { echo '{"ok":true}'; exit; } // honeypot: bots fill hidden field
$name  = trim(mb_substr((string)($in['name'] ?? ''), 0, 80));
$phone = trim(mb_substr((string)($in['phone'] ?? ''), 0, 20));
$item  = trim(mb_substr((string)($in['item'] ?? ''), 0, 80));
$msg   = trim(mb_substr((string)($in['msg'] ?? ''), 0, 1000));
if ($name === '' || !preg_match('/^[0-9+ ]{10,15}$/', $phone)) {
    http_response_code(422); echo '{"ok":false,"error":"Name and a valid phone are required."}'; exit;
}

// Rate limit: 5 enquiries per visitor per hour, 200 per hour for the whole site.
if (!rate_ok('enquiry', 5, 200)) { http_response_code(429); echo '{"ok":false,"error":"Too many enquiries. Please try later."}'; exit; }

$row = ['id' => bin2hex(random_bytes(6)), 'time' => date('c'), 'name' => $name,
    'phone' => $phone, 'item' => $item, 'msg' => $msg, 'done' => false];
update_json('enquiries.json', [], function (&$list) use ($row) { array_unshift($list, $row); $list = array_slice($list, 0, 2000); });
echo '{"ok":true}';
