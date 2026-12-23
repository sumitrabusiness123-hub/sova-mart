#!/usr/bin/env node
/* Generates the five public pages, sitemap.xml and robots.txt from shared partials.
   Usage: node tools/build-pages.js [https://your-domain.com]
   With a domain, pages get canonical/og:url tags and sitemap.xml is written. */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const content = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/content.json'), 'utf8'));
const siteUrl = (process.argv[2] || '').replace(/\/+$/, '');
if (siteUrl && !/^https:\/\/[a-z0-9.-]+(\/[a-z0-9._-]+)*$/i.test(siteUrl)) { console.error('Domain must look like https://example.com'); process.exit(1); }

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const S = content.site;
const tel = 'tel:' + S.phone.replace(/[^+\d]/g, '');

const ICONS = {
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  whatsapp: '<path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.8-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/>',
  facebook: '<path fill="currentColor" d="M14 8V6.5c0-.7.5-1 1-1h2V2h-2.8C11.6 2 11 4 11 5.5V8H8.5v3.5H11V22h3V11.5h2.6L17 8Z"/>',
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="17.3" cy="6.7" r="1.2" fill="currentColor"/>',
  youtube: '<path fill="currentColor" d="M21.6 7.2a2.6 2.6 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.6 2.6 0 0 0 2.4 7.2 27 27 0 0 0 2 12a27 27 0 0 0 .4 4.8 2.6 2.6 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.6 2.6 0 0 0 1.8-1.8A27 27 0 0 0 22 12a27 27 0 0 0-.4-4.8ZM10 15V9l5.2 3Z"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  close: '<path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  'chev-left': '<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  'chev-right': '<path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  sparkle: '<path d="M12 2.5l1.9 6.1 6.1 1.9-6.1 1.9L12 18.5l-1.9-6.1L4 10.5l6.1-1.9Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8Z" fill="currentColor"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="m3.5 6 8.5 7 8.5-7" fill="none" stroke="currentColor" stroke-width="1.7"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="9.5" r="2.5" fill="none" stroke="currentColor" stroke-width="1.7"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>'
};
const sprite = '<svg width="0" height="0" style="position:absolute" aria-hidden="true">' +
  Object.entries(ICONS).map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 24 24">${v}</symbol>`).join('') + '</svg>';
const ic = (id) => `<svg aria-hidden="true"><use href="#i-${id}"></use></svg>`;

const NAV = [
  ['index.html', 'Home'], ['about.html', 'About'], ['services.html', 'Services'], ['services.html#packages', 'Packages'],
  ['gallery.html', 'Gallery'], ['index.html#reviews', 'Reviews'], ['contact.html', 'Contact']
];

function head(page) {
  const url = siteUrl ? `${siteUrl}/${page.file === 'index.html' ? '' : page.file}` : '';
  const img = siteUrl ? `${siteUrl}/assets/images/about/og-image.webp` : 'assets/images/about/og-image.webp';
  const ld = {
    '@context': 'https://schema.org', '@type': 'BeautySalon', name: S.name,
    description: content.seo.description, telephone: S.phone.replace(/\s/g, ''),
    image: img, priceRange: '₹₹₹', founder: { '@type': 'Person', name: S.artistName, jobTitle: 'Bridal Makeup Artist' },
    sameAs: Object.values(content.social).filter(Boolean)
  };
  if (url) ld.url = siteUrl + '/';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(page.title)}</title>
<meta name="claude:viewport-fit-sides" content="cover">
<meta name="description" content="${esc(page.description)}">
<meta name="theme-color" content="#54152F">
${url ? `<link rel="canonical" href="${esc(url)}">\n<meta property="og:url" content="${esc(url)}">\n` : ''}<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(S.name)}">
<meta property="og:title" content="${esc(page.title)}">
<meta property="og:description" content="${esc(page.description)}">
<meta property="og:image" content="${esc(img)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="assets/images/logo/logo.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500&family=Manrope:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="css/style.css">
<link rel="stylesheet" href="css/responsive.css">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
</head>`;
}

function header(page) {
  const navLinks = NAV.map(([href, label]) => {
    const cur = href === page.file ? ' aria-current="page"' : '';
    return `<a href="${href}"${cur}>${label}</a>`;
  }).join('');
  return `<body${page.file === 'index.html' ? ' data-home' : ''}>
