<?php
/**
 * What AI agents read: product search, the Markdown homepage, llms.txt and the public MCP server.
 * Everything comes from the same cached store data as the website, so admin changes show here too.
 */
declare(strict_types=1);

require_once __DIR__ . '/indexnow.php'; // site_base()

const MCP_VERSIONS = ['2025-11-25', '2025-06-18']; // newest first
const CONTENT_SIGNAL = 'search=yes, ai-train=no';  // to change it, add a Content-Signal line in admin → SEO → Extra robots.txt rules

/* ---------------- shared with render.php ---------------- */

function money_txt($n): string { return '₹' . number_format((float) $n, ((float) $n == floor((float) $n)) ? 0 : 2); }

function abs_url(string $base, ?string $path): ?string
{
    if (!$path) return null;
    return preg_match('#^https?://#', $path) ? $path : $base . ltrim($path, '/');
}

/** No selling price yet: shown as "Price on request", without an offer in the structured data. */
function on_request(array $p): bool { return !($p['regular_price'] > 0); }

function product_link(array $p): string { return 'product.html?id=' . rawurlencode($p['id']); }

/** Published store data, from the cache when it is fresh. */
function public_store(): array
{
    $data = cache_get('store', 300);
    if (!$data) { $data = store_payload(false); cache_put('store', $data); }
    return $data;
}

/** Social profiles saved in the admin (Website design → Contact & social). Empty until the shop adds them. */
function social_profiles(array $social): array
{
    $urls = array_map(fn($k) => trim((string) ($social[$k] ?? '')), ['instagram', 'facebook', 'youtube']);
    return array_values(array_filter($urls, fn($u) => (bool) preg_match('#^https?://[^\s/]+/\S+#i', $u)));
}

/* ---------------- Markdown ---------------- */

/** True when the client asks for Markdown and does not prefer HTML. */
function wants_markdown(string $accept): bool
{
    $q = ['text/markdown' => 0.0, 'text/html' => 0.0];
    foreach (explode(',', strtolower($accept)) as $part) {
        $bits = array_map('trim', explode(';', $part));
        if (!isset($q[$bits[0]])) continue;
        $v = 1.0;
        foreach (array_slice($bits, 1) as $b) if (str_starts_with($b, 'q=')) $v = (float) substr($b, 2);
        $q[$bits[0]] = $v;
    }
    return $q['text/markdown'] > 0 && $q['text/markdown'] >= $q['text/html'];
}

function md($s): string { return addcslashes(trim(preg_replace('/\s+/u', ' ', (string) $s)), '\\[]*_`<>#'); }

function price_label(array $p): string
{
    if (on_request($p)) return 'price on request';
    return money_txt($p['price']) . (!empty($p['mrp']) ? ' (MRP ' . money_txt($p['mrp']) . ')' : '');
}

function md_categories(array $d, string $base): string
{
    $out = '';
    foreach ($d['categories'] as $c) {
        if ($c['count'] > 0) $out .= '- [' . md($c['name']) . "]({$base}shop.html?cat=" . rawurlencode($c['id']) . "): {$c['count']} products\n";
    }
    return $out;
}

function md_buying(array $s, array $pay): string
{
    $ways = array_keys(array_filter(['Cash on Delivery' => $pay['cod'], 'UPI' => $pay['upi'], 'online payment' => $pay['online']]));
    return '- Delivery: free on orders of ' . money_txt($s['shipping']['free_above']) . ' or more, otherwise ' . money_txt($s['shipping']['fee']) . "\n"
        . ($ways ? '- Payment: ' . implode(', ', $ways) . "\n" : '')
        . "- Returns: unused items in original packaging within 7 days of delivery\n";
}

function md_contact(array $s): string
{
    $c = $s['contact'];
    return '- Phone: ' . md($c['phone']) . "\n- WhatsApp: https://wa.me/" . md($c['whatsapp']) . ($c['email'] ? "\n- Email: " . md($c['email']) : '')
        . "\n- Address: " . md($s['general']['legal_name']) . ', ' . md($c['address']) . "\n- Hours: " . md($c['hours']) . "\n";
}

function md_pages(string $base): string
{
    return "- [About]({$base}about.html): who runs the shop\n- [Contact]({$base}contact.html): phone, WhatsApp, email and address\n"
        . "- [Store policies]({$base}policies.html): shipping, returns, privacy and terms\n";
}

