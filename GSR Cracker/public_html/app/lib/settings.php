<?php
declare(strict_types=1);

/**
 * Site settings: key/value pairs stored in the `settings` table.
 * Everything here is editable from Admin → Website Content.
 * Defaults are used until the admin saves a value.
 */

function setting_groups(): array
{
    return [
        'general' => [
            'label' => 'Brand & general',
            'fields' => [
                'site_name' => ['Business name', 'text', 'GSR Fireworks'],
                'tagline' => ['Tagline', 'text', 'Light up your celebrations, safely and lawfully'],
                'logo' => ['Logo (upload)', 'image', ''],
                'favicon' => ['Favicon / app icon (square image)', 'image', ''],
                'announcement_enabled' => ['Show announcement bar', 'bool', '0'],
                'announcement_text' => ['Announcement text', 'text', ''],
                'announcement_link' => ['Announcement link (optional)', 'text', ''],
            ],
        ],
        'home' => [
            'label' => 'Homepage',
            'fields' => [
                'hero_kicker' => ['Hero small heading', 'text', 'GSR Fireworks · Dhupguri'],
                'hero_title' => ['Hero headline', 'text', 'LIGHT UP YOUR CELEBRATIONS'],
                'hero_subtitle' => ['Hero supporting text', 'textarea', 'Celebrate every festival with colour and joy, responsibly. GSR Fireworks supports safe, eco-conscious and lawful celebrations in Dhupguri, Jalpaiguri and across North Bengal.'],
                'hero_video' => ['Hero background video', 'select', 'rotate', hero_video_options()],
                'hero_image' => ['Hero background photo (optional; used when no banner slides exist and the video is off)', 'image', ''],
                'home_categories_title' => ['Categories section title', 'text', 'Explore our range'],
                'home_featured_title' => ['Featured products title', 'text', 'Featured products'],
                'home_safety_title' => ['Safety section title', 'text', 'Safety comes first'],
                'home_safety_text' => ['Safety section text', 'textarea', "Fireworks are for celebration, never for risk. Always light them outdoors in an open space, keep a bucket of water or sand nearby, and make sure children are supervised by an adult at all times."],
                'home_cta_title' => ['Bottom call-to-action title', 'text', 'Planning a celebration?'],
                'home_cta_text' => ['Bottom call-to-action text', 'textarea', 'Message us on WhatsApp or send an enquiry. We will share product information and availability, subject to applicable laws and local permissions.'],
            ],
        ],
        'about' => [
            'label' => 'About page',
            'fields' => [
                'about_title' => ['About heading', 'text', 'About GSR Fireworks'],
                'about_short' => ['Short introduction (homepage)', 'textarea', 'GSR Fireworks is a fireworks business based in Dhupguri, Jalpaiguri district, West Bengal. We help families, communities and event organisers in North Bengal find fireworks for festivals and celebrations, with safety and legal compliance at the centre of everything we do.'],
                'about_body' => ['Full about text (blank line = new paragraph, "## " = heading, "- " = bullet)', 'textarea', "GSR Fireworks is based in Dhupguri, in the Jalpaiguri district of West Bengal. We serve customers across Dhupguri, Jalpaiguri and North Bengal who are looking for fireworks for Diwali, Kali Puja, weddings, New Year and other celebrations.\n\n## What we stand for\n\n- Safety first: clear safety guidance with every enquiry.\n- Lawful business: we deal only in products that may be lawfully sold, and only where local permissions allow.\n- Honest information: we share product details and availability openly.\n- Local service: a local team you can call or message on WhatsApp.\n\n## Our approach\n\nWe believe fireworks should bring joy without harm to people, animals or the environment. We encourage eco-friendly (green) fireworks where available, responsible use during permitted hours, and careful supervision of children."],
                'about_image' => ['About photo (shop, team or storefront)', 'image', ''],
                'about_established' => ['Year established (leave blank if not sure)', 'text', ''],
                'about_owner' => ['Proprietor / owner name (optional)', 'text', ''],
            ],
        ],
        'contact' => [
            'label' => 'Contact details',
            'fields' => [
                'phone' => ['Phone number', 'text', '+91 9332500230'],
                'whatsapp_number' => ['WhatsApp number (with country code)', 'text', '+91 9332500230'],
                'whatsapp_message' => ['Pre-filled WhatsApp message', 'textarea', 'Hello GSR Fireworks, I would like some information about your products.'],
                'email' => ['Email address (leave blank to hide)', 'text', ''],
                'address' => ['Address', 'textarea', "Dhupguri, Jalpaiguri\nWest Bengal, India"],
                'address_locality' => ['Town / city', 'text', 'Dhupguri'],
                'address_district' => ['District', 'text', 'Jalpaiguri'],
                'address_region' => ['State', 'text', 'West Bengal'],
                'postal_code' => ['PIN code (leave blank if not sure)', 'text', ''],
                'business_hours' => ['Business hours (leave blank to hide)', 'textarea', ''],
                'map_link' => ['Google Maps link (share link to your shop)', 'text', ''],
                'map_embed' => ['Google Maps embed URL (https://www.google.com/maps/embed?...)', 'text', ''],
            ],
        ],
        'social' => [
            'label' => 'Social media',
            'fields' => [
                'social_facebook' => ['Facebook page URL', 'text', ''],
                'social_instagram' => ['Instagram URL', 'text', ''],
                'social_youtube' => ['YouTube URL', 'text', ''],
            ],
        ],
        'catalogue' => [
            'label' => 'Catalogue & prices',
            'fields' => [
                'show_prices' => ['Show display prices on the website (only where legally permitted)', 'bool', '0'],
                'price_note' => ['Note shown next to prices', 'text', 'Indicative display price. Final availability and sale are subject to applicable laws and local permissions.'],
                'catalogue_intro' => ['Products page introduction', 'textarea', 'Browse our product information. Availability depends on the season, valid licences and local regulations. Send an enquiry or message us on WhatsApp for details.'],
                'catalogue_pdf' => ['Catalogue / price list link (PDF URL, optional)', 'text', ''],
            ],
        ],
        'legal' => [
            'label' => 'Legal & licensing',
            'fields' => [
                'licence_number' => ['Licence number (only enter after verifying your licence document)', 'text', ''],
                'licence_type' => ['Licence type (e.g. PESO LE-5 / District licence)', 'text', ''],
                'licence_authority' => ['Issuing authority', 'text', ''],
                'licence_valid_until' => ['Licence valid until', 'text', ''],
                'gstin' => ['GSTIN (optional)', 'text', ''],
                'legal_notice' => ['Compliance notice (shown site-wide in footer and on product pages)', 'textarea', 'Product availability and any lawful sale or supply are subject to valid licences, the Explosives Act, 1884, the Explosives Rules, 2008, PESO requirements, directions of the Hon\'ble Supreme Court, environmental regulations and local permissions. We do not sell fireworks online and do not ship fireworks.'],
                'legal_body' => ['Legal & licensing page text', 'textarea', default_legal_body()],
            ],
        ],
        'safety' => [
            'label' => 'Safety page',
            'fields' => [
                'safety_intro' => ['Safety introduction', 'textarea', 'Fireworks are beautiful, and they are also explosives. A few simple precautions keep every celebration safe for your family, your neighbours, animals and the environment.'],
                'safety_dos' => ['Do (one per line)', 'textarea', "Buy only from licensed sellers and check that packaging carries the manufacturer's name and instructions.\nRead and follow the instructions printed on every product.\nLight fireworks outdoors, in an open area away from buildings, vehicles, dry grass and overhead wires.\nKeep a bucket of water and a bucket of sand within reach.\nMake sure an adult lights the fireworks and supervises children at all times.\nWear cotton clothes and closed footwear; tie back long hair.\nLight one firework at a time, at arm's length, using a long agarbatti or a sparkler-lighting stick.\nMove away quickly after lighting and keep spectators at a safe distance.\nDip used sparklers and spent fireworks in water before disposing of them.\nUse fireworks only during the hours allowed by the authorities in your area.\nChoose eco-friendly (green) fireworks where available."],
                'safety_donts' => ['Don\'t (one per line)', 'textarea', "Don't light fireworks indoors, in narrow lanes, or from a balcony or terrace edge.\nDon't hold a firework in your hand while lighting it (except hand-held sparklers).\nDon't try to relight a firework that did not go off. Wait at least 20 minutes, then soak it in water.\nDon't put fireworks in your pocket or carry them in a vehicle carelessly.\nDon't make or modify fireworks at home or combine products.\nDon't let children handle fireworks without adult supervision.\nDon't burst fireworks near hospitals, schools, courts, places of worship or other silence zones.\nDon't burst fireworks near animals, and don't aim them at people.\nDon't wear loose synthetic clothing near fireworks."],
                'safety_firstaid' => ['First aid for burns', 'textarea', "Cool the burn under clean, cool running water for at least 20 minutes.\nRemove rings, bangles or tight clothing near the burn unless stuck to the skin.\nCover loosely with a clean, non-fluffy cloth or cling film.\nDo not apply ice, toothpaste, oil, butter or home remedies.\nFor serious burns or eye injuries, go to the nearest hospital immediately."],
                'emergency_numbers' => ['Emergency numbers (one per line)', 'textarea', "National Emergency: 112\nFire: 101\nAmbulance: 108\nPolice: 100"],
            ],
        ],
        'festivals' => [
            'label' => 'Festivals page',
            'fields' => [
                'festivals_intro' => ['Festivals introduction', 'textarea', 'From Diwali and Kali Puja to weddings and New Year, fireworks add sparkle to the moments that matter. Here is how to celebrate joyfully and responsibly.'],
                'festivals_note' => ['Festival timing note', 'textarea', 'Fireworks may only be used during the times and in the places permitted by the Supreme Court, the West Bengal Pollution Control Board, the district administration and the police for each festival. These rules can change every year, so please check the latest local notices before you celebrate.'],
            ],
        ],
        'policies' => [
            'label' => 'Privacy & terms',
            'fields' => [
                'privacy_body' => ['Privacy policy text', 'textarea', default_privacy_body()],
                'terms_body' => ['Terms & conditions text', 'textarea', default_terms_body()],
                'policies_updated' => ['Policies last updated (date)', 'text', date('j F Y')],
            ],
        ],
        'seo' => [
            'label' => 'SEO & analytics',
            'fields' => [
                'seo_title' => ['Homepage SEO title', 'text', 'GSR Fireworks Dhupguri | Fireworks in Jalpaiguri, West Bengal'],
                'seo_description' => ['Homepage SEO description', 'textarea', 'GSR Fireworks, Dhupguri (Jalpaiguri, West Bengal). Fireworks information, safety guidance and enquiries for Diwali, Kali Puja, weddings and celebrations. Call or WhatsApp +91 9332500230.'],
                'seo_keywords' => ['SEO keywords (optional)', 'text', 'GSR Fireworks Dhupguri, fireworks Dhupguri, GSR Fireworks Jalpaiguri, fireworks Jalpaiguri, fireworks West Bengal, green crackers Dhupguri'],
                'og_image' => ['Social share image (1200×630)', 'image', ''],
                'ga4_id' => ['Google Analytics 4 Measurement ID (G-XXXXXXX)', 'text', ''],
                'gsc_verification' => ['Google Search Console verification code (content="..." value)', 'text', ''],
            ],
        ],
        'footer' => [
            'label' => 'Footer',
            'fields' => [
                'footer_about' => ['Footer short text', 'textarea', 'GSR Fireworks, Dhupguri, Jalpaiguri, West Bengal. Fireworks information and enquiries, with safety and legal compliance first.'],
                'footer_copyright' => ['Copyright line', 'text', 'GSR Fireworks. All rights reserved.'],
            ],
        ],
    ];
}