${sprite}
<a class="skip-link" href="#main">Skip to content</a>
<div class="topbar">
  <div class="wrap">
    <div class="topbar__group">
      <a data-href="tel" href="${tel}">${ic('phone')}<span data-bind="phone">${esc(S.phone)}</span></a>
      <a data-href="whatsapp" href="https://wa.me/${S.whatsapp}" target="_blank" rel="noopener">${ic('whatsapp')}<span class="topbar__label">WhatsApp</span></a>
    </div>
    <div class="topbar__group">
      <span class="topbar__followers"><span data-bind="followers">${esc(S.followers)}</span> followers</span>
      <a data-social="instagram" href="#" target="_blank" rel="noopener" aria-label="Instagram" hidden>${ic('instagram')}<span class="topbar__label">Instagram</span></a>
      <a data-social="facebook" href="${esc(content.social.facebook)}" target="_blank" rel="noopener" aria-label="Facebook">${ic('facebook')}<span class="topbar__label">Facebook</span></a>
    </div>
  </div>
</div>
<header class="site-header">
  <div class="wrap">
    <a class="brand" href="index.html" aria-label="${esc(S.name)} home">
      <img data-bind="logo" src="assets/images/logo/logo.svg" alt="" width="46" height="46">
      <span class="brand__name">Sanghamitra<small>Makeup Artist</small></span>
    </a>
    <nav class="nav" id="site-nav" aria-label="Main">${navLinks}</nav>
    <a class="btn btn--primary header-cta" href="contact.html#booking">${ic('calendar')}Book Appointment</a>
    <button class="nav-toggle" type="button" aria-controls="site-nav" aria-expanded="false" aria-label="Menu">${ic('menu')}</button>
  </div>
</header>
<main id="main"${page.file === 'index.html' ? ' data-home' : ''}>`;
}

const footer = (scripts) => `</main>
<footer class="footer">
  <div class="wrap">
    <div class="footer__grid">
      <div class="footer__brand">
        <a class="brand" href="index.html" style="color:var(--ivory)"><img data-bind="logo" src="assets/images/logo/logo.svg" alt="" width="46" height="46"><span class="brand__name" style="color:var(--ivory)">Sanghamitra<small>Makeup Artist</small></span></a>
        <p data-bind="tagline">${esc(S.tagline)}</p>
        <div class="footer__social">
          <a data-social="facebook" href="${esc(content.social.facebook)}" target="_blank" rel="noopener" aria-label="Facebook">${ic('facebook')}</a>
          <a data-social="instagram" href="#" target="_blank" rel="noopener" aria-label="Instagram" hidden>${ic('instagram')}</a>
          <a data-social="youtube" href="#" target="_blank" rel="noopener" aria-label="YouTube" hidden>${ic('youtube')}</a>
          <a data-href="whatsapp" href="https://wa.me/${S.whatsapp}" target="_blank" rel="noopener" aria-label="WhatsApp">${ic('whatsapp')}</a>
        </div>
      </div>
      <div>
        <h3>Explore</h3>
        <ul>${NAV.map(([h, l]) => `<li><a href="${h}">${l}</a></li>`).join('')}</ul>
      </div>
      <div>
        <h3>Book</h3>
        <ul>
          <li><a data-href="tel" href="${tel}" data-bind="phone">${esc(S.phone)}</a></li>
          <li><a data-href="whatsapp" href="https://wa.me/${S.whatsapp}" target="_blank" rel="noopener">Chat on WhatsApp</a></li>
          <li data-show-if="site.email" hidden><a data-bind="email" href="#"></a></li>
          <li data-show-if="site.address" hidden><span data-bind="address"></span></li>
          <li><a href="contact.html#booking">Booking form</a></li>
        </ul>
      </div>
    </div>
    <div class="footer__bottom">
      <span>&copy; <span data-bind="year">${new Date().getFullYear()}</span> ${esc(S.name)}. All rights reserved.</span>
      <span>Bridal &middot; HD &middot; Airbrush &middot; Hairstyling</span>
    </div>
  </div>
