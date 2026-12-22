<?php
/**
 * IndexNow: instantly tells Bing, Yahoo, DuckDuckGo (via Bing), Yandex, Seznam and Naver about new or
 * changed pages. Google does not use IndexNow; it reads the sitemap (submit it in Search Console).
 */
declare(strict_types=1);

function indexnow_key(): string { return substr(hash('sha256', 'indexnow|' . (string) config('app_key')), 0, 32); }

function site_base(): string { return rtrim((string) config('site_url', 'https://www.sovamart.in'), '/') . '/'; }

/** Submit up to 10,000 URLs. Returns the HTTP status (200/202 = accepted) or 0 on network failure. */
function indexnow_submit(array $urls, int $timeout = 8): int
{
    $urls = array_values(array_unique(array_filter($urls)));
    if (!$urls || !function_exists('curl_init')) return 0;
    $host = parse_url(site_base(), PHP_URL_HOST);
    $payload = json_encode(['host' => $host, 'key' => indexnow_key(), 'keyLocation' => site_base() . indexnow_key() . '.txt', 'urlList' => array_slice($urls, 0, 10000)]);
    $ch = curl_init('https://api.indexnow.org/indexnow');
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $payload, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $timeout,
        CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_HTTPHEADER => ['Content-Type: application/json; charset=utf-8']]);
    curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return $code;
}

/** Every public URL the sitemap lists. */
function public_urls(): array
{
    $b = site_base();
    $urls = [$b, $b . 'shop.html', $b . 'about.html', $b . 'contact.html', $b . 'policies.html'];
    foreach (all('SELECT slug FROM categories WHERE is_active = 1') as $c) $urls[] = $b . 'shop.html?cat=' . rawurlencode($c['slug']);
    foreach (all("SELECT slug FROM products WHERE status = 'published' AND (publish_at IS NULL OR publish_at <= NOW())") as $p) $urls[] = $b . 'product.html?id=' . rawurlencode($p['slug']);
    return $urls;
}
