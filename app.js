/* ===== الصفحة العامة ===== */
(function () {
  var M = window.Maroor, CFG = M.cfg;
  var chosen = null;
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

  var $sheetBg = document.getElementById("sheetBg");
  var $sheetAv = document.getElementById("sheetAv");
  var $sheetName = document.getElementById("sheetName");
  var $sheetSub = document.getElementById("sheetSub");
  var $sheetQuick = document.getElementById("sheetQuick");
  var $sheetClose = document.getElementById("sheetClose");
  var $confirmCard = document.getElementById("confirmCard");
  var $confirmText = document.getElementById("confirmText");
  var $confirmPass = document.getElementById("confirmPass");
  var $confirmPrice = document.getElementById("confirmPrice");
  var $confirmBtn = document.getElementById("confirmBtn");
  var $confirmErr = document.getElementById("confirmErr");
  var pendingId = null;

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

  document.getElementById("officeName").textContent = CFG.officeName;
  document.getElementById("tagline").textContent = CFG.tagline;
  document.getElementById("logo").innerHTML = window.MAROOR_ICONS.road;
  document.getElementById("year").textContent = new Date().getFullYear();
  document.getElementById("searchIco").innerHTML = window.MAROOR_ICONS.search;
  $clear.innerHTML = window.MAROOR_ICONS.close;
  $sheetClose.innerHTML = window.MAROOR_ICONS.close;

  /* --- أيقونات الخدمات --- */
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
      chosen = s.id;
      Array.prototype.forEach.call($services.children, function (c) {
        c.setAttribute("aria-pressed", c === b ? "true" : "false");
      });
    });
    $services.appendChild(b);
  });

  function cleanPhone(v) {
    return String(v || "").replace(/[^\d+]/g, "").replace(/^\+/, "");
  }

  /* --- التسجيل --- */
  $btn.addEventListener("click", function () {
    if (busy) return;
    var name = ($name.value || "").trim().replace(/\s+/g, " ");
    var phone = cleanPhone($phone.value);
    if (name.length < 2) { M.toast("اكتب اسم العميل الأول", "err"); $name.focus(); return; }
    if (phone.length < 7) { M.toast("اكتب رقم تليفون صح", "err"); $phone.focus(); return; }
    if (!chosen) { M.toast("اختار الخدمة الأول", "err"); return; }

    busy = true;
    $btn.disabled = true;
    $label.textContent = "بيتسجل…";

    var w = who() || {};
    M.api("/rest/v1/rpc/maroor_add_transaction", {
      method: "POST",
      body: {
        p_name: name, p_phone: phone, p_service: chosen,
        p_creator_name: w.name || null, p_creator_phone: w.phone || null
      }
    }).then(function (id) {
      M.toast("تم تسجيل " + name + " — مستني تأكيد المكتب", "ok");
      if (id) askConfirm(id, name, chosen);
      $name.value = "";
      $phone.value = "";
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

  [$name, $phone].forEach(function (inp) {
    inp.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); $btn.click(); }
    });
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
    var q = M.normName($search.value);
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
  var done = {};   // خدمة اتسجلت من هنا في نفس الجلسة

  function openSheet(name) {
    sheetClient = name;
    done = {};
    $sheetAv.textContent = M.initials(name);
    $sheetName.textContent = name;
    $sheetSub.textContent = "اختار الخدمة اللي عملها العميل";
    $sheetQuick.innerHTML = '<div class="qgrid">' + iconsHtml() + "</div>";
    $sheetBg.hidden = false;
    document.body.classList.add("locked");
  }

  function closeSheet() {
    sheetClient = null;
    $sheetBg.hidden = true;
    document.body.classList.remove("locked");
  }

  $sheetClose.addEventListener("click", closeSheet);
  $sheetBg.addEventListener("click", function (e) {
    if (e.target === $sheetBg) closeSheet();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !$sheetBg.hidden) closeSheet();
  });

  $sheetQuick.addEventListener("click", function (e) {
    var btn = e.target.closest ? e.target.closest(".qbtn") : null;
    if (!btn || btn.disabled || !sheetClient) return;
    var svc = btn.dataset.svc;
    btn.disabled = true;
    var w = who() || {};
    M.api("/rest/v1/rpc/maroor_add_transaction", {
      method: "POST",
      body: {
        p_name: sheetClient, p_service: svc,
        p_creator_name: w.name || null, p_creator_phone: w.phone || null
      }
    }).then(function (id) {
      M.toast("اتسجلت " + M.serviceLabel(svc) + " لـ " + sheetClient + " — مستني تأكيد المكتب", "ok");
      if (id) askConfirm(id, sheetClient, svc);
      btn.classList.add("is-done");
      var lbl = btn.querySelector(".qlbl");
      if (lbl && !lbl.dataset.orig) { lbl.dataset.orig = lbl.textContent; }
      var t = btn.querySelector(".qdone");
      if (!t) {
        t = document.createElement("span");
        t.className = "qdone";
        t.textContent = "✓ اتسجلت";
        btn.appendChild(t);
      }
    }).catch(function (err) {
      btn.disabled = false;
      M.toast("ماحصلش التسجيل: " + err.message, "err");
    });
  });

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

  /* --- تأكيد المعاملة بباسورد (التحقق في السيرفر) --- */
  function askConfirm(id, name, svc) {
    pendingId = id;
    $confirmText.textContent = name + " — " + M.serviceLabel(svc) + ". لو انت المسؤول اكتب باسورد التأكيد عشان تتأكد.";
    $confirmErr.textContent = "";
    $confirmPass.value = "";
    $confirmPrice.value = "";
    M.api("/rest/v1/rpc/maroor_client_price", {
      method: "POST",
      body: { p_name: name, p_service: svc }
    }).then(function (p) {
      if (pendingId === id && (p || p === 0)) $confirmPrice.value = p;
    }).catch(function () {});
    $confirmCard.classList.remove("hidden");
    $confirmCard.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  $confirmBtn.addEventListener("click", function () {
    if (!pendingId) return;
    var pass = $confirmPass.value;
    if (!pass) { $confirmErr.textContent = "اكتب الباسورد"; $confirmPass.focus(); return; }
    $confirmBtn.disabled = true;
    $confirmErr.textContent = "";
    M.api("/rest/v1/rpc/maroor_confirm", {
      method: "POST",
      body: {
        p_id: pendingId,
        p_password: pass,
        p_price: $confirmPrice.value === "" ? null : Number($confirmPrice.value)
      }
    }).then(function (res) {
      if (res && res.ok) {
        M.toast("تم تأكيد المعاملة", "ok");
        $confirmCard.classList.add("hidden");
        pendingId = null;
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
    pendingId = null;
    $confirmCard.classList.add("hidden");
  });

  if (who()) setWho(who()); else openWho();

  loadClients();
  setInterval(loadClients, 60000);
})();
