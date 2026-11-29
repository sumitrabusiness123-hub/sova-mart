/* Sova Mart admin helpers */
(function () {
  'use strict';

  // Confirm before destructive buttons
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-confirm]');
    if (b && !window.confirm(b.getAttribute('data-confirm'))) ev.preventDefault();
  });

  // Bulk actions: confirm delete, select all
  var bulk = document.querySelector('[data-bulk]');
  if (bulk) {
    var all = bulk.querySelector('[data-check-all]');
    all && all.addEventListener('change', function () {
      bulk.querySelectorAll('input[name="ids[]"]').forEach(function (c) { c.checked = all.checked; });
    });
    bulk.addEventListener('submit', function (ev) {
      var n = bulk.querySelectorAll('input[name="ids[]"]:checked').length;
      var act = bulk.querySelector('select[name=action]').value;
      if (!n) { ev.preventDefault(); alert('Tick at least one product first.'); return; }
      if (act === 'delete' && !confirm('Delete ' + n + ' product(s) permanently?')) ev.preventDefault();
    });
  }

  // Clickable table rows
  document.addEventListener('click', function (ev) {
    var tr = ev.target.closest('tr[data-href]');
    if (tr && !ev.target.closest('a, button, input')) location.href = tr.getAttribute('data-href');
  });

  // Preview chosen photos before upload
  document.querySelectorAll('input[data-preview]').forEach(function (input) {
    input.addEventListener('change', function () {
      var box = input.closest('label').nextElementSibling;
      if (!box || !box.hasAttribute('data-preview-box')) return;
      box.innerHTML = '';
      Array.prototype.forEach.call(input.files, function (f) {
        if (!/^image\//.test(f.type)) return;
        var d = document.createElement('div'); d.className = 'photo';
        var img = document.createElement('img'); img.src = URL.createObjectURL(f);
        var s = document.createElement('span'); s.className = 'muted'; s.textContent = 'New';
        d.appendChild(img); d.appendChild(s); box.appendChild(d);
      });
    });
  });
})();
