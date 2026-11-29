/*
 * Sova Mart — product catalog.
 *
 * To add a product, copy one block and change the values:
 *   id        unique short text, used in the product page URL
 *   name      product name
 *   category  must match an id in CATEGORIES
 *   price     selling price in rupees
 *   mrp       original price (optional; shows a strike-through and % off)
 *   image     path to a photo, e.g. "assets/img/teddy.jpg" (optional; an icon is shown if empty)
 *   emoji     icon shown when there is no image
 *   tags      words that help search ("bestseller" and "new" also show badges)
 *   stock     number in stock (0 shows "Out of stock")
 *   age       suggested age (optional)
 *   description  a few sentences about the product
 */
window.CATEGORIES = [
  { id: "soft-toys",   name: "Soft Toys",        emoji: "🧸", color: "#ffe1e8" },
  { id: "kids-toys",   name: "Kids' Toys",       emoji: "🚗", color: "#dff3ff" },
  { id: "games",       name: "Games & Puzzles",  emoji: "🧩", color: "#e9e4ff" },
  { id: "gifts",       name: "Gift Items",       emoji: "🎁", color: "#fff1d6" },
  { id: "home-decor",  name: "Home Decor",       emoji: "🪔", color: "#e1f7ea" },
  { id: "party",       name: "Party Supplies",   emoji: "🎈", color: "#ffe6d9" }
];

