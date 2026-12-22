// All site content in one place. Anything marked `placeholder: true` is an assumption for Rupak to confirm or replace.

export const base = import.meta.env.BASE_URL.replace(/\/$/, '');
export const url = (p = '') => `${base}/${p.replace(/^\//, '')}`;

export const site = {
  name: 'Rupak Mazumdar',
  role: 'Developer and designer',
  place: 'Dhupguri, West Bengal',
  url: 'https://www.sovamart.in/developer/',
  description:
    'Rupak Mazumdar is a developer and designer in Dhupguri, West Bengal, who turns real local businesses into fast, complete online stores.',
  // The Bengali word রূপক (rupak) means metaphor: the form an idea takes.
  forms: ['রূপক', 'Rupak', 'form.'],
  whatsapp: '919332500230', // placeholder: true (the Sova Mart number; replace with a personal one if wanted)
  whatsappText: 'Hi Rupak, I saw your website and would like to talk about a project.',
  socials: [] as { label: string; href: string }[], // placeholder: true (add GitHub, LinkedIn or Instagram links)
};

export const intro = {
  body: 'That is the job, done in code. A toy shop on a busy road in Dhupguri becomes a store that answers at midnight, takes Cash on Delivery orders and knows its own stock.',
};

export const process = [
  { title: 'Listen at the counter', text: 'Start where the business already works: how customers ask, pay and come back.' },
  { title: 'Sketch the shape', text: 'Pages, data and the admin screens drawn as one system before any code.' },
  { title: 'Build it whole', text: 'Storefront, database, admin panel and search engine setup, shipped together.' },
  { title: 'Hand over the keys', text: 'Owners change prices, banners and photos themselves, the same day.' },
];

export type Project = {
  slug: string;
  title: string;
  short: string;
  year: string;
  role: string;
  stack: string;
  live?: string;
  cover: string;
  coverAlt: string;
  summary: string;
  sections: { heading: string; text: string; media?: { kind: 'image' | 'video'; src: string; alt: string; poster?: string; wide?: boolean } }[];
};

