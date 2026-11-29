/* Sova Mart: cart and small page behaviours. No libraries needed. */
(function () {
  'use strict';
  var KEY = 'sovamart_cart_v1';
  var body = document.body;
  var BASE = body.getAttribute('data-base') || '';
  var CUR = body.getAttribute('data-currency') || '₹';

  function load() {
    try { var c = JSON.parse(localStorage.getItem(KEY) || '{}'); return c && typeof c === 'object' ? c : {}; }
    catch (e) { return {}; }
  }
  function save(c) {
    try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {}
    refreshBadges();
  }
  var cart = load();

  function money(n) {
    n = Math.round(n * 100) / 100;
    var parts = n.toFixed(2).split('.');
    var int = parts[0], last3 = int.slice(-3), rest = int.slice(0, -3);
    if (rest) rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',';
    return CUR + rest + last3 + (parts[1] !== '00' ? '.' + parts[1] : '');
  }
  function count() { var n = 0; for (var k in cart) n += cart[k].q; return n; }
  function total() { var t = 0; for (var k in cart) t += cart[k].q * cart[k].price; return t; }

  function refreshBadges() {
    var n = count();
    document.querySelectorAll('[data-cart-count]').forEach(function (el) { el.textContent = n; el.hidden = n === 0; });
    document.querySelectorAll('[data-cart-total]').forEach(function (el) { el.textContent = money(total()); });
    var bar = document.querySelector('[data-cartbar]');
    if (bar) bar.hidden = n === 0 || !!document.querySelector('[data-cart-page]');
    document.querySelectorAll('[data-add]').forEach(syncAdd);
  }

  function syncAdd(box) {
    var id = box.getAttribute('data-id');
    var q = cart[id] ? cart[id].q : 0;
    box.querySelector('.btn-add').hidden = q > 0;
    var st = box.querySelector('.stepper');
    st.hidden = q === 0;
    st.querySelector('[data-qty]').textContent = q;
    var go = box.querySelector('[data-goto-cart]');
    if (go) go.hidden = q === 0;
  }

  function setQty(id, q, info) {
    if (q <= 0) { delete cart[id]; }
    else {
      var item = cart[id] || info;
      if (!item) return;
      item.q = Math.min(q, item.max || 999);
      cart[id] = item;
    }
    save(cart);
  }

  document.addEventListener('click', function (ev) {
    var btn = ev.target.closest('[data-act]');
    if (!btn) return;
    var box = btn.closest('[data-add]');
    if (!box) return;
    var id = box.getAttribute('data-id');
    var cur = cart[id] ? cart[id].q : 0;
    var info = {
      q: 0,
      name: box.getAttribute('data-name'),
      price: parseFloat(box.getAttribute('data-price')) || 0,
      image: box.getAttribute('data-image'),
      max: parseInt(box.getAttribute('data-max'), 10) || 999
    };
    var act = btn.getAttribute('data-act');
    if (act === 'add' || act === 'inc') {
      if (cur >= info.max) { toast('No more stock available'); return; }
      setQty(id, cur + 1, info);
      if (act === 'add') toast('Added to cart');
    } else if (act === 'dec') {
      setQty(id, cur - 1, info);
    }
  });

  var toastEl;
  function toast(msg) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; body.appendChild(toastEl); }
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(function () { toastEl.classList.remove('show'); }, 1600);
  }

  /* Product gallery */
  var gal = document.querySelector('[data-gallery]');
  if (gal) {
    gal.addEventListener('click', function (ev) {
      var t = ev.target.closest('.thumbs button');
      if (!t) return;
      gal.querySelector('[data-main]').src = t.getAttribute('data-src');
      gal.querySelectorAll('.thumbs button').forEach(function (b) { b.classList.toggle('on', b === t); });
    });
  }

  /* Order page: empty the cart once the order is placed, draw the UPI QR code */
  if (document.querySelector('[data-clear-cart]')) { cart = {}; save(cart); }
  var qr = document.querySelector('[data-qr]');
  if (qr && window.qrcode) {
    var code = window.qrcode(0, 'M');
    code.addData(qr.getAttribute('data-qr'));
    code.make();
    qr.innerHTML = code.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
  }

  /* Cart page */
  var page = document.querySelector('[data-cart-page]');
  if (page) {
    var list = page.querySelector('[data-cart-items]');
    var checkout = page.querySelector('[data-checkout]');
    var cfg = { shipping_fee: 0, free_shipping_above: 0, min_order: 0 };

    var ids = Object.keys(cart);
    if (!ids.length) { renderCart(); }
    else {
      fetch(BASE + '/api/cart?ids=' + ids.join(','), { headers: { 'Accept': 'application/json' } })
        .then(function (r) { return r.json(); })
        .then(function (data) {
          cfg = data;
          var live = {};
          data.items.forEach(function (it) { live[it.id] = it; });
          Object.keys(cart).forEach(function (id) {
            var it = live[id];
            if (!it) { delete cart[id]; return; }
            var max = it.stock === null ? 999 : it.stock;
            cart[id].name = it.name; cart[id].price = it.price; cart[id].image = it.image;
            cart[id].url = it.url; cart[id].max = max;
            if (max <= 0) delete cart[id];
            else if (cart[id].q > max) cart[id].q = max;
          });
          save(cart);
          renderCart();
        })
        .catch(function () { renderCart(); });
    }

    list.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-line]');
      if (!b) return;
      var id = b.getAttribute('data-id');
      var a = b.getAttribute('data-line');
      var q = cart[id] ? cart[id].q : 0;
      if (a === 'inc') { if (q >= (cart[id].max || 999)) { toast('No more stock available'); return; } setQty(id, q + 1); }
      if (a === 'dec') setQty(id, q - 1);
      if (a === 'del') setQty(id, 0);
      renderCart();
    });

    function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }

    function renderCart() {
      var ids = Object.keys(cart);
      if (!ids.length) {
        list.innerHTML = '<div class="empty"><p>Your cart is empty.</p><a class="btn btn-primary" href="' + esc(BASE || '/') + '">Start shopping</a></div>';
        checkout.hidden = true;
        return;
      }
      var html = '';
      ids.forEach(function (id) {
        var it = cart[id];
        html += '<div class="line">' +
          '<img src="' + esc(it.image) + '" alt="">' +
          '<div class="line-info"><a href="' + esc(it.url || '#') + '">' + esc(it.name) + '</a>' +
          '<span class="muted">' + money(it.price) + ' each</span>' +
          '<div class="stepper"><button type="button" data-line="dec" data-id="' + esc(id) + '" aria-label="Decrease">−</button><span>' + it.q + '</span><button type="button" data-line="inc" data-id="' + esc(id) + '" aria-label="Increase">+</button></div></div>' +
          '<div class="line-end"><b>' + money(it.q * it.price) + '</b><button type="button" class="link" data-line="del" data-id="' + esc(id) + '">Remove</button></div>' +
          '</div>';
      });
      list.innerHTML = html;
      checkout.hidden = false;

      var sub = total();
      var fee = cfg.shipping_fee || 0;
      var free = cfg.free_shipping_above || 0;
      var ship = fee > 0 && !(free > 0 && sub >= free) ? fee : 0;
      page.querySelector('[data-sum-subtotal]').textContent = money(sub);
      page.querySelector('[data-sum-shipping]').textContent = ship ? money(ship) : 'Free';
      page.querySelector('[data-sum-total]').textContent = money(sub + ship);
      var note = '';
      if (cfg.min_order > 0 && sub < cfg.min_order) note = 'Minimum order is ' + money(cfg.min_order) + '. Add ' + money(cfg.min_order - sub) + ' more.';
      else if (ship && free > 0) note = 'Add ' + money(free - sub) + ' more for free delivery.';
      page.querySelector('[data-sum-note]').textContent = note;
      page.querySelector('[data-place-order]').disabled = cfg.min_order > 0 && sub < cfg.min_order;
    }

    page.querySelector('[data-checkout-form]').addEventListener('submit', function (ev) {
      var payload = {};
      Object.keys(cart).forEach(function (id) { payload[id] = cart[id].q; });
      if (!Object.keys(payload).length) { ev.preventDefault(); return; }
      page.querySelector('[data-cart-input]').value = JSON.stringify(payload);
      var b = page.querySelector('[data-place-order]');
      setTimeout(function () { b.disabled = true; b.textContent = 'Placing order…'; }, 0);
    });
  }

  refreshBadges();
  window.addEventListener('storage', function (e) { if (e.key === KEY) { cart = load(); refreshBadges(); } });
})();
