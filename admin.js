/* ===== لوحة الإدارة ===== */
(function () {
  var M = window.Maroor, CFG = M.cfg;
  var SKEY = "maroor_admin_session";
  var session = null;      // {access_token, refresh_token, expires_at}
  var rows = [];           // كل العملاء
  var prices = {};         // سعر كل خدمة (مفتاح = معرّف الخدمة)
  var tab = "pending";
  var loading = false;

  var $ = function (id) { return document.getElementById(id); };

  /* ---------- أدوات ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function saveSession(s) {
    session = s;
    if (s) localStorage.setItem(SKEY, JSON.stringify(s));
    else localStorage.removeItem(SKEY);
  }

  function loadSession() {
    try {
      var s = JSON.parse(localStorage.getItem(SKEY) || "null");
      if (s && s.access_token) { session = s; return true; }
    } catch (e) {}
    return false;
  }

  /* ---------- المصادقة ---------- */
  function login(password) {
    return fetch(CFG.supabaseUrl + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { "apikey": CFG.supabaseKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email: CFG.adminEmail, password: password })
    }).then(function (res) {
      return res.json().then(function (d) {
        if (!res.ok) {
          var msg = d.error_description || d.msg || d.message || "بيانات الدخول غلط";
          throw new Error(msg);
        }
        return d;
      });
    }).then(function (d) {
      saveSession({
        access_token: d.access_token,
        refresh_token: d.refresh_token,
        expires_at: Date.now() + (d.expires_in || 3600) * 1000
      });
      return d;
    });
  }

  function refreshToken() {
    if (!session || !session.refresh_token) return Promise.reject(new Error("no session"));
    return fetch(CFG.supabaseUrl + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      headers: { "apikey": CFG.supabaseKey, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: session.refresh_token })
    }).then(function (res) {
      return res.json().then(function (d) {
        if (!res.ok) throw new Error(d.error_description || "الجلسة انتهت");
        saveSession({
          access_token: d.access_token,
          refresh_token: d.refresh_token,
          expires_at: Date.now() + (d.expires_in || 3600) * 1000
        });
      });
    });
  }

  function token() {
    if (!session) return Promise.reject(new Error("no session"));
    if (Date.now() < session.expires_at - 60000) return Promise.resolve(session.access_token);
    return refreshToken().then(function () { return session.access_token; });
  }

  function authApi(path, opts) {
    opts = opts || {};
    return token().then(function (t) {
      opts.token = t;
      return M.api(path, opts);
    }).catch(function (e) {
      if (e.status === 401 || /jwt|session|token/i.test(e.message || "")) {
        saveSession(null);
        showLogin();
      }
      throw e;
    });
  }

  /* ---------- الشاشات ---------- */
  function showLogin() {
    $("appView").classList.add("hidden");
    $("loginView").classList.remove("hidden");
    $("adminPass").value = "";
    setTimeout(function () { $("adminPass").focus(); }, 80);
  }

  function showApp() {
    $("loginView").classList.add("hidden");
    $("appView").classList.remove("hidden");
    loadAll();
  }

  /* ---------- تحميل البيانات ---------- */
  function loadAll() {
    if (loading) return Promise.resolve();
    loading = true;
    return Promise.all([
      authApi("/rest/v1/maroor_clients?select=id,name,phone,service,price,status,created_at,confirmed_at,created_by_name,created_by_phone&order=created_at.desc&limit=1000"),
      authApi("/rest/v1/maroor_service_prices?select=service,price")
    ])
      .then(function (res) {
        rows = res[0] || [];
        prices = {};
        (res[1] || []).forEach(function (p) { prices[p.service] = Number(p.price || 0); });
        render();
        renderPrices();
        if (sheetName) renderSheet();
      })
      .catch(function (e) {
        if (e.status !== 401) M.toast("مش قادر أجيب البيانات: " + e.message, "err");
      })
      .then(function () { loading = false; });
  }

  /* سعر الخدمة الأساسي — بالمعرّف مش بالاسم */
  function priceFor(serviceId) {
    var v = prices[serviceId];
    return v === undefined || v === null || isNaN(v) ? 0 : v;
  }

  /* سعر العميل لنفس الخدمة: آخر سعر مؤكد ليه، وإلا سعر الخدمة الأساسي */
  function clientPrice(name, service) {
    var k = M.normName(name);
    var best = null;
    rows.forEach(function (r) {
      if (r.status !== "confirmed" || r.service !== service || r.price == null) return;
      if (M.normName(r.name) !== k) return;
      var t = new Date(r.confirmed_at || r.created_at).getTime();
      if (!best || t > best.t) best = { t: t, p: Number(r.price) };
    });
    return best ? best.p : priceFor(service);
  }

  /* ---------- الرسم ---------- */
  function render() {
    var pending = rows.filter(function (r) { return r.status === "pending"; });
    var confirmed = rows.filter(function (r) { return r.status === "confirmed"; });
    var total = confirmed.reduce(function (a, r) { return a + Number(r.price || 0); }, 0);

    $("statMoney").textContent = M.money(total);
    $("statConfirmed").textContent = confirmed.length;
    $("statPending").textContent = pending.length;
    $("cntPending").textContent = pending.length;
    $("cntConfirmed").textContent = confirmed.length;

    /* مستني التأكيد */
    if (!pending.length) {
      $("pendingList").innerHTML = '<p class="empty">مفيش حد مستني التأكيد.</p>';
    } else {
      var h = "";
      pending.forEach(function (r) {
        h += '<div class="pend" data-id="' + r.id + '" data-service="' + r.service + '">' +
          '<div class="head">' +
            '<div><div class="nm">' + esc(r.name) + '</div>' +
            '<div class="when">' + esc(M.fmtDate(r.created_at)) + " · " + esc(M.fmtTime(r.created_at)) + "</div>" +
            (r.phone ? '<div class="ph">' + esc(r.phone) + "</div>" : "") +
          '<div class="who">سجّلها: ' + esc(r.created_by_name || "—") + (r.created_by_phone ? " · " + esc(r.created_by_phone) : "") + "</div>" +
            '<div class="who">سجّلها: ' + esc(r.created_by_name || "—") + (r.created_by_phone ? " · " + esc(r.created_by_phone) : "") + "</div></div>" +
            '<span class="chip amber">' + esc(M.serviceLabel(r.service)) + "</span>" +
          "</div>" +
          '<div class="row">' +
            '<input type="number" inputmode="decimal" min="0" step="1" placeholder="السعر (ج.م)" class="price-in" value="' + clientPrice(r.name, r.service) + '">' +
            '<button class="btn small confirm-btn" type="button">تأكيد</button>' +
            '<button class="btn small danger del-btn" type="button">مسح</button>' +
          "</div>" +
        "</div>";
      });
      $("pendingList").innerHTML = h;
    }

    /* العملاء المؤكدين */
    var shown = confirmed.filter(function (r) {
      if (!clientFilter) return true;
      var hay = M.normName(r.name) + " " + M.normName(r.phone || "") + " " + M.normName(r.created_by_name || "") + " " + M.normName(r.created_by_phone || "");
      return hay.indexOf(clientFilter) !== -1;
    });

    if (!confirmed.length) {
      $("confirmedList").innerHTML = '<p class="empty">مفيش عملاء مؤكدين لسه.</p>';
    } else if (!shown.length) {
      $("confirmedList").innerHTML = '<p class="empty">مفيش نتايج للفلتر دا.</p>';
    } else {
      var h2 = "";
      shown.forEach(function (r) {
        h2 += '<div class="adm" data-id="' + r.id + '">' +
          '<div class="head">' +
            '<span class="chip">' + esc(M.serviceLabel(r.service)) + "</span>" +
            '<span class="when" style="font-size:12px;color:#66756f">' + esc(M.fmtDate(r.created_at)) + "</span>" +
          "</div>" +
          '<div class="grid2">' +
            '<input type="text" class="name-in" value="' + esc(r.name) + '" maxlength="60">' +
            '<input type="number" class="price-in" inputmode="decimal" min="0" step="1" value="' + (r.price == null ? "" : r.price) + '">' +
          "</div>" +
          (r.phone ? '<div class="ph">' + esc(r.phone) + "</div>" : "") +
          '<div class="who">سجّلها: ' + esc(r.created_by_name || "—") + (r.created_by_phone ? " · " + esc(r.created_by_phone) : "") + "</div>" +
          '<div class="actions">' +
            '<button class="btn small save-btn" type="button">حفظ</button>' +
            '<button class="btn small rec-btn" type="button">السجل</button>' +
            '<button class="btn small danger del-btn" type="button">مسح</button>' +
          "</div>" +
        "</div>";
      });
      $("confirmedList").innerHTML = h2;
    }
  }

  /* ---------- أحداث القايمة ---------- */
  $("pendingList").addEventListener("click", function (e) {
    var card = e.target.closest(".pend");
    if (!card) return;
    var id = card.dataset.id;

    if (e.target.classList.contains("confirm-btn")) {
      var priceVal = card.querySelector(".price-in").value;
      if (priceVal === "" || Number(priceVal) < 0) {
        M.toast("اكتب سعر العميل الأول", "err");
        card.querySelector(".price-in").focus();
        return;
      }
      e.target.disabled = true;
      authApi("/rest/v1/maroor_clients?id=eq." + encodeURIComponent(id), {
        method: "PATCH",
        prefer: "return=minimal",
        body: { status: "confirmed", price: Number(priceVal), confirmed_at: new Date().toISOString() }
      }).then(function () {
        M.toast("تم تأكيد العميل وظهوره في القايمة", "ok");
        return loadAll();
      }).catch(function (err) {
        e.target.disabled = false;
        M.toast("التأكيد ماحصلش: " + err.message, "err");
      });
    }

    if (e.target.classList.contains("del-btn")) {
      if (!confirm("متأكد إنك عايز تمسح التسجيل ده؟")) return;
      e.target.disabled = true;
      authApi("/rest/v1/maroor_clients?id=eq." + encodeURIComponent(id), { method: "DELETE" })
        .then(function () { M.toast("تم المسح", "ok"); return loadAll(); })
        .catch(function (err) { e.target.disabled = false; M.toast("المسح ماحصلش: " + err.message, "err"); });
    }
  });

  var clientFilter = "";
  var $filter = $("filterClients");
  if ($filter) {
    $filter.addEventListener("input", function () {
      clientFilter = M.normName($filter.value);
      render();
    });
  }

  $("confirmedList").addEventListener("click", function (e) {
    var card = e.target.closest(".adm");
    if (!card) return;
    var id = card.dataset.id;
    var name = (card.querySelector(".name-in").value || "").trim().replace(/\s+/g, " ");
    var priceVal = card.querySelector(".price-in").value;

    if (e.target.classList.contains("rec-btn")) {
      if (name.length < 2) { M.toast("الاسم قصير", "err"); return; }
      openSheet(name);
      return;
    }

    if (e.target.classList.contains("save-btn")) {
      if (name.length < 2) { M.toast("الاسم قصير", "err"); return; }
      e.target.disabled = true;
      authApi("/rest/v1/maroor_clients?id=eq." + encodeURIComponent(id), {
        method: "PATCH",
        prefer: "return=minimal",
        body: { name: name, price: priceVal === "" ? null : Number(priceVal) }
      }).then(function () {
        M.toast("تم الحفظ", "ok");
        return loadAll();
      }).catch(function (err) {
        e.target.disabled = false;
        M.toast("الحفظ ماحصلش: " + err.message, "err");
      });
    }

    if (e.target.classList.contains("del-btn")) {
      if (!confirm("متأكد إنك عايز تمسح " + name + "؟")) return;
      e.target.disabled = true;
      authApi("/rest/v1/maroor_clients?id=eq." + encodeURIComponent(id), { method: "DELETE" })
        .then(function () { M.toast("تم المسح", "ok"); return loadAll(); })
        .catch(function (err) { e.target.disabled = false; M.toast("المسح ماحصلش: " + err.message, "err"); });
    }
  });

  /* ---------- إضافة عميل (أكتر من خدمة بسعر لكل واحدة) ---------- */
  function rowHtml(serviceId, price) {
    var opts = CFG.services.map(function (s) {
      return '<option value="' + esc(s.id) + '"' + (s.id === serviceId ? " selected" : "") + ">" + esc(s.label) + "</option>";
    }).join("");
    return '<div class="arow">' +
      '<select class="svc-sel">' + opts + "</select>" +
      '<input type="number" class="price-in" inputmode="decimal" min="0" step="1" value="' + (price == null ? "" : price) + '">' +
      '<button class="btn small danger row-del" type="button" aria-label="شيل">×</button>' +
    "</div>";
  }

  function addRow(serviceId, price) {
    var box = $("addRows");
    if (box.children.length >= CFG.services.length) { M.toast("الأربع خدمات خلصوا", "err"); return; }
    var used = Array.prototype.map.call(box.querySelectorAll(".svc-sel"), function (x) { return x.value; });
    var svc = serviceId;
    if (!svc) {
      for (var i = 0; i < CFG.services.length; i++) {
        if (used.indexOf(CFG.services[i].id) === -1) { svc = CFG.services[i].id; break; }
      }
    }
    var name = ($("addName").value || "").trim();
    var p = price != null ? price : clientPrice(name, svc);
    var div = document.createElement("div");
    div.innerHTML = rowHtml(svc, p);
    var row = div.firstChild;
    row.querySelector(".svc-sel").addEventListener("change", function () {
      var n = ($("addName").value || "").trim();
      row.querySelector(".price-in").value = clientPrice(n, row.querySelector(".svc-sel").value);
    });
    row.querySelector(".row-del").addEventListener("click", function () {
      if ($("addRows").children.length <= 1) { M.toast("لازم خدمة واحدة على الأقل", "err"); return; }
      row.remove();
    });
    box.appendChild(row);
  }

  $("addRowBtn").addEventListener("click", function () { addRow(); });

  $("addName").addEventListener("change", function () {
    var n = ($("addName").value || "").trim();
    Array.prototype.forEach.call($("addRows").children, function (row) {
      var svc = row.querySelector(".svc-sel").value;
      row.querySelector(".price-in").value = clientPrice(n, svc);
    });
  });

  $("addBtn").addEventListener("click", function () {
    var name = ($("addName").value || "").trim().replace(/\s+/g, " ");
    var phone = ($("addPhone").value || "").replace(/[^\d+]/g, "").replace(/^\+/, "");
    if (name.length < 2) { M.toast("اكتب اسم العميل", "err"); return; }

    var items = [], seen = {};
    Array.prototype.forEach.call($("addRows").children, function (row) {
      var svc = row.querySelector(".svc-sel").value;
      var val = row.querySelector(".price-in").value;
      if (seen[svc]) return;
      if (val === "" || Number(val) < 0) return;
      seen[svc] = true;
      items.push({ service: svc, price: Number(val) });
    });
    if (!items.length) { M.toast("حدد خدمة وسعرها", "err"); return; }

    var btn = $("addBtn");
    btn.disabled = true;
    var now = new Date().toISOString();
    var chain = Promise.resolve();
    items.forEach(function (it) {
      chain = chain.then(function () {
        return authApi("/rest/v1/maroor_clients", {
          method: "POST",
          prefer: "return=minimal",
          body: {
            name: name, phone: phone || null, service: it.service, price: it.price,
            status: "confirmed", confirmed_at: now, created_by_name: "الإدارة"
          }
        });
      });
    });
    chain.then(function () {
      M.toast("تمت إضافة " + name + " (" + items.length + " خدمة)", "ok");
      $("addName").value = "";
      $("addPhone").value = "";
      $("addRows").innerHTML = "";
      addRow();
      return loadAll();
    }).catch(function (err) {
      M.toast("الإضافة ماحصلتش: " + err.message, "err");
    }).then(function () { btn.disabled = false; });
  });

  /* ---------- أسعار الخدمات ---------- */
  function renderPrices() {
    var list = $("pricesList");
    if (!list) return;
    if (list.contains(document.activeElement)) return;   // متلمسش الخانة وهو بيكتب
    var h = "";
    CFG.services.forEach(function (s) {
      h += '<div class="prow" data-service="' + s.id + '">' +
        '<span class="pname">' + esc(s.label) + '</span>' +
        '<input type="number" class="price-in" inputmode="decimal" min="0" step="1" value="' + priceFor(s.id) + '">' +
        '</div>';
    });
    list.innerHTML = h;
  }

  $("savePricesBtn").addEventListener("click", function () {
    var items = $("pricesList").querySelectorAll(".prow");
    if (!items.length) { M.toast("مفيش خدمات", "err"); return; }
    var body = [];
    var now = new Date().toISOString();
    Array.prototype.forEach.call(items, function (row) {
      var id = row.dataset.service;
      var val = row.querySelector("input").value;
      body.push({ service: id, price: val === "" ? 0 : Number(val), updated_at: now });
    });
    var btn = $("savePricesBtn");
    btn.disabled = true;
    var oldPrices = {};
    CFG.services.forEach(function (s) { oldPrices[s.id] = priceFor(s.id); });
    authApi("/rest/v1/maroor_service_prices", {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=minimal",
      body: body
    }).then(function () {
      body.forEach(function (b) { prices[b.service] = b.price; });
      /* حدّث خانة السعر في الكروت اللي لسه متلمستش في «مستني التأكيد» */
      Array.prototype.forEach.call($("pendingList").querySelectorAll(".pend"), function (card) {
        var svc = card.dataset.service;
        var inp = card.querySelector(".price-in");
        if (!inp || !svc) return;
        if (Number(inp.value) === Number(oldPrices[svc] || 0)) inp.value = priceFor(svc);
      });
      M.toast("تم حفظ أسعار الخدمات", "ok");
      render();
    }).catch(function (err) {
      M.toast("الحفظ ماحصلش: " + err.message, "err");
    }).then(function () { btn.disabled = false; });
  });

  /* ---------- سجل العميل ---------- */
  var sheetName = null;

  function clientRows(name) {
    var k = M.normName(name);
    return rows.filter(function (r) { return M.normName(r.name) === k; });
  }

  function openSheet(name) {
    sheetName = name;
    renderSheet();
    $("admSheetBg").hidden = false;
    document.body.classList.add("locked");
  }

  function closeSheet() {
    sheetName = null;
    $("admSheetBg").hidden = true;
    document.body.classList.remove("locked");
  }

  function renderSheet() {
    if (!sheetName) return;
    var list = clientRows(sheetName);
    if (!list.length) { closeSheet(); return; }
    var confirmed = list.filter(function (r) { return r.status === "confirmed"; });
    var pending = list.filter(function (r) { return r.status === "pending"; });
    var total = confirmed.reduce(function (a, r) { return a + Number(r.price || 0); }, 0);

    $("admSheetAv").textContent = M.initials(sheetName);
    $("admSheetName").textContent = sheetName;
    var phone = "";
    list.some(function (r) { if (r.phone) { phone = r.phone; return true; } return false; });
    var sub = confirmed.length + (confirmed.length === 1 ? " معاملة مؤكدة" : " معاملات مؤكدة") + " · " + M.money(total);
    if (phone) sub += " · " + phone;
    if (pending.length) sub += " · " + pending.length + " مستني التأكيد";
    $("admSheetSub").textContent = sub;

    var q = '<p class="quick-hint">ضيف معاملة جديدة لـ ' + esc(sheetName) + " — هتتسجل مستني التأكيد:</p>" +
      '<div class="qgrid">';
    CFG.services.forEach(function (sv) {
      q += '<button type="button" class="qbtn" data-svc="' + esc(sv.id) + '">' +
        '<span class="qico">' + (window.MAROOR_ICONS[sv.icon] || "") + "</span>" +
        '<span class="qlbl">' + esc(sv.label) + "</span>" +
      "</button>";
    });
    $("admSheetQuick").innerHTML = q + "</div>";

    var h = "";
    pending.forEach(function (r) {
      h += '<div class="tx is-pending" data-id="' + r.id + '" data-service="' + r.service + '">' +
        '<span class="tx-ico">' + (window.MAROOR_ICONS[M.serviceIcon(r.service)] || "") + "</span>" +
        '<span class="tx-body">' +
          '<span class="tx-svc">' + esc(M.serviceLabel(r.service)) + "</span>" +
          '<span class="tx-date">' + esc(M.fmtDate(r.created_at)) + " · " + esc(M.fmtTime(r.created_at)) + "</span>" +
        "</span>" +
        '<span class="tx-act">' +
          '<input type="number" class="price-in" inputmode="decimal" min="0" step="1" value="' + clientPrice(r.name, r.service) + '">' +
          '<button class="btn small confirm-btn" type="button">تأكيد</button>' +
        "</span>" +
      "</div>";
    });
    confirmed.forEach(function (r) {
      h += '<div class="tx" data-id="' + r.id + '">' +
        '<span class="tx-ico">' + (window.MAROOR_ICONS[M.serviceIcon(r.service)] || "") + "</span>" +
        '<span class="tx-body">' +
          '<span class="tx-svc">' + esc(M.serviceLabel(r.service)) + "</span>" +
          '<span class="tx-date">' + esc(M.fmtDate(r.created_at)) + "</span>" +
          (r.created_by_name ? '<span class="who">سجّلها: ' + esc(r.created_by_name) + "</span>" : "") +
        "</span>" +
        '<span class="tx-price">' + esc(M.money(r.price)) + "</span>" +
      "</div>";
    });
    $("admSheetTx").innerHTML = h || '<p class="empty">لسه مفيش معاملات للعميل دا.</p>';
  }

  $("admSheetClose").addEventListener("click", closeSheet);
  $("admSheetBg").addEventListener("click", function (e) {
    if (e.target === $("admSheetBg")) closeSheet();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !$("admSheetBg").hidden) closeSheet();
  });

  $("admSheetQuick").addEventListener("click", function (e) {
    var btn = e.target.closest(".qbtn");
    if (!btn || btn.disabled || !sheetName) return;
    btn.disabled = true;
    authApi("/rest/v1/maroor_clients", {
      method: "POST",
      prefer: "return=minimal",
      body: { name: sheetName, service: btn.dataset.svc, status: "pending" }
    }).then(function () {
      M.toast("اتسجلت معاملة مستنية لـ " + sheetName, "ok");
      return loadAll();
    }).catch(function (err) {
      M.toast("التسجيل ماحصلش: " + err.message, "err");
    }).then(function () { btn.disabled = false; });
  });

  $("admSheetTx").addEventListener("click", function (e) {
    var card = e.target.closest(".tx");
    if (!card || !card.dataset.id) return;
    var id = card.dataset.id;

    if (e.target.classList.contains("confirm-btn")) {
      var inp = card.querySelector(".price-in");
      var val = inp.value;
      if (val === "" || Number(val) < 0) { M.toast("اكتب السعر الأول", "err"); inp.focus(); return; }
      e.target.disabled = true;
      authApi("/rest/v1/maroor_clients?id=eq." + encodeURIComponent(id), {
        method: "PATCH",
        prefer: "return=minimal",
        body: { status: "confirmed", price: Number(val), confirmed_at: new Date().toISOString() }
      }).then(function () {
        M.toast("تم التأكيد", "ok");
        return loadAll();
      }).catch(function (err) {
        e.target.disabled = false;
        M.toast("التأكيد ماحصلش: " + err.message, "err");
      });
    }
  });

  /* ---------- باسورد التأكيد ---------- */
  $("saveConfirmPass").addEventListener("click", function () {
    var v = ($("confirmPassIn").value || "").trim();
    if (v.length < 4) { M.toast("الباسورد قصير (٤ حروف على الأقل)", "err"); return; }
    var btn = $("saveConfirmPass");
    btn.disabled = true;
    authApi("/rest/v1/rpc/maroor_set_confirm_password", {
      method: "POST",
      body: { p_password: v }
    }).then(function (res) {
      if (res && res.ok) {
        M.toast("تم حفظ باسورد التأكيد", "ok");
        $("confirmPassIn").value = "";
      } else {
        M.toast("ماحصلش الحفظ: " + ((res && res.error) || "خطأ"), "err");
      }
    }).catch(function (err) {
      M.toast("ماحصلش الحفظ: " + err.message, "err");
    }).then(function () { btn.disabled = false; });
  });

  /* ---------- باسورد دخول الإدارة ---------- */
  $("toggleNewLoginPass").addEventListener("click", function () {
    var inp = $("newLoginPass");
    var show = inp.type === "password";
    inp.type = show ? "text" : "password";
    this.textContent = show ? "إخفاء" : "إظهار";
  });

  $("saveLoginPass").addEventListener("click", function () {
    var v = ($("newLoginPass").value || "").trim();
    if (v.length < 8) { M.toast("الباسورد قصير (٨ حروف على الأقل)", "err"); return; }
    var btn = $("saveLoginPass");
    btn.disabled = true;
    token().then(function (t) {
      return fetch(CFG.supabaseUrl + "/auth/v1/user", {
        method: "PUT",
        headers: {
          apikey: CFG.supabaseKey,
          Authorization: "Bearer " + t,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ password: v })
      }).then(function (r) {
        if (!r.ok) {
          return r.text().then(function (txt) { throw new Error(txt.slice(0, 160)); });
        }
        $("newLoginPass").value = "";
        $("newLoginPass").type = "password";
        $("toggleNewLoginPass").textContent = "إظهار";
        M.toast("تم تغيير باسورد الدخول. استخدم الجديد من المرة الجاية.", "ok");
      });
    }).catch(function (err) {
      M.toast("ماحصلش التغيير: " + err.message, "err");
    }).then(function () { btn.disabled = false; });
  });

  /* ---------- التابات ---------- */
  function setTab(t) {
    tab = t;
    $("tabPending").setAttribute("aria-selected", t === "pending" ? "true" : "false");
    $("tabConfirmed").setAttribute("aria-selected", t === "confirmed" ? "true" : "false");
    $("tabAdd").setAttribute("aria-selected", t === "add" ? "true" : "false");
    $("tabPrices").setAttribute("aria-selected", t === "prices" ? "true" : "false");
    $("panelPending").classList.toggle("hidden", t !== "pending");
    $("panelConfirmed").classList.toggle("hidden", t !== "confirmed");
    $("panelAdd").classList.toggle("hidden", t !== "add");
    $("panelPrices").classList.toggle("hidden", t !== "prices");
    if (t === "prices") renderPrices();
  }
  $("tabPending").addEventListener("click", function () { setTab("pending"); });
  $("tabConfirmed").addEventListener("click", function () { setTab("confirmed"); });
  $("tabAdd").addEventListener("click", function () { setTab("add"); });
  $("tabPrices").addEventListener("click", function () { setTab("prices"); });

  /* ---------- إكسل ---------- */
  function shortDate(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    var dd = String(d.getDate()).padStart(2, "0");
    var mm = String(d.getMonth() + 1).padStart(2, "0");
    return dd + "/" + mm + "/" + d.getFullYear();
  }

  function buildExcel() {
    var confirmed = rows.filter(function (r) { return r.status === "confirmed"; });
    var pending = rows.filter(function (r) { return r.status === "pending"; });
    var byService = {};
    CFG.services.forEach(function (s) { byService[s.id] = { count: 0, total: 0 }; });
    var grand = 0;

    var listRows = [
      { cells: ["م", "اسم العميل", "التليفون", "الخدمة", "السعر (ج.م)", "التاريخ", "الحالة", "اللي سجّلها", "تليفون اللي سجّلها"].map(function (x) { return { v: x, b: true }; }) }
    ];

    var all = rows.slice().sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); });
    all.forEach(function (r, i) {
      var isConf = r.status === "confirmed";
      var price = Number(r.price || 0);
      if (isConf) {
        grand += price;
        if (byService[r.service]) { byService[r.service].count++; byService[r.service].total += price; }
      }
      listRows.push([
        i + 1, r.name, r.phone || "", M.serviceLabel(r.service),
        r.price == null ? "" : price, shortDate(r.created_at),
        isConf ? "مؤكد" : "مستني التأكيد",
        r.created_by_name || "", r.created_by_phone || ""
      ]);
    });

    listRows.push([]);
    listRows.push(["", { v: "الإجمالي العام (المؤكد)", b: true }, "", "", { v: grand, b: true }, "", "", "", ""]);
    listRows.push(["", { v: "عدد المعاملات المؤكدة", b: true }, "", "", { v: confirmed.length, b: true }, "", "", "", ""]);
    listRows.push(["", { v: "عدد المعاملات المستنية", b: true }, "", "", { v: pending.length, b: true }, "", "", "", ""]);
    listRows.push([]);
    listRows.push(["", { v: "الإجمالي لكل خدمة", b: true }, "", "", "", "", "", "", ""]);
    listRows.push(["", { v: "الخدمة", b: true }, "", { v: "عدد المعاملات", b: true }, { v: "الإجمالي (ج.م)", b: true }, "", "", "", ""]);
    CFG.services.forEach(function (s) {
      var agg = byService[s.id];
      listRows.push(["", s.label, "", agg.count, agg.total, "", "", "", ""]);
    });

    var summaryRows = [
      { cells: ["الخدمة", "عدد المعاملات", "إجمالي الخدمة (ج.م)"].map(function (x) { return { v: x, b: true }; }) }
    ];
    CFG.services.forEach(function (s) {
      var agg = byService[s.id];
      summaryRows.push([s.label, agg.count, agg.total]);
    });
    summaryRows.push([]);
    summaryRows.push([{ v: "إجمالي عدد المعاملات المؤكدة", b: true }, { v: confirmed.length, b: true }, ""]);
    summaryRows.push([{ v: "عدد المعاملات المستنية", b: true }, { v: pending.length, b: true }, ""]);
    summaryRows.push([{ v: "الإجمالي العام", b: true }, "", { v: grand, b: true }]);

    var wb = window.MaroorXlsx.build([
      { name: "المعاملات", rows: listRows, cols: [6, 26, 16, 24, 14, 14, 16, 22, 18], freeze: 1 },
      { name: "الإجماليات", rows: summaryRows, cols: [30, 16, 20], freeze: 1 }
    ]);

    var d = new Date();
    var stamp = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    var a = document.createElement("a");
    a.href = URL.createObjectURL(wb);
    a.download = "عملاء-مكتب-المرور-" + stamp + ".xlsx";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  $("excelBtn").addEventListener("click", function () {
    if (!rows.length) { M.toast("مفيش بيانات لسه", "err"); return; }
    try { buildExcel(); M.toast("تم تحميل ملف الإكسل", "ok"); }
    catch (e) { M.toast("حصلت مشكلة في الإكسل: " + e.message, "err"); }
  });

  /* ---------- الدخول والخروج ---------- */
  $("loginBtn").addEventListener("click", function () {
    var pass = $("adminPass").value;
    if (!pass) { $("loginErr").textContent = "اكتب الباسورد"; return; }
    $("loginBtn").disabled = true;
    $("loginErr").textContent = "";
    login(pass).then(function () {
      showApp();
    }).catch(function (e) {
      $("loginErr").textContent = "الباسورد غلط. جرّب تاني.";
    }).then(function () {
      $("loginBtn").disabled = false;
    });
  });

  $("adminPass").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); $("loginBtn").click(); }
  });

  $("logoutBtn").addEventListener("click", function () {
    saveSession(null);
    rows = [];
    showLogin();
  });

  $("refreshBtn").addEventListener("click", function () {
    M.toast("بيتحدث…");
    loadAll().then(function () { M.toast("تم التحديث", "ok"); });
  });

  /* ---------- بدء ---------- */
  document.getElementById("loginLogo").innerHTML = window.MAROOR_ICONS.road;
  document.getElementById("appLogo").innerHTML = window.MAROOR_ICONS.road;
  document.getElementById("officeName").textContent = CFG.officeName;
  document.getElementById("excelIcon").innerHTML = "";
  addRow();

  if (loadSession()) {
    token().then(function () { showApp(); }).catch(function () { saveSession(null); showLogin(); });
  } else {
    showLogin();
  }

  setInterval(function () {
    if (!$("appView").classList.contains("hidden") && document.visibilityState === "visible") loadAll();
  }, 45000);
})();
