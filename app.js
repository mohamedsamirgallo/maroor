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
  var $search = document.getElementById("searchInput");
  var $count = document.getElementById("listCount");
  var $clear = document.getElementById("searchClear");

  document.getElementById("officeName").textContent = CFG.officeName;
  document.getElementById("tagline").textContent = CFG.tagline;
  document.getElementById("logo").innerHTML = window.MAROOR_ICONS.road;
  document.getElementById("year").textContent = new Date().getFullYear();
  document.getElementById("searchIco").innerHTML = window.MAROOR_ICONS.search;
  $clear.innerHTML = window.MAROOR_ICONS.close;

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
  var clients = [];

  function loadClients() {
    M.api("/rest/v1/maroor_public?select=id,name,service,created_at&order=created_at.desc&limit=1000")
      .then(function (rows) {
        clients = rows || [];
        render();
      })
      .catch(function () {
        $clients.innerHTML = '<p class="empty">مش قادر أجيب القايمة دلوقتي. جرّب تحديث الصفحة.</p>';
        if ($count) $count.textContent = "";
      });
  }

  function render() {
    var q = M.normName($search ? $search.value : "");
    $clear.classList.toggle("hidden", !$search.value);

    var list = clients.filter(function (r) { return !q || M.normName(r.name).indexOf(q) !== -1; });

    if ($count) {
      $count.textContent = clients.length
        ? (list.length === clients.length
            ? clients.length + " عميل"
            : list.length + " من " + clients.length + " عميل")
        : "";
    }

    if (!clients.length) {
      $clients.innerHTML = '<p class="empty">لسه مفيش عملاء متأكدين.</p>';
      return;
    }
    if (!list.length) {
      $clients.innerHTML = '<p class="empty">مفيش عميل بالاسم دا.</p>';
      return;
    }

    var html = "";
    list.forEach(function (r) {
      html +=
        '<div class="client">' +
          '<span class="avatar">' + esc(M.initials(r.name)) + "</span>" +
          '<span class="info">' +
            '<span class="nm">' + esc(r.name) + "</span>" +
            '<span class="meta">' +
              '<span class="chip">' + esc(M.serviceLabel(r.service)) + "</span>" +
              "<span>" + esc(M.fmtDate(r.created_at)) + "</span>" +
            "</span>" +
          "</span>" +
        "</div>";
    });
    $clients.innerHTML = html;
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  if ($search) {
    $search.addEventListener("input", render);
    $search.addEventListener("search", render);
  }
  $clear.addEventListener("click", function () {
    $search.value = "";
    render();
    $search.focus();
  });

  loadClients();
  setInterval(loadClients, 60000);
})();
