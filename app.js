/* ===== الصفحة العامة ===== */
(function () {
  var M = window.Maroor, CFG = M.cfg;
  var chosen = null;
  var busy = false;

  var $services = document.getElementById("services");
  var $name = document.getElementById("clientName");
  var $btn = document.getElementById("submitBtn");
  var $label = document.getElementById("submitLabel");
  var $clients = document.getElementById("clients");

  document.getElementById("officeName").textContent = CFG.officeName;
  document.getElementById("tagline").textContent = CFG.tagline;
  document.getElementById("logo").innerHTML = window.MAROOR_ICONS.road;
  document.getElementById("year").textContent = new Date().getFullYear();

  /* --- أيقونات الخدمات --- */
  CFG.services.forEach(function (s) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "svc";
    b.setAttribute("aria-pressed", "false");
    b.dataset.id = s.id;
    b.innerHTML =
      '<span class="tick">✓</span>' +
      '<span class="ico">' + (window.MAROOR_ICONS[s.icon] || "") + "</span>" +
      '<span class="name">' + s.label + "</span>";
    b.addEventListener("click", function () {
      chosen = s.id;
      Array.prototype.forEach.call($services.children, function (c) {
        c.setAttribute("aria-pressed", c === b ? "true" : "false");
      });
    });
    $services.appendChild(b);
  });

  /* --- التسجيل --- */
  $btn.addEventListener("click", function () {
    if (busy) return;
    var name = ($name.value || "").trim().replace(/\s+/g, " ");
    if (name.length < 2) { M.toast("اكتب اسم العميل الأول", "err"); $name.focus(); return; }
    if (!chosen) { M.toast("اختار الخدمة الأول", "err"); return; }

    busy = true;
    $btn.disabled = true;
    $label.textContent = "بيتسجل…";

    M.api("/rest/v1/maroor_clients", {
      method: "POST",
      prefer: "return=minimal",
      body: { name: name, service: chosen }
    }).then(function () {
      M.toast("تم تسجيل " + name + " — مستني تأكيد المكتب", "ok");
      $name.value = "";
      chosen = null;
      Array.prototype.forEach.call($services.children, function (c) {
        c.setAttribute("aria-pressed", "false");
      });
      loadClients();
    }).catch(function (e) {
      M.toast("ماحصلش التسجيل: " + e.message, "err");
    }).then(function () {
      busy = false;
      $btn.disabled = false;
      $label.textContent = "تسجيل";
    });
  });

  $name.addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); $btn.click(); }
  });

  /* --- قايمة العملاء المؤكدين --- */
  function loadClients() {
    M.api("/rest/v1/maroor_public?select=id,name,service,created_at&order=created_at.desc&limit=200")
      .then(function (rows) {
        rows = rows || [];
        if (!rows.length) {
          $clients.innerHTML = '<p class="empty">لسه مفيش عملاء متأكدين.</p>';
          return;
        }
        var html = "";
        rows.forEach(function (r) {
          html +=
            '<div class="client">' +
              '<div class="avatar">' + esc(M.initials(r.name)) + "</div>" +
              '<div class="info">' +
                '<div class="nm">' + esc(r.name) + "</div>" +
                '<div class="meta"><span class="chip">' + esc(M.serviceLabel(r.service)) + "</span>" +
                "<span>" + esc(M.fmtDate(r.created_at)) + "</span></div>" +
              "</div>" +
            "</div>";
        });
        $clients.innerHTML = html;
      })
      .catch(function (e) {
        $clients.innerHTML = '<p class="empty">مش قادر أجيب القايمة دلوقتي. جرّب تحديث الصفحة.</p>';
      });
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  loadClients();
  setInterval(loadClients, 60000);
})();