/** The homepage as Markdown. */
function home_markdown(array $d, string $base): string
{
    $s = $d['settings'];
    $feat = array_slice(array_values(array_filter($d['products'], fn($p) => $p['featured'] || $p['bestseller'])) ?: $d['products'], 0, 12);
    return '# ' . md($s['general']['store_name']) . "\n\n" . md($s['general']['site_description']) . "\n\n"
        . "[Shop all products]({$base}shop.html) · [Search]({$base}shop.html?q=teddy) (change `q`) · [llms.txt]({$base}llms.txt)\n\n"
        . "## Shop by category\n\n" . md_categories($d, $base)
        . "\n## Featured\n\n" . implode('', array_map(fn($p) => '- [' . md($p['name']) . "]($base" . product_link($p) . '): ' . price_label($p) . "\n", $feat))
        . "\n## Delivery and payment\n\n" . md_buying($s, $d['payment'])
        . "\n## Contact\n\n" . md_contact($s)
        . "\n## About\n\n" . md_pages($base);
}

function llms_txt(array $d, string $base): string
{
    $s = $d['settings'];
    return '# ' . md($s['general']['store_name']) . "\n\n> " . md($s['general']['site_description']) . "\n\n"
        . "Prices are in Indian Rupees and include taxes. An order is confirmed once the shop accepts it on WhatsApp.\n\n"
        . "## Shop\n\n- [Homepage]($base): send `Accept: text/markdown` for a Markdown version\n"
        . "- [All products]({$base}shop.html): " . count($d['products']) . " products; search with `?q=`\n"
        . "- [Visual catalogue]({$base}catalogue/): products by price and type\n- [Sitemap]({$base}sitemap.xml): every product and category page\n"
        . "\n## Categories\n\n" . md_categories($d, $base)
        . "\n## Delivery and payment\n\n" . md_buying($s, $d['payment'])
        . "\n## About\n\n" . md_pages($base)
        . "\n## Contact\n\n" . md_contact($s)
        . "\n## For agents\n\n- [MCP server card]({$base}.well-known/mcp/server-card.json): read-only MCP server at {$base}mcp (Streamable HTTP, no sign-in) to search products and check price and stock\n";
}

/* ---------------- products for agents ---------------- */

function agent_product(array $p, array $cats, string $base, bool $full = false): array
{
    $out = ['id' => $p['id'], 'name' => $p['name'], 'price_inr' => on_request($p) ? null : (float) $p['price'], 'in_stock' => $p['stock'] > 0,
        'category' => $cats[$p['category']]['name'] ?? null, 'url' => $base . product_link($p)];
    if (on_request($p)) $out['note'] = 'Price on request: ask the shop on WhatsApp.';
    if (!$full) return $out;
    return $out + ['mrp_inr' => on_request($p) ? null : $p['mrp'], 'sku' => $p['sku'], 'brand' => $p['brand'], 'description' => $p['description'],
        'subcategory' => $cats[$p['subcategory']]['name'] ?? null, 'age' => $p['age'], 'offer' => $p['offer']['name'] ?? null,
        'images' => array_map(fn($i) => abs_url($base, $i['src']), $p['images'])];
}

/** Products that contain every word of the query, with optional category and price limits. */
function agent_search(array $d, array $a): array
{
    $cats = array_column($d['categories'], null, 'id');
    $words = preg_split('/\s+/u', mb_strtolower(trim($a['query'] ?? '')), -1, PREG_SPLIT_NO_EMPTY);
    $cat = $a['category'] ?? '';
    $max = $a['max_price'] ?? null;
    $hits = array_values(array_filter($d['products'], function ($p) use ($cats, $words, $cat, $max, $a) {
        if ($cat !== '' && $p['category'] !== $cat && $p['subcategory'] !== $cat) return false;
        if ($max !== null && (on_request($p) || $p['price'] > $max)) return false;
        if (!empty($a['in_stock_only']) && $p['stock'] <= 0) return false;
        $text = mb_strtolower(implode(' ', [$p['name'], $p['description'], $p['brand'], implode(' ', $p['tags']), $cats[$p['category']]['name'] ?? '', $cats[$p['subcategory']]['name'] ?? '']));
        foreach ($words as $w) if (!str_contains($text, $w)) return false;
        return true;
    }));
    $base = site_base();
    return ['total' => count($hits), 'products' => array_map(fn($p) => agent_product($p, $cats, $base), array_slice($hits, 0, $a['limit'] ?? 10))];
}

