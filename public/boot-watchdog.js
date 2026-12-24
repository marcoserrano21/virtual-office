// Boot watchdog: if the dashboard module never finishes its first load
// (stale hashed asset after a deploy, hung request, module error), replace
// the endless Loading state with a plain message and a Reload button.
// Served unhashed from public/ so it survives bundle changes. CSP-safe:
// external file, no inline script.
(function () {
  var DEADLINE_MS = 12000;
  setTimeout(function () {
    if (window.__voBooted) return;
    var panel = document.getElementById('panel');
    var fresh = document.getElementById('fresh');
    if (!panel) return;
    if (fresh) fresh.textContent = 'The dashboard did not finish loading.';
    panel.innerHTML =
      '<div class="card empty"><p class="empty-title">Still loading?</p>' +
      '<p>The dashboard did not finish loading. Your records are safe. Reload to try again.</p>' +
      '<button type="button" class="btn" id="boot-reload">Reload dashboard</button></div>';
    var btn = document.getElementById('boot-reload');
    if (btn) btn.addEventListener('click', function () {
      try {
        Object.keys(localStorage)
          .filter(function (k) { return k.indexOf('vo-poll-leader:') === 0; })
          .forEach(function (k) { localStorage.removeItem(k); });
      } catch (e) { /* storage unavailable */ }
      location.reload();
    });
  }, DEADLINE_MS);
})();
