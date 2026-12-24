<?php
/**
 * Search titles, descriptions and the short text at the bottom of the home and category pages.
 * Written from the words customers type into Google (checked December 2026) and from what the shop really sells.
 * A title or description typed in the admin (Categories > SEO) always wins over the ones here.
 * Only write about products that are really in the shop.
 * Placeholders: {n} number of products, {min} lowest price.
 */
declare(strict_types=1);

const CATEGORY_SEO = [
    'toys' => ['Toy Shop in Dhupguri: Kids Toys from {min} | Sova Mart',
        'Kids toys from {min} at Sova Mart, Dhupguri: dinosaur toys, trains, doctor and kitchen sets, blocks, soft toys and games. Cash on Delivery & UPI.',
        'Looking for a toy shop near you in Dhupguri? Sova Mart (খেলনার দোকান, ধূপগুড়ি) has {n} toys for boys and girls, from {min}: dinosaur toys, trains, police cars, animal sets, building blocks, musical toys, soft toys, games and puzzles.'],
    'kids-toys' => ['Kids Toys Online: Dinosaurs, Trains, Blocks | Sova Mart',
        'Buy kids toys from {min}: dinosaur sets, trains, building blocks, doctor and kitchen sets, learning laptops and musical toys. Sova Mart, Dhupguri.',
        '{n} kids toys from {min}. Choose from the dancing cactus, dinosaur toys with sound, train sets, building blocks, doctor sets, kitchen sets, toy phones, learning laptops, keyboard pianos and karaoke mics. Many make a good birthday gift for boys and girls.'],
    'soft-toys' => ['Soft Toys Online: Panda, Unicorn, Rabbit | Sova Mart',
        'Soft toys from {min}: panda, unicorn, rabbit, elephant, cat, dog and cow. Sova Mart, Dhupguri. Cash on Delivery & UPI.',
        'Soft toys (নরম পুতুল) from {min}: panda, unicorn, rabbit, elephant, cat, dog and cow. A simple gift for a baby girl, a baby boy or a birthday.'],
    'games-puzzles' => ['Games & Puzzles for Kids: Chess, Cubes | Sova Mart',
        'Games and puzzles from {min}: magnetic chess, speed cube, dart game, playing cards, matching games and fishing game. Sova Mart, Dhupguri.',
        '{n} games and puzzles from {min}: magnetic chess, memory chess, speed cube, magnetic dart game, playing cards, stacking blocks, magnetic bar blocks and matching games.'],
    'gifts' => ['Gift Shop in Dhupguri: Lamps & Gift Items | Sova Mart',
        'Gift shop in Dhupguri with LED tree lamps, flower floor lamps, crystal lamps and lantern lamps for birthdays, weddings and the home. COD & UPI.',
        'Sova Mart is a gift shop in Dhupguri (উপহারের দোকান, ধূপগুড়ি). Choose from {n} gift items for a birthday, anniversary, wedding or house warming: LED tree lamps, flower floor lamps, crystal lamps and lantern lamps.'],
    'stationery' => ['Stationery Shop in Dhupguri: LCD Tablet, Art | Sova Mart',
        'Stationery and art supplies from {min}: LCD writing tablets (8.5, 12, 16 inch), marker pens, 150 pcs art set and modelling clay. Sova Mart, Dhupguri.',
        'Stationery and art supplies in Dhupguri from {min}: LCD writing tablets for kids in 8.5, 12 and 16 inch, marker pens in packs of 12 and 24, a 150 piece art set, a writing board and modelling clay.'],
    'novelty-items' => ['Panda Lamp, Crystal Ball Lamp & Gifts | Sova Mart',
        'Novelty gifts from {min}: panda lamp, rabbit lamp, crystal ball lamp, music box, mini fan and unicorn money bank. Sova Mart, Dhupguri. COD & UPI.',
        'Small gifts from {min}: panda lamp, rabbit lamp, crystal ball lamp, 3D lamp, carousel music box, mini fan and a unicorn money bank.'],
    'baby-products' => ['Baby Toys & Teethers in Dhupguri | Sova Mart',
        'Baby products from {min} at Sova Mart, Dhupguri: baby water mat, water teether and spin buddy toy. Cash on Delivery & UPI.',
        'Baby products from {min}: a water mat, a water teether and a spin toy. An easy gift for a baby shower or a first birthday.'],
    'rc-cars-gadgets' => ['Remote Control Cars, Drones & RC Toys | Sova Mart',
        '{n} remote control toys from {min}: drift cars, stunt cars, smoke spray cars, rock crawlers, drones and helicopters. Sova Mart, Dhupguri. COD & UPI.',
        '{n} remote control toys (রিমোট কন্ট্রোল গাড়ি) from {min}: RC drift cars, stunt cars, smoke and spray cars, rock crawlers, Thar, Scorpion, Defender and G-Wagon models, wall climbing cars, drones for kids, remote control helicopters, robots and dinosaurs.'],
];

/** [title, description, page text] for a category, or null when none is written for it. */
function category_seo(string $id, array $list): ?array
{
    if (!isset(CATEGORY_SEO[$id]) || !$list) return null;
    $prices = array_filter(array_map(fn($p) => (float) $p['price'], $list), fn($x) => $x > 0);
    if (!$prices) return null;
    return array_map(fn($t) => strtr($t, ['{n}' => (string) count($list), '{min}' => money_txt(min($prices))]), CATEGORY_SEO[$id]);
}

/** Text block with links to every category that has products. Sits outside the area app.js fills in. */
function seo_block(string $heading, string $text, array $cats, string $current = ''): string
{
    $links = [];
    foreach ($cats as $c) if ($c['count'] > 0 && $c['id'] !== $current) $links[] = '<a href="shop.html?cat=' . h(rawurlencode($c['id'])) . '">' . h($c['name']) . '</a>';
    return '<section class="seo-text"><div class="container" style="padding-top:24px;padding-bottom:32px;line-height:1.7"><h2 style="font-size:1.25rem;margin-bottom:8px">' . h($heading) . '</h2><p>' . h($text) . '</p>'
        . ($links ? '<p style="margin-top:12px"><b>Shop by category:</b> ' . implode(' · ', $links) . '</p>' : '') . '</div></section>';
}

/** Product description without the standard "may vary" note and without the product name repeated. */
function product_blurb(array $p): string
{
    $t = trim((string) preg_replace('/\s+/', ' ', (string) $p['description']));
    $t = str_replace(['Colour and design may vary from the photos.', 'For size, age or battery details, ask us on WhatsApp before ordering.'], '', $t);
    if (str_starts_with($t, $p['name'])) $t = ltrim(substr($t, strlen($p['name'])), ' .');
    $t = trim($t);
    return $t === '' ? '' : rtrim($t, '. ') . '. ';
}