/** The four HyperFrames hero videos in assets/video/ (see hero-videos/ for their source). */
function hero_videos(): array
{
    return [
        '1' => 'Golden Peony',
        '2' => 'Royal Red & Gold',
        '3' => 'Diwali Diyas',
        '4' => 'Grand Finale',
    ];
}

function hero_video_options(): array
{
    $opts = ['rotate' => 'Rotate all four (a different one on each visit)'];
    foreach (hero_videos() as $k => $label) {
        $opts[$k] = 'Only: ' . $label;
    }
    $opts['off'] = 'Off (use banner photos or animated sky)';
    return $opts;
}

/** Which hero video to show on this page load, or null for none. */
function current_hero_video(): ?string
{
    $choice = setting('hero_video');
    if ($choice === 'off') {
        return null;
    }
    $all = array_map('strval', array_keys(hero_videos())); // PHP turns '1' keys into ints
    $pick = $choice === 'rotate' || !in_array($choice, $all, true) ? $all[random_int(0, count($all) - 1)] : $choice;
    return is_file(PUBLIC_ROOT . '/assets/video/hero-' . $pick . '.mp4') ? (string) $pick : null;
}

function setting_definitions(): array
{
    static $defs = null;
    if ($defs === null) {
        $defs = [];
        foreach (setting_groups() as $group) {
            foreach ($group['fields'] as $key => $f) {
                $defs[$key] = ['label' => $f[0], 'type' => $f[1], 'default' => $f[2], 'options' => $f[3] ?? null];
            }
        }
    }
    return $defs;
}