window.PRODUCTS = [
  { id: "teddy-bear-60", name: "Cuddly Teddy Bear (60 cm)", category: "soft-toys", price: 599, mrp: 899, emoji: "🧸", tags: ["bestseller", "teddy", "birthday", "valentine"], stock: 12, age: "All ages",
    description: "An extra-soft teddy bear with a satin bow. Stitched for hugs, safe for little ones and perfect as a birthday or anniversary gift." },
  { id: "unicorn-plush", name: "Rainbow Unicorn Plush", category: "soft-toys", price: 449, mrp: 599, emoji: "🦄", tags: ["new", "unicorn", "girls"], stock: 8, age: "3+ years",
    description: "A pastel unicorn with a shimmering horn and rainbow mane. Light, washable and great for bedtime." },
  { id: "panda-pillow", name: "Panda Cushion Pillow", category: "soft-toys", price: 349, mrp: 499, emoji: "🐼", tags: ["cushion", "panda"], stock: 15, age: "All ages",
    description: "A round panda cushion that doubles as a pillow. Soft velvet fabric with a zip cover." },
  { id: "rc-car", name: "Remote Control Racing Car", category: "kids-toys", price: 899, mrp: 1299, emoji: "🏎️", tags: ["bestseller", "rc", "car", "boys"], stock: 6, age: "6+ years",
    description: "A fast 2.4 GHz remote control car with rechargeable battery, LED lights and rubber tyres that grip any floor." },
  { id: "building-blocks", name: "Building Blocks Set (120 pcs)", category: "kids-toys", price: 649, mrp: 799, emoji: "🧱", tags: ["blocks", "learning", "stem"], stock: 10, age: "3+ years",
    description: "Colourful interlocking blocks that build creativity and motor skills. Comes in a storage tub." },
  { id: "doctor-set", name: "Pretend Play Doctor Set", category: "kids-toys", price: 399, mrp: 549, emoji: "🩺", tags: ["pretend", "role play"], stock: 9, age: "3+ years",
    description: "A complete doctor kit with stethoscope, thermometer and carry case for hours of pretend play." },
  { id: "dino-toy", name: "Walking Dinosaur with Sound", category: "kids-toys", price: 549, mrp: 749, emoji: "🦖", tags: ["new", "dinosaur", "sound"], stock: 0, age: "3+ years",
    description: "A battery-powered dinosaur that walks, roars and lights up. Batteries not included." },
  { id: "jigsaw-500", name: "Jigsaw Puzzle — 500 Pieces", category: "games", price: 379, mrp: 499, emoji: "🧩", tags: ["puzzle", "family"], stock: 14, age: "8+ years",
    description: "A scenic 500-piece puzzle printed on thick board. A calm, screen-free activity for the whole family." },
  { id: "ludo-snakes", name: "Ludo & Snakes-Ladders 2-in-1", category: "games", price: 199, mrp: 249, emoji: "🎲", tags: ["bestseller", "board game", "family"], stock: 30, age: "4+ years",
    description: "The classic two-in-one board with dice and counters. A must-have for family game nights." },
  { id: "chess-magnetic", name: "Magnetic Travel Chess", category: "games", price: 299, mrp: 399, emoji: "♟️", tags: ["chess", "travel"], stock: 11, age: "6+ years",
    description: "A foldable magnetic chess board, so pieces stay put in the car, train or on holiday." },
  { id: "photo-frame", name: "Personalised Photo Frame", category: "gifts", price: 499, mrp: 699, emoji: "🖼️", tags: ["bestseller", "personalised", "anniversary", "birthday"], stock: 20,
    description: "A wooden photo frame with your message engraved. Send us your photo and text on WhatsApp after ordering." },
  { id: "coffee-mug", name: "Printed Coffee Mug", category: "gifts", price: 249, mrp: 349, emoji: "☕", tags: ["mug", "personalised", "office"], stock: 25,
    description: "A ceramic 330 ml mug printed with your photo or a message. Microwave and dishwasher safe." },
  { id: "gift-hamper", name: "Chocolate Gift Hamper", category: "gifts", price: 999, mrp: 1299, emoji: "🍫", tags: ["new", "hamper", "festival", "diwali"], stock: 7,
    description: "An assorted chocolate hamper in a decorated basket with a greeting card. Ready to gift." },
  { id: "led-name-lamp", name: "LED Name Lamp", category: "gifts", price: 799, mrp: 1099, emoji: "💡", tags: ["personalised", "lamp", "room"], stock: 5,
    description: "An acrylic night lamp engraved with a name, lit by a warm LED base. USB powered." },
  { id: "diya-set", name: "Decorative Diya Set (6 pcs)", category: "home-decor", price: 299, mrp: 399, emoji: "🪔", tags: ["diwali", "festival", "decor"], stock: 18,
    description: "Hand-painted clay diyas for festivals and puja. Reusable and beautifully finished." },
  { id: "fairy-lights", name: "Warm Fairy String Lights (10 m)", category: "home-decor", price: 249, mrp: 349, emoji: "✨", tags: ["lights", "decor", "festival"], stock: 22,
    description: "Ten metres of warm-white LED lights with a plug-in adapter and eight lighting modes." },
  { id: "showpiece-elephant", name: "Brass-finish Elephant Showpiece", category: "home-decor", price: 549, mrp: 799, emoji: "🐘", tags: ["showpiece", "gift"], stock: 6,
    description: "A lucky elephant figurine with a brass finish. A graceful touch for any shelf or office desk." },
  { id: "balloon-kit", name: "Birthday Balloon Decoration Kit", category: "party", price: 349, mrp: 499, emoji: "🎈", tags: ["bestseller", "birthday", "decoration"], stock: 16,
    description: "Fifty metallic balloons, a 'Happy Birthday' banner, ribbons and a pump. Everything to decorate a room." },
  { id: "party-hats", name: "Party Hats & Blowers (12 pcs)", category: "party", price: 149, mrp: 199, emoji: "🥳", tags: ["birthday", "kids party"], stock: 40,
    description: "Colourful party hats and blowers for twelve guests. Make the celebration louder!" },
  { id: "cake-topper", name: "Glitter Cake Topper", category: "party", price: 99, mrp: 149, emoji: "🎂", tags: ["new", "cake", "birthday"], stock: 35,
    description: "A gold glitter 'Happy Birthday' cake topper. Ask us for a custom name on WhatsApp." }
];