export const projects: Project[] = [
  {
    slug: 'sova-mart-store',
    title: 'Sova Mart online store',
    short: 'A gift and toy shop in Dhupguri, now open online around the clock.',
    year: '2026',
    role: 'Design, development, hosting',
    stack: 'PHP 8, MySQL, vanilla JavaScript, Hostinger',
    live: 'https://www.sovamart.in/',
    cover: 'media/store-home.jpg',
    coverAlt: 'Sova Mart homepage with the Open Ended learning toys banner',
    summary:
      'Sova Mart sells toys, gifts, stationery and party supplies from one shop in Dhupguri. The brief was simple: let families order from home without losing the trust of buying from someone local.',
    sections: [
      {
        heading: 'A shop window that changes daily',
        text: 'The homepage is built from data the owner controls: banners, offers, categories with real photos and an 18 character wall for the brands children ask for by name. Nothing on it needs a developer to update.',
        media: { kind: 'image', src: 'media/store-categories.jpg', alt: 'Shop by category section with photo tiles for toys, gifts and stationery', wide: true },
      },
      {
        heading: 'Ordering the way Dhupguri pays',
        text: 'Carts are priced on the server, coupons are checked there too, and every order is saved before the customer is sent to WhatsApp with a ready message. Cash on Delivery and UPI QR payments sit side by side.',
        media: { kind: 'image', src: 'media/store-shop.jpg', alt: 'Sova Mart shop page with filters and product cards' },
      },
      {
        heading: 'Designed for the phone first',
        text: 'Most visitors arrive on a phone, so the banner, categories and checkout were composed at 390 pixels wide before the desktop layout.',
        media: { kind: 'image', src: 'media/store-mobile.jpg', alt: 'Sova Mart homepage on a phone screen' },
      },
      {
        heading: 'Found on Google',
        text: 'Pages render their products on the server for search engines, with a dynamic sitemap, product structured data and instant re-indexing requests whenever stock changes.',
        media: { kind: 'image', src: 'media/store-characters.jpg', alt: 'Glowing shop by character tiles on the Sova Mart homepage', wide: true },
      },
    ],
  },
  {
    slug: 'sova-mart-control-centre',
    title: 'Sova Mart control centre',
    short: 'One login to run products, stock, orders and the whole website.',
    year: '2026',
    role: 'Product design, back end, security',
    stack: 'PHP, MySQL, role based access, TOTP two factor sign in',
    cover: 'media/admin-login.jpg',
    coverAlt: 'Sova Mart control centre sign in screen',
    summary:
      'A shop owner should never wait on a developer to change a price. The control centre gives the Sova Mart team every lever: products, landed cost and margin, inventory, orders, customers, banners and design.',
    sections: [
      {
        heading: 'Safe by default',
        text: 'Passwords are hashed with Argon2id, every form carries a CSRF token, sign in is rate limited and two factor codes are optional. Six built in roles decide who can see customer phone numbers or issue refunds.',
        media: { kind: 'image', src: 'media/admin-login.jpg', alt: 'Control centre sign in screen with two factor note', wide: true },
      },
      {
        heading: 'Draft, preview, publish',
        text: 'Design changes are saved as a draft, previewed on the real site and published in one click. An audit log records who changed what, and daily backups restore with a safety copy taken first.',
      },
      {
        heading: 'Numbers the owner can act on',
        text: 'Thirteen reports export to Excel, CSV or PDF: sales, stock valuation, low stock alerts and margins after landed cost.',
      },
    ],
  },
  {
    slug: 'sova-mart-films',
    title: 'Sova Mart films',
    short: 'Short brand films written in HTML and rendered to video.',
    year: '2026',
    role: 'Motion design, video',
    stack: 'HyperFrames, GSAP, FFmpeg',
    cover: 'media/sova-playtime.jpg',
    coverAlt: 'Frame from the Sova Mart playtime film with four glowing photo cards',
    summary:
      'Two hero films for the Sova Mart homepage, composed as web pages with GSAP timelines and rendered frame by frame with HyperFrames. Each one weighs under 1.5 MB, so it plays instantly on a phone.',
    sections: [
      {
        heading: 'Playtime',
        text: 'A cartoon boy and girl drawn in SVG kick a football, then the film cuts to the shop’s own category photos and ends on the owl logo. 15.5 seconds, no stock footage.',
        media: { kind: 'video', src: 'media/sova-playtime.mp4', poster: 'media/sova-playtime.jpg', alt: 'Sova Mart playtime film', wide: true },
      },
      {
        heading: 'The owl and the wall',
        text: 'The first film flies the Sova Mart owl in with a turn, sweeps a gold shine across the wordmark and builds a glowing wall of 18 character tiles.',
        media: { kind: 'video', src: 'media/sova-promo.mp4', poster: 'media/sova-promo.jpg', alt: 'Sova Mart promo film with the owl logo', wide: true },
      },
    ],
  },
];

export const about = {
  photo: 'media/developer.webp',
  photoAlt: 'Rupak Mazumdar with his family in Christmas hats',
  // placeholder: true for everything below, written from what is known; Rupak should edit it.
  paragraphs: [
    'I live and work in Dhupguri, in the Jalpaiguri district of West Bengal. I build websites for businesses that already have loyal customers on the street and want the same trust online.',
    'My first complete project is Sova Mart: the storefront, the control centre behind it and the films on its homepage. I like owning the whole path, from the first sketch to the server it runs on.',
  ],
  facts: [
    { label: 'Based in', value: 'Dhupguri, West Bengal' },
    { label: 'Builds with', value: 'PHP, MySQL, JavaScript, GSAP' },
    { label: 'Languages', value: 'Bengali, Hindi, English' }, // placeholder: true
  ],
};