function settings_cache(?array $reset = null): array
{
    static $cache = null;
    if ($reset !== null) {
        $cache = null;
        return [];
    }
    if ($cache === null) {
        $cache = [];
        try {
            foreach (db_all('SELECT `key`, `value` FROM settings') as $row) {
                $cache[$row['key']] = (string) $row['value'];
            }
        } catch (PDOException $ex) {
            error_log('Settings load failed: ' . $ex->getMessage());
        }
    }
    return $cache;
}

function setting(string $key): string
{
    $cache = settings_cache();
    if (array_key_exists($key, $cache)) {
        return $cache[$key];
    }
    return (string) (setting_definitions()[$key]['default'] ?? '');
}

function setting_bool(string $key): bool
{
    return setting($key) === '1';
}

function save_setting(string $key, string $value): void
{
    db_exec('INSERT INTO settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)', [$key, $value]);
    settings_cache([]);
}

function lines(string $text): array
{
    return array_values(array_filter(array_map('trim', preg_split('/\R/', $text) ?: []), fn($l) => $l !== ''));
}

function default_legal_body(): string
{
    return <<<TXT
## Our commitment

GSR Fireworks is committed to operating within the law. Fireworks are explosives, and their manufacture, storage, possession, transport and sale in India are regulated. Product availability and any sale or supply by GSR Fireworks are subject to valid licences and to all applicable laws, rules, court directions and local permissions.

## Laws and rules that apply to fireworks in India

- The Explosives Act, 1884 and the Explosives Rules, 2008, administered by the Petroleum and Explosives Safety Organisation (PESO).
- Licensing by PESO and/or the District Magistrate, depending on the quantity and type of fireworks stored and sold.
- Directions of the Hon'ble Supreme Court of India on fireworks, including restrictions on the type of fireworks permitted (such as green crackers), banned chemicals, permitted timings and online sales.
- The Environment (Protection) Act, 1986 and noise limits for firecrackers notified under it.
- Orders and notifications of the West Bengal Pollution Control Board, the Government of West Bengal, the district administration of Jalpaiguri and the police.

## What this means for our customers

- This website is a business information and enquiry platform. We do not sell fireworks online, do not collect payment online and do not ship or courier fireworks.
- Products shown on this website are for information. Availability is seasonal and depends on valid licences and the rules in force at the time.
- We deal only in products that may be lawfully sold. We do not supply banned or restricted fireworks.
- Fireworks may only be used during the hours and in the places permitted by the authorities. Please follow local notices.
- Fireworks must not be sold to or used by children without adult supervision.

## Licence information

Licence details are shown on this page once they have been verified and published by GSR Fireworks. You can also ask us for licence details when you visit or enquire.

## Reporting a concern

If you have a concern about safety or compliance, please contact us using the details on our Contact page.

This page is general information about fireworks regulation and is not legal advice. Rules change from time to time; the latest official notifications always prevail.
TXT;
}

