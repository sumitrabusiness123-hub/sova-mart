<?php
declare(strict_types=1);

/**
 * Starter content: categories, FAQs and festivals.
 * Only inserted into empty tables, so it never overwrites the admin's work.
 * No products are created: GSR Fireworks adds its real products from the admin panel.
 */
function seed_starter_content(): array
{
    $now = date('Y-m-d H:i:s');
    $done = [];

    if ((int) db_value('SELECT COUNT(*) FROM categories') === 0) {
        $cats = [
            ['Sparklers', 'Hand-held sparklers in different lengths and colours, a favourite for family celebrations.'],
            ['Flower Pots', 'Ground fountains that throw up a shower of golden and coloured sparks.'],
            ['Ground Chakkars', 'Spinning ground wheels with colourful sparks.'],
            ['Fancy Fountains', 'Multi-colour fountains with crackling and colour-changing effects.'],
            ['Pencils & Candles', 'Colour pencils and candle-type novelties for a gentle, colourful display.'],
            ['Aerial Fireworks', 'Sky shots and aerial novelties for open grounds and organised displays.'],
            ['Gift Boxes', 'Assorted family packs and gift boxes for festivals and corporate gifting.'],
            ['Green Crackers', 'Eco-friendly fireworks designed for reduced emissions, where available.'],
        ];
        foreach ($cats as $i => [$name, $desc]) {
            db_insert('categories', [
                'name' => $name, 'slug' => slugify($name), 'description' => $desc,
                'sort_order' => ($i + 1) * 10, 'is_active' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);
        }
        $done[] = count($cats) . ' categories';
    }

    if ((int) db_value('SELECT COUNT(*) FROM faqs') === 0) {
        $faqs = [
            ['Where is GSR Fireworks located?', 'We are in Dhupguri, Jalpaiguri district, West Bengal. See the Contact page for our full address, phone number and map.'],
            ['Can I order fireworks online on this website?', 'No. This website is for information and enquiries only. We do not take online orders or payments, and we do not ship or courier fireworks. Please call us, message us on WhatsApp or send an enquiry.'],
            ['How do I enquire about a product?', 'Tap "Enquire" on any product to send us a message, or tap the WhatsApp button to chat with us. We will reply with information and availability.'],
            ['Do you deliver fireworks?', 'We do not ship or courier fireworks. Any supply is subject to valid licences, applicable laws and local permissions. Please contact us to discuss your requirement.'],
            ['Do you have green crackers?', 'Where available, we encourage eco-friendly (green) fireworks. Availability changes by season, so please enquire for current information.'],
            ['When can fireworks be burst?', 'Only during the times and at the places permitted by the Supreme Court, the West Bengal Pollution Control Board and local authorities for each festival. These rules may change every year, so please check the latest local notice.'],
            ['Are the prices on the website final?', 'Any price shown is an indicative display price only. It is not an offer for sale. Availability and any lawful sale depend on licences, regulations and local permissions.'],
            ['Can children use fireworks?', 'Children must always be supervised by an adult. Fireworks can only be bought by adults. Please read our Safety page before you celebrate.'],
            ['Do you supply fireworks for weddings and events?', 'Please contact us with your event details. We will let you know what we can lawfully offer and any permissions that may be needed.'],
        ];
        foreach ($faqs as $i => [$q, $a]) {
            db_insert('faqs', ['question' => $q, 'answer' => $a, 'sort_order' => ($i + 1) * 10, 'is_published' => 1, 'created_at' => $now]);
        }
        $done[] = count($faqs) . ' FAQs';
    }

    if ((int) db_value('SELECT COUNT(*) FROM festivals') === 0) {
        $fests = [
            ['Diwali', 'October / November', 'The festival of lights. Celebrate with diyas, rangoli and fireworks during the permitted hours, and choose green crackers where available.'],
            ['Kali Puja', 'October / November', 'In Bengal, Kali Puja night is lit up with lamps and fireworks. Celebrate safely with family, away from crowded lanes and pandals.'],
            ['Chhath Puja', 'October / November', 'Celebrate devotion at the ghats responsibly. Keep fireworks well away from water-side crowds and offerings.'],
            ['New Year', '31 December / 1 January', 'Welcome the new year with sparkle, only during the time window permitted by the authorities.'],
            ['Weddings & receptions', 'All year', 'Add a grand moment to the celebration. Organised displays at weddings may need permission from local authorities; plan ahead and keep guests at a safe distance.'],
            ['Birthdays & family functions', 'All year', 'Sparklers and gentle fountains add joy to family occasions. Always light them outdoors with an adult in charge.'],
        ];
        foreach ($fests as $i => [$name, $season, $desc]) {
            db_insert('festivals', ['name' => $name, 'season' => $season, 'description' => $desc, 'sort_order' => ($i + 1) * 10, 'is_published' => 1, 'created_at' => $now]);
        }
        $done[] = count($fests) . ' festivals';
    }

    return $done;
}
