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

  var $sheetBg = document.getElementById("sheetBg");
  var $sheetAv = document.getElementById("sheetAv");
  var $sheetName = document.getElementById("sheetName");
  var $sheetSub = document.getElementById("sheetSub");
  var $sheetTx = document.getElementById("sheetTx");
  var $sheetQuick = document.getElementById("sheetQuick");
  var $sheetClose = document.getElementById("sheetClose");

  document.getElementById("officeName").textContent = CFG.officeName;
  document.getElementById("tagline").textContent = CFG.tagline;
  document.getElementById("logo").innerHTML = window.MAROOR_ICONS.road;
  document.getElementById("searchIco").innerHTML = window.MAROOR_ICONS.search;
  var $clear = document.getElementById("searchClear");
  $clear.innerHTML = window.MAROOR_ICONS.close;
  $sheetClose.innerHTML = window.MAROOR_ICONS.close;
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

  /* --- تجميع العملاء بالاسم --- */
  var clients = [];      // [{key, name, rows:[{service, created_at}], last}]
  var openKey = null;    // العميل المفتوح في السجل
  var sessionPending = {}; // معاملات اتسجلت من هنا في نفس الجلسة

  function normName(s) {
    return String(s == null ? "" : s)
      .replace(/[\u0640\u064B-\u0652\u0670]/g, "")   // تطويل وتشكيل
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function group(rows) {
    var map = {}, out = [];
    rows.forEach(function (r) {
      var k = normName(r.name);
      if (!k) return;
      if (!map[k]) {
        map[k] = { key: k, name: String(r.name || "").trim(), rows: [], last: r.created_at };
        out.push(map[k]);
      }
      map[k].rows.push({ service: r.service, created_at: r.created_at });
    });
    return out;
  }

  /* --- قايمة العملاء المؤكدين --- */
  function loadClients() {
    M.api("/rest/v1/maroor_public?select=id,name,service,created_at&order=created_at.desc&limit=1000")
      .then(function (rows) {
        clients = group(rows || []);
        render();
        if (openKey) {
          var c = findClient(openKey);
          if (c) openSheet(c, true); else closeSheet();
        }
      })
      .catch(function () {
        $clients.innerHTML = '<p class="empty">مش قادر أجيب القايمة دلوقتي. جرّب تحديث الصفحة.</p>';
        if ($count) $count.textContent = "";
      });
  }

  function findClient(key) {
    for (var i = 0; i < clients.length; i++) if (clients[i].key === key) return clients[i];
    return null;
  }

  function render() {
    var q = normName($search ? $search.value : "");
    $clear.classList.toggle("hidden", !$search.value);
    var list = clients.filter(function (c) { return !q || c.key.indexOf(q) !== -1; });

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
    list.forEach(function (c) {
      var n = c.rows.length;
      var latest = c.rows[0];
      html +=
        '<button type="button" class="client" data-key="' + esc(c.key) + '">' +
          '<span class="avatar">' + esc(M.initials(c.name)) + "</span>" +
          '<span class="info">' +
            '<span class="nm">' + esc(c.name) + "</span>" +
            '<span class="meta">' +
              (n > 1
                ? '<span class="chip">' + n + " معاملات</span>"
                : '<span class="chip">' + esc(M.serviceLabel(latest.service)) + "</span>") +
              "<span>" + esc(M.fmtDate(latest.created_at)) + "</span>" +
            "</span>" +
          "</span>" +
          '<span class="chev">' + window.MAROOR_ICONS.chev + "</span>" +
        "</button>";
    });
    $clients.innerHTML = html;
  }

  $clients.addEventListener("click", function (e) {
    var el = e.target.closest ? e.target.closest(".client") : null;
    if (!el) return;
    var c = findClient(el.dataset.key);
    if (c) openSheet(c, false);
  });

  if ($search) {
    $search.addEventListener("input", render);
    $search.addEventListener("search", render);
  }
  $clear.addEventListener("click", function () {
    $search.value = "";
    render();
    $search.focus();
  });

  /* --- سجل العميل --- */
  function renderQuick(c) {
    var html = '<p class="quick-hint">ضيف معاملة جديدة لـ ' + esc(c.name) + " — اختار الخدمة:</p>" +
      '<div class="qgrid">';
    CFG.services.forEach(function (s) {
      html +=
        '<button type="button" class="qbtn" data-svc="' + esc(s.id) + '">' +
          '<span class="qico">' + (window.MAROOR_ICONS[s.icon] || "") + "</span>" +
          '<span class="qlbl">' + esc(s.label) + "</span>" +
        "</button>";
    });
    $sheetQuick.innerHTML = html + "</div>";
  }

  $sheetQuick.addEventListener("click", function (e) {
    var btn = e.target.closest ? e.target.closest(".qbtn") : null;
    if (!btn) return;
    var c = findClient(openKey);
    if (!c) return;
    addTx(c, btn.dataset.svc, btn);
  });

  function addTx(c, serviceId, btn) {
    if (btn.disabled) return;
    btn.disabled = true;
    M.api("/rest/v1/maroor_clients", {
      method: "POST",
      prefer: "return=minimal",
      body: { name: c.name, service: serviceId }
    }).then(function () {
      M.toast("اتسجلت " + M.serviceLabel(serviceId) + " لـ " + c.name + " — مستني تأكيد المكتب", "ok");
      if (!sessionPending[c.key]) sessionPending[c.key] = [];
      sessionPending[c.key].unshift({ service: serviceId, created_at: new Date().toISOString() });
      renderSheetTx(c);
    }).catch(function (e) {
      M.toast("ماحصلش التسجيل: " + e.message, "err");
    }).then(function () {
      btn.disabled = false;
    });
  }

  function renderSheetTx(c) {
    var html = "";
    (sessionPending[c.key] || []).forEach(function (t) {
      html +=
        '<div class="tx is-pending">' +
          '<span class="tx-ico">' + (window.MAROOR_ICONS[M.serviceIcon(t.service)] || "") + "</span>" +
          '<span class="tx-body">' +
            '<span class="tx-svc">' + esc(M.serviceLabel(t.service)) + "</span>" +
            '<span class="tx-date"><span class="chip amber">مستني التأكيد</span></span>' +
          "</span>" +
        "</div>";
    });
    c.rows.forEach(function (t) {
      html +=
        '<div class="tx">' +
          '<span class="tx-ico">' + (window.MAROOR_ICONS[M.serviceIcon(t.service)] || "") + "</span>" +
          '<span class="tx-body">' +
            '<span class="tx-svc">' + esc(M.serviceLabel(t.service)) + "</span>" +
            '<span class="tx-date">' + esc(M.fmtDate(t.created_at)) + "</span>" +
          "</span>" +
        "</div>";
    });
    $sheetTx.innerHTML = html || '<p class="empty">لسه مفيش معاملات متأكدة للعميل دا.</p>';
  }

  function openSheet(c, silent) {
    openKey = c.key;
    $sheetAv.textContent = M.initials(c.name);
    $sheetName.textContent = c.name;
    $sheetSub.textContent = c.rows.length === 1
      ? "معاملة واحدة"
      : c.rows.length + " معاملات";

    renderQuick(c);
    renderSheetTx(c);
    $sheetBg.hidden = false;
    if (!silent) document.body.classList.add("locked");
  }

  function closeSheet() {
    openKey = null;
    $sheetBg.hidden = true;
    document.body.classList.remove("locked");
  }

  if ($sheetClose) $sheetClose.addEventListener("click", closeSheet);
  $sheetBg.addEventListener("click", function (e) {
    if (e.target === $sheetBg) closeSheet();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !$sheetBg.hidden) closeSheet();
  });

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  loadClients();
  setInterval(loadClients, 60000);
})();
