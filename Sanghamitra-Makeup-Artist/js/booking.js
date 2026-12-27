/* Booking form: validation, spam protection, save to the server, WhatsApp hand-off. */
(function () {
  'use strict';
  var form = document.getElementById('booking-form');
  if (!form || !window.Site) return;
  var S = window.Site;
  var status = form.querySelector('.form__status');
  var waBtn = document.getElementById('booking-wa');
  var started = Date.now();

  var dateInput = form.elements.event_date;
  if (dateInput) dateInput.min = new Date().toISOString().slice(0, 10);

  var rules = {
    name: function (v) { return v.trim().length >= 2 ? '' : 'Please enter your name.'; },
    phone: function (v) { return /^(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}$/.test(v.trim()) ? '' : 'Enter a 10-digit Indian mobile number.'; },
    email: function (v) { return !v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? '' : 'Enter a valid email address, or leave it blank.'; },
    event_date: function (v) { return v ? '' : 'Choose your event date.'; },
    service: function (v) { return v ? '' : 'Choose a service.'; }
  };

  function check(name) {
    var el = form.elements[name]; if (!el || !rules[name]) return true;
    var msg = rules[name](el.value);
    var err = document.getElementById(name + '-error');
    el.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (err) err.textContent = msg;
    return !msg;
  }
  Object.keys(rules).forEach(function (n) {
    var el = form.elements[n];
    if (el) el.addEventListener('blur', function () { check(n); });
  });

  function fmtDate(v) {
    if (!v) return '';
    var d = new Date(v + 'T00:00:00');
    return isNaN(d) ? v : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  }
  function message() {
    var f = form.elements;
    var lines = ['Hello Sanghamitra! I would like to book an appointment.', ''];
    if (f.name.value.trim()) lines.push('Name: ' + f.name.value.trim());
    if (f.service.value) lines.push('Service: ' + f.service.value);
    if (f.event_date.value) lines.push('Event date: ' + fmtDate(f.event_date.value));
    if (f.location.value.trim()) lines.push('Location: ' + f.location.value.trim());
    if (f.phone.value.trim()) lines.push('Mobile: ' + f.phone.value.trim());
    if (f.message.value.trim()) lines.push('', f.message.value.trim());
    return lines.join('\n');
  }
  function syncWa() { if (waBtn) waBtn.href = S.waLink(message()); }
  form.addEventListener('input', syncWa);
  form.addEventListener('change', syncWa);
  document.addEventListener('site:ready', syncWa);
  syncWa();

  function setStatus(kind, html) {
    status.hidden = false;
    status.className = 'form__status form__status--' + kind;
    status.innerHTML = html;
    status.focus();
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var ok = Object.keys(rules).map(check).every(Boolean);
    if (!ok) { var bad = form.querySelector('[aria-invalid="true"]'); if (bad) bad.focus(); return; }
    // Spam checks: hidden field must stay empty, and humans take a few seconds to fill the form.
    if (form.elements.website.value || Date.now() - started < 3000) {
      setStatus('err', 'Please wait a moment and try again.');
      return;
    }
    var btn = form.querySelector('[type="submit"]');
    btn.disabled = true; btn.textContent = 'Sending…';
    var data = {};
    ['name', 'phone', 'email', 'event_date', 'location', 'service', 'message', 'website'].forEach(function (k) { data[k] = form.elements[k].value.trim(); });
    data.elapsed = Date.now() - started;

    fetch('api/booking.php', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data) })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: 'offline' }; }).then(function (j) { j._status = r.status; return j; });
      })
      .catch(function () { return { ok: false, error: 'offline' }; })
      .then(function (res) {
        var wa = S.esc(S.waLink(message()));
        if (res.ok) {
          setStatus('ok', '<strong>Thank you! Your enquiry has been received.</strong> Sanghamitra will contact you soon. For a faster reply, <a href="' + wa + '" target="_blank" rel="noopener">send it on WhatsApp too</a>.');
          form.reset(); started = Date.now(); syncWa();
        } else if (res.error === 'offline' || res._status === 404) {
          setStatus('warn', 'Online booking is not available right now. <a href="' + wa + '" target="_blank" rel="noopener">Send your booking on WhatsApp</a> or call ' + S.esc(S.content ? S.content.site.phone : '+91 76790 19032') + '.');
        } else {
          setStatus('err', S.esc(res.error || 'Something went wrong.') + ' You can also <a href="' + wa + '" target="_blank" rel="noopener">book on WhatsApp</a>.');
        }
      })
      .then(function () { btn.disabled = false; btn.textContent = 'Send booking request'; });
  });
})();
