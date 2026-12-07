/* ===== الصفحة العامة ===== */
(function () {
  var M = window.Maroor, CFG = M.cfg;
  var chosen = [];            // الخدمات المختارة
  var busy = false;

  var $services = document.getElementById("services");
  var $name = document.getElementById("clientName");
  var $phone = document.getElementById("clientPhone");
  var $btn = document.getElementById("submitBtn");
  var $label = document.getElementById("submitLabel");
  var $clients = document.getElementById("clients");
  var $search = document.getElementById("searchInput");
  var $count = document.getElementById("listCount");
  var $clear = document.getElementById("searchClear");
  var $priceWrap = document.getElementById("priceWrap");
  var $priceRows = document.getElementById("priceRows");

  var $sheetBg = document.getElementById("sheetBg");
  var $sheetAv = document.getElementById("sheetAv");
  var $sheetName = document.getElementById("sheetName");
  var $sheetSub = document.getElementById("sheetSub");
  var $sheetQuick = document.getElementById("sheetQuick");
  var $sheetPrices = document.getElementById("sheetPrices");
  var $sheetSubmit = document.getElementById("sheetSubmit");
  var $sheetClose = document.getElementById("sheetClose");

  var $confirmCard = document.getElementById("confirmCard");
  var $confirmText = document.getElementById("confirmText");
  var $confirmPass = document.getElementById("confirmPass");
  var $confirmBtn = document.getElementById("confirmBtn");
  var $confirmErr = document.getElementById("confirmErr");
  var $confirmPrice = document.getElementById("confirmPrice");
  var queue = [];             // معاملات مستنية محتاجة تأكيد

  document.getElementById("officeName").textContent = CFG.officeName;
  document.getElementById("tagline").textContent = CFG.tagline;
  document.getElementById("logo").innerHTML = window.MAROOR_ICONS.road;
  document.getElementById("year").textContent = new Date().getFullYear();
  document.getElementById("searchIco").innerHTML = window.MAROOR_ICONS.search;
  $clear.innerHTML = window.MAROOR_ICONS.close;
  $sheetClose.innerHTML = window.MAROOR_ICONS.close;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* --- هوية اللي بيسجل (مرة واحدة على الجهاز) --- */
  var WHO_KEY = "maroor_who";
  var $whoBg = document.getElementById("whoBg");
  var $whoName = document.getElementById("whoName");
  var $whoPhone = document.getElementById("whoPhone");
  var $whoErr = document.getElementById("whoErr");
  var $whoLine = document.getElementById("whoLine");

  function who() {
    try { var w = JSON.parse(localStorage.getItem(WHO_KEY) || "null"); return (w && w.name && w.phone) ? w : null; }
    catch (e) { return null; }
  }

  function setWho(w) {
    localStorage.setItem(WHO_KEY, JSON.stringify(w));
    $whoLine.innerHTML = "انت: " + esc(w.name) + ' · <a href="#" id="whoChange">تغيير</a>';
    var a = document.getElementById("whoChange");
    if (a) a.addEventListener("click", function (ev) { ev.preventDefault(); openWho(); });
  }

  function openWho() {
    var w = who();
    $whoName.value = w ? w.name : "";
    $whoPhone.value = w ? w.phone : "";
    $whoErr.textContent = "";
    $whoBg.hidden = false;
    document.body.classList.add("locked");
    setTimeout(function () { $whoName.focus(); }, 120);
  }

  function closeWho() {
    $whoBg.hidden = true;
    document.body.classList.remove("locked");
  }

  document.getElementById("whoSave").addEventListener("click", function () {
    var n = ($whoName.value || "").trim().replace(/\s+/g, " ");
    var ph = cleanPhone($whoPhone.value);
    if (n.length < 2) { $whoErr.textContent = "اكتب اسمك"; $whoName.focus(); return; }
    if (ph.length < 7) { $whoErr.textContent = "اكتب رقم تليفون صح"; $whoPhone.focus(); return; }
    setWho({ name: n, phone: ph });
    closeWho();
    M.toast("تمام يا " + n, "ok");
  });

  [$whoName, $whoPhone].forEach(function (inp) {
    inp.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); document.getElementById("whoSave").click(); }
    });
  });

  function cleanPhone(v) {
    return String(v || "").replace(/[^\d+]/g, "").replace(/^\+/, "");
  }

  /* --- أيقونات الخدمات (اختيار متعدد) --- */
  function iconsHtml() {
    var h = "";
    CFG.services.forEach(function (s) {
      h += '<button type="button" class="qbtn" data-svc="' + esc(s.id) + '">' +
        '<span class="qico">' + (window.MAROOR_ICONS[s.icon] || "") + "</span>" +
        '<span class="qlbl">' + esc(s.label) + "</span>" +
      "</button>";
    });
    return h;
  }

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
      var i = chosen.indexOf(s.id);
      if (i === -1) chosen.push(s.id); else chosen.splice(i, 1);
      b.setAttribute("aria-pressed", i === -1 ? "true" : "false");
      renderPrices();
    });
    $services.appendChild(b);
  });

  /* --- خانات الأسعار لكل خدمة مختارة --- */
  function renderPrices() {
    if (!chosen.length) { $priceWrap.classList.add("hidden"); $priceRows.innerHTML = ""; return; }
    $priceWrap.classList.remove("hidden");
    var keep = {};
    Array.prototype.forEach.call($priceRows.querySelectorAll("input"), function (inp) {
      keep[inp.dataset.svc] = inp.value;
    });
    var h = "";
    chosen.forEach(function (id) {
      h += '<div class="prow-form" data-svc="' + esc(id) + '">' +
        '<span class="pname">' + esc(M.serviceLabel(id)) + "</span>" +
        '<input type="number" inputmode="decimal" min="0" step="1" data-svc="' + esc(id) + '" value="' + (keep[id] || "") + '">' +
      "</div>";
    });
    $priceRows.innerHTML = h;
    chosen.forEach(function (id) {
      if (keep[id]) return;
      fillPrice(id);
    });
  }

  function fillPrice(serviceId) {
    var nm = ($name.value || "").trim().replace(/\s+/g, " ");
    M.api("/rest/v1/rpc/maroor_client_price", {
      method: "POST",
      body: { p_name: nm, p_service: serviceId }
    }).then(function (p) {
      var inp = $priceRows.querySelector('input[data-svc="' + serviceId + '"]');
      if (inp && !inp.value && (p || p === 0)) inp.value = p;
    }).catch(function () {});
  }

  document.getElementById("clientsEntryIco").innerHTML = window.MAROOR_ICONS.search;
  document.getElementById("clientsEntry").addEventListener("click", function () {
    var card = document.getElementById("clients").closest(".card");
    if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(function () { $search.focus(); }, 350);
  });

  $name.addEventListener("change", function () {
    Array.prototype.forEach.call($priceRows.querySelectorAll("input"), function (inp) {
      inp.value = "";
      fillPrice(inp.dataset.svc);
    });
  });

  /* --- التسجيل --- */
  $btn.addEventListener("click", function () {
    if (busy) return;
    var name = ($name.value || "").trim().replace(/\s+/g, " ");
    var phone = cleanPhone($phone.value);
    if (name.length < 2) { M.toast("اكتب اسم العميل الأول", "err"); $name.focus(); return; }
    if (phone.length < 7) { M.toast("اكتب رقم تليفون صح", "err"); $phone.focus(); return; }
    if (!chosen.length) { M.toast("اختار الخدمة الأول", "err"); return; }

    var items = [];
    for (var i = 0; i < chosen.length; i++) {
      var inp = $priceRows.querySelector('input[data-svc="' + chosen[i] + '"]');
      if (!inp || inp.value === "") { M.toast("اكتب سعر " + M.serviceLabel(chosen[i]), "err"); if (inp) inp.focus(); return; }
      items.push({ service: chosen[i], price: Number(inp.value) });
    }

    busy = true;
    $btn.disabled = true;
    $label.textContent = "بيتسجل…";
    var w = who() || {};
    var ids = [];

    var chain = Promise.resolve();
    items.forEach(function (it) {
      chain = chain.then(function () {
        return M.api("/rest/v1/rpc/maroor_add_transaction", {
          method: "POST",
          body: {
            p_name: name, p_phone: phone, p_service: it.service, p_price: it.price,
            p_creator_name: w.name || null, p_creator_phone: w.phone || null
          }
        }).then(function (id) {
          if (id) ids.push({ id: id, name: name, service: it.service, price: it.price });
        });
      });
    });

    chain.then(function () {
      M.toast("تم تسجيل " + name + " — مستني تأكيد المكتب", "ok");
      $name.value = "";
      $phone.value = "";
      chosen = [];
      Array.prototype.forEach.call($services.children, function (c) { c.setAttribute("aria-pressed", "false"); });
      renderPrices();
      if (ids.length) startConfirm(ids);
      loadClients();
    }).catch(function (e) {
      M.toast("ماحصلش التسجيل: " + e.message, "err");
    }).then(function () {
      busy = false;
      $btn.disabled = false;
      $label.textContent = "تسجيل";
    });
  });

  [$name, $phone].forEach(function (inp) {
    inp.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); $btn.click(); }
    });
  });

  /* --- قايمة العملاء المؤكدين --- */
  var clients = [];

  function loadClients() {
    M.api("/rest/v1/maroor_public?select=id,name,service,created_at&order=created_at.desc&limit=1000")
      .then(function (rows) { clients = rows || []; render(); })
      .catch(function () {
        $clients.innerHTML = '<p class="empty">مش قادر أجيب القايمة دلوقتي. جرّب تحديث الصفحة.</p>';
        if ($count) $count.textContent = "";
      });
  }

  function render() {
    var q = M.normName($search.value);
    $clear.classList.toggle("hidden", !$search.value);
    var list = clients.filter(function (r) { return !q || M.normName(r.name).indexOf(q) !== -1; });

    if ($count) {
      $count.textContent = clients.length
        ? (list.length === clients.length ? clients.length + " عميل" : list.length + " من " + clients.length + " عميل")
        : "";
    }
    if (!clients.length) { $clients.innerHTML = '<p class="empty">لسه مفيش عملاء متأكدين.</p>'; return; }
    if (!list.length) { $clients.innerHTML = '<p class="empty">مفيش عميل بالاسم دا.</p>'; return; }

    var html = "";
    list.forEach(function (r) {
      html +=
        '<button type="button" class="client" data-name="' + esc(r.name) + '">' +
          '<span class="avatar">' + esc(M.initials(r.name)) + "</span>" +
          '<span class="info">' +
            '<span class="nm">' + esc(r.name) + "</span>" +
            '<span class="meta">' +
              '<span class="chip">' + esc(M.serviceLabel(r.service)) + "</span>" +
              "<span>" + esc(M.fmtDate(r.created_at)) + "</span>" +
            "</span>" +
          "</span>" +
          '<span class="chev">' + window.MAROOR_ICONS.chev + "</span>" +
        "</button>";
    });
    $clients.innerHTML = html;
  }

  $clients.addEventListener("click", function (e) {
    var el = e.target.closest ? e.target.closest(".client") : null;
    if (el) openSheet(el.dataset.name);
  });

  /* --- إضافة معاملة لعميل موجود --- */
  var sheetClient = null;
  var sheetChosen = [];

  function openSheet(name) {
    sheetClient = name;
    sheetChosen = [];
    $sheetAv.textContent = M.initials(name);
    $sheetName.textContent = name;
    $sheetSub.textContent = "اختار خدمة أو أكتر، والسعر بيتحط لوحده";
    var h = '<div class="qgrid">';
    CFG.services.forEach(function (sv) {
      h += '<button type="button" class="qbtn" data-svc="' + esc(sv.id) + '" aria-pressed="false">' +
        '<span class="qico">' + (window.MAROOR_ICONS[sv.icon] || "") + "</span>" +
        '<span class="qlbl">' + esc(sv.label) + "</span>" +
      "</button>";
    });
    $sheetQuick.innerHTML = h + "</div>";
    $sheetPrices.innerHTML = "";
    $sheetBg.hidden = false;
    document.body.classList.add("locked");
  }

  function closeSheet() {
    sheetClient = null;
    sheetChosen = [];
    $sheetBg.hidden = true;
    document.body.classList.remove("locked");
  }

  $sheetClose.addEventListener("click", closeSheet);
  $sheetBg.addEventListener("click", function (e) { if (e.target === $sheetBg) closeSheet(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$sheetBg.hidden) closeSheet(); });

  function renderSheetPrices() {
    var keep = {};
    Array.prototype.forEach.call($sheetPrices.querySelectorAll("input"), function (inp) {
      keep[inp.dataset.svc] = inp.value;
    });
    var h = "";
    sheetChosen.forEach(function (id) {
      h += '<div class="prow-form" data-svc="' + esc(id) + '">' +
        '<span class="pname">' + esc(M.serviceLabel(id)) + "</span>" +
        '<input type="number" inputmode="decimal" min="0" step="1" data-svc="' + esc(id) + '" value="' + (keep[id] || "") + '">' +
      "</div>";
    });
    $sheetPrices.innerHTML = h;
    sheetChosen.forEach(function (id) {
      if (keep[id]) return;
      M.api("/rest/v1/rpc/maroor_client_price", {
        method: "POST",
        body: { p_name: sheetClient, p_service: id }
      }).then(function (p) {
        var inp = $sheetPrices.querySelector('input[data-svc="' + id + '"]');
        if (inp && !inp.value && (p || p === 0)) inp.value = p;
      }).catch(function () {});
    });
  }

  $sheetQuick.addEventListener("click", function (e) {
    var btn = e.target.closest ? e.target.closest(".qbtn") : null;
    if (!btn || !sheetClient) return;
    var id = btn.dataset.svc;
    var i = sheetChosen.indexOf(id);
    if (i === -1) { sheetChosen.push(id); btn.setAttribute("aria-pressed", "true"); }
    else { sheetChosen.splice(i, 1); btn.setAttribute("aria-pressed", "false"); }
    renderSheetPrices();
  });

  $sheetSubmit.addEventListener("click", function () {
    if (!sheetClient) return;
    if (!sheetChosen.length) { M.toast("اختار خدمة الأول", "err"); return; }
    var items = [];
    for (var i = 0; i < sheetChosen.length; i++) {
      var inp = $sheetPrices.querySelector('input[data-svc="' + sheetChosen[i] + '"]');
      if (!inp || inp.value === "") { M.toast("اكتب سعر " + M.serviceLabel(sheetChosen[i]), "err"); if (inp) inp.focus(); return; }
      items.push({ service: sheetChosen[i], price: Number(inp.value) });
    }
    var client = sheetClient;
    var w = who() || {};
    $sheetSubmit.disabled = true;
    var ids = [];
    var chain = Promise.resolve();
    items.forEach(function (it) {
      chain = chain.then(function () {
        return M.api("/rest/v1/rpc/maroor_add_transaction", {
          method: "POST",
          body: {
            p_name: client, p_phone: null, p_service: it.service, p_price: it.price,
            p_creator_name: w.name || null, p_creator_phone: w.phone || null
          }
        }).then(function (id) { if (id) ids.push({ id: id, name: client, service: it.service, price: it.price }); });
      });
    });
    chain.then(function () {
      M.toast("اتسجلت " + ids.length + " معاملة لـ " + client + " — مستني التأكيد", "ok");
      closeSheet();
      if (ids.length) startConfirm(ids);
    }).catch(function (err) {
      M.toast("ماحصلش التسجيل: " + err.message, "err");
    }).then(function () { $sheetSubmit.disabled = false; });
  });

  /* --- تأكيد المعاملات المستنية --- */
  function startConfirm(items) {
    queue = items.slice();
    showNext();
  }

  function showNext() {
    if (!queue.length) {
      $confirmCard.classList.add("hidden");
      return;
    }
    var it = queue[0];
    $confirmErr.textContent = "";
    $confirmPass.value = "";
    $confirmPrice.value = "";
    var extra = queue.length > 1 ? " (1 من " + queue.length + ")" : "";
    $confirmText.textContent = it.name + " — " + M.serviceLabel(it.service) + extra + ". راجع السعر واضغط تأكيد.";
    if (it.price != null) {
      $confirmPrice.value = it.price;
    } else {
      M.api("/rest/v1/rpc/maroor_client_price", {
        method: "POST",
        body: { p_name: it.name, p_service: it.service }
      }).then(function (p) {
        if (queue[0] === it && (p || p === 0)) $confirmPrice.value = p;
      }).catch(function () {});
    }
    $confirmCard.classList.remove("hidden");
    $confirmCard.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  $confirmBtn.addEventListener("click", function () {
    if (!queue.length) return;
    var it = queue[0];
    var pass = $confirmPass.value;
    if (!pass) { $confirmErr.textContent = "اكتب الباسورد"; $confirmPass.focus(); return; }
    $confirmBtn.disabled = true;
    $confirmErr.textContent = "";
    M.api("/rest/v1/rpc/maroor_confirm", {
      method: "POST",
      body: {
        p_id: it.id,
        p_password: pass,
        p_price: $confirmPrice.value === "" ? null : Number($confirmPrice.value)
      }
    }).then(function (res) {
      if (res && res.ok) {
        queue.shift();
        if (queue.length) { showNext(); }
        else {
          M.toast("تم تأكيد المعاملة", "ok");
          $confirmCard.classList.add("hidden");
        }
        loadClients();
      } else {
        $confirmErr.textContent = "الباسورد غلط";
        $confirmPass.value = "";
      }
    }).catch(function (e) {
      $confirmErr.textContent = "ماحصلش التأكيد: " + e.message;
    }).then(function () { $confirmBtn.disabled = false; });
  });

  $confirmPass.addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); $confirmBtn.click(); }
  });

  document.getElementById("confirmCancel").addEventListener("click", function () {
    queue = [];
    $confirmCard.classList.add("hidden");
  });

  if (who()) setWho(who()); else openWho();

  loadClients();
  setInterval(loadClients, 60000);
})();