function default_privacy_body(): string
{
    return <<<TXT
This privacy policy explains how GSR Fireworks ("we", "us") collects and uses personal information through this website, in line with the Digital Personal Data Protection Act, 2023 and other applicable Indian law.

## Information we collect

- Enquiry details you send us: your name, mobile number, optional email address, subject and message.
- Basic technical information needed to run and protect the website, such as a one-way scrambled (hashed) form of your IP address and your browser type. We use it to prevent spam and abuse.
- If Google Analytics is switched on, anonymous usage statistics about how visitors use the website.

## How we use your information

- To reply to your enquiry by phone, WhatsApp or email.
- To keep records of enquiries and improve our service.
- To protect the website against spam, fraud and misuse.
- To meet our legal obligations.

We do not sell your personal information. We do not send marketing messages unless you ask us to.

## Consent

When you submit the enquiry form you give consent for us to use your details to respond to you. You may withdraw your consent at any time by contacting us.

## Sharing

We share information only with service providers who help us run this website (such as our hosting provider), or when required by law.

## How long we keep it

We keep enquiry records only as long as needed to respond and for reasonable record-keeping, after which they are deleted.

## Your rights

You can ask us to access, correct or delete your personal information, or raise a grievance, by contacting us using the details on our Contact page.

## WhatsApp

If you contact us on WhatsApp, your messages are also handled under WhatsApp's own terms and privacy policy.

## Cookies

This website uses a necessary session cookie for security (for example, to protect forms). If Google Analytics is switched on, it sets analytics cookies.

## Changes

We may update this policy from time to time. The date at the top shows when it was last updated.
TXT;
}

