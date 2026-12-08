/* ===== الصفحة العامة: تسجيل عميل (اسم + تليفون) وقايمة العملاء ===== */
(function () {
  var M = window.Maroor, CFG = M.cfg;
  var PAGE = 20;
  var offset = 0, q = "", loading = false, busy = false;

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

  document.getElementById("officeName").textContent = CFG.officeName;
  document.getElementById("tagline").textContent = CFG.tagline;
  document.getElementById("logo").innerHTML = window.MAROOR_ICONS.road;
  document.getElementById("year").textContent = new Date().getFullYear();
  document.getElementById("searchIco").innerHTML = window.MAROOR_ICONS.search;
  $clear.innerHTML = window.MAROOR_ICONS.close;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function cleanPhone(v) {
    return String(v || "").replace(/[^0-9+]/g, "").replace(/^\+/, "");
  }

  /* --- تسجيل عميل --- */
  $btn.addEventListener("click", function () {
    if (busy) return;
    var name = ($name.value || "").trim().replace(/\s+/g, " ");
    var phone = cleanPhone($phone.value);
    if (name.length < 2) { M.toast("اكتب اسم العميل الأول", "err"); $name.focus(); return; }
    if (phone.length < 7) { M.toast("اكتب رقم تليفون صح", "err"); $phone.focus(); return; }

    busy = true; $btn.disabled = true; $label.textContent = "بيتسجل…";
    M.api("/rest/v1/rpc/maroor_visit_request", {
      method: "POST",
      body: { p_name: name, p_phone: phone }
    }).then(function () {
      M.toast("تم تسجيل " + name + " — المكتب هيأكد الخدمة", "ok");
      $name.value = ""; $phone.value = "";
      load(true);
      $name.focus();
    }).catch(function (e) {
      M.toast("ماحصلش التسجيل: " + e.message, "err");
    }).then(function () {
      busy = false; $btn.disabled = false; $label.textContent = "تسجيل";
    });
  });

  [$name, $phone].forEach(function (inp) {
    inp.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); $btn.click(); }
    });
  });

  /* --- قايمة العملاء المؤكدين --- */
  function rowHtml(r) {
    var chips = String(r.services || "").split(",").filter(Boolean).map(function (s) {
      return '<span class="chip">' + esc(M.serviceLabel(s)) + "</span>";
    }).join("");
    return '<div class="client static">' +
        '<span class="avatar">' + esc(M.initials(r.name)) + "</span>" +
        '<span class="info">' +
          '<span class="nm">' + esc(r.name) + "</span>" +
          '<span class="meta">' + chips + "<span>" + esc(M.fmtDate(r.created_at)) + "</span></span>" +
        "</span>" +
      "</div>";
  }

  function load(reset) {
    if (loading) return Promise.resolve();
    loading = true;
    if (reset) {
      offset = 0;
      $clients.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
      $moreBar.classList.add("hidden");
    }
    var url = "/rest/v1/maroor_public_list?select=id,name,services,created_at&order=created_at.desc&limit=" + PAGE + "&offset=" + offset;
    if (q) url += "&name=ilike.*" + encodeURIComponent(q) + "*";
    return M.api(url).then(function (rows) {
      rows = rows || [];
      if (reset) $clients.innerHTML = "";
      rows.forEach(function (r) { $clients.insertAdjacentHTML("beforeend", rowHtml(r)); });
      offset += rows.length;
      if (reset && !rows.length) {
        $clients.innerHTML = q
          ? '<p class="empty">مفيش عميل بالاسم دا.</p>'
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

  load(true);
  setInterval(function () { if (!document.hidden && !q) load(true); }, 60000);
})();
