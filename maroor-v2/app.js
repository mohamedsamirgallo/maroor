/* ===== v2: تسجيل عميل (اسم + تليفون) + تسجيل خدمات بالعدد ===== */
(function () {
  window.MAROOR_BUILD = "202612139";
  var M = window.Maroor, CFG = M.cfg;

  /* ---------- قفل الدخول ---------- */
  var PASS_HASH = "0c91544f33516386fc80df82d760ab5cdd2368819583fca6d95f5367dd11d142";
  var UNLOCK_KEY = "maroor_staff_unlock";
  var UNLOCK_DAYS = 30;

  function sha256(text) {
    var data = new TextEncoder().encode(text);
    return crypto.subtle.digest("SHA-256", data).then(function (buf) {
      return [].map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
    });
  }

  function isUnlocked() {
    try {
      var until = Number(localStorage.getItem(UNLOCK_KEY) || 0);
      return until > Date.now();
    } catch (e) { return false; }
  }

  function showGate() {
    document.getElementById("gateView").classList.remove("hidden");
    document.getElementById("appView").classList.add("hidden");
    var p = document.getElementById("gatePass");
    if (p) { p.value = ""; setTimeout(function () { p.focus(); }, 120); }
  }

  function showApp() {
    document.getElementById("gateView").classList.add("hidden");
    document.getElementById("appView").classList.remove("hidden");
  }

  function tryUnlock() {
    var pass = document.getElementById("gatePass").value || "";
    var err = document.getElementById("gateErr");
    var btn = document.getElementById("gateBtn");
    err.textContent = "";
    if (!pass) { err.textContent = "اكتب الباسورد"; return; }
    btn.disabled = true;
    sha256(pass).then(function (h) {
      if (h !== PASS_HASH) {
        err.textContent = "الباسورد غلط";
        document.getElementById("gatePass").value = "";
        return;
      }
      try {
        localStorage.setItem(UNLOCK_KEY, String(Date.now() + UNLOCK_DAYS * 86400000));
      } catch (e) {}
      showApp();
      start();
    }).catch(function () { err.textContent = "مش قادر أتحقق، جرّب تاني"; })
      .then(function () { btn.disabled = false; });
  }

  document.getElementById("gateBtn").addEventListener("click", tryUnlock);
  document.getElementById("gatePass").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); tryUnlock(); }
  });
  document.getElementById("lockBtn").addEventListener("click", function () {
    try { localStorage.removeItem(UNLOCK_KEY); } catch (e) {}
    location.reload();
  });
  var PAGE = 20;
  var offset = 0, q = "", loading = false, busy = false;
  var lastSig = "", touching = 0;
  ["touchstart", "pointerdown"].forEach(function (ev) {
    document.addEventListener(ev, function () { touching = Date.now(); }, { passive: true });
  });

  var $name = document.getElementById("clientName");
  var $phone = document.getElementById("clientPhone");
  var $btn = document.getElementById("submitBtn");
  var $label = document.getElementById("submitLabel");
  var $clients = document.getElementById("clients");
  var $count = document.getElementById("listCount");
  var $search = document.getElementById("searchInput");
  var $clear = document.getElementById("searchClear");
  var $moreBar = document.getElementById("moreBar");
  var $more = document.getElementById("moreBtn");

  var $svcPage = document.getElementById("svcPage");
  var $svcList = document.getElementById("svcList");
  var $svcName = document.getElementById("svcName");
  var $svcSub = document.getElementById("svcSub");
  var $svcCount = document.getElementById("svcCount");
  var $svcSave = document.getElementById("svcSave");
  var $svcSaveLabel = document.getElementById("svcSaveLabel");
  var $svcBack = document.getElementById("svcBack");
  var current = null;

  document.getElementById("officeName").textContent = CFG.officeName;
  document.getElementById("tagline").textContent = "تسجيل الخدمات";
  document.getElementById("logo").innerHTML = window.MAROOR_ICONS.road;
  document.getElementById("year").textContent = new Date().getFullYear();
  document.getElementById("searchIco").innerHTML = window.MAROOR_ICONS.search;
  $clear.innerHTML = window.MAROOR_ICONS.close;
  $svcBack.innerHTML = window.MAROOR_ICONS.back;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function cleanPhone(v) {
    return String(v || "").replace(/[^0-9+]/g, "").replace(/^\+/, "");
  }

  /* ---------- تسجيل عميل ---------- */
  $btn.addEventListener("click", function () {
    if (busy) return;
    var name = ($name.value || "").trim().replace(/\s+/g, " ");
    var phone = cleanPhone($phone.value);
    if (name.length < 2) { M.toast("اكتب اسم العميل الأول", "err"); $name.focus(); return; }
    if (phone.length < 7) { M.toast("اكتب رقم تليفون صح", "err"); $phone.focus(); return; }

    busy = true; $btn.disabled = true; $label.textContent = "بيتسجل…";
    M.api("/rest/v1/rpc/maroor_visit_request", { method: "POST", body: { p_name: name, p_phone: phone } })
      .then(function () {
        M.toast("تم تسجيل " + name + " — مستني موافقة الإدارة", "ok");
        $name.value = ""; $phone.value = "";
        load(true);
        $name.focus();
      })
      .catch(function (e) { M.toast("ماحصلش التسجيل: " + e.message, "err"); })
      .then(function () { busy = false; $btn.disabled = false; $label.textContent = "تسجيل"; });
  });

  [$name, $phone].forEach(function (inp) {
    inp.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); if (inp === $name) $phone.focus(); else $btn.click(); }
    });
  });

  /* ---------- قايمة العملاء ---------- */
  function rowHtml(r) {
    var n = Number(r.items || 0);
    return '<button type="button" class="client tap" data-id="' + esc(r.id) + '" data-name="' + esc(r.name) + '" data-phone="' + esc(r.phone || "") + '">' +
        '<span class="avatar">' + esc(M.initials(r.name)) + "</span>" +
        '<span class="info">' +
          '<span class="nm">' + esc(r.name) + "</span>" +
          '<span class="meta"><span>' + (n ? n + " خدمة" : "لسه مفيش خدمات") + "</span>" +
          "<span>" + esc(M.fmtDate(r.created_at)) + "</span></span>" +
        "</span>" +
        '<span class="chev">' + window.MAROOR_ICONS.chev + "</span>" +
      "</button>";
  }

  function load(reset) {
    if (loading) return Promise.resolve();
    loading = true;
    if (reset) {
      offset = 0;
      $clients.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
      $moreBar.classList.add("hidden");
    }
    var url = "/rest/v1/maroor_v2_clients?select=id,name,phone,items,created_at&order=created_at.desc&limit=" + PAGE + "&offset=" + offset;
    if (q) {
      var like = "*" + q.replace(/[%*,()\\]/g, " ").replace(/\s+/g, " ").trim() + "*";
      url += "&or=" + encodeURIComponent("(name.ilike." + like + ",phone.ilike." + like + ")");
    }
    return M.api(url).then(function (rows) {
      rows = rows || [];
      if (reset && !q) {
        var sig = rows.map(function (r) { return r.id + "|" + r.items + "|" + r.name + "|" + r.phone; }).join(",");
        if (sig === lastSig && $clients.querySelector(".client")) {
          offset = rows.length;
          $moreBar.classList.toggle("hidden", rows.length < PAGE);
          loading = false;
          return;
        }
        lastSig = sig;
      }
      if (reset) $clients.innerHTML = "";
      rows.forEach(function (r) { $clients.insertAdjacentHTML("beforeend", rowHtml(r)); });
      offset += rows.length;
      if (reset && !rows.length) {
        $clients.innerHTML = q
          ? '<p class="empty">مفيش عميل بالاسم أو الرقم دا.</p>'
          : '<p class="empty">لسه مفيش عملاء متأكدين.</p>';
      }
      $moreBar.classList.toggle("hidden", rows.length < PAGE);
      if (reset) $count.textContent = rows.length ? (offset + (rows.length < PAGE ? "" : "+")) + " عميل" : "";
    }).catch(function () {
      $clients.innerHTML = '<p class="empty">مش قادر أجيب القايمة دلوقتي. جرّب تحديث الصفحة.</p>';
    }).then(function () { loading = false; });
  }

  $more.addEventListener("click", function () { load(false); });

  var t = null;
  $search.addEventListener("input", function () {
    $clear.classList.toggle("hidden", !$search.value);
    clearTimeout(t);
    t = setTimeout(function () { q = ($search.value || "").trim(); load(true); }, 300);
  });
  $clear.addEventListener("click", function () {
    $search.value = ""; q = ""; $clear.classList.add("hidden"); load(true);
  });

  /* ---------- شيت الخدمات ---------- */
  function svcRows() {
    return CFG.services.map(function (s) {
      return '<label class="svc-row" for="q_' + s.id + '">' +
          '<span class="svc-ico">' + (window.MAROOR_ICONS[s.icon] || "") + "</span>" +
          '<span class="svc-txt">' +
            '<span class="svc-lbl">' + esc(s.label) + '</span>' +
            '<span class="svc-prev hidden" data-svc="' + s.id + '"></span>' +
          "</span>" +
          '<span class="svc-price" data-svc="' + s.id + '">—</span>' +
          '<input class="svc-qty" id="q_' + s.id + '" data-svc="' + s.id + '" type="number" inputmode="numeric" ' +
                 'min="0" max="999" step="1" placeholder="0" autocomplete="off">' +
        "</label>";
    }).join("");
  }

  /* الخدمات اللي اتعملت للعميل قبل كده */
  function loadPrevCounts(id) {
    return M.api("/rest/v1/rpc/maroor_client_service_counts", { method: "POST", body: { p_client: id } })
      .then(function (c) {
        c = c || {};
        var any = false;
        [].forEach.call($svcList.querySelectorAll(".svc-prev"), function (el) {
          var n = Number(c[el.dataset.svc] || 0);
          if (n > 0) { any = true; el.textContent = "اتعمل قبل كده: " + n; el.classList.remove("hidden"); }
          else { el.textContent = ""; el.classList.add("hidden"); }
        });
        var note = document.getElementById("svcPrevNote");
        if (note) note.classList.toggle("hidden", !any);
      })
      .catch(function () { /* لو الدالة لسه مش موجودة، منعملش حاجة */ });
  }

  var curPrices = {};

  function recount() {
    var n = 0, money = 0;
    [].forEach.call($svcList.querySelectorAll(".svc-qty"), function (i) {
      var qty = Math.max(0, parseInt(i.value, 10) || 0);
      n += qty;
      money += qty * Number(curPrices[i.dataset.svc] || 0);
    });
    $svcCount.textContent = n;
    var m = document.getElementById("svcMoney");
    if (m) m.textContent = money.toLocaleString("en-US") + " ج.م";
    return n;
  }

  /* أسعار العميل الثابتة (من الإدارة) — للقراءة بس */
  function loadPrices(id) {
    return M.api("/rest/v1/rpc/maroor_client_price_list", { method: "POST", body: { p_client: id } })
      .then(function (p) {
        curPrices = p || {};
        [].forEach.call($svcList.querySelectorAll(".svc-price"), function (el) {
          var v = Number(curPrices[el.dataset.svc] || 0);
          el.textContent = v.toLocaleString("en-US") + " ج.م";
          el.classList.toggle("zero", v === 0);
        });
        recount();
      })
      .catch(function () {
        [].forEach.call($svcList.querySelectorAll(".svc-price"), function (el) { el.textContent = "0 ج.م"; el.classList.add("zero"); });
      });
  }

  function openSheet(id, name, phone) {
    current = { id: id, name: name };
    $svcName.textContent = name;
    $svcSub.textContent = phone ? (phone + " · سجّل الخدمات اللي اتعملت") : "سجّل الخدمات اللي اتعملت";
    $svcList.innerHTML = svcRows();
    curPrices = {};
    recount();
    loadPrices(id);
    loadPrevCounts(id);
    $svcPage.hidden = false;
    window.scrollTo(0, 0);
    document.body.style.overflow = "hidden";
    try { history.pushState({ svc: 1 }, ""); } catch (e) {}
  }

  function closeSheet() {
    $svcPage.hidden = true;
    document.body.style.overflow = "";
    current = null;
  }

  function goBack() {
    if (history.state && history.state.svc) history.back();
    else closeSheet();
  }

  $clients.addEventListener("click", function (e) {
    var b = e.target.closest(".client.tap");
    if (!b) return;
    openSheet(b.dataset.id, b.dataset.name, b.dataset.phone);
  });

  $svcList.addEventListener("input", function (e) {
    if (e.target.classList.contains("svc-qty")) {
      var v = String(e.target.value || "").replace(/[^0-9]/g, "");
      if (v !== e.target.value) e.target.value = v;
      if (v.length > 3) e.target.value = v.slice(0, 3);
      recount();
    }
  });

  $svcBack.addEventListener("click", goBack);
  window.addEventListener("popstate", function () { if (current) closeSheet(); });

  $svcSave.addEventListener("click", function () {
    if (!current) return;
    var items = [];
    [].forEach.call($svcList.querySelectorAll(".svc-qty"), function (i) {
      var qty = parseInt(i.value, 10) || 0;
      if (qty > 0) items.push({ service: i.dataset.svc, qty: qty });
    });
    if (!items.length) { M.toast("اكتب عدد خدمة واحدة على الأقل", "err"); return; }

    $svcSave.disabled = true; $svcSaveLabel.textContent = "بيتحفظ…";
    M.api("/rest/v1/rpc/maroor_staff_add_visit", {
      method: "POST",
      body: { p_client: current.id, p_items: items }
    }).then(function () {
      M.toast("تم حفظ خدمات " + current.name, "ok");
      closeSheet();
      load(true);
    }).catch(function (e) {
      var msg = e.message || "";
      if (e.status === 404 || /not find|does not exist|schema cache/i.test(msg)) {
        M.toast("الحفظ لسه بيتفعّل — جرّب تاني بعد شوية", "err");
      } else {
        M.toast("ماحصلش الحفظ: " + msg, "err");
      }
    }).then(function () { $svcSave.disabled = false; $svcSaveLabel.textContent = "حفظ"; });
  });

  var started = false;
  function start() {
    if (started) return;
    started = true;
    load(true);
    setInterval(function () {
      if (document.hidden || q || current) return;
      if (touching && Date.now() - touching < 1500) return;   // متلمسش القايمة وانت بتدوس
      load(true);
    }, 60000);
  }

  document.getElementById("gateLogo").innerHTML = window.MAROOR_ICONS.road;
  if (isUnlocked()) { showApp(); start(); } else { showGate(); }
})();
