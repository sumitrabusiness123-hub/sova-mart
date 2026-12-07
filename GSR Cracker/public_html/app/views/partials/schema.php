<?php
/** JSON-LD structured data. Only facts the admin has entered are included. */
$meta = $meta ?? [];
$sameAs = array_values(array_filter([safe_url(setting('social_facebook')), safe_url(setting('social_instagram')), safe_url(setting('social_youtube'))]));
$address = array_filter([
    '@type' => 'PostalAddress',
    'addressLocality' => setting('address_locality'),
    'addressRegion' => setting('address_region'),
    'postalCode' => setting('postal_code'),
    'addressCountry' => 'IN',
]);
$business = array_filter([
    '@context' => 'https://schema.org',
    '@type' => 'Store',
    '@id' => abs_url('/#business'),
    'name' => setting('site_name'),
    'url' => abs_url('/'),
    'telephone' => '+' . (strlen(digits_only(setting('phone'))) === 10 ? '91' : '') . digits_only(setting('phone')),
    'email' => setting('email') ?: null,
    'image' => abs_url(setting('og_image') ? upload_url(setting('og_image')) : '/assets/img/og-image.jpg'),
    'logo' => setting('logo') ? abs_url(upload_url(setting('logo'))) : abs_url('/assets/img/apple-touch-icon.png'),
    'description' => setting('seo_description'),
    'address' => $address,
    'areaServed' => ['Dhupguri', 'Jalpaiguri', 'North Bengal'],
    'hasMap' => safe_url(setting('map_link')) ?: null,
    'sameAs' => $sameAs ?: null,
]);
$graph = [$business];
if (!empty($meta['breadcrumbs'])) {
    $items = [];
    foreach ($meta['breadcrumbs'] as $i => [$name, $url]) {
        $items[] = ['@type' => 'ListItem', 'position' => $i + 1, 'name' => $name, 'item' => abs_url($url)];
    }
    $graph[] = ['@context' => 'https://schema.org', '@type' => 'BreadcrumbList', 'itemListElement' => $items];
}
if (!empty($meta['faq'])) {
    $graph[] = ['@context' => 'https://schema.org', '@type' => 'FAQPage', 'mainEntity' => array_map(fn($f) => [
        '@type' => 'Question', 'name' => $f['question'], 'acceptedAnswer' => ['@type' => 'Answer', 'text' => $f['answer']],
    ], $meta['faq'])];
}
foreach ($graph as $node): ?>
<script type="application/ld+json"><?= json_encode($node, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
<?php endforeach;
