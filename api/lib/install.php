<?php
/**
 * Migrations and first-run data. Safe to run repeatedly: migrations are tracked in
 * schema_migrations and seeding only fills empty tables.
 */
declare(strict_types=1);

function run_migrations(): array
{
    db()->exec('CREATE TABLE IF NOT EXISTS schema_migrations (version VARCHAR(100) PRIMARY KEY, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
    $done = array_column(all('SELECT version FROM schema_migrations'), 'version');
    $applied = [];
    $files = glob(dirname(__DIR__) . '/migrations/*.sql');
    sort($files);
    foreach ($files as $f) {
        $v = basename($f, '.sql');
        if (in_array($v, $done, true)) continue;
        $sql = preg_replace('/^--.*$/m', '', (string) file_get_contents($f));
        foreach (array_filter(array_map('trim', explode(';', $sql))) as $stmt) db()->exec($stmt);
        q('INSERT INTO schema_migrations (version) VALUES (?)', [$v]);
        $applied[] = $v;
    }
    return $applied;
}

function seed_initial(): array
{
    $log = [];
    if (!val('SELECT COUNT(*) FROM roles')) {
        foreach (default_roles() as $slug => [$name, $desc, $perms]) {
            insert('roles', ['slug' => $slug, 'name' => $name, 'description' => $desc, 'permissions' => json_encode($perms), 'is_system' => 1]);
        }
        $log[] = 'roles';
    }
    if (!val('SELECT COUNT(*) FROM categories')) {
        $cats = [
            ['Toys', 'toys', '🧸', '#ffe1e8', [['Soft Toys', 'soft-toys', '🧸'], ['Kids\' Toys', 'kids-toys', '🚂'], ['Games & Puzzles', 'games-puzzles', '🧩']]],
            ['Gifts', 'gifts', '🎁', '#fff1d6', [['Personalised Gifts', 'personalised-gifts', '🖼️']]],
            ['Stationery', 'stationery', '✏️', '#e4f1ff', []],
            ['Novelty Items', 'novelty-items', '✨', '#efe6ff', []],
            ['Household Products', 'household-products', '🏠', '#e1f7ea', [['Home Decor', 'home-decor', '🪔']]],
            ['Baby Products', 'baby-products', '🍼', '#e6f7ff', []],
            ['Artificial Flowers', 'artificial-flowers', '💐', '#ffe8f3', []],
            ['RC Cars and Gadgets', 'rc-cars-gadgets', '🏎️', '#dff3ff', []],
            ['Birthday and Party Items', 'birthday-party', '🎈', '#ffe6d9', []],
        ];
        foreach ($cats as $i => [$name, $slug, $emoji, $color, $subs]) {
            $pid = insert('categories', ['name' => $name, 'slug' => $slug, 'emoji' => $emoji, 'color' => $color, 'sort_order' => $i + 1]);
            foreach ($subs as $j => [$sn, $ss, $se]) insert('categories', ['parent_id' => $pid, 'name' => $sn, 'slug' => $ss, 'emoji' => $se, 'color' => $color, 'sort_order' => $j + 1]);
        }
        $log[] = 'categories';
    }
    if (!val('SELECT COUNT(*) FROM products')) {
        $cid = fn(string $slug) => (int) val('SELECT id FROM categories WHERE slug = ?', [$slug]);
        // The catalogue that was live on the website before the admin system (moved into the database).
        $items = [
            ['teddy-bear-60', 'Cuddly Teddy Bear (60 cm)', 'toys', 'soft-toys', 599, 899, '🧸', 'bestseller,teddy,birthday,valentine', 12, 'All ages', "An extra-soft teddy bear with a satin bow. Stitched for hugs, safe for little ones and perfect as a birthday or anniversary gift."],
            ['unicorn-plush', 'Rainbow Unicorn Plush', 'toys', 'soft-toys', 449, 599, '🦄', 'new,unicorn,girls', 8, '3+ years', 'A pastel unicorn with a shimmering horn and rainbow mane. Light, washable and great for bedtime.'],
            ['panda-pillow', 'Panda Cushion Pillow', 'toys', 'soft-toys', 349, 499, '🐼', 'cushion,panda', 15, 'All ages', 'A round panda cushion that doubles as a pillow. Soft velvet fabric with a zip cover.'],
            ['rc-car', 'Remote Control Racing Car', 'rc-cars-gadgets', null, 899, 1299, '🏎️', 'bestseller,rc,car,boys', 6, '6+ years', 'A fast 2.4 GHz remote control car with rechargeable battery, LED lights and rubber tyres that grip any floor.'],
            ['building-blocks', 'Building Blocks Set (120 pcs)', 'toys', 'kids-toys', 649, 799, '🧱', 'blocks,learning,stem', 10, '3+ years', 'Colourful interlocking blocks that build creativity and motor skills. Comes in a storage tub.'],
            ['doctor-set', 'Pretend Play Doctor Set', 'toys', 'kids-toys', 399, 549, '🩺', 'pretend,role play', 9, '3+ years', 'A complete doctor kit with stethoscope, thermometer and carry case for hours of pretend play.'],
            ['dino-toy', 'Walking Dinosaur with Sound', 'toys', 'kids-toys', 549, 749, '🦖', 'new,dinosaur,sound', 0, '3+ years', 'A battery-powered dinosaur that walks, roars and lights up. Batteries not included.'],
            ['jigsaw-500', 'Jigsaw Puzzle — 500 Pieces', 'toys', 'games-puzzles', 379, 499, '🧩', 'puzzle,family', 14, '8+ years', 'A scenic 500-piece puzzle printed on thick board. A calm, screen-free activity for the whole family.'],
            ['ludo-snakes', 'Ludo & Snakes-Ladders 2-in-1', 'toys', 'games-puzzles', 199, 249, '🎲', 'bestseller,board game,family', 30, '4+ years', 'The classic two-in-one board with dice and counters. A must-have for family game nights.'],
            ['chess-magnetic', 'Magnetic Travel Chess', 'toys', 'games-puzzles', 299, 399, '♟️', 'chess,travel', 11, '6+ years', 'A foldable magnetic chess board, so pieces stay put in the car, train or on holiday.'],
            ['photo-frame', 'Personalised Photo Frame', 'gifts', 'personalised-gifts', 499, 699, '🖼️', 'bestseller,personalised,anniversary,birthday', 20, null, 'A wooden photo frame with your message engraved. Send us your photo and text on WhatsApp after ordering.'],
            ['coffee-mug', 'Printed Coffee Mug', 'gifts', 'personalised-gifts', 249, 349, '☕', 'mug,personalised,office', 25, null, 'A ceramic 330 ml mug printed with your photo or a message. Microwave and dishwasher safe.'],
            ['gift-hamper', 'Chocolate Gift Hamper', 'gifts', null, 999, 1299, '🍫', 'new,hamper,festival,diwali', 7, null, 'An assorted chocolate hamper in a decorated basket with a greeting card. Ready to gift.'],
            ['led-name-lamp', 'LED Name Lamp', 'gifts', 'personalised-gifts', 799, 1099, '💡', 'personalised,lamp,room', 5, null, 'An acrylic night lamp engraved with a name, lit by a warm LED base. USB powered.'],
            ['diya-set', 'Decorative Diya Set (6 pcs)', 'household-products', 'home-decor', 299, 399, '🪔', 'diwali,festival,decor', 18, null, 'Hand-painted clay diyas for festivals and puja. Reusable and beautifully finished.'],
            ['fairy-lights', 'Warm Fairy String Lights (10 m)', 'household-products', 'home-decor', 249, 349, '✨', 'lights,decor,festival', 22, null, 'Ten metres of warm-white LED lights with a plug-in adapter and eight lighting modes.'],
            ['showpiece-elephant', 'Brass-finish Elephant Showpiece', 'novelty-items', null, 549, 799, '🐘', 'showpiece,gift', 6, null, 'A lucky elephant figurine with a brass finish. A graceful touch for any shelf or office desk.'],
            ['balloon-kit', 'Birthday Balloon Decoration Kit', 'birthday-party', null, 349, 499, '🎈', 'bestseller,birthday,decoration', 16, null, "Fifty metallic balloons, a 'Happy Birthday' banner, ribbons and a pump. Everything to decorate a room."],
            ['party-hats', 'Party Hats & Blowers (12 pcs)', 'birthday-party', null, 149, 199, '🥳', 'birthday,kids party', 40, null, 'Colourful party hats and blowers for twelve guests. Make the celebration louder!'],
            ['cake-topper', 'Glitter Cake Topper', 'birthday-party', null, 99, 149, '🎂', 'new,cake,birthday', 35, null, "A gold glitter 'Happy Birthday' cake topper. Ask us for a custom name on WhatsApp."],
        ];
        foreach ($items as $i => [$slug, $name, $cat, $sub, $price, $mrp, $emoji, $tags, $stock, $age, $desc]) {
            $t = array_map('trim', explode(',', $tags));
            $id = insert('products', [
                'sku' => sprintf('SM-%04d', $i + 1), 'name' => $name, 'slug' => $slug, 'category_id' => $cid($cat), 'subcategory_id' => $sub ? $cid($sub) : null,
                'description' => $desc, 'mrp' => $mrp, 'selling_price' => $price, 'stock' => $stock, 'opening_stock' => $stock, 'min_stock' => 5,
                'status' => 'published', 'is_bestseller' => in_array('bestseller', $t, true) ? 1 : 0, 'is_new' => in_array('new', $t, true) ? 1 : 0,
                'is_featured' => in_array('bestseller', $t, true) ? 1 : 0, 'emoji' => $emoji, 'age_group' => $age,
                'tags' => implode(', ', array_diff($t, ['bestseller', 'new'])),
            ]);
            if ($stock > 0) insert('stock_movements', ['product_id' => $id, 'type' => 'opening', 'qty' => $stock, 'balance_after' => $stock, 'note' => 'Opening stock (moved from old website)']);
            insert('price_history', ['product_id' => $id, 'new_mrp' => $mrp, 'new_price' => $price, 'new_purchase' => 0, 'reason' => 'Initial price (moved from old website)']);
        }
        $log[] = 'products';
    }
    if (!val('SELECT COUNT(*) FROM banners')) {
        insert('banners', ['placement' => 'promo', 'title' => 'Add your photo & name', 'subtitle' => 'Frames, mugs and name lamps made just for them.',
            'link_url' => 'shop.html?cat=personalised-gifts', 'button_text' => 'Personalise now', 'bg_color' => 'linear-gradient(135deg, #e8456b, #ff8a5c)', 'sort_order' => 1]);
        insert('banners', ['placement' => 'promo', 'title' => 'Decor kits from ₹99', 'subtitle' => 'Balloons, banners, hats and cake toppers.',
            'link_url' => 'shop.html?cat=birthday-party', 'button_text' => 'Shop party', 'bg_color' => 'linear-gradient(135deg, #5b4bdb, #2bb3e6)', 'sort_order' => 2]);
        $log[] = 'banners';
    }
    return $log;
}

/** Create the first Super Admin. Returns the password used (generated if not given). */
function create_super_admin(string $name, string $email, ?string $password = null): string
{
    $password = $password ?: generate_password();
    check_password_strength($password);
    $role = (int) val("SELECT id FROM roles WHERE slug = 'super_admin'");
    if (val('SELECT id FROM admin_users WHERE email = ?', [strtolower($email)])) throw new HttpError(409, 'An admin with this email already exists.');
    insert('admin_users', ['name' => $name, 'email' => strtolower($email), 'password_hash' => hash_password($password), 'role_id' => $role, 'must_change_password' => 1]);
    return $password;
}

function generate_password(): string
{
    $sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789'];
    $pw = '';
    foreach ($sets as $s) $pw .= $s[random_int(0, strlen($s) - 1)];
    $allChars = implode('', $sets);
    for ($i = 0; $i < 11; $i++) $pw .= $allChars[random_int(0, strlen($allChars) - 1)];
    return str_shuffle($pw);
}
