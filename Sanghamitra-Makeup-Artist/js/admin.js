/* Studio Admin: content editor, gallery manager and booking inbox.
   Talks to api/admin.php; every change is checked on the server (session + CSRF token). */
(function () {
  'use strict';
  var API = 'api/admin.php';
  var csrf = '', saved = null, draft = null, tab = 'bookings', pendingDeletes = [];
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var el = function (tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== false && attrs[k] != null) n.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  };
  var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  var get = function (obj, path) { return path.split('.').reduce(function (o, k) { return o == null ? o : o[k]; }, obj); };
  var set = function (obj, path, v) { var ks = path.split('.'), last = ks.pop(); var o = ks.reduce(function (o, k) { if (o[k] == null) o[k] = {}; return o[k]; }, obj); o[last] = v; };

  function api(action, opts) {
    opts = opts || {};
    var headers = { Accept: 'application/json' };
    if (opts.method === 'POST') headers['X-CSRF-Token'] = csrf;
    if (opts.json !== undefined) { headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(opts.json); }
    return fetch(API + '?action=' + action + (opts.query || ''), { method: opts.method || 'GET', headers: headers, body: opts.body, credentials: 'same-origin' })
      .then(function (r) {
        var type = r.headers.get('content-type') || '';
        if (type.indexOf('json') === -1) { var e = new Error('offline'); e.offline = true; throw e; }
        return r.json().then(function (j) { j._status = r.status; return j; });
      });
  }

  function toast(msg, bad) {
    var t = $('#toast'); t.textContent = msg; t.className = 'toast' + (bad ? ' toast--err' : ''); t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, 3500);
  }
  function show(id) { ['loading', 'offline', 'setup', 'nosetup', 'login', 'app'].forEach(function (v) { $('#view-' + v).hidden = v !== id; }); }
  function formMsg(form, text, ok) { var m = $('.msg', form); m.hidden = !text; m.textContent = text || ''; m.className = 'msg ' + (ok ? 'msg--ok' : 'msg--err'); }

  /* ---------- Auth ---------- */
  function boot() {
    api('me').then(function (r) {
      if (r.ok) { csrf = r.csrf; $('#who').textContent = r.user; return loadContent(); }
      if (r.needsSetup) show(r.setupEnabled ? 'setup' : 'nosetup'); else show('login');
    }).catch(function () { show('offline'); });
  }
  $('#login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, b = $('button', f); b.disabled = true;
    api('login', { method: 'POST', json: { username: $('#l-user').value, password: $('#l-pass').value } })
      .then(function (r) { if (!r.ok) throw new Error(r.error); csrf = r.csrf; $('#who').textContent = r.user; $('#l-pass').value = ''; return loadContent(); })
      .catch(function (err) { formMsg(f, err.offline ? 'The server is not reachable.' : err.message); })
      .then(function () { b.disabled = false; });
  });
  $('#setup-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target;
    api('setup', { method: 'POST', json: { key: $('#s-key').value, username: $('#s-user').value, password: $('#s-pass').value } })
      .then(function (r) { if (!r.ok) throw new Error(r.error); formMsg(f, r.message, true); setTimeout(function () { show('login'); }, 2500); })
      .catch(function (err) { formMsg(f, err.message); });
  });
  $('#logout').addEventListener('click', function () {
    api('logout', { method: 'POST' }).then(function () { location.reload(); });
  });
  $('#menu').addEventListener('click', function () { $('#side').classList.toggle('is-open'); });

  function loadContent() {
    return api('content').then(function (r) {
      if (!r.ok) throw new Error(r.error);
      saved = r.content; draft = clone(saved);
      show('app'); renderTabs(); openTab(tab);
    });
  }

  /* ---------- Save / discard ---------- */
  function isDirty() { return JSON.stringify(saved) !== JSON.stringify(draft); }
  function markDirty() {
    var d = isDirty();
    $('#dirty').textContent = d ? 'Unsaved changes' : 'All changes saved';
    $('#dirty').className = 'dirty' + (d ? ' dirty--on' : '');
    $('#save').disabled = !d; $('#discard').disabled = !d;
  }
  $('#save').addEventListener('click', function () {
    var b = this; b.disabled = true; b.textContent = 'Saving…';
    api('content', { method: 'POST', json: { content: draft } }).then(function (r) {
      if (!r.ok) throw new Error(r.error);
      saved = clone(draft);
      var dels = pendingDeletes.filter(function (src) { return JSON.stringify(saved).indexOf(src) === -1; });
      pendingDeletes = [];
      return Promise.all(dels.map(function (src) { return api('delete-image', { method: 'POST', json: { src: src } }); }));
    }).then(function () { toast('Saved. The website now shows your changes.'); })
      .catch(function (err) { toast(err.message || 'Could not save.', true); })
      .then(function () { b.textContent = 'Save changes'; markDirty(); });
  });
  $('#discard').addEventListener('click', function () { draft = clone(saved); pendingDeletes = []; openTab(tab); });
  window.addEventListener('beforeunload', function (e) { if (draft && isDirty()) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------- Field editors ---------- */
  function uploadFile(file) {
    var fd = new FormData(); fd.append('file', file);
    return api('upload', { method: 'POST', body: fd }).then(function (r) { if (!r.ok) throw new Error(r.error); return r.src; });
  }
  function forgetImage(src) { if (src && src.indexOf('assets/images/uploads/') === 0) pendingDeletes.push(src); }

  function textField(obj, key, def) {
    var id = 'f-' + Math.random().toString(36).slice(2, 9);
    var input = def.type === 'textarea' ? el('textarea', { id: id }) : el('input', { id: id, type: 'text' });
    input.value = obj[key] == null ? '' : obj[key];
    if (def.placeholder) input.placeholder = def.placeholder;
    input.addEventListener('input', function () { obj[key] = input.value; markDirty(); });
    return el('div', {}, [el('label', { for: id, text: def.label }), input, def.hint ? el('p', { class: 'hint', style: 'margin:4px 0 0', text: def.hint }) : null]);
  }
  function boolField(obj, key, def) {
    var cb = el('input', { type: 'checkbox' }); cb.checked = !!obj[key];
    cb.addEventListener('change', function () { obj[key] = cb.checked; markDirty(); });
    return el('label', { class: 'check' }, [cb, def.label]);
  }
  function selectField(obj, key, def) {
    var id = 'f-' + Math.random().toString(36).slice(2, 9);
    var s = el('select', { id: id });
    (typeof def.options === 'function' ? def.options() : def.options).forEach(function (o) { s.appendChild(el('option', { text: o })); });
    s.value = obj[key] || '';
    s.addEventListener('change', function () { obj[key] = s.value; markDirty(); });
    return el('div', {}, [el('label', { for: id, text: def.label }), s]);
  }
  function imageField(obj, key, def) {
    var wrap = el('div');
    function draw() {
      wrap.innerHTML = '';
      var src = obj[key];
      var file = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
      var pick = el('button', { class: 'btn btn--sm', type: 'button', text: src ? 'Replace photo' : 'Upload photo', onclick: function () { file.click(); } });
      file.addEventListener('change', function () {
        if (!file.files[0]) return;
        pick.disabled = true; pick.textContent = 'Uploading…';
        uploadFile(file.files[0]).then(function (newSrc) { forgetImage(obj[key]); obj[key] = newSrc; markDirty(); draw(); })
          .catch(function (err) { toast(err.message, true); draw(); });
      });
      wrap.appendChild(el('label', { text: def.label || 'Photo' }));
      wrap.appendChild(el('div', { class: 'image-field' }, [
        src ? el('img', { src: src, alt: '' }) : el('span', { class: 'empty', text: 'No photo' }),
        pick, file,
        src && !def.required ? el('button', { class: 'btn btn--sm btn--danger', type: 'button', text: 'Remove', onclick: function () { forgetImage(obj[key]); obj[key] = ''; markDirty(); draw(); } }) : null
      ]));
    }
    draw();
    return wrap;
  }
  function stringsField(obj, key, def) {
    if (!Array.isArray(obj[key])) obj[key] = [];
    var wrap = el('div', { class: 'strings' });
    function draw() {
      wrap.innerHTML = '';
      wrap.appendChild(el('label', { text: def.label }));
      obj[key].forEach(function (v, i) {
        var input = def.multiline ? el('textarea') : el('input', { type: 'text' });
        input.value = v; input.setAttribute('aria-label', def.label + ' ' + (i + 1));
        input.addEventListener('input', function () { obj[key][i] = input.value; markDirty(); });
        wrap.appendChild(el('div', { class: 'strings__row' }, [input,
          el('button', { class: 'btn btn--sm', type: 'button', 'aria-label': 'Move up', text: '↑', disabled: i === 0, onclick: function () { move(obj[key], i, -1); draw(); } }),
          el('button', { class: 'btn btn--sm btn--danger', type: 'button', 'aria-label': 'Remove', text: '✕', onclick: function () { obj[key].splice(i, 1); markDirty(); draw(); } })]));
      });
      wrap.appendChild(el('div', {}, [el('button', { class: 'btn btn--sm', type: 'button', text: '+ Add', onclick: function () { obj[key].push(''); markDirty(); draw(); } })]));
    }
    draw();
    return wrap;
  }
  function move(arr, i, d) { var j = i + d; if (j < 0 || j >= arr.length) return; var t = arr[i]; arr[i] = arr[j]; arr[j] = t; markDirty(); }

  function listField(obj, key, def) {
    if (!Array.isArray(obj[key])) obj[key] = [];
    var wrap = el('div', { style: 'display:grid;gap:12px' });
    function draw() {
      wrap.innerHTML = '';
      var list = el('div', { class: def.gridClass || 'grid2' });
      obj[key].forEach(function (item, i) {
        var title = (def.titleKey && item[def.titleKey]) || (def.itemLabel + ' ' + (i + 1));
        var box = el('div', { class: 'item' }, [el('div', { class: 'item__head' }, [el('strong', { text: title }), el('div', { class: 'item__tools' }, [
          el('button', { class: 'btn btn--sm', type: 'button', 'aria-label': 'Move earlier', text: '↑', disabled: i === 0, onclick: function () { move(obj[key], i, -1); draw(); } }),
          el('button', { class: 'btn btn--sm', type: 'button', 'aria-label': 'Move later', text: '↓', disabled: i === obj[key].length - 1, onclick: function () { move(obj[key], i, 1); draw(); } }),
          el('button', { class: 'btn btn--sm btn--danger', type: 'button', text: 'Delete', onclick: function () {
            def.fields.forEach(function (f) { if (f.type === 'image') forgetImage(item[f.key]); });
            obj[key].splice(i, 1); markDirty(); draw();
          } })])])]);
        def.fields.forEach(function (f) { box.appendChild(field(item, f.key, f)); });
        list.appendChild(box);
      });
      if (!obj[key].length) list.appendChild(el('p', { class: 'hint', style: 'margin:0', text: def.empty || 'Nothing here yet.' }));
      wrap.appendChild(list);
      wrap.appendChild(el('div', {}, [el('button', { class: 'btn btn--sm', type: 'button', text: '+ Add ' + def.itemLabel.toLowerCase(), onclick: function () { obj[key].push(clone(def.newItem)); markDirty(); draw(); } })]));
    }
    draw();
    wrap.redraw = draw;
    return wrap;
  }

  function field(obj, path, def) {
    var ks = path.split('.'), last = ks.pop();
    var parent = ks.length ? get(obj, ks.join('.')) : obj;
    if (parent == null) { set(obj, ks.join('.'), {}); parent = get(obj, ks.join('.')); }
    switch (def.type) {
      case 'image': return imageField(parent, last, def);
      case 'bool': return boolField(parent, last, def);
      case 'select': return selectField(parent, last, def);
      case 'strings': return stringsField(parent, last, def);
      case 'list': return listField(parent, last, def);
      default: return textField(parent, last, def);
    }
  }

  /* ---------- Tabs ---------- */
  var categories = function () { return [''].concat((draft.gallery && draft.gallery.categories) || []); };
  var TABS = [
    { id: 'bookings', label: 'Bookings', custom: renderBookings },
    { id: 'gallery', label: 'Gallery', custom: renderGallery },
    { id: 'hero', label: 'Logo & hero slider', panels: [
      { title: 'Logo', fields: [{ key: 'site.logo', type: 'image', label: 'Logo (square image works best)', required: true }] },
      { title: 'Hero slider', hint: 'Photographs only. Portrait photos (3:4) look best. Drag order with the arrows.', fields: [
        { key: 'hero', type: 'list', itemLabel: 'Slide', titleKey: 'alt', newItem: { src: '', alt: '' }, fields: [
          { key: 'src', type: 'image', label: 'Photo' }, { key: 'alt', type: 'text', label: 'Describe the photo (for Google and screen readers)' }] }] }
    ] },
    { id: 'about', label: 'About & intro', panels: [
      { title: 'Brand introduction', fields: [{ key: 'intro.quote', type: 'textarea', label: 'Quote' }, { key: 'intro.highlights', type: 'strings', label: 'Highlights' }] },
      { title: 'About Sanghamitra', fields: [
        { key: 'about.photo', type: 'image', label: 'Founder photograph', required: true },
        { key: 'about.heading', label: 'Heading' },
        { key: 'about.paragraphs', type: 'strings', multiline: true, label: 'Paragraphs' },
        { key: 'about.philosophy', type: 'textarea', label: 'Makeup philosophy' },
        { key: 'about.products', type: 'textarea', label: 'Products and hygiene' },
        { key: 'about.academy', type: 'textarea', label: 'Academy' },
        { key: 'about.academyPhoto', type: 'image', label: 'Academy photo' }] },
      { title: 'Milestones', hint: 'Events, awards and features. Only add facts you can show.', fields: [
        { key: 'about.features', type: 'list', itemLabel: 'Milestone', titleKey: 'title', newItem: { image: '', title: '', text: '' }, fields: [
          { key: 'image', type: 'image' }, { key: 'title', label: 'Title' }, { key: 'text', type: 'textarea', label: 'Description' }] }] }
    ] },
    { id: 'services', label: 'Services & prices', panels: [
      { title: 'Services', hint: 'Leave the price empty to hide it on the website.', fields: [
        { key: 'services', type: 'list', itemLabel: 'Service', titleKey: 'name', newItem: { name: '', price: '', image: '', desc: '' }, fields: [
          { key: 'name', label: 'Name' }, { key: 'price', label: 'Starting price (₹)', placeholder: 'e.g. 8,000' }, { key: 'desc', type: 'textarea', label: 'Description' }, { key: 'image', type: 'image' }] }] }
    ] },
    { id: 'packages', label: 'Bridal packages', panels: [
      { title: 'Packages', fields: [
        { key: 'packages', type: 'list', itemLabel: 'Package', titleKey: 'name', newItem: { name: '', price: '', featured: false, features: [] }, fields: [
          { key: 'name', label: 'Name' }, { key: 'price', label: 'Starting price (₹)' }, { key: 'featured', type: 'bool', label: 'Highlight as "Most loved"' }, { key: 'features', type: 'strings', label: 'What is included' }] },
        { key: 'packagesNote', type: 'textarea', label: 'Note under the packages' }] },
      { title: 'Why choose Sanghamitra', fields: [{ key: 'why', type: 'strings', label: 'Reasons' }] }
    ] },
    { id: 'reviews', label: 'Reviews & before/after', panels: [
      { title: 'Testimonials', hint: 'Add only real reviews from clients, with their permission.', fields: [
        { key: 'testimonials', type: 'list', itemLabel: 'Review', titleKey: 'name', empty: 'No reviews yet. The website shows a link to Facebook instead.', newItem: { name: '', event: '', text: '' }, fields: [
          { key: 'name', label: 'Client name' }, { key: 'event', label: 'Event (optional)', placeholder: 'e.g. Wedding, February 2026' }, { key: 'text', type: 'textarea', label: 'Review' }] }] },
      { title: 'Before & after', hint: 'Upload both photos of the same client, same angle. The section appears on the website once one pair is added.', fields: [
        { key: 'beforeAfter', type: 'list', itemLabel: 'Pair', titleKey: 'caption', newItem: { before: '', after: '', caption: '' }, fields: [
          { key: 'before', type: 'image', label: 'Before' }, { key: 'after', type: 'image', label: 'After' }, { key: 'caption', label: 'Caption' }] }] }
    ] },
    { id: 'faq', label: 'Booking steps & FAQ', panels: [
      { title: 'Booking process', fields: [{ key: 'process', type: 'list', itemLabel: 'Step', titleKey: 'title', newItem: { title: '', text: '' }, fields: [{ key: 'title', label: 'Step' }, { key: 'text', type: 'textarea', label: 'Description' }] }] },
      { title: 'FAQ', fields: [{ key: 'faq', type: 'list', itemLabel: 'Question', titleKey: 'q', gridClass: 'gallery-list', newItem: { q: '', a: '' }, fields: [{ key: 'q', label: 'Question' }, { key: 'a', type: 'textarea', label: 'Answer' }] }] }
    ] },
    { id: 'contact', label: 'Contact & social', panels: [
      { title: 'Business details', fields: [
        { key: 'site.name', label: 'Business name' }, { key: 'site.artistName', label: 'Artist name' }, { key: 'site.tagline', label: 'Tagline' },
        { key: 'site.phone', label: 'Phone (shown on the site)' },
        { key: 'site.whatsapp', label: 'WhatsApp number', hint: 'Country code and number only, no + or spaces, e.g. 917679019032' },
        { key: 'site.email', label: 'Email (optional)' }, { key: 'site.address', type: 'textarea', label: 'Studio address (optional)' },
        { key: 'site.mapUrl', label: 'Google Maps link (optional)' }, { key: 'site.followers', label: 'Followers highlight', placeholder: 'e.g. 1.8K' }] },
      { title: 'Social media', hint: 'Leave a link empty to hide that icon.', fields: [
        { key: 'social.facebook', label: 'Facebook' }, { key: 'social.instagram', label: 'Instagram' }, { key: 'social.youtube', label: 'YouTube' }] }
    ] },
    { id: 'seo', label: 'SEO', panels: [
      { title: 'Search engines', hint: 'Shown in Google results for the home page. Title: up to about 60 characters. Description: up to about 160.', fields: [
        { key: 'seo.title', label: 'SEO title' }, { key: 'seo.description', type: 'textarea', label: 'Meta description' }] }
    ] },
    { id: 'account', label: 'Account', custom: renderAccount }
  ];

  function renderTabs() {
    var nav = $('#tabs'); nav.innerHTML = '';
    TABS.forEach(function (t) {
      nav.appendChild(el('button', { type: 'button', 'data-tab': t.id, text: t.label, onclick: function () { openTab(t.id); $('#side').classList.remove('is-open'); } }));
    });
  }
  function openTab(id) {
    tab = id;
    var t = TABS.filter(function (x) { return x.id === id; })[0];
    Array.prototype.forEach.call(document.querySelectorAll('#tabs button'), function (b) { b.setAttribute('aria-current', b.getAttribute('data-tab') === id ? 'true' : 'false'); });
    $('#tab-title').textContent = t.label;
    $('#save-bar').style.visibility = t.custom && id !== 'gallery' ? 'hidden' : 'visible';
    var p = $('#panel'); p.innerHTML = '';
    if (t.custom) t.custom(p);
    else t.panels.forEach(function (pan) {
      var box = el('section', { class: 'panel' }, [el('h3', { text: pan.title }), pan.hint ? el('p', { class: 'hint', text: pan.hint }) : null]);
      pan.fields.forEach(function (f) { box.appendChild(field(draft, f.key, f)); });
      p.appendChild(box);
    });
    markDirty();
  }

  /* ---------- Gallery ---------- */
  function renderGallery(p) {
    if (!draft.gallery) draft.gallery = { categories: [], items: [] };
    var cats = el('section', { class: 'panel' }, [el('h3', { text: 'Categories' }), el('p', { class: 'hint', text: 'Filter buttons on the website. Categories without photos are hidden automatically.' })]);
    var catField = stringsField(draft.gallery, 'categories', { label: 'Categories' });
    cats.appendChild(catField);
    p.appendChild(cats);

    var itemsBox = el('section', { class: 'panel' });
    var bulk = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, hidden: true });
    var bulkBtn = el('button', { class: 'btn btn--primary', type: 'button', text: 'Upload photos', onclick: function () { bulk.click(); } });
    var list = listField(draft.gallery, 'items', {
      itemLabel: 'Photo', titleKey: 'caption', gridClass: 'gallery-list', newItem: { src: '', alt: '', caption: '', category: '' },
      fields: [{ key: 'src', type: 'image', label: 'Photo' }, { key: 'category', type: 'select', label: 'Category', options: categories },
        { key: 'caption', label: 'Caption' }, { key: 'alt', label: 'Describe the photo (alt text)' }]
    });
    bulk.addEventListener('change', function () {
      var files = Array.prototype.slice.call(bulk.files); if (!files.length) return;
      bulkBtn.disabled = true;
      var done = 0;
      files.reduce(function (chain, f) {
        return chain.then(function () {
          bulkBtn.textContent = 'Uploading ' + (++done) + ' of ' + files.length + '…';
          return uploadFile(f).then(function (src) { draft.gallery.items.unshift({ src: src, alt: '', caption: '', category: '' }); })
            .catch(function (err) { toast(f.name + ': ' + err.message, true); });
        });
      }, Promise.resolve()).then(function () {
        bulkBtn.disabled = false; bulkBtn.textContent = 'Upload photos'; bulk.value = '';
        markDirty(); list.redraw(); toast('Uploaded. Add a category and caption, then Save changes.');
      });
    });
    itemsBox.appendChild(el('div', { class: 'item__head' }, [el('h3', { text: 'Photos (' + draft.gallery.items.length + ')' }), bulkBtn, bulk]));
    itemsBox.appendChild(el('p', { class: 'hint', text: 'Use the arrows to change the order. New uploads appear first.' }));
    itemsBox.appendChild(list);
    p.appendChild(itemsBox);
    catField.addEventListener('input', function () { /* category names feed the selects on next redraw */ });
    catField.addEventListener('click', function (e) { if (e.target.tagName === 'BUTTON') setTimeout(list.redraw, 0); });
  }

  /* ---------- Bookings ---------- */
  function renderBookings(p) {
    var q = el('input', { type: 'search', id: 'b-q', placeholder: 'Name or mobile' });
    var from = el('input', { type: 'date', id: 'b-from' }), to = el('input', { type: 'date', id: 'b-to' });
    var st = el('select', { id: 'b-status' }, [el('option', { value: '', text: 'All statuses' })]);
    ['new', 'contacted', 'confirmed', 'completed', 'cancelled'].forEach(function (s) { st.appendChild(el('option', { value: s, text: s[0].toUpperCase() + s.slice(1) })); });
    var csv = el('a', { class: 'btn', href: '#', text: 'Export CSV' });
    var stats = el('div', { class: 'stats' });
    var tableWrap = el('div', { class: 'table-wrap' });
    p.appendChild(el('section', { class: 'panel' }, [
      el('div', { class: 'filters' }, [
        el('div', {}, [el('label', { for: 'b-q', text: 'Search customer' }), q]),
        el('div', {}, [el('label', { for: 'b-from', text: 'Event from' }), from]),
        el('div', {}, [el('label', { for: 'b-to', text: 'Event to' }), to]),
        el('div', {}, [el('label', { for: 'b-status', text: 'Status' }), st]), csv]),
      stats]));
    p.appendChild(tableWrap);

    function query() {
      var s = '';
      if (q.value.trim()) s += '&q=' + encodeURIComponent(q.value.trim());
      if (from.value) s += '&from=' + from.value;
      if (to.value) s += '&to=' + to.value;
      if (st.value) s += '&status=' + st.value;
      return s;
    }
    function load() {
      csv.href = API + '?action=bookings&format=csv' + query();
      api('bookings', { query: query() }).then(function (r) {
        if (!r.ok) throw new Error(r.error);
        var rows = r.bookings;
        var count = function (s) { return rows.filter(function (b) { return b.status === s; }).length; };
        stats.innerHTML = '';
        [['Shown', rows.length], ['New', count('new')], ['Confirmed', count('confirmed')]].forEach(function (x) { stats.appendChild(el('div', { class: 'stat' }, [el('b', { text: String(x[1]) }), x[0]])); });
        tableWrap.innerHTML = '';
        if (!rows.length) { tableWrap.appendChild(el('p', { style: 'padding:24px;margin:0;color:var(--muted)', text: 'No booking enquiries match. New enquiries from the website form appear here.' })); return; }
        var tb = el('tbody');
        rows.forEach(function (b) {
          var sel = el('select', { 'aria-label': 'Status for ' + b.name });
          r.statuses.forEach(function (s) { sel.appendChild(el('option', { value: s, text: s[0].toUpperCase() + s.slice(1) })); });
          sel.value = b.status;
          var pill = el('span', { class: 'pill pill--' + b.status, text: b.status });
          sel.addEventListener('change', function () {
            api('booking-status', { method: 'POST', json: { id: b.id, status: sel.value } }).then(function (res) {
              if (!res.ok) throw new Error(res.error);
              b.status = sel.value; pill.className = 'pill pill--' + b.status; pill.textContent = b.status; toast('Status updated.');
            }).catch(function (err) { toast(err.message, true); sel.value = b.status; });
          });
          var wa = 'https://wa.me/' + b.phone.replace(/\D/g, '').replace(/^(\d{10})$/, '91$1');
          tb.appendChild(el('tr', {}, [
            el('td', {}, [el('b', { text: b.name }), el('small', { text: 'Received ' + new Date(b.created_at).toLocaleString('en-IN') })]),
            el('td', {}, [el('a', { href: 'tel:' + b.phone, text: b.phone }), el('small', {}, [el('a', { href: wa, target: '_blank', rel: 'noopener', text: 'WhatsApp' })]), b.email ? el('small', { text: b.email }) : null]),
            el('td', { text: b.event_date }),
            el('td', {}, [b.service || '', b.location ? el('small', { text: b.location }) : null]),
            el('td', { text: b.message || '', style: 'max-width:280px;white-space:pre-wrap' }),
            el('td', {}, [pill, el('div', { style: 'margin-top:6px' }, [sel])])
          ]));
        });
        tableWrap.appendChild(el('table', {}, [el('thead', {}, [el('tr', {}, ['Customer', 'Contact', 'Event date', 'Service', 'Message', 'Status'].map(function (h) { return el('th', { text: h }); }))]), tb]));
      }).catch(function (err) { tableWrap.innerHTML = ''; tableWrap.appendChild(el('p', { style: 'padding:24px;margin:0', text: err.message })); });
    }
    var t;
    q.addEventListener('input', function () { clearTimeout(t); t = setTimeout(load, 300); });
    [from, to, st].forEach(function (x) { x.addEventListener('change', load); });
    load();
  }

  /* ---------- Account ---------- */
  function renderAccount(p) {
    var cur = el('input', { type: 'password', id: 'a-cur', autocomplete: 'current-password' });
    var nxt = el('input', { type: 'password', id: 'a-new', autocomplete: 'new-password', minlength: '10' });
    var form = el('form', { class: 'panel', style: 'max-width:480px' }, [el('h3', { text: 'Change password' }),
      el('div', {}, [el('label', { for: 'a-cur', text: 'Current password' }), cur]),
      el('div', {}, [el('label', { for: 'a-new', text: 'New password (10+ characters)' }), nxt]),
      el('div', { class: 'msg', role: 'alert', hidden: true }),
      el('div', {}, [el('button', { class: 'btn btn--primary', type: 'submit', text: 'Update password' })])]);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      api('password', { method: 'POST', json: { current: cur.value, next: nxt.value } }).then(function (r) {
        if (!r.ok) throw new Error(r.error); cur.value = nxt.value = ''; formMsg(form, 'Password updated.', true);
      }).catch(function (err) { formMsg(form, err.message); });
    });
    p.appendChild(form);
  }

  boot();
})();
