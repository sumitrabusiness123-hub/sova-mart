/* GSR Fireworks admin helpers. */
(function () {
  'use strict';
  // Mobile sidebar
  var btn = document.querySelector('.a-menu'), side = document.getElementById('a-side');
  if (btn && side) {
    btn.addEventListener('click', function () {
      var open = side.classList.toggle('open');
      btn.setAttribute('aria-expanded', String(open));
    });
  }
  // Confirm destructive actions
  document.addEventListener('submit', function (e) {
    var f = e.target;
    var msg = f.getAttribute('data-confirm');
    if (f.hasAttribute('data-bulk')) {
      var action = f.querySelector('[name="action"]').value;
      var n = f.querySelectorAll('input[name="ids[]"]:checked').length;
      if (!n || !action) { e.preventDefault(); alert('Select at least one product and an action.'); return; }
      if (action === 'delete') msg = 'Delete ' + n + ' product(s) and their photos permanently?';
    }
    if (msg && !window.confirm(msg)) e.preventDefault();
  }, true);
  // Buttons that submit a separate form via the form="" attribute also need confirmation
  document.querySelectorAll('button[form]').forEach(function (b) {
    var target = document.getElementById(b.getAttribute('form'));
    if (target && target.getAttribute('data-confirm')) {
      b.addEventListener('click', function (e) {
        if (!window.confirm(target.getAttribute('data-confirm'))) e.preventDefault();
        else { e.preventDefault(); target.submit(); }
      });
    }
  });
  // Select all
  var all = document.querySelector('[data-check-all]');
  if (all) {
    all.addEventListener('change', function () {
      document.querySelectorAll('input[name="ids[]"]').forEach(function (c) { c.checked = all.checked; });
    });
  }
  // Image preview before upload
  document.querySelectorAll('input[type="file"][data-preview]').forEach(function (input) {
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      var old = input.parentNode.querySelector('.js-preview');
      if (old) old.remove();
      if (!file || !/^image\//.test(file.type)) return;
      if (file.size > 10 * 1024 * 1024) { alert('This image is larger than 10 MB. Please choose a smaller one.'); input.value = ''; return; }
      var img = document.createElement('img');
      img.className = 'preview js-preview'; img.alt = 'Preview';
      img.src = URL.createObjectURL(file);
      input.insertAdjacentElement('afterend', img);
    });
  });
  // Prevent double submits
  document.querySelectorAll('form[method="post"]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      if (e.defaultPrevented) return;
      var buttons = f.querySelectorAll('button[type="submit"]');
      setTimeout(function () { buttons.forEach(function (b) { b.disabled = true; }); }, 0);
      // Re-enable for responses that do not leave the page (e.g. backup downloads)
      setTimeout(function () { buttons.forEach(function (b) { b.disabled = false; }); }, 5000);
    });
  });
})();