</footer>
<a class="wa-float" data-href="whatsapp" href="https://wa.me/${S.whatsapp}" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">${ic('whatsapp')}</a>
<script src="js/main.js"></script>
<script src="js/heart-snowfall.js"></script>
${scripts.map((s) => `<script src="js/${s}.js"></script>`).join('\n')}
</body>
</html>
`;

/* ---------- Reusable sections ---------- */
const sec = {
  intro: () => `
<section class="section section--white intro" aria-labelledby="intro-h">
  <div class="wrap">
    <h2 id="intro-h" class="sr-only">About the studio</h2>
    <span class="eyebrow">${esc(S.name)}</span>
    <div data-render="intro" style="margin-top:22px">
      <blockquote data-part="quote">${esc(content.intro.quote)}</blockquote>
      <ul class="chips" data-part="highlights">${content.intro.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
    </div>
  </div>
</section>`,
  services: (limit, more) => `
<section class="section" id="services" aria-labelledby="services-h">
  <div class="wrap">
    <div class="section-head">
      <span class="eyebrow">Services</span>
      <h2 id="services-h">${limit ? 'Featured services' : 'Makeup, hair and styling for every ceremony'}</h2>
      <p>From the first ashirbad to the reception, each look is planned around your outfit, jewellery and timings.</p>
    </div>
    <div class="services-grid" data-render="services"${limit ? ` data-limit="${limit}"` : ''}></div>
    ${more ? `<p style="text-align:center;margin-top:40px"><a class="btn btn--outline" href="services.html">View all 13 services ${ic('arrow')}</a></p>` : ''}
  </div>
</section>`,
  about: (full) => `
<section class="section section--rose" id="about" aria-labelledby="about-h">
  <div class="wrap about" data-render="about">
    <figure class="about__photo reveal" style="margin:0">
      <img data-part="photo" src="${esc(content.about.photo)}" alt="${esc(S.artistName)}, founder of ${esc(S.name)}" loading="lazy" decoding="async">
      <figcaption>${esc(S.artistName)}</figcaption>
    </figure>
    <div class="about__text">
      <span class="eyebrow">About Sanghamitra</span>
      <h2 id="about-h" data-part="heading">${esc(content.about.heading)}</h2>
      <div data-part="paragraphs" style="display:grid;gap:14px">${content.about.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
      <div class="about__points">
        <div class="about__point"><h3>Philosophy</h3><p data-part="philosophy">${esc(content.about.philosophy)}</p></div>
        <div class="about__point"><h3>Products</h3><p data-part="products">${esc(content.about.products)}</p></div>
        ${full ? `<div class="about__point"><h3>Academy</h3><p data-part="academy">${esc(content.about.academy)}</p></div>` : ''}
      </div>
      ${full ? '' : `<p><a class="btn btn--outline" href="about.html">More about Sanghamitra ${ic('arrow')}</a></p>`}
    </div>
  </div>
</section>`,
  features: () => `
<section class="section section--white" aria-labelledby="features-h">
  <div class="wrap">
    <div class="section-head"><span class="eyebrow">Studio &amp; Academy</span><h2 id="features-h">Teaching and recognition</h2></div>
    <div data-render="features"></div>
  </div>
</section>`,
  packages: () => `
<section class="section section--burgundy" id="packages" aria-labelledby="packages-h">
  <div class="wrap">
    <div class="section-head section-head--center">
      <span class="eyebrow">Bridal Packages</span>
      <h2 id="packages-h">Choose your bridal package</h2>
      <p>Every package is tailored after a consultation. Message on WhatsApp to check your date.</p>
    </div>
    <div class="packages" data-render="packages"></div>
    <p class="packages-note" data-part="packages-note">${esc(content.packagesNote)}</p>
  </div>
</section>`,
  why: () => `
<section class="section" aria-labelledby="why-h">
  <div class="wrap">
    <div class="section-head section-head--center"><span class="eyebrow">Why Sanghamitra</span><h2 id="why-h">Why brides choose Sanghamitra</h2></div>
    <ul class="why" data-render="why" style="padding:0;margin:0"></ul>
  </div>
</section>`,
  gallery: (limit) => `
<section class="section section--white" id="gallery" aria-labelledby="gallery-h">
  <div class="wrap" data-gallery${limit ? ` data-limit="${limit}"` : ''}>
    <div class="section-head section-head--center"><span class="eyebrow">Gallery</span><h2 id="gallery-h">${limit ? 'Recent looks' : 'Bridal portfolio'}</h2><p>Tap a photo to view it full size.</p></div>
    <div class="filters" role="group" aria-label="Filter photos by category"></div>
    <div class="masonry"></div>
    ${limit ? `<p style="text-align:center;margin-top:32px"><a class="btn btn--outline" href="gallery.html">Open full gallery ${ic('arrow')}</a></p>` : ''}
  </div>
</section>`,
  beforeAfter: () => `
<section class="section" id="before-after" aria-labelledby="ba-h" hidden>
  <div class="wrap">
    <div class="section-head section-head--center"><span class="eyebrow">Before &amp; After</span><h2 id="ba-h">See the transformation</h2><p>Drag the slider to compare.</p></div>
    <div class="ba-grid" data-render="before-after"></div>
  </div>
</section>`,
  reviews: () => `
<section class="section section--rose" id="reviews" aria-labelledby="reviews-h">
  <div class="wrap">
    <div class="section-head section-head--center"><span class="eyebrow">Reviews</span><h2 id="reviews-h">Words from our brides</h2></div>
    <div data-render="testimonials"></div>
  </div>
</section>`,
  process: () => `
<section class="section section--white" aria-labelledby="process-h">
  <div class="wrap">
    <div class="section-head"><span class="eyebrow">How booking works</span><h2 id="process-h">From first message to wedding day</h2></div>
    <ol class="process" data-render="process"></ol>
  </div>
</section>`,
  faq: () => `
<section class="section" id="faq" aria-labelledby="faq-h">
  <div class="wrap">
    <div class="section-head section-head--center"><span class="eyebrow">FAQ</span><h2 id="faq-h">Questions brides ask</h2></div>
    <div class="faq" data-render="faq"></div>
  </div>
</section>`,
  contact: () => `
<section class="section section--white" id="booking" aria-labelledby="booking-h">
  <div class="wrap contact">
    <div class="contact__info">
      <span class="eyebrow">Contact &amp; Booking</span>
      <h2 id="booking-h">Book your date</h2>
      <p style="color:var(--muted)">Share your event details and Sanghamitra will get back to you. For the quickest reply, send the same details on WhatsApp.</p>
      <div class="contact__item"><span class="contact__icon">${ic('phone')}</span><div><strong>Call</strong><a data-href="tel" href="${tel}" data-bind="phone">${esc(S.phone)}</a></div></div>
      <div class="contact__item"><span class="contact__icon">${ic('whatsapp')}</span><div><strong>WhatsApp</strong><a data-href="whatsapp" href="https://wa.me/${S.whatsapp}" target="_blank" rel="noopener">Chat now</a></div></div>
      <div class="contact__item" data-show-if="site.email" hidden><span class="contact__icon">${ic('mail')}</span><div><strong>Email</strong><a data-bind="email" href="#"></a></div></div>
      <div class="contact__item" data-show-if="site.address" hidden><span class="contact__icon">${ic('pin')}</span><div><strong>Studio</strong><span data-bind="address"></span><br><a data-href="map" data-show-if="site.mapUrl" href="#" target="_blank" rel="noopener" style="font-size:.9rem" hidden>Open in Google Maps</a></div></div>
      <div class="hero__buttons">
        <a class="btn btn--wa" data-href="whatsapp" href="https://wa.me/${S.whatsapp}" target="_blank" rel="noopener">${ic('whatsapp')}Book on WhatsApp</a>
        <a class="btn btn--outline" data-href="tel" href="${tel}">${ic('phone')}Call now</a>
      </div>
    </div>
    <form class="form" id="booking-form" novalidate>
      <h3>Booking request</h3>
      <div class="field"><label for="f-name">Name <span>*</span></label><input id="f-name" name="name" autocomplete="name" required maxlength="80" aria-describedby="name-error"><span class="field__error" id="name-error" aria-live="polite"></span></div>
      <div class="field"><label for="f-phone">Mobile number <span>*</span></label><input id="f-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" required maxlength="16" placeholder="98765 43210" aria-describedby="phone-error"><span class="field__error" id="phone-error" aria-live="polite"></span></div>
      <div class="field"><label for="f-email">Email</label><input id="f-email" name="email" type="email" autocomplete="email" maxlength="120" aria-describedby="email-error"><span class="field__error" id="email-error" aria-live="polite"></span></div>
      <div class="field"><label for="f-date">Event date <span>*</span></label><input id="f-date" name="event_date" type="date" required aria-describedby="event_date-error"><span class="field__error" id="event_date-error" aria-live="polite"></span></div>
      <div class="field"><label for="f-location">Event location</label><input id="f-location" name="location" maxlength="120" placeholder="Venue or area"></div>
      <div class="field"><label for="f-service">Service <span>*</span></label><select id="f-service" name="service" required data-render="service-options" aria-describedby="service-error"><option value="">Choose a service</option></select><span class="field__error" id="service-error" aria-live="polite"></span></div>
      <div class="field field--full"><label for="f-message">Message</label><textarea id="f-message" name="message" maxlength="1000" placeholder="Outfit colours, number of people, timings..."></textarea></div>
      <div class="hp" aria-hidden="true"><label for="f-website">Leave this empty</label><input id="f-website" name="website" tabindex="-1" autocomplete="off"></div>
      <div class="form__actions">
        <button class="btn btn--primary" type="submit">Send booking request</button>
        <a class="btn btn--wa" id="booking-wa" href="https://wa.me/${S.whatsapp}" target="_blank" rel="noopener">${ic('whatsapp')}Send on WhatsApp</a>
      </div>
      <div class="form__status" role="status" tabindex="-1" hidden></div>
    </form>
  </div>
</section>`,
  cta: (title, text) => `
<section class="section section--burgundy">
  <div class="wrap cta-band">
    <span class="eyebrow">Book your date</span>
    <h2>${title}</h2>
    <p>${text}</p>
    <div class="hero__buttons">
      <a class="btn btn--gold" href="contact.html#booking">${ic('calendar')}Book Appointment</a>
      <a class="btn btn--ghost-light" data-href="whatsapp" href="https://wa.me/${S.whatsapp}" target="_blank" rel="noopener">${ic('whatsapp')}WhatsApp</a>
    </div>
  </div>
</section>`,
  pageHero: (crumb, title, text) => `
<section class="page-hero">
  <div class="wrap">
    <p class="breadcrumb"><a href="index.html">Home</a> &nbsp;/&nbsp; ${crumb}</p>
    <h1>${title}</h1>
    <p>${text}</p>
  </div>
</section>`
};

const hero = () => `
<section class="hero" aria-label="Bridal photography">
  <div class="slider" data-render="hero" aria-roledescription="carousel"></div>
  <div class="wrap hero__intro">
    <div>
      <span class="eyebrow">Bridal Makeup Artist</span>
      <h1 style="margin-top:14px">Sanghamitra <em>Makeup Artist</em></h1>
      <p class="hero__tagline" data-bind="tagline">${esc(S.tagline)}</p>
    </div>
    <div class="hero__actions">
      <p>Bengali bridal, HD and airbrush makeup, hairstyling and saree draping for your wedding, reception and every ceremony in between.</p>
      <div class="hero__buttons">
        <a class="btn btn--primary" href="contact.html#booking">${ic('calendar')}Book Appointment</a>
        <a class="btn btn--wa" data-href="whatsapp" href="https://wa.me/${S.whatsapp}" target="_blank" rel="noopener">${ic('whatsapp')}WhatsApp</a>
      </div>
    </div>
  </div>
</section>`;

const pages = [
  {
    file: 'index.html', title: content.seo.title, description: content.seo.description, scripts: ['gallery', 'booking'],
    body: () => hero() + sec.intro() + sec.services(6, true) + sec.about(false) + sec.packages() + sec.why() + sec.gallery(6) + sec.beforeAfter() + sec.reviews() + sec.process() + sec.faq() + sec.contact()
  },
  {
    file: 'about.html', title: 'About Sanghamitra Mandal | Sanghamitra Makeup Artist', scripts: [],
    description: 'Meet Sanghamitra Mandal, bridal makeup artist and founder of Sanghamitra\'s Makeup Studio & Academy. Bengali bridal, HD and airbrush makeup.',
    body: () => sec.pageHero('About', 'About Sanghamitra', 'The artist behind every look, and the studio and academy she leads.') + sec.about(true) + sec.features() + sec.why() + sec.process() + sec.cta('Let\'s plan your bridal look', 'Tell Sanghamitra about your date, outfit and the look you have in mind.')
  },
  {
    file: 'services.html', title: 'Bridal, HD & Airbrush Makeup Services | Sanghamitra Makeup Artist', scripts: [],
    description: 'Bridal, HD bridal, airbrush, engagement, reception, party, haldi and mehendi makeup, hairstyling, saree draping and nail art. Bridal packages from ₹15,000.',
    body: () => sec.pageHero('Services', 'Services &amp; Packages', 'Thirteen services and three bridal packages, each tailored after a consultation.') + sec.services(0, false) + sec.packages() + sec.faq() + sec.cta('Not sure which package suits you?', 'Send your date and event on WhatsApp and get a recommendation.')
  },
  {
    file: 'gallery.html', title: 'Bridal Makeup Gallery | Sanghamitra Makeup Artist', scripts: ['gallery'],
    description: 'Bengali bridal, traditional bridal and hairstyle looks by Sanghamitra Makeup Artist. Browse the portfolio by category.',
    body: () => sec.pageHero('Gallery', 'Gallery', 'Real brides, real ceremonies. Filter by look and tap any photo to view it full size.') + sec.gallery(0) + sec.beforeAfter() + sec.cta('Love a look you see here?', 'Share the photo on WhatsApp and Sanghamitra will plan it around your outfit.')
  },
  {
    file: 'contact.html', title: 'Book a Bridal Makeup Appointment | Sanghamitra Makeup Artist', scripts: ['booking'],
    description: 'Book Sanghamitra Makeup Artist for your wedding, engagement, reception or party. Call or WhatsApp +91 76790 19032, or send the booking form.',
    body: () => sec.pageHero('Contact', 'Contact &amp; Booking', 'Call, WhatsApp or send the form with your event details.') + sec.contact() + sec.faq()
  }
];

for (const p of pages) {
  const html = head(p) + '\n' + header(p) + p.body() + '\n' + footer(p.scripts);
  fs.writeFileSync(path.join(ROOT, p.file), html);
  console.log('wrote', p.file, (html.length / 1024).toFixed(1) + ' KB');
}

let robots = 'User-agent: *\nAllow: /\nDisallow: /admin.html\nDisallow: /api/\nDisallow: /data-private/\n';
if (siteUrl) {
  const today = new Date().toISOString().slice(0, 10);
  const sm = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    pages.map((p) => `  <url><loc>${siteUrl}/${p.file === 'index.html' ? '' : p.file}</loc><lastmod>${today}</lastmod><priority>${p.file === 'index.html' ? '1.0' : '0.8'}</priority></url>`).join('\n') + '\n</urlset>\n';
  fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), sm);
  robots += `\nSitemap: ${siteUrl}/sitemap.xml\n`;
  console.log('wrote sitemap.xml');
}
fs.writeFileSync(path.join(ROOT, 'robots.txt'), robots);
console.log('wrote robots.txt');