function default_terms_body(): string
{
    return <<<TXT
By using this website you agree to these terms.

## About this website

This website gives information about GSR Fireworks, Dhupguri, Jalpaiguri, West Bengal, and lets you send us enquiries. It is not an online shop. We do not accept orders or payments online and do not ship or deliver fireworks through this website.

## Product information

- Product photos and descriptions are for general information. Actual products, packaging and effects may vary.
- Any price shown is an indicative display price, not an offer for sale.
- Availability is seasonal and is always subject to valid licences, the Explosives Act, 1884, the Explosives Rules, 2008, PESO requirements, Supreme Court directions, environmental rules and local permissions.
- We may decline any enquiry or request that we cannot lawfully fulfil.

## Safe and lawful use

Fireworks must be used strictly according to the manufacturer's instructions, the safety guidance on this website and the rules in force in your area, including permitted times and places. Children must be supervised by an adult. GSR Fireworks is not responsible for injury, damage or loss caused by misuse, or by use that breaks the law or ignores the instructions.

## Age

Fireworks may only be bought by adults. Enquiries must be made by persons aged 18 or above.

## Intellectual property

The content, design, logo and images on this website belong to GSR Fireworks or are used with permission. Please do not copy them without written permission.

## Liability

We try to keep the information on this website accurate and up to date, but we do not guarantee it is complete or free from errors. To the extent permitted by law, we are not liable for any loss arising from use of this website.

## Governing law

These terms are governed by the laws of India. Courts in Jalpaiguri, West Bengal shall have jurisdiction.

## Contact

Questions about these terms can be sent through our Contact page.
TXT;
}
