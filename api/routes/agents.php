<?php
/** Endpoints for AI agents (no login, read-only): llms.txt, MCP server card and MCP server. */
declare(strict_types=1);

route('GET', '/llms.txt', function () {
    header('Content-Type: text/plain; charset=utf-8');
    header('Cache-Control: public, max-age=300');
    echo llms_txt(public_store(), site_base());
    return null;
});

route('GET', '/mcp-server-card', function () {
    header('Access-Control-Allow-Origin: *');
    return mcp_server_card();
});

/* Browser-based MCP clients ask first. No cookies are used, so any site may call it. */
route('OPTIONS', '/mcp', function () {
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Accept, MCP-Protocol-Version');
    http_response_code(204);
    return null;
});

/* MCP over Streamable HTTP: stateless, one JSON reply per request. GET answers 405 because there is no event stream. */
route('POST', '/mcp', function () {
    header('Access-Control-Allow-Origin: *');
    rate_limit('mcp:' . client_ip(), 300, 600);
    $raw = (string) file_get_contents('php://input', false, null, 0, 65537);
    if (strlen($raw) > 65536) throw new HttpError(413, 'Request is too large.');
    $msg = json_decode($raw, true);
    if (json_last_error() !== JSON_ERROR_NONE) { json_out(['jsonrpc' => '2.0', 'id' => null, 'error' => ['code' => -32700, 'message' => 'Parse error.']], 400); return null; }
    $reply = mcp_handle($msg);
    if ($reply === null) http_response_code(202);
    else json_out($reply, ($reply['error']['code'] ?? 0) === -32600 ? 400 : 200);
    return null;
});