/* ---------------- MCP server (read-only) ---------------- */

final class McpError extends Exception {}

function mcp_tools(): array
{
    $ro = ['readOnlyHint' => true, 'openWorldHint' => false];
    return [
        ['name' => 'search_products', 'title' => 'Search products', 'description' => 'Search the toys, gifts, stationery and party supplies sold by ' . setting('general.store_name') . '. Returns names, prices in INR, stock and links.',
            'inputSchema' => ['type' => 'object', 'properties' => [
                'query' => ['type' => 'string', 'description' => 'Words to look for, e.g. "rc car". Leave out to list products.'],
                'category' => ['type' => 'string', 'description' => 'Category id from list_categories, e.g. "soft-toys".'],
                'max_price' => ['type' => 'number', 'minimum' => 0, 'description' => 'Highest price in INR.'],
                'in_stock_only' => ['type' => 'boolean', 'description' => 'Only products in stock.'],
                'limit' => ['type' => 'integer', 'minimum' => 1, 'maximum' => 50, 'description' => 'Number of products to return (default 10).'],
            ], 'additionalProperties' => false], 'annotations' => $ro],
        ['name' => 'get_product', 'title' => 'Get product', 'description' => 'Full details of one product: price, stock, description, suitable age and photos.',
            'inputSchema' => ['type' => 'object', 'properties' => ['id' => ['type' => 'string', 'description' => 'Product id from search_products.']],
                'required' => ['id'], 'additionalProperties' => false], 'annotations' => $ro],
        ['name' => 'list_categories', 'title' => 'List categories', 'description' => 'Product categories with their ids and number of products.',
            'inputSchema' => ['type' => 'object', 'properties' => (object) [], 'additionalProperties' => false], 'annotations' => $ro],
        ['name' => 'get_store_info', 'title' => 'Get store information', 'description' => 'Contact details, opening hours, delivery charges, payment methods and return policy.',
            'inputSchema' => ['type' => 'object', 'properties' => (object) [], 'additionalProperties' => false], 'annotations' => $ro],
    ];
}

/** Check tool arguments against the tool's own inputSchema. */
function mcp_check_args(array $tool, array $args): void
{
    $schema = $tool['inputSchema'];
    $props = (array) $schema['properties'];
    foreach ($schema['required'] ?? [] as $k) if (!isset($args[$k])) throw new McpError("Missing argument: $k", -32602);
    foreach ($args as $k => $v) {
        $r = $props[$k] ?? null;
        if (!$r) throw new McpError("Unknown argument: $k", -32602);
        $ok = match ($r['type']) {
            'string' => is_string($v) && mb_strlen($v) <= 200,
            'integer' => is_int($v),
            'number' => is_int($v) || is_float($v),
            'boolean' => is_bool($v),
        };
        if (!$ok || (isset($r['minimum']) && $v < $r['minimum']) || (isset($r['maximum']) && $v > $r['maximum'])) throw new McpError("Invalid value for argument: $k", -32602);
    }
}

