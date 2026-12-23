<?php
/**
 * About, Contact and Policies in the black and gold look of the Siliguri Toys catalogue (catalogue/siliguri.css).
 * Takes the text in <main> from the shared page and replaces the shop's header, footer, styles and scripts around it.
 */
declare(strict_types=1);

const INFO_PAGES = ['about.html' => 'About us', 'contact.html' => 'Contact', 'policies.html' => 'Shipping and returns'];

function siliguri_page(string $html, string $f, array $s, string $credit): string
{
    $g = $s['general']; $c = $s['contact'];
    $e = fn($v): string => htmlspecialchars((string) $v, ENT_QUOTES, 'UTF-8');
    $svg = fn(string $d): string => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' . $d . '"/></svg>';
    $money = fn($n): string => $e($g['currency'] ?: '₹') . number_format((float) $n, fmod((float) $n, 1) ? 2 : 0);
    if (!preg_match('#<main>.*?<h1>(.*?)</h1></div></div>(.*)</main>#s', $html, $m)) return $html;
    [, $title, $main] = $m;

    $tel = 'tel:' . preg_replace('/[^\d+]/', '', $c['phone']);
    $wa = 'https://wa.me/' . $e($c['whatsapp']);
    $fill = ['address' => $e($c['address']), 'phone' => '<a href="' . $tel . '">' . $e($c['phone']) . '</a>', 'email' => '<a href="mailto:' . $e($c['email']) . '">' . $e($c['email']) . '</a>',
        'hours' => $e($c['hours']), 'free_above' => $money($s['shipping']['free_above']), 'shipping_fee' => $money($s['shipping']['fee'])];
    $main = preg_replace_callback('#<span data-store="(\w+)">.*?</span>#s', fn($x) => $fill[$x[1]] ?? $x[0], $main);
    if ($c['email'] === '') $main = preg_replace('#<(p|span) data-email-only>.*?</\1>#s', '', $main);

    // Drawn icons instead of emoji, which look different on every phone.
    $pin = $svg('M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5');
    $call = $svg('M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z');
    $chat = $svg('M4 20l1.2-4A8.5 8.5 0 1 1 8.5 19z');
    $main = strtr($main, [
        '📍' => $pin, '📞' => $call, '✉️' => $svg('M3 6h18v12H3zM3 7l9 6 9-6'), '🕘' => $svg('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2'),
        '<span>🤝</span>' => $svg('M4 10v10h16V10M3 10l2-6h14l2 6zM10 20v-5h4v5'), '<span>✅</span>' => $svg('M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5'),
        '<span>💝</span>' => $svg('M3 12V4h8l10 10-8 7zM7.5 8.5h.01'), '🎨 ' => '', '💻 ' => '', '🛒 ' => '',
        'src="assets/' => 'src="/assets/', '<form id="contactForm"' => '<form id="contactForm" data-wa="' . $e($c['whatsapp']) . '" data-store-name="' . $e($g['store_name']) . '"',
    ]);
    if ($g['legal_name'] === $g['store_name']) $main = str_replace($e($g['store_name']) . ' is run by ' . $e($g['legal_name']) . ', ', $e($g['store_name']) . ', ', $main);
    if ($f === 'contact.html') $main = str_replace('<div class="info-list">', '<div class="info-list"><div class="reach"><a class="btn wa" href="' . $wa . '" target="_blank" rel="noopener">' . $chat . 'WhatsApp</a><a class="btn line" href="' . $tel . '">' . $call . 'Call us</a></div>', $main);

    $nav = $links = '';
    foreach (INFO_PAGES as $file => $name) {
        $nav .= '<a href="/' . $file . '"' . ($file === $f ? ' aria-current="page"' : '') . '>' . ($file === 'policies.html' ? 'Policies' : $name) . '</a>';
        $links .= '<a href="/' . $file . "\">$name</a>";
    }
    $logo = $s['design']['logo'] ?: $s['design']['favicon'];
    $head = preg_replace(['#\s*<link rel="stylesheet"[^>]*>#', '#content="\#e8456b"#', '#<html[^>]*>#'], ['', 'content="#14110f"', '<html lang="en" class="premium">'], strstr($html, '</head>', true));
    return $head . '  <link rel="stylesheet" href="/catalogue/catalogue.css?v=5">
  <link rel="stylesheet" href="/catalogue/siliguri.css?v=2">
</head>
<body>
  <header id="top"><div class="bar"><a class="round" href="/catalogue/" aria-label="All products">' . $svg('M20 12H5M11 5l-7 7 7 7') . '</a><div><h1>' . $title . '</h1></div>'
        . ($logo ? '<a class="mark" href="/catalogue/"><img src="/' . $e(ltrim($logo, '/')) . '" alt="' . $e($g['store_name']) . ' home" width="56" height="56"></a>' : '') . '</div></header>
  <nav class="chips" aria-label="Information">' . $nav . '</nav>
  <main class="info">' . $main . '</main>
  <footer id="foot"><div class="foot"><div><h2>Visit the shop</h2><p>' . $e($c['address']) . '</p><p>' . $e($c['hours']) . '</p></div>
    <div><h2>Talk to us</h2>' . $fill['phone'] . '<a href="' . $wa . '" target="_blank" rel="noopener">WhatsApp</a></div>
    <div><h2>Information</h2>' . $links . '</div></div></footer>
' . $credit . '
  <script src="/catalogue/pages.js?v=1" defer></script>
</body>
</html>
';
}