function mcp_call(string $name, array $args): array
{
    $tool = array_column(mcp_tools(), null, 'name')[$name] ?? throw new McpError("Unknown tool: $name", -32602);
    mcp_check_args($tool, $args);
    $d = public_store(); $s = $d['settings']; $base = site_base();
    $fail = fn(string $msg) => ['content' => [['type' => 'text', 'text' => $msg]], 'isError' => true];
    if (!empty($s['maintenance']['enabled'])) return $fail('The store is under maintenance. Please try again later.');
    switch ($name) {
        case 'search_products': $out = agent_search($d, $args); break;
        case 'get_product':
            $p = array_column($d['products'], null, 'id')[$args['id']] ?? null;
            if (!$p) return $fail('Product not found. Use search_products to find its id.');
            $out = agent_product($p, array_column($d['categories'], null, 'id'), $base, true);
            break;
        case 'list_categories':
            $out = ['categories' => array_values(array_map(fn($c) => ['id' => $c['id'], 'name' => $c['name'], 'parent' => $c['parent'], 'products' => $c['count'],
                'url' => $base . 'shop.html?cat=' . rawurlencode($c['id'])], array_filter($d['categories'], fn($c) => $c['count'] > 0)))];
            break;
        default:
            $c = $s['contact'];
            $out = ['name' => $s['general']['store_name'], 'legal_name' => $s['general']['legal_name'], 'url' => $base, 'phone' => $c['phone'],
                'whatsapp' => 'https://wa.me/' . $c['whatsapp'], 'email' => $c['email'], 'address' => $c['address'], 'hours' => $c['hours'],
                'delivery' => ['free_from_inr' => $s['shipping']['free_above'], 'fee_inr' => $s['shipping']['fee']],
                'payment' => ['cash_on_delivery' => $d['payment']['cod'], 'upi' => $d['payment']['upi'], 'online' => $d['payment']['online']],
                'returns' => 'Unused items in original packaging within 7 days of delivery.', 'policies_url' => $base . 'policies.html'];
    }
    return ['content' => [['type' => 'text', 'text' => json_encode($out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]], 'structuredContent' => $out, 'isError' => false];
}

/** Each shop on these files names itself, e.g. in.sovamart/store for sovamart.in. */
function mcp_server_info(): array
{
    $host = preg_replace('/^www\./', '', (string) parse_url(site_base(), PHP_URL_HOST));
    return ['name' => implode('.', array_reverse(explode('.', $host))) . '/store', 'title' => setting('general.store_name'), 'version' => APP_VERSION];
}

/** Answer one JSON-RPC message. Returns null for notifications and responses, which get no reply. */
function mcp_handle($msg): ?array
{
    $id = is_array($msg) ? ($msg['id'] ?? null) : null;
    $error = fn(int $code, string $text) => ['jsonrpc' => '2.0', 'id' => is_int($id) || is_string($id) ? $id : null, 'error' => ['code' => $code, 'message' => $text]];
    if (!is_array($msg) || ($msg['jsonrpc'] ?? null) !== '2.0') return $error(-32600, 'Invalid request.');
    if (!isset($msg['method']) && (isset($msg['result']) || isset($msg['error']))) return null;
    if (!is_string($msg['method'] ?? null)) return $error(-32600, 'Invalid request.');
    if (!array_key_exists('id', $msg)) return null;
    if (!is_int($id) && !is_string($id)) return $error(-32600, 'Invalid request id.');
    $params = $msg['params'] ?? [];
    if (!is_array($params)) return $error(-32602, 'Invalid params.');
    try {
        switch ($msg['method']) {
            case 'initialize':
                $want = $params['protocolVersion'] ?? '';
                $result = ['protocolVersion' => in_array($want, MCP_VERSIONS, true) ? $want : MCP_VERSIONS[0], 'capabilities' => ['tools' => ['listChanged' => false]],
                    'serverInfo' => mcp_server_info(), 'instructions' => 'Read-only access to the ' . setting('general.store_name') . ' catalogue. Orders are placed by the customer on the website.'];
                break;
            case 'ping': $result = (object) []; break;
            case 'tools/list': $result = ['tools' => mcp_tools()]; break;
            case 'tools/call':
                $args = $params['arguments'] ?? [];
                if (!is_string($params['name'] ?? null) || !is_array($args)) throw new McpError('Invalid params.', -32602);
                $result = mcp_call($params['name'], $args);
                break;
            default: throw new McpError('Method not found.', -32601);
        }
    } catch (McpError $e) {
        return $error($e->getCode(), $e->getMessage());
    }
    return ['jsonrpc' => '2.0', 'id' => $id, 'result' => $result];
}

/** Server card: SEP-2127 fields, plus the capabilities and transport fields of the earlier SEP-1649 draft. */
function mcp_server_card(): array
{
    $base = site_base();
    return ['$schema' => 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json'] + mcp_server_info() + [
        'description' => 'Search toys and gifts in this online shop; check prices, stock, delivery and store details.',
        'websiteUrl' => $base,
        'remotes' => [['type' => 'streamable-http', 'url' => $base . 'mcp', 'supportedProtocolVersions' => MCP_VERSIONS]],
        'serverInfo' => mcp_server_info(),
        'transport' => ['type' => 'streamable-http', 'endpoint' => $base . 'mcp'],
        'capabilities' => ['tools' => ['listChanged' => false]],
        'authentication' => ['required' => false],
    ];
}
