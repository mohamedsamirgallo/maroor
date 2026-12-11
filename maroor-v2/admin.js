/* ===== لوحة الإدارة ===== */
(function () {
  var M = window.Maroor, CFG = M.cfg;
  var SKEY = "maroor_admin_session";
  var session = null;          // {mode:'manager', access_token, refresh_token, expires_at} | {mode:'staff', token, full_name}
  var role = null;             // 'manager' | 'employee'
  var prices = {};
  var tab = "pending";

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(n) { return M.money(n); }
  function svcLabel(id) { return M.serviceLabel(id); }
  function svcIcon(id) { return window.MAROOR_ICONS[M.serviceIcon(id)] || ""; }
  function cleanPhone(v) { return String(v || "").replace(/[^0-9+]/g, "").replace(/^\+/, ""); }

  /* ---------- الجلسة ---------- */
  function saveSession(s) {
    session = s;
    if (s) localStorage.setItem(SKEY, JSON.stringify(s));
    else localStorage.removeItem(SKEY);
  }
  function loadSession() {
    try {
      var s = JSON.parse(localStorage.getItem(SKEY) || "null");
      if (s && (s.access_token || s.token)) { session = s; return true; }
    } catch (e) {}
    return false;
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
        saveSession({ mode: "manager", access_token: d.access_token, refresh_token: d.refresh_token,
                      expires_at: Date.now() + (d.expires_in || 3600) * 1000 });
      });
    });
  }

  function token() {
    if (!session || session.mode !== "manager") return Promise.reject(new Error("no session"));
    if (Date.now() < session.expires_at - 60000) return Promise.resolve(session.access_token);
    return refreshToken().then(function () { return session.access_token; });
  }

  /* نداء إداري: توكن المدير، أو توكن الموظف كباراميتر p_token */
  function api(path, opts) {
    opts = opts || {};
    if (role === "employee") {
      opts.token = null;
      var body = opts.body || {};
      body.p_token = session.token;
      opts.body = body;
      return M.api(path, opts);
    }
    return token().then(function (t) {
      opts.token = t;
      return M.api(path, opts);
    }).catch(function (e) {
      if (e.status === 401 || /jwt|session|token/i.test(e.message || "")) {
        saveSession(null); showLogin();
      }
      throw e;
    });
  }

  /* ---------- الشاشات ---------- */
  function showLogin() {
    $("appView").classList.add("hidden");
    $("loginView").classList.remove("hidden");
    $("loginPass").value = "";
    setTimeout(function () { $("loginPass").focus(); }, 80);
  }

  function showApp() {
    $("loginView").classList.add("hidden");
    $("appView").classList.remove("hidden");
    var mgr = role === "manager";
    $("tabsMgr").classList.toggle("hidden", !mgr);
    $("tabsEmp").classList.toggle("hidden", mgr);
    $("statsBox").classList.toggle("hidden", !mgr);
    $("appTitle").textContent = mgr ? "لوحة الإدارة" : "لوحة الموظف";
    $("whoami").textContent = mgr ? CFG.officeName : (session.full_name || "موظف") + " · " + CFG.officeName;
    ["panelPending", "panelClients", "panelAdd", "panelPrices", "panelStaff", "panelReports",
     "panelEmpAdd", "panelEmpList"].forEach(function (p) { $(p).classList.add("hidden"); });
    if (mgr) { setTab("pending"); loadAll().then(maybeWeeklySummary); housekeeping(); }
    else { setTab("empAdd"); }
  }

  function login() {
    var user = ($("loginUser").value || "").trim();
    var pass = $("loginPass").value;
    if (!pass) { $("loginErr").textContent = "اكتب الباسورد"; return Promise.reject(new Error("no pass")); }
    $("loginErr").textContent = "";
    $("loginBtn").disabled = true;

    if (!user) {
      return fetch(CFG.supabaseUrl + "/auth/v1/token?grant_type=password", {
        method: "POST",
        headers: { "apikey": CFG.supabaseKey, "Content-Type": "application/json" },
        body: JSON.stringify({ email: CFG.adminEmail, password: pass })
      }).then(function (res) {
        return res.json().then(function (d) {
          if (!res.ok) throw new Error(d.error_description || d.msg || "بيانات الدخول غلط");
          saveSession({ mode: "manager", access_token: d.access_token, refresh_token: d.refresh_token,
                        expires_at: Date.now() + (d.expires_in || 3600) * 1000 });
          role = "manager";
          return d;
        });
      }).then(function () {
        showApp();
      }).catch(function (e) {
        $("loginErr").textContent = "الباسورد غلط. جرّب تاني.";
        throw e;
      }).then(function () { $("loginBtn").disabled = false; }, function () { $("loginBtn").disabled = false; });
    }

    return M.api("/rest/v1/rpc/maroor_staff_login", {
      method: "POST",
      body: { p_username: user, p_password: pass }
    }).then(function (r) {
      if (!r || !r.token) throw new Error("بيانات الدخول غلط");
      saveSession({ mode: "staff", token: r.token, full_name: r.full_name, role: r.role });
      role = "employee";
      showApp();
    }).catch(function (e) {
      $("loginErr").textContent = /28000|الدخول/.test(e.message || "") ? "اسم المستخدم أو الباسورد غلط." : (e.message || "ماحصلش الدخول");
      throw e;
    }).then(function () { $("loginBtn").disabled = false; }, function () { $("loginBtn").disabled = false; });
  }

  function logout() {
    if (role === "employee" && session && session.token) {
      M.api("/rest/v1/rpc/maroor_staff_logout", { method: "POST", body: { p_token: session.token } }).catch(function () {});
    }
    saveSession(null); role = null; showLogin();
  }

  /* ---------- تابات ---------- */
  var TABS = {
    pending: ["tabPending", "panelPending"], clients: ["tabClients", "panelClients"],
    legacy: ["tabLegacy", "panelLegacy"],
    add: ["tabAdd", "panelAdd"], prices: ["tabPrices", "panelPrices"],
    staff: ["tabStaff", "panelStaff"], reports: ["tabReports", "panelReports"],
    empAdd: ["tabEmpAdd", "panelEmpAdd"], empList: ["tabEmpList", "panelEmpList"]
  };

  function setTab(t) {
    tab = t;
    Object.keys(TABS).forEach(function (k) {
      var ids = TABS[k];
      if ($(ids[0])) $(ids[0]).setAttribute("aria-selected", k === t ? "true" : "false");
      if ($(ids[1])) $(ids[1]).classList.toggle("hidden", k !== t);
    });
    if (t === "prices") renderPrices();
    if (t === "staff") loadStaff();
    if (t === "reports") loadReports();
    if (t === "legacy") loadLegacyList(true);
    if (t === "add") { addPicker.set({}); }
    if (t === "empList") loadEmp(true);
  }
  Object.keys(TABS).forEach(function (k) {
    var btn = $(TABS[k][0]);
    if (btn) btn.addEventListener("click", function () { setTab(k); });
  });

  /* ---------- مكوّن اختيار الخدمات والأسعار ---------- */
  function Picker(root, opts) {
    opts = opts || {};
    var sel = {};
    var onChange = opts.onChange || function () {};
    function has(k) { return Object.prototype.hasOwnProperty.call(sel, k); }
    function total() { return Object.keys(sel).reduce(function (a, k) { return a + (Number(sel[k]) || 0); }, 0); }
    function value() { return Object.keys(sel).map(function (k) { return { service: k, price: Number(sel[k]) || 0 }; }); }
    function set(v) {
      sel = {};
      (Array.isArray(v) ? v : []).forEach(function (it) { sel[it.service] = Number(it.price) || 0; });
      if (!Array.isArray(v) && v && typeof v === "object") {
        Object.keys(v).forEach(function (k) { sel[k] = Number(v[k]) || 0; });
      }
      render();
    }
    function render() {
      var h = '<div class="pick">';
      CFG.services.forEach(function (s) {
        h += '<button type="button" class="pick-btn" data-svc="' + s.id + '" aria-pressed="' + has(s.id) + '">' +
          '<span class="pick-ico">' + (window.MAROOR_ICONS[s.icon] || "") + '</span>' +
          '<span class="pick-lbl">' + esc(s.label) + '</span></button>';
      });
      h += '</div><div class="prices">';
      CFG.services.forEach(function (s) {
        if (!has(s.id)) return;
        h += '<div class="prow-form" data-svc="' + s.id + '"><span class="pname">' + esc(s.label) + '</span>' +
          '<input type="number" inputmode="decimal" min="0" step="1" data-svc="' + s.id + '" value="' + sel[s.id] + '"></div>';
      });
      h += '</div><div class="tot"><span>المجموع</span><b>' + money(total()) + '</b></div>';
      root.innerHTML = h;
      onChange();
    }
    root.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest(".pick-btn") : null;
      if (!b) return;
      var id = b.dataset.svc;
      if (has(id)) delete sel[id];
      else sel[id] = prices[id] != null ? Number(prices[id]) : 0;
      render();
    });
    root.addEventListener("input", function (e) {
      var inp = e.target.closest ? e.target.closest("input[data-svc]") : null;
      if (!inp) return;
      sel[inp.dataset.svc] = inp.value === "" ? 0 : Number(inp.value);
      var b = root.querySelector(".tot b");
      if (b) b.textContent = money(total());
      onChange();
    });
    var api = { set: set, value: value, total: total };
    set(opts.value || []);
    return api;
  }

  /* ---------- تحميل بيانات المدير ---------- */
  var pendingRows = [];

  function loadPrices() {
    return api("/rest/v1/maroor_service_prices?select=service,price").then(function (rows) {
      prices = {};
      (rows || []).forEach(function (p) { prices[p.service] = Number(p.price || 0); });
    }).catch(function () {});
  }

  function loadDashboard() {
    return api("/rest/v1/rpc/maroor_admin_dashboard", { method: "POST", body: {} }).then(function (d) {
      if (!d) return;
      $("statPaid").textContent = money(d.paid);
      // «مستحق على العملاء» بيتحسب في loadAccounts من نفس أرقام القايمة عشان يطابقها
      $("statClients").textContent = d.clients || 0;
      $("statPending").textContent = d.pending || 0;
      $("cntPending").textContent = d.pending || 0;
    }).catch(function () {});
  }

  function loadPending() {
    return api("/rest/v1/rpc/maroor_admin_pending", { method: "POST", body: { p_offset: 0, p_limit: 100 } })
      .then(function (r) {
        pendingRows = (r && r.rows) || [];
        $("cntPending").textContent = (r && r.total) || 0;
        renderPending();
      }).catch(function (e) { M.toast("مش قادر أجيب المستني: " + e.message, "err"); });
  }

  function housekeeping() {
    // بيشتغل مرة كل يوم للنسخة الاحتياطية وكل أسبوع لإكسل الأسبوع،
    // حتى لو السيرفر المجدول ماشتغلش. الأخطاء بتتجاهل عشان ماتعطّلش الشغل.
    api("/rest/v1/rpc/maroor_backup_if_due", { method: "POST", body: {} }).catch(function () {});
    api("/rest/v1/rpc/maroor_weekly_if_due", { method: "POST", body: {} }).catch(function () {});
  }

  function loadAll() {
    return loadPrices().then(function () {
      return Promise.all([loadDashboard(), loadPending(), loadAccounts(true)]);
    });
  }

  /* ---------- مستني التأكيد ---------- */
  function renderPending() {
    var box = $("pendingList");
    if (!pendingRows.length) { box.innerHTML = '<p class="empty">مفيش حد مستني الموافقة.</p>'; return; }
    box.innerHTML = "";
    pendingRows.forEach(function (v) {
      var el = document.createElement("div");
      el.className = "pend";
      el.dataset.id = v.id;
      el.innerHTML =
        '<div class="head"><div style="flex:1"><div class="nm">' + esc(v.name) + '</div>' +
          '<div class="when">' + esc(M.fmtDate(v.created_at)) + " · " + esc(M.fmtTime(v.created_at)) + "</div>" +
          (v.phone ? '<div class="ph">' + esc(v.phone) + "</div>" : "") +
          '<div class="who">سجّلها: ' + esc(v.created_by_name || "—") + "</div>" +
        "</div></div>" +
        '<div class="actions">' +
          '<button class="btn small confirm-btn" type="button">موافقة</button>' +
          '<button class="btn small danger del-btn" type="button">مسح</button>' +
        "</div>";
      box.appendChild(el);
    });
  }

  $("pendingList").addEventListener("click", function (e) {
    var card = e.target.closest ? e.target.closest(".pend") : null;
    if (!card) return;
    var id = card.dataset.id;

    if (e.target.classList.contains("confirm-btn")) {
      e.target.disabled = true;
      api("/rest/v1/rpc/maroor_admin_approve", { method: "POST", body: { p_visit_id: id } })
        .then(function () { M.toast("تمت الموافقة وظهوره في قايمة الموظف", "ok"); return loadAll(); })
        .catch(function (err) { e.target.disabled = false; M.toast("التأكيد ماحصلش: " + err.message, "err"); });
    }

    if (e.target.classList.contains("del-btn")) {
      if (!confirm("متأكد إنك عايز تمسح التسجيل ده؟")) return;
      e.target.disabled = true;
      api("/rest/v1/rpc/maroor_admin_delete_visit", { method: "POST", body: { p_visit_id: id } })
        .then(function () { M.toast("تم المسح", "ok"); return loadAll(); })
        .catch(function (err) { e.target.disabled = false; M.toast("المسح ماحصلش: " + err.message, "err"); });
    }
  });

  /* ---------- إضافة معاملة يدوي ---------- */
  var addPicker = Picker($("addPicker"), {});

  $("addBtn").addEventListener("click", function () {
    var name = ($("addName").value || "").trim().replace(/\s+/g, " ");
    var phone = cleanPhone($("addPhone").value);
    var items = addPicker.value();
    if (name.length < 2) { M.toast("اكتب اسم العميل", "err"); $("addName").focus(); return; }
    if (phone.length < 7) { M.toast("اكتب رقم تليفون صح", "err"); $("addPhone").focus(); return; }
    if (!items.length) { M.toast("اختار خدمة واحدة على الأقل", "err"); return; }
    var btn = $("addBtn");
    btn.disabled = true;
    api("/rest/v1/rpc/maroor_admin_add_visit", { method: "POST", body: { p_name: name, p_phone: phone, p_items: items } })
      .then(function () {
        M.toast("تمت إضافة " + name, "ok");
        $("addName").value = ""; $("addPhone").value = "";
        addPicker.set({});
        return loadAll();
      })
      .catch(function (err) { M.toast("الإضافة ماحصلتش: " + err.message, "err"); })
      .then(function () { btn.disabled = false; });
  });

  /* ---------- الأسعار ---------- */
  function renderPrices() {
    var list = $("pricesList");
    if (!list) return;
    if (list.contains(document.activeElement)) return;
    var h = "";
    CFG.services.forEach(function (s) {
      h += '<div class="prow" data-service="' + s.id + '"><span class="pname">' + esc(s.label) + '</span>' +
        '<input type="number" class="price-in" inputmode="decimal" min="0" step="1" value="' + (prices[s.id] == null ? 0 : prices[s.id]) + '"></div>';
    });
    list.innerHTML = h;
  }

  $("savePricesBtn").addEventListener("click", function () {
    var items = $("pricesList").querySelectorAll(".prow");
    if (!items.length) return;
    var body = [];
    Array.prototype.forEach.call(items, function (row) {
      var val = row.querySelector("input").value;
      body.push({ service: row.dataset.service, price: val === "" ? 0 : Number(val), updated_at: new Date().toISOString() });
    });
    var btn = $("savePricesBtn");
    btn.disabled = true;
    api("/rest/v1/maroor_service_prices", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal", body: body })
      .then(function () {
        body.forEach(function (b) { prices[b.service] = b.price; });
        M.toast("تم حفظ الأسعار", "ok");
        return loadPending();
      })
      .catch(function (err) { M.toast("الحفظ ماحصلش: " + err.message, "err"); })
      .then(function () { btn.disabled = false; });
  });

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
        headers: { apikey: CFG.supabaseKey, Authorization: "Bearer " + t, "Content-Type": "application/json" },
        body: JSON.stringify({ password: v })
      }).then(function (r) {
        if (!r.ok) return r.text().then(function (txt) { throw new Error(txt.slice(0, 140)); });
        $("newLoginPass").value = ""; $("newLoginPass").type = "password";
        $("toggleNewLoginPass").textContent = "إظهار";
        M.toast("تم تغيير باسورد الدخول", "ok");
      });
    }).catch(function (err) { M.toast("ماحصلش التغيير: " + err.message, "err"); })
      .then(function () { btn.disabled = false; });
  });

  /* ---------- الموظفين ---------- */
  function loadStaff() {
    return api("/rest/v1/rpc/maroor_admin_staff_list", { method: "POST", body: {} }).then(function (rows) {
      var box = $("staffList");
      rows = rows || [];
      if (!rows.length) { box.innerHTML = '<p class="empty">مفيش موظفين لسه.</p>'; return; }
      var h = "";
      rows.forEach(function (s) {
        h += '<div class="staff" data-id="' + s.id + '">' +
          '<div class="head"><span class="avatar">' + esc(M.initials(s.full_name)) + "</span>" +
            '<span class="info"><span class="nm">' + esc(s.full_name) + '</span>' +
            '<span class="meta"><span class="chip">' + esc(s.username) + "</span>" +
            '<span class="chip ' + (s.active ? "" : "amber") + '">' + (s.active ? "شغال" : "موقوف") + "</span>" +
            (s.last_login_at ? "<span>" + esc(M.fmtDate(s.last_login_at)) + "</span>" : "") + "</span></span></div>" +
          '<div class="actions">' +
            '<button class="btn small ' + (s.active ? "danger" : "") + ' toggle-btn" type="button">' + (s.active ? "إيقاف" : "تشغيل") + "</button>" +
            '<button class="btn small secondary pass-btn" type="button">باسورد جديد</button>' +
          "</div></div>";
      });
      box.innerHTML = h;
    }).catch(function (e) { M.toast("مش قادر أجيب الموظفين: " + e.message, "err"); });
  }

  $("staffList").addEventListener("click", function (e) {
    var card = e.target.closest ? e.target.closest(".staff") : null;
    if (!card) return;
    var id = card.dataset.id;
    if (e.target.classList.contains("toggle-btn")) {
      var active = e.target.textContent.trim() === "إيقاف";
      e.target.disabled = true;
      api("/rest/v1/rpc/maroor_admin_staff_set_active", { method: "POST", body: { p_id: id, p_active: !active } })
        .then(function () { M.toast(!active ? "تم إيقاف الموظف" : "تم تشغيل الموظف", "ok"); return loadStaff(); })
        .catch(function (err) { e.target.disabled = false; M.toast("ماحصلش: " + err.message, "err"); });
    }
    if (e.target.classList.contains("pass-btn")) {
      var p = prompt("اكتب الباسورد الجديد للموظف (٦ حروف على الأقل):");
      if (!p) return;
      api("/rest/v1/rpc/maroor_admin_staff_set_password", { method: "POST", body: { p_id: id, p_password: p } })
        .then(function () { M.toast("تم تغيير الباسورد", "ok"); })
        .catch(function (err) { M.toast("ماحصلش: " + err.message, "err"); });
    }
  });

  $("stAddBtn").addEventListener("click", function () {
    var u = ($("stUser").value || "").trim();
    var n = ($("stName").value || "").trim();
    var ph = cleanPhone($("stPhone").value);
    var pw = ($("stPass").value || "").trim();
    if (u.length < 3) { M.toast("اسم المستخدم قصير", "err"); return; }
    if (n.length < 2) { M.toast("اكتب اسم الموظف", "err"); return; }
    if (pw.length < 6) { M.toast("الباسورد قصير (٦ حروف على الأقل)", "err"); return; }
    var btn = $("stAddBtn");
    btn.disabled = true;
    api("/rest/v1/rpc/maroor_admin_staff_create", { method: "POST", body: { p_username: u, p_full_name: n, p_password: pw, p_phone: ph } })
      .then(function () {
        M.toast("تمت إضافة الموظف " + n, "ok");
        $("stUser").value = ""; $("stName").value = ""; $("stPhone").value = ""; $("stPass").value = "";
        return loadStaff();
      })
      .catch(function (err) { M.toast("الإضافة ماحصلتش: " + err.message, "err"); })
      .then(function () { btn.disabled = false; });
  });

  /* ---------- حسابات العملاء ---------- */
  var accState = { q: "", offset: 0, limit: 50 };

  function accRowHtml(a) {
    var bal = Number(a.balance || 0);
    return '<button type="button" class="client" data-name="' + esc(a.name) + '">' +
      '<span class="avatar">' + esc(M.initials(a.name)) + "</span>" +
      '<span class="info"><span class="nm">' + esc(a.name) + "</span>" +
        '<span class="meta"><span class="chip">' + a.visits + " معاملة</span>" +
        (a.phone ? "<span>" + esc(a.phone) + "</span>" : "") +
        "<span>" + esc(M.fmtDate(a.last_at)) + "</span></span></span>" +
      '<span class="bal ' + (bal > 0 ? "due" : "ok") + '">' + money(bal) + "</span>" +
    "</button>";
  }

  var accAll = null;

  function buildAccRows(p, q) {
    var visits = p.visits || [], items = p.items || [], pays = p.payments || [], legacy = p.legacy || [];
    var iv = groupItems(items);
    var byVisit = {};
    pays.forEach(function (x) {
      if (!x.visit_id) return;
      var t = byVisit[x.visit_id] || (byVisit[x.visit_id] = { paid: 0, extra: 0, disc: 0 });
      if (x.kind === "payment") t.paid += Number(x.amount);
      else if (x.kind === "charge") t.extra += Number(x.amount);
      else t.disc += Number(x.amount);
    });
    var lgBy = {};
    legacy.forEach(function (l) { lgBy[M.normName(l.client_name)] = l; });
    var agg = {};
    visits.forEach(function (v) {
      var list = iv[v.id] || [];
      var k = M.normName(v.client_name);
      var c = agg[k] || (agg[k] = { name: v.client_name, phone: v.client_phone || "", visits: 0, owed: 0, paid: 0, last_at: v.created_at });
      if (v.client_phone) c.phone = v.client_phone;
      if (new Date(v.created_at) > new Date(c.last_at)) c.last_at = v.created_at;
      if (!list.length) return;   // عميل لسه من غير خدمات — يفضل ظاهر في القايمة
      var total = list.reduce(function (a, i) { return a + Number(i.price || 0); }, 0);
      var t = byVisit[v.id] || { paid: 0, extra: 0, disc: 0 };
      c.visits++;
      c.owed += total + t.extra - t.disc;
      c.paid += t.paid;
    });
    Object.keys(agg).forEach(function (k) {
      var c = agg[k];
      var lg = lgBy[k];
      if (lg) {
        if (lg.direction === "credit") c.paid += Number(lg.amount);
        else c.owed += Number(lg.amount);
      }
      c.balance = c.owed - c.paid;
    });
    var rows = Object.keys(agg).map(function (k) { return agg[k]; });
    if (q) {
      var qq = q.toLowerCase();
      rows = rows.filter(function (c) { return c.name.toLowerCase().indexOf(qq) >= 0 || (c.phone || "").indexOf(q) >= 0; });
    }
    rows.sort(function (a, b) { return new Date(b.last_at) - new Date(a.last_at); });
    return rows;
  }

  function loadAccounts(reset) {
    var box = $("accountsList");
    if (reset) box.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
    return api("/rest/v1/rpc/maroor_admin_export_all", { method: "POST", body: {} })
      .then(function (p) {
        accAll = p || {};
        // «مستحق على العملاء» = مجموع أرصدة العملاء زي ما هي في القايمة (بما فيها الحساب القديم)
        var all = buildAccRows(accAll, "");
        var total = all.reduce(function (a, c) { return a + Number(c.balance || 0); }, 0);
        if ($("statDue")) $("statDue").textContent = money(total);
        var rows = buildAccRows(accAll, accState.q);
        box.innerHTML = "";
        if (!rows.length) {
          box.innerHTML = '<p class="empty">' + (accState.q ? "مفيش عميل بالاسم دا." : "مفيش حسابات لسه.") + "</p>";
          return;
        }
        rows.slice(0, accState.limit).forEach(function (a) { box.insertAdjacentHTML("beforeend", accRowHtml(a)); });
        $("accMoreBar").classList.toggle("hidden", rows.length <= accState.limit);
      })
      .catch(function (e) { box.innerHTML = '<p class="empty">مش قادر أجيب الحسابات دلوقتي.</p>'; });
  }

  $("accMoreBtn").addEventListener("click", function () { accState.limit += 50; loadAccounts(true); });

  var accT = null;
  $("accSearch").addEventListener("input", function () {
    clearTimeout(accT);
    accT = setTimeout(function () { accState.q = ($("accSearch").value || "").trim(); loadAccounts(true); }, 300);
  });

  $("accountsList").addEventListener("click", function (e) {
    var el = e.target.closest ? e.target.closest(".client") : null;
    if (el) openAccount(el.dataset.name);
  });

  /* ---------- شيت حساب العميل ---------- */
  var accClient = null;
  var accBal = 0;
  var accPrices = {};      // أسعار العميل الخاصة (service -> price)

  function loadClientPrices(name) {
    return api("/rest/v1/rpc/maroor_admin_client_prices", { method: "POST", body: { p_name: name } })
      .then(function (r) { accPrices = r || {}; })
      .catch(function () { accPrices = {}; });
  }

  function openAccount(name) {
    api("/rest/v1/rpc/maroor_admin_client", { method: "POST", body: { p_name: name } })
      .then(function (d) {
        accClient = d || {};
        return loadClientPrices(name).then(function () {
          renderAccount();
          $("accBg").hidden = false;
          document.body.classList.add("locked");
        });
      })
      .catch(function (e) { M.toast("مش قادر أفتح الحساب: " + e.message, "err"); });
  }

  function closeAccount() {
    accClient = null;
    $("accBg").hidden = true;
    document.body.classList.remove("locked");
  }
  $("accClose").addEventListener("click", closeAccount);
  $("accBg").addEventListener("click", function (e) { if (e.target === $("accBg")) closeAccount(); });

  function visitRowHtml(v) {
    var items = v.items || [];
    var chips = items.map(function (i) {
      return '<span class="chip">' + esc(svcLabel(i.service)) + " · " + money(i.price) + "</span>";
    }).join("");
    var remain = Number(v.total) + Number(v.extra) - Number(v.disc) - Number(v.paid);
    return '<div class="tx" data-id="' + v.id + '">' +
      '<div class="tx-head"><span class="tx-date">' + esc(M.fmtDate(v.created_at)) + " · " + esc(M.fmtTime(v.created_at)) + "</span>" +
        '<span class="tx-total">' + money(v.total) + "</span></div>" +
      '<div class="tx-chips">' + (chips || '<span class="chip amber">مفيش خدمات</span>') + "</div>" +
      '<div class="tx-nums"><span>دفع: ' + money(v.paid) + "</span>" +
        (Number(v.extra) ? "<span>زيادة: " + money(v.extra) + "</span>" : "") +
        (Number(v.disc) ? "<span>نقصان: " + money(v.disc) + "</span>" : "") +
        '<span class="' + (remain > 0 ? "due" : "ok") + '">المتبقي: ' + money(remain) + "</span></div>" +
      '<div class="tx-actions">' +
        '<button class="btn small pay-btn" type="button">سداد</button>' +
        '<button class="btn small secondary edit-btn" type="button">تعديل الخدمات</button>' +
        '<button class="btn small danger delv-btn" type="button">مسح</button>' +
      "</div>" +
      '<div class="payform hidden">' +
        '<div class="payh">سجّل المبلغ المدفوع</div>' +
        '<select class="pk"><option value="payment">سداد (دفع)</option><option value="charge">زيادة عليه</option><option value="discount">نقصان</option></select>' +
        '<input class="pa" type="number" inputmode="decimal" min="0" step="1" placeholder="المبلغ المدفوع">' +
        '<input class="pn" type="text" placeholder="ملاحظة (اختياري)">' +
        '<div class="payprev"></div>' +
        '<button class="btn small pay-save" type="button">حفظ</button>' +
      "</div>" +
      '<div class="editslot hidden"></div>' +
    "</div>";
  }

  function legacyCardHtml(lg) {
    var val = lg
      ? '<div class="lg-v">' + (lg.direction === "credit" ? "له " : "عليه ") + "<b>" + money(lg.amount) + "</b>" +
        '<span class="hint"> · ' + esc(M.fmtDate(lg.updated_at)) + "</span></div>"
      : '<div class="lg-v hint">مفيش حساب قديم مسجل للعميل ده</div>';
    return '<div class="lgcard">' +
      '<div class="lg-h"><span class="dot" style="background:#7c3aed"></span> حساب قديم ' +
        '<span class="hint">(اختياري · منفصل عن حساب الأبلكيشن)</span></div>' + val +
      '<div class="lg-form">' +
        '<input class="lg-a" type="number" inputmode="decimal" min="0" step="1" placeholder="المبلغ">' +
        '<select class="lg-d"><option value="owed">عليه فلوس</option><option value="credit">له فلوس</option></select>' +
        '<input class="lg-n" type="text" placeholder="ملاحظة (اختياري)">' +
        '<button class="btn small lg-save" type="button">حفظ الحساب القديم</button>' +
        (lg ? '<button class="btn small danger lg-clear" type="button">مسح</button>' : "") +
      "</div></div>";
  }

  function n2(n) { return Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function dt2(iso) {
    if (!iso) return "—";
    var d = new Date(iso);
    return d.getFullYear() + "/" + String(d.getMonth() + 1).padStart(2, "0") + "/" + String(d.getDate()).padStart(2, "0") +
      " " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }
  function dOnly(iso) { return iso ? dt2(iso).split(" ")[0] : "—"; }

  function stmtRows(d) {
    var rows = [];
    var lg = d.legacy;
    var firstAt = (d.visits && d.visits.length) ? d.visits[0].created_at : null;
    if (lg && Number(lg.amount) > 0) {
      rows.push({ ts: lg.updated_at || firstAt || new Date().toISOString(), label: "قديم", note: lg.note || "",
        owed: lg.direction === "credit" ? 0 : Number(lg.amount),
        paid: lg.direction === "credit" ? Number(lg.amount) : 0, old: true });
    }
    (d.visits || []).forEach(function (v) {
      var items = v.items || [];
      if (!items.length) return;
      var by = {};
      items.forEach(function (i) { by[i.service] = (by[i.service] || 0) + 1; });
      var order = CFG.services.map(function (x) { return x.id; });
      var parts = Object.keys(by).sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); })
        .map(function (k) { return svcLabel(k) + (by[k] > 1 ? " ×" + by[k] : ""); });
      // سطر الخدمات بس — الزيادة والخصم ليهم سطور لوحدهم تحت (كانوا بيتحسبوا مرتين)
      rows.push({ ts: v.created_at, label: parts.join(" + "), note: "",
        owed: Number(v.total || 0), paid: 0, vid: v.id });
    });
    (d.payments || []).forEach(function (p) {
      if (p.kind === "payment") rows.push({ ts: p.created_at, label: "دفعة", note: p.note || "", owed: 0, paid: Number(p.amount), pid: p.id });
      else if (p.kind === "charge") rows.push({ ts: p.created_at, label: "زيادة", note: p.note || "", owed: Number(p.amount), paid: 0, pid: p.id });
      else rows.push({ ts: p.created_at, label: "خصم", note: p.note || "", owed: 0, paid: Number(p.amount), pid: p.id });
    });
    rows.sort(function (a, b) {
      if (a.old && !b.old) return -1;
      if (b.old && !a.old) return 1;
      return new Date(a.ts) - new Date(b.ts);
    });
    return rows;
  }

  function stmtTotals(rows) {
    var owed = 0, paid = 0;
    rows.forEach(function (r) { owed += r.owed; paid += r.paid; });
    return { owed: owed, paid: paid, balance: owed - paid };
  }

  function stmtHeadHtml(d, rows) {
    var firstAt = (d.visits && d.visits.length) ? d.visits[0].created_at : (rows.length ? rows[0].ts : null);
    return '<div class="st-hd">' +
      '<div><span>اسم الحساب</span><b>' + esc(d.name || "—") + '</b></div>' +
      '<div><span>تاريخ فتح الحساب</span><b>' + esc(dOnly(firstAt)) + '</b></div>' +
      '<div><span>الرقم</span><b>' + esc(d.phone || "—") + '</b></div>' +
      '</div>';
  }

  function clientPricesHtml() {
    var rows = CFG.services.map(function (sv) {
      var own = accPrices[sv.id];
      var g = prices[sv.id] == null ? 0 : prices[sv.id];
      return '<div class="cp-row" data-service="' + sv.id + '">' +
        '<span class="cp-name">' + esc(sv.label) + '</span>' +
        '<input class="cp-in" type="number" inputmode="decimal" min="0" step="1" placeholder="' + g + '" value="' +
          (own == null ? "" : Number(own)) + '">' +
        (own == null ? "" : '<span class="cp-badge">خاص</span>') +
        '</div>';
    }).join("");
    return '<details class="cp-card"><summary>أسعار العميل <span class="hint">(اختياري · مش بتعمل أي فلوس على العميل)</span></summary>' +
      '<p class="hint">حط سعر الخدمة للعميل ده. لو سيبتها فاضية بيتحسب بسعر المكتب اللي في تاب «الأسعار». الأسعار دي بتتطبق على الخدمات اللي تتسجل من هنا ورايح.</p>' +
      rows +
      '<button class="btn small cp-save" type="button">حفظ أسعار العميل</button></details>';
  }

  function renderAccount() {
    var d = accClient;
    if (!d) return;
    var rows = stmtRows(d), t = stmtTotals(rows);
    accBal = t.balance;
    $("accAv").textContent = M.initials(d.name || "؟");
    $("accName").textContent = d.name || "—";
    $("accSub").textContent = (d.phone ? d.phone + " · " : "") + rows.length + " حركة";

    var h = stmtHeadHtml(d, rows);
    h += clientPricesHtml();
    h += '<div class="st-pay">' +
      '<input id="qPayAmt" type="number" inputmode="decimal" min="0" step="1" placeholder="مبلغ الدفعة">' +
      '<input id="qPayNote" type="text" placeholder="ملاحظة (اختياري)">' +
      '<button class="btn small qpay-save" type="button">تسجيل دفعة</button></div>';

    var run = 0;
    h += '<table class="stmt"><thead><tr><th>م</th><th>التاريخ</th><th>تفاصيل</th><th>عليه (مدين)</th><th>له (دائن)</th><th>الرصيد</th></tr></thead><tbody>';
    rows.forEach(function (r, i) {
      run += r.owed - r.paid;
      h += '<tr><td>' + (i + 1) + '</td><td class="dt" dir="ltr">' + esc(dt2(r.ts).split(" ")[0]) + "<br>" + esc(dt2(r.ts).split(" ")[1] || "") + '</td>' +
        '<td class="d">' + esc(r.label) + (r.note ? '<span class="nt"> · ' + esc(r.note) + '</span>' : '') + '</td>' +
        '<td>' + (r.owed ? n2(r.owed) : ".00") + '</td><td>' + (r.paid ? n2(r.paid) : ".00") + '</td>' +
        '<td class="' + (run > 0 ? "due" : "ok") + '">' + n2(Math.abs(run)) + (run < 0 ? ' <span class="nt">له</span>' : "") + '</td></tr>';
    });
    if (!rows.length) h += '<tr><td colspan="6" class="empty">مفيش حركات لسه.</td></tr>';
    h += '</tbody><tfoot><tr><th colspan="3">إجمالي العمليات</th><th>' + n2(t.owed) + '</th><th>' + n2(t.paid) + '</th><th></th></tr></tfoot></table>';

    h += '<div class="st-bal">الرصيد الحالي: <b class="' + (t.balance > 0 ? "due" : "ok") + '">' +
      (t.balance > 0 ? "عليه (مدين) " : (t.balance < 0 ? "له (دائن) " : "متساوي ")) + n2(Math.abs(t.balance)) + '</b></div>';

    h += '<div class="bar"><button class="btn secondary st-xlsx" type="button">إكسل كشف الحساب</button>' +
      '<button class="btn secondary st-print" type="button">طباعة / PDF</button></div>';

    h += '<details class="st-more"><summary>تعديل المعاملات والحساب القديم</summary>';
    h += legacyCardHtml(d.legacy);
    h += '<div class="txlist">';
    (d.visits || []).forEach(function (v) { h += visitRowHtml(v); });
    h += '</div></details>';

    $("accBody").innerHTML = h;
  }

  function statementSheet(d) {
    var rows = stmtRows(d), t = stmtTotals(rows), run = 0;
    var out = [];
    out.push([{ v: "اسم الحساب", b: true }, d.name || "", "", "", "", ""]);
    out.push([{ v: "تاريخ فتح الحساب", b: true }, dOnly((d.visits && d.visits.length) ? d.visits[0].created_at : (rows.length ? rows[0].ts : null)), "", "", "", ""]);
    out.push([{ v: "الرقم", b: true }, d.phone || "", "", "", "", ""]);
    out.push([]);
    out.push(hdr(["م", "التاريخ", "تفاصيل", "عليه (مدين)", "له (دائن)", "الرصيد"]));
    rows.forEach(function (r, i) {
      run += r.owed - r.paid;
      out.push([i + 1, dt2(r.ts), r.label + (r.note ? " - " + r.note : ""), r.owed || "", r.paid || "", run]);
    });
    out.push([]);
    out.push([{ v: "إجمالي العمليات", b: true }, "", "", { v: t.owed, b: true }, { v: t.paid, b: true }, ""]);
    out.push([{ v: "الرصيد الحالي", b: true },
      t.balance > 0 ? "عليه (مدين)" : (t.balance < 0 ? "له (دائن)" : "متساوي"), "", "", "", Math.abs(t.balance)]);
    var wb = window.MaroorXlsx.build([{ name: "كشف الحساب", rows: out, cols: [6, 18, 40, 14, 14, 14], freeze: 5 }]);
    saveBlob(wb, "كشف-حساب-" + (d.name || "عميل") + "-" + today() + ".xlsx");
  }

  function printStatement(d) {
    var rows = stmtRows(d), t = stmtTotals(rows), run = 0;
    var h = '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>كشف حساب</title>' +
      '<style>body{font-family:Cairo,Arial,sans-serif;padding:16px;color:#12201d}' +
      'h1{font-size:18px;margin:0 0 8px}.hd{font-size:13px;line-height:2;margin-bottom:10px}' +
      '.hd b{display:inline-block;min-width:130px}' +
      'table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #8a8a8a;padding:5px 6px;text-align:center}' +
      'th{background:#e6f2ef}td.d{text-align:right}tfoot th{background:#f1f1f1}' +
      '.tot{margin-top:12px;font-size:14px;font-weight:700}@page{size:A4;margin:12mm}</style></head><body>';
    h += '<h1>كشف حساب</h1><div class="hd">' +
      '<div><b>اسم الحساب:</b> ' + esc(d.name || "") + '</div>' +
      '<div><b>تاريخ فتح الحساب:</b> ' + esc(dOnly((d.visits && d.visits.length) ? d.visits[0].created_at : (rows.length ? rows[0].ts : null))) + '</div>' +
      '<div><b>الرقم:</b> ' + esc(d.phone || "—") + '</div><div><b>العنوان:</b></div></div>';
    h += '<table><thead><tr><th>م</th><th>التاريخ</th><th>تفاصيل</th><th>عليه (مدين)</th><th>له (دائن)</th><th>الرصيد</th></tr></thead><tbody>';
    rows.forEach(function (r, i) {
      run += r.owed - r.paid;
      h += '<tr><td>' + (i + 1) + '</td><td>' + esc(dt2(r.ts)) + '</td><td class="d">' + esc(r.label + (r.note ? " - " + r.note : "")) +
        '</td><td>' + (r.owed ? n2(r.owed) : ".00") + '</td><td>' + (r.paid ? n2(r.paid) : ".00") + '</td><td>' + n2(run) + '</td></tr>';
    });
    h += '</tbody><tfoot><tr><th colspan="3">إجمالي العمليات</th><th>' + n2(t.owed) + '</th><th>' + n2(t.paid) + '</th><th></th></tr></tfoot></table>';
    h += '<div class="tot">الرصيد الحالي: ' + (t.balance > 0 ? "عليه (مدين)" : (t.balance < 0 ? "له (دائن)" : "متساوي")) + ' = ' + n2(Math.abs(t.balance)) + '</div>';
    h += '</body></html>';
    var w = window.open("", "_blank");
    if (!w) { M.toast("المتصفح منع فتح نافذة الطباعة", "err"); return; }
    w.document.write(h); w.document.close(); w.focus();
    setTimeout(function () { w.print(); }, 500);
  }

  function reloadAccount() {
    if (!accClient || !accClient.name) return Promise.resolve();
    var nm = accClient.name;
    return api("/rest/v1/rpc/maroor_admin_client", { method: "POST", body: { p_name: nm } })
      .then(function (d) {
        accClient = d || {};
        renderAccount();
        return Promise.all([loadDashboard(), loadAccounts(true)]);
      });
  }

  function payPreview(tx) {
    var form = tx.querySelector(".payform");
    if (!form) return;
    var box = form.querySelector(".payprev");
    if (!box) return;
    var amount = Number(form.querySelector(".pa").value || 0);
    var kind = form.querySelector(".pk").value;
    if (!amount || amount <= 0) {
      box.innerHTML = '<span class="hint">اكتب المبلغ وهتشوف المتبقي بعد العملية هنا</span>';
      return;
    }
    var after = kind === "charge" ? accBal + amount : accBal - amount;
    var shown = after < 0 ? 0 : after;
    var label = kind === "payment" ? "بعد الدفعة" : (kind === "charge" ? "بعد الزيادة" : "بعد النقصان");
    var html = "<span>المتبقي على العميل " + label + ': <b class="' + (shown > 0 ? "due" : "ok") + '">' + money(shown) + "</b></span>";
    if (kind === "payment" && amount > accBal && accBal > 0) {
      html += '<span class="hint">دفعة أكبر من المتبقي بـ ' + money(amount - accBal) + "</span>";
    }
    if (after < 0) html += '<span class="hint">يبقى ليه ' + money(-after) + "</span>";
    if (after === 0) html += '<span class="hint">الحساب هيتقفل بالكامل</span>';
    box.innerHTML = html;
  }

  $("accBody").addEventListener("input", function (e) {
    var tx = e.target.closest ? e.target.closest(".tx") : null;
    if (tx && e.target.classList.contains("pa")) payPreview(tx);
  });

  $("accBody").addEventListener("change", function (e) {
    var tx = e.target.closest ? e.target.closest(".tx") : null;
    if (tx && e.target.classList.contains("pk")) payPreview(tx);
  });

  $("accBody").addEventListener("click", function (e) {
    if (e.target.classList.contains("qpay-save")) {
      var amt = Number($("qPayAmt").value);
      var nt = $("qPayNote").value;
      if (!amt || amt <= 0) { M.toast("اكتب مبلغ الدفعة", "err"); return; }
      var vs = accClient.visits || [];
      if (!vs.length) { M.toast("العميل ملوش معاملة لسه", "err"); return; }
      e.target.disabled = true;
      api("/rest/v1/rpc/maroor_admin_payment", { method: "POST",
        body: { p_visit_id: vs[0].id, p_client_name: accClient.name, p_kind: "payment", p_amount: amt, p_note: nt } })
        .then(function () { M.toast("تم تسجيل الدفعة", "ok"); return reloadAccount().then(function () { return loadAccounts(true); }); })
        .catch(function (err) { e.target.disabled = false; M.toast("ماحصلش: " + err.message, "err"); });
      return;
    }
    if (e.target.classList.contains("cp-save")) {
      var items = [];
      [].forEach.call($("accBody").querySelectorAll(".cp-row"), function (r) {
        var v = (r.querySelector(".cp-in").value || "").trim();
        items.push({ service: r.dataset.service, price: v === "" ? "" : Number(v) });
      });
      e.target.disabled = true;
      api("/rest/v1/rpc/maroor_admin_set_client_prices", { method: "POST", body: { p_name: accClient.name, p_items: items } })
        .then(function () { return loadClientPrices(accClient.name); })
        .then(function () { renderAccount(); M.toast("تم حفظ أسعار " + accClient.name, "ok"); })
        .catch(function (err) { M.toast("مش قادر أحفظ الأسعار: " + err.message, "err"); })
        .then(function () { e.target.disabled = false; });
      return;
    }
    if (e.target.classList.contains("st-xlsx")) { statementSheet(accClient); return; }
    if (e.target.classList.contains("st-print")) { printStatement(accClient); return; }
    if (e.target.classList.contains("lg-save") || e.target.classList.contains("lg-clear")) {
      var card = e.target.closest(".lgcard");
      var clearing = e.target.classList.contains("lg-clear");
      var amount = clearing ? 0 : Number(card.querySelector(".lg-a").value);
      var dir = card.querySelector(".lg-d").value;
      var note = card.querySelector(".lg-n").value;
      if (!clearing && (!amount || amount <= 0)) { M.toast("اكتب مبلغ الحساب القديم", "err"); return; }
      e.target.disabled = true;
      api("/rest/v1/rpc/maroor_admin_legacy_set", { method: "POST",
        body: { p_client_name: accClient.name, p_amount: amount, p_direction: dir, p_note: note } })
        .then(function () {
          M.toast(clearing ? "تم مسح الحساب القديم" : "تم حفظ الحساب القديم", "ok");
          return reloadAccount();
        })
        .catch(function (err) { e.target.disabled = false; M.toast("ماحصلش: " + err.message, "err"); });
      return;
    }

    var tx = e.target.closest ? e.target.closest(".tx") : null;

    if (e.target.classList.contains("pay-btn") && tx) {
      var pf = tx.querySelector(".payform");
      var es = tx.querySelector(".editslot");
      var opening = pf.classList.contains("hidden");
      if (es) { es.classList.add("hidden"); es.innerHTML = ""; }
      pf.classList.toggle("hidden", !opening);
      if (opening) {
        payPreview(tx);
        var pa = pf.querySelector(".pa");
        if (pa && window.innerWidth > 480) setTimeout(function () { pa.focus(); }, 60);
      }
      return;
    }

    if (e.target.classList.contains("pay-save") && tx) {
      var form = tx.querySelector(".payform");
      var amount = Number(form.querySelector(".pa").value);
      var kind = form.querySelector(".pk").value;
      var note = form.querySelector(".pn").value;
      if (!amount || amount <= 0) { M.toast("اكتب المبلغ", "err"); return; }
      e.target.disabled = true;
      api("/rest/v1/rpc/maroor_admin_payment", {
        method: "POST",
        body: { p_visit_id: tx.dataset.id, p_client_name: accClient.name, p_kind: kind, p_amount: amount, p_note: note }
      }).then(function () {
        M.toast(kind === "payment" ? "تم تسجيل السداد" : "تم تسجيل التعديل", "ok");
        return reloadAccount().then(function () { return loadAccounts(true); });
      }).catch(function (err) { e.target.disabled = false; M.toast("ماحصلش: " + err.message, "err"); });
      return;
    }

    if (e.target.classList.contains("edit-btn") && tx) {
      var slot = tx.querySelector(".editslot");
      var pf2 = tx.querySelector(".payform");
      if (pf2) pf2.classList.add("hidden");
      if (!slot.classList.contains("hidden")) { slot.classList.add("hidden"); slot.innerHTML = ""; return; }
      var v = (accClient.visits || []).filter(function (x) { return x.id === tx.dataset.id; })[0];
      slot.classList.remove("hidden");
      slot.innerHTML = '<div class="editslot-in"><div class="picker-slot"></div>' +
        '<button class="btn small save-edit" type="button">حفظ التعديل</button></div>';
      var p = Picker(slot.querySelector(".picker-slot"), {});
      p.set((v && v.items) || []);
      slot._picker = p;
      return;
    }

    if (e.target.classList.contains("save-edit") && tx) {
      var slot2 = tx.querySelector(".editslot");
      var items = slot2._picker.value();
      if (!items.length) { M.toast("اختار خدمة واحدة على الأقل", "err"); return; }
      e.target.disabled = true;
      api("/rest/v1/rpc/maroor_admin_confirm", { method: "POST", body: { p_visit_id: tx.dataset.id, p_items: items } })
        .then(function () { M.toast("تم الحفظ", "ok"); return reloadAccount().then(function () { return loadAccounts(true); }); })
        .catch(function (err) { e.target.disabled = false; M.toast("الحفظ ماحصلش: " + err.message, "err"); });
      return;
    }

    if (e.target.classList.contains("delv-btn") && tx) {
      if (!confirm("متأكد إنك عايز تمسح المعاملة دي؟")) return;
      api("/rest/v1/rpc/maroor_admin_delete_visit", { method: "POST", body: { p_visit_id: tx.dataset.id } })
        .then(function () { M.toast("تم المسح", "ok"); return reloadAccount().then(function () { return loadAccounts(true); }); })
        .catch(function (err) { M.toast("المسح ماحصلش: " + err.message, "err"); });
      return;
    }

    if (e.target.classList.contains("delp-btn")) {
      var row = e.target.closest(".lrow");
      if (!row) return;
      api("/rest/v1/rpc/maroor_admin_delete_payment", { method: "POST", body: { p_id: row.dataset.id } })
        .then(function () { M.toast("تم المسح", "ok"); return reloadAccount(); })
        .catch(function (err) { M.toast("المسح ماحصلش: " + err.message, "err"); });
    }
  });

  /* ---------- الموظف: تسجيل عميل وقايمته ---------- */
  $("empAddBtn").addEventListener("click", function () {
    var name = ($("empName").value || "").trim().replace(/\s+/g, " ");
    var phone = cleanPhone($("empPhone").value);
    if (name.length < 2) { M.toast("اكتب اسم العميل", "err"); $("empName").focus(); return; }
    if (phone.length < 7) { M.toast("اكتب رقم تليفون صح", "err"); $("empPhone").focus(); return; }
    var btn = $("empAddBtn");
    btn.disabled = true;
    api("/rest/v1/rpc/maroor_staff_add", { method: "POST", body: { p_name: name, p_phone: phone } })
      .then(function () {
        M.toast("تم تسجيل " + name + " — مستني تأكيد المدير", "ok");
        $("empName").value = ""; $("empPhone").value = "";
      })
      .catch(function (e) { M.toast("ماحصلش التسجيل: " + e.message, "err"); })
      .then(function () { btn.disabled = false; });
  });

  var empState = { q: "", offset: 0 };

  function loadEmp(reset) {
    if (reset) { empState.offset = 0; }
    return api("/rest/v1/rpc/maroor_staff_list", {
      method: "POST",
      body: { p_search: empState.q, p_offset: empState.offset, p_limit: 20 }
    }).then(function (r) {
      var rows = (r && r.rows) || [];
      var box = $("empList");
      if (reset) box.innerHTML = "";
      rows.forEach(function (v) {
        var chips = (v.items || []).map(function (i) { return '<span class="chip">' + esc(svcLabel(i.service)) + "</span>"; }).join("");
        box.insertAdjacentHTML("beforeend",
          '<div class="client static">' +
            '<span class="avatar">' + esc(M.initials(v.name)) + "</span>" +
            '<span class="info"><span class="nm">' + esc(v.name) + "</span>" +
              '<span class="meta"><span class="chip ' + (v.status === "confirmed" ? "" : "amber") + '">' +
                (v.status === "confirmed" ? "متأكد" : "مستني") + "</span>" + chips +
                "<span>" + esc(M.fmtDate(v.created_at)) + "</span></span></span>" +
          "</div>");
      });
      empState.offset += rows.length;
      $("empMoreBar").classList.toggle("hidden", rows.length < 20);
      if (reset && !rows.length) box.innerHTML = '<p class="empty">لسه مسجلتش عملاء.</p>';
    }).catch(function (e) { M.toast("مش قادر أجيب القايمة: " + e.message, "err"); });
  }

  $("empMoreBtn").addEventListener("click", function () { loadEmp(false); });
  var empT = null;
  $("empSearch").addEventListener("input", function () {
    clearTimeout(empT);
    empT = setTimeout(function () { empState.q = ($("empSearch").value || "").trim(); loadEmp(true); }, 300);
  });

  /* ---------- الإكسل ---------- */
  function shortDate(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0") + "/" + d.getFullYear();
  }
  function hdr(arr) { return { cells: arr.map(function (x) { return { v: x, b: true }; }) }; }
  function saveBlob(blob, filename) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function groupItems(items) {
    var m = {};
    (items || []).forEach(function (i) { (m[i.visit_id] = m[i.visit_id] || []).push(i); });
    return m;
  }
  function byClientPayments(pays) {
    var m = {};
    (pays || []).forEach(function (p) {
      var k = M.normName(p.client_name);
      var c = m[k] || (m[k] = { paid: 0, extra: 0, disc: 0, name: p.client_name });
      if (p.kind === "payment") c.paid += Number(p.amount);
      else if (p.kind === "charge") c.extra += Number(p.amount);
      else c.disc += Number(p.amount);
    });
    return m;
  }

  function legacySheet(legacy) {
    var rows = [hdr(["م", "العميل", "النوع", "المبلغ (ج.م)", "التاريخ"])];
    var owed = 0, credit = 0;
    (legacy || []).forEach(function (l, i) {
      var isCredit = l.direction === "credit";
      if (isCredit) credit += Number(l.amount); else owed += Number(l.amount);
      rows.push([i + 1, l.client_name, isCredit ? "له فلوس" : "عليه فلوس", Number(l.amount), shortDate(l.updated_at)]);
    });
    if (!(legacy || []).length) rows.push(["", "مفيش حسابات قديمة مسجلة", "", "", ""]);
    rows.push([]);
    rows.push([{ v: "إجمالي اللي عليهم", b: true }, "", "", { v: owed, b: true }, ""]);
    rows.push([{ v: "إجمالي اللي لهم", b: true }, "", "", { v: credit, b: true }, ""]);
    return rows;
  }

  function buildWeekly(p) {
    var visits = p.visits || [], items = p.items || [], pays = p.payments || [];
    var iv = groupItems(items);
    var cp = byClientPayments(pays);
    var legacy = p.legacy || [];
    var lgBy = {};
    var tLegOwed = 0, tLegCredit = 0;
    legacy.forEach(function (l) {
      lgBy[M.normName(l.client_name)] = l;
      if (l.direction === "credit") tLegCredit += Number(l.amount); else tLegOwed += Number(l.amount);
    });
    var clients = {};

    var r1 = [hdr(["م", "العميل", "التليفون", "التاريخ", "الخدمة", "السعر (ج.م)"])];
    var n = 0, grand = 0;
    visits.slice().sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); }).forEach(function (v) {
      var k = M.normName(v.client_name);
      var c = clients[k] || (clients[k] = { name: v.client_name, phone: v.client_phone || "", visits: 0, svc: {}, charges: 0 });
      c.visits++;
      if (v.client_phone) c.phone = v.client_phone;
      (iv[v.id] || []).forEach(function (i) {
        n++; grand += Number(i.price || 0);
        c.charges += Number(i.price || 0);
        c.svc[i.service] = (c.svc[i.service] || 0) + 1;
        r1.push([n, v.client_name, v.client_phone || "", shortDate(v.created_at), svcLabel(i.service), Number(i.price || 0)]);
      });
    });
    r1.push([]);
    r1.push(["", { v: "إجمالي الأسبوع", b: true }, "", "", "", { v: grand, b: true }]);

    var head2 = ["العميل", "التليفون", "عدد المعاملات"];
    CFG.services.forEach(function (s) { head2.push(s.label); });
    head2 = head2.concat(["إجمالي عليه", "دفع", "المتبقي", "حساب قديم"]);
    var r2 = [hdr(head2)];
    var tSvc = {}, tCharges = 0, tPaid = 0;
    Object.keys(clients).forEach(function (k) {
      var c = clients[k], pay = cp[k] || { paid: 0, extra: 0, disc: 0 };
      var due = c.charges + pay.extra - pay.disc;
      var row = [c.name, c.phone, c.visits];
      CFG.services.forEach(function (s) { var v = c.svc[s.id] || 0; row.push(v); tSvc[s.id] = (tSvc[s.id] || 0) + v; });
      row.push(due, pay.paid, due - pay.paid);
      var lg = lgBy[k];
      row.push(lg ? (lg.direction === "credit" ? "له " : "عليه ") + Number(lg.amount) : "");
      tCharges += due; tPaid += pay.paid;
      r2.push(row);
    });

    var r3 = [hdr(["الخدمة", "عدد المعاملات", "الإجمالي (ج.م)"])];
    var tot = 0;
    CFG.services.forEach(function (s) {
      var cnt = tSvc[s.id] || 0;
      var amt = 0;
      visits.forEach(function (v) { (iv[v.id] || []).forEach(function (i) { if (i.service === s.id) amt += Number(i.price || 0); }); });
      tot += amt;
      r3.push([s.label, cnt, amt]);
    });
    r3.push([]);
    r3.push([{ v: "إجمالي الأسبوع", b: true }, { v: n, b: true }, { v: tot, b: true }]);
    r3.push([{ v: "إجمالي اللي ليك بره (متبقي على العملاء)", b: true }, "", { v: tCharges - tPaid, b: true }]);
    r3.push([{ v: "إجمالي اللي دخل لك (مسدد)", b: true }, "", { v: tPaid, b: true }]);
    r3.push([]);
    r3.push([{ v: "إجمالي الحساب القديم (عليه)", b: true }, "", { v: tLegOwed, b: true }]);
    r3.push([{ v: "إجمالي الحساب القديم (له)", b: true }, "", { v: tLegCredit, b: true }]);

    var r4 = legacySheet(legacy);
    var wb = window.MaroorXlsx.build([
      { name: "معاملات الأسبوع", rows: r1, cols: [6, 26, 16, 14, 24, 14], freeze: 1 },
      { name: "ملخص العملاء", rows: r2, cols: [26, 16, 12, 11, 13, 11, 12, 12, 12, 11, 14, 12, 13, 14], freeze: 1 },
      { name: "الحساب القديم", rows: r4, cols: [6, 26, 14, 14, 14], freeze: 1 },
      { name: "الإجماليات", rows: r3, cols: [34, 16, 20], freeze: 1 }
    ]);
    saveBlob(wb, "اكسل-الأسبوع-" + (p.week_end ? String(p.week_end).slice(0, 10) : today()) + ".xlsx");
  }

  function buildPayments(p) {
    var visits = p.visits || [], items = p.items || [], pays = p.payments || [];
    var iv = groupItems(items);
    var payByVisit = {};
    pays.forEach(function (x) {
      if (!x.visit_id) return;
      var t = payByVisit[x.visit_id] || (payByVisit[x.visit_id] = { paid: 0, extra: 0, disc: 0 });
      if (x.kind === "payment") t.paid += Number(x.amount);
      else if (x.kind === "charge") t.extra += Number(x.amount);
      else t.disc += Number(x.amount);
    });

    var legacy = p.legacy || [];
    var lgBy = {};
    var tLegOwed = 0, tLegCredit = 0;
    legacy.forEach(function (l) {
      lgBy[M.normName(l.client_name)] = l;
      if (l.direction === "credit") tLegCredit += Number(l.amount); else tLegOwed += Number(l.amount);
    });

    var r1 = [hdr(["م", "العميل", "التليفون", "التاريخ", "الخدمات", "السعر", "دفع", "زيادة", "نقصان", "المتبقي", "الحالة"])];
    var clients = {};
    var n = 0, gTotal = 0, gPaid = 0, gDue = 0;

    visits.slice().sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); }).forEach(function (v) {
      var list = iv[v.id] || [];
      var total = list.reduce(function (a, i) { return a + Number(i.price || 0); }, 0);
      var t = payByVisit[v.id] || { paid: 0, extra: 0, disc: 0 };
      var remain = total + t.extra - t.disc - t.paid;
      var k = M.normName(v.client_name);
      var c = clients[k] || (clients[k] = { name: v.client_name, phone: v.client_phone || "", count: 0, total: 0, paid: 0, extra: 0, disc: 0 });
      c.count++; c.total += total; c.paid += t.paid; c.extra += t.extra; c.disc += t.disc;
      if (v.client_phone) c.phone = v.client_phone;
      n++; gTotal += total; gPaid += t.paid; gDue += remain;
      r1.push([n, v.client_name, v.client_phone || "",
        shortDate(v.created_at),
        list.map(function (i) { return svcLabel(i.service); }).join(" + "),
        total, t.paid, t.extra || "", t.disc || "", remain,
        v.status === "confirmed" ? "مؤكد" : "مستني"]);
    });

    var r2 = [hdr(["العميل", "التليفون", "عدد المعاملات", "إجمالي عليه", "دفع", "زيادة", "نقصان", "المتبقي", "حساب قديم"])];
    Object.keys(clients).forEach(function (k) {
      var c = clients[k];
      var due = c.total + c.extra - c.disc;
      var lg = lgBy[k];
      r2.push([c.name, c.phone, c.count, due, c.paid, c.extra, c.disc, due - c.paid,
        lg ? (lg.direction === "credit" ? "له " : "عليه ") + Number(lg.amount) : ""]);
    });

    var r3 = [hdr(["البند", "القيمة (ج.م)"])];
    r3.push(["إجمالي المعاملات المؤكدة", gTotal]);
    r3.push(["إجمالي اللي دخل (مسدد)", gPaid]);
    r3.push(["إجمالي اللي ليك بره (متبقي)", gDue]);
    r3.push([]);
    r3.push([{ v: "عدد المعاملات", b: true }, { v: n, b: true }]);
    r3.push([{ v: "عدد العملاء", b: true }, { v: Object.keys(clients).length, b: true }]);
    r3.push([]);
    r3.push([{ v: "إجمالي الحساب القديم (عليه)", b: true }, { v: tLegOwed, b: true }]);
    r3.push([{ v: "إجمالي الحساب القديم (له)", b: true }, { v: tLegCredit, b: true }]);

    var r4 = legacySheet(legacy);
    var wb = window.MaroorXlsx.build([
      { name: "السداد", rows: r1, cols: [6, 24, 16, 13, 34, 12, 11, 11, 11, 12, 10], freeze: 1 },
      { name: "حساب كل عميل", rows: r2, cols: [26, 16, 12, 14, 12, 11, 11, 13, 14], freeze: 1 },
      { name: "الحساب القديم", rows: r4, cols: [6, 26, 14, 14, 14], freeze: 1 },
      { name: "الإجماليات", rows: r3, cols: [34, 18], freeze: 1 }
    ]);
    saveBlob(wb, "اكسل-السداد-" + today() + ".xlsx");
  }

  /* ---------- التقارير ---------- */
  function loadReports() {
    api("/rest/v1/rpc/maroor_admin_weekly_list", { method: "POST", body: {} }).then(function (rows) {
      var box = $("weeklyList");
      rows = rows || [];
      if (!rows.length) { box.innerHTML = '<p class="empty">مفيش ملفات أسبوعية لسه — دوس «توليد ملف الأسبوع الحالي».</p>'; return; }
      var h = "";
      rows.forEach(function (w) {
        h += '<div class="rep" data-id="' + w.id + '"><span class="info"><span class="nm">أسبوع ' +
          esc(M.fmtDate(w.week_end)) + '</span><span class="meta">من ' + esc(M.fmtDate(w.week_start)) +
          '</span></span><button class="btn small dl-week" type="button">تحميل</button></div>';
      });
      box.innerHTML = h;
    }).catch(function (e) { M.toast("مش قادر أجيب ملفات الأسبوع: " + e.message, "err"); });

    api("/rest/v1/rpc/maroor_admin_backups_list", { method: "POST", body: {} }).then(function (rows) {
      var box = $("backupList");
      rows = rows || [];
      if (!rows.length) { box.innerHTML = '<p class="empty">مفيش نسخ احتياطية لسه.</p>'; return; }
      var h = "";
      rows.slice(0, 20).forEach(function (b) {
        h += '<div class="rep" data-id="' + b.id + '"><span class="info"><span class="nm">' +
          esc(M.fmtDate(b.created_at)) + " · " + esc(M.fmtTime(b.created_at)) + "</span>" +
          '<span class="meta">' + (b.kind === "manual" ? "يدوية" : "تلقائية") + " · " + (b.clients_count || 0) +
          " معاملة · " + (b.payments_count || 0) + ' سداد</span></span>' +
          '<button class="btn small dl-backup" type="button">تحميل</button></div>';
      });
      box.innerHTML = h;
    }).catch(function () {});
  }

  $("weeklyList").addEventListener("click", function (e) {
    var row = e.target.closest ? e.target.closest(".rep") : null;
    if (!row || !e.target.classList.contains("dl-week")) return;
    e.target.disabled = true;
    api("/rest/v1/rpc/maroor_admin_weekly_payload", { method: "POST", body: { p_id: row.dataset.id } })
      .then(function () { return api("/rest/v1/rpc/maroor_admin_export_all", { method: "POST", body: {} }); })
      .then(function (all) { buildSummary(all || {}); })
      .catch(function (err) { M.toast("التحميل ماحصلش: " + err.message, "err"); })
      .then(function () { e.target.disabled = false; });
  });

  $("weeklyNowBtn").addEventListener("click", function () {
    var btn = $("weeklyNowBtn");
    btn.disabled = true;
    api("/rest/v1/rpc/maroor_weekly_now", { method: "POST", body: {} })
      .then(function () { M.toast("اتولّد ملف الأسبوع", "ok"); loadReports(); })
      .catch(function (e) { M.toast("ماحصلش: " + e.message, "err"); })
      .then(function () { btn.disabled = false; });
  });

  $("payExcelBtn").addEventListener("click", function () {
    var btn = $("payExcelBtn");
    btn.disabled = true;
    api("/rest/v1/rpc/maroor_admin_export_all", { method: "POST", body: {} })
      .then(function (p) { buildPayments(p || {}); M.toast("تم تحميل إكسل السداد", "ok"); })
      .catch(function (e) { M.toast("ماحصلش: " + e.message, "err"); })
      .then(function () { btn.disabled = false; });
  });

  $("backupList").addEventListener("click", function (e) {
    var row = e.target.closest ? e.target.closest(".rep") : null;
    if (!row || !e.target.classList.contains("dl-backup")) return;
    e.target.disabled = true;
    api("/rest/v1/rpc/maroor_admin_backup_payload", { method: "POST", body: { p_id: Number(row.dataset.id) } })
      .then(function (p) {
        var blob = new Blob([JSON.stringify(p, null, 1)], { type: "application/json" });
        saveBlob(blob, "نسخة-احتياطية-" + today() + ".json");
      })
      .catch(function (err) { M.toast("التحميل ماحصلش: " + err.message, "err"); })
      .then(function () { e.target.disabled = false; });
  });

  $("backupNowBtn").addEventListener("click", function () {
    var btn = $("backupNowBtn");
    btn.disabled = true;
    api("/rest/v1/rpc/maroor_backup_now", { method: "POST", body: { p_kind: "manual" } })
      .then(function () { M.toast("تم أخذ نسخة احتياطية", "ok"); loadReports(); })
      .catch(function (e) { M.toast("ماحصلش: " + e.message, "err"); })
      .then(function () { btn.disabled = false; });
  });

  /* ---------- الحساب القديم ---------- */
  var lgState = { q: "", name: "" };

  function loadLegacyList() {
    var box = $("lgList");
    box.innerHTML = '<div class="skeleton"></div>';
    api("/rest/v1/rpc/maroor_admin_accounts", { method: "POST", body: { p_search: lgState.q, p_offset: 0, p_limit: 30 } })
      .then(function (r) {
        var rows = (r && r.rows) || [];
        if (!rows.length) { box.innerHTML = '<p class="empty">مفيش عميل بالاسم دا.</p>'; return; }
        box.innerHTML = rows.map(function (a) {
          return '<button type="button" class="client lg-pick" data-name="' + esc(a.name) + '">' +
            '<span class="avatar">' + esc(M.initials(a.name)) + '</span>' +
            '<span class="info"><span class="nm">' + esc(a.name) + '</span>' +
            '<span class="meta">' + (a.phone ? esc(a.phone) : "—") + '</span></span>' +
            '<span class="chev">' + window.MAROOR_ICONS.chev + '</span></button>';
        }).join("");
      }).catch(function () { box.innerHTML = '<p class="empty">مش قادر أجيب العملاء دلوقتي.</p>'; });
  }

  var lgT = null;
  $("lgSearch").addEventListener("input", function () {
    clearTimeout(lgT);
    lgT = setTimeout(function () { lgState.q = ($("lgSearch").value || "").trim(); loadLegacyList(); }, 300);
  });

  $("lgList").addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest(".lg-pick") : null;
    if (!b) return;
    lgState.name = b.dataset.name;
    $("lgWho").textContent = lgState.name;
    $("lgAmt").value = ""; $("lgNote").value = "";
    $("lgForm").classList.remove("hidden");
    $("lgAmt").focus();
  });

  $("lgSave").addEventListener("click", function () {
    var amt = Number($("lgAmt").value);
    if (!lgState.name) { M.toast("اختار العميل الأول", "err"); return; }
    if (!amt || amt <= 0) { M.toast("اكتب المبلغ", "err"); return; }
    var btn = $("lgSave"); btn.disabled = true;
    api("/rest/v1/rpc/maroor_admin_legacy_set", { method: "POST",
      body: { p_client_name: lgState.name, p_amount: amt, p_direction: "owed", p_note: $("lgNote").value } })
      .then(function () {
        M.toast("تم حفظ الحساب القديم لـ " + lgState.name, "ok");
        $("lgForm").classList.add("hidden");
        return loadAccounts(true);
      })
      .catch(function (e) { M.toast("ماحصلش: " + e.message, "err"); })
      .then(function () { btn.disabled = false; });
  });

  /* ---------- سجل الحساب وملخص العملاء ---------- */
  function byDate(a, b) { return new Date(a.created_at || a.ts) - new Date(b.created_at || b.ts); }

  function buildLedger(p) {
    var visits = p.visits || [], items = p.items || [], pays = p.payments || [], legacy = p.legacy || [];
    var iv = groupItems(items);
    var rows = [];
    rows.push([{ v: "سجل الحساب — كل العمليات والدفعات وحساب كل عميل", b: true }, "", "", "", "", "", ""]);
    rows.push([]);
    rows.push([{ v: "العمليات", b: true }, "", "", "", "", "", ""]);
    rows.push(hdr(["م", "التاريخ", "الاسم", "الخدمة", "العدد", "السعر", "الإجمالي"]));
    var n = 0, gOwed = 0, clientAgg = {};
    visits.slice().sort(byDate).forEach(function (v) {
      var list = iv[v.id] || [];
      if (!list.length) return;
      var by = {};
      list.forEach(function (i) {
        var k = i.service;
        by[k] = by[k] || { q: 0, p: Number(i.price || 0) };
        by[k].q++;
      });
      Object.keys(by).forEach(function (k) {
        n++;
        var line = by[k].q * by[k].p;
        gOwed += line;
        rows.push([n, shortDate(v.created_at), v.client_name, svcLabel(k), by[k].q, by[k].p, line]);
        var ck = M.normName(v.client_name);
        var c = clientAgg[ck] || (clientAgg[ck] = { name: v.client_name, phone: v.client_phone || "", count: 0, owed: 0, paid: 0, svc: {} });
        c.count++;
        c.owed += line;
        c.svc[k] = (c.svc[k] || 0) + by[k].q;
        if (v.client_phone) c.phone = v.client_phone;
      });
    });
    rows.push([]);
    rows.push([{ v: "إجمالي العمليات", b: true }, "", "", "", "", "", { v: gOwed, b: true }]);
    rows.push([]);
    rows.push([{ v: "الدفعات", b: true }, "", "", "", "", "", ""]);
    rows.push(hdr(["م", "التاريخ", "الاسم", "المبلغ", "ملاحظات", "", ""]));
    var m = 0, gPaid = 0;
    pays.slice().sort(byDate).forEach(function (x) {
      if (x.kind !== "payment") return;
      m++;
      gPaid += Number(x.amount);
      rows.push([m, shortDate(x.created_at), x.client_name, Number(x.amount), x.note || "", "", ""]);
      var ck = M.normName(x.client_name);
      var c = clientAgg[ck] || (clientAgg[ck] = { name: x.client_name, phone: "", count: 0, owed: 0, paid: 0, svc: {} });
      c.paid += Number(x.amount);
    });
    rows.push([]);
    rows.push([{ v: "إجمالي الدفعات", b: true }, "", "", { v: gPaid, b: true }, "", "", ""]);
    rows.push([]);
    rows.push([{ v: "الحساب لكل عميل", b: true }, "", "", "", "", "", ""]);
    rows.push(hdr(["م", "العميل", "التليفون", "عدد العمليات", "عليه", "له (دفعات)", "الباقي"]));
    var lgBy = {};
    legacy.forEach(function (l) { lgBy[M.normName(l.client_name)] = l; });
    var i2 = 0, tOwed = 0, tPaid = 0;
    Object.keys(clientAgg).sort().forEach(function (k) {
      var c = clientAgg[k];
      var lg = lgBy[k];
      var lgOwed = lg && lg.direction !== "credit" ? Number(lg.amount) : 0;
      var lgCredit = lg && lg.direction === "credit" ? Number(lg.amount) : 0;
      var owed = c.owed + lgOwed;
      var paid = c.paid + lgCredit;
      i2++; tOwed += owed; tPaid += paid;
      rows.push([i2, c.name, c.phone, c.count, owed, paid, owed - paid]);
    });
    rows.push([]);
    rows.push([{ v: "إجمالي الكل", b: true }, "", "", "", { v: tOwed, b: true }, { v: tPaid, b: true }, { v: tOwed - tPaid, b: true }]);
    var wb = window.MaroorXlsx.build([{ name: "سجل الحساب", rows: rows, cols: [6, 13, 26, 18, 10, 11, 12] }]);
    saveBlob(wb, "سجل-الحساب-" + today() + ".xlsx");
  }

  var AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

  /* الأسبوع اللي خلص: من خميس لخميس (لحد الأربع اللي قبله) */
  function weekRange() {
    var now = new Date();
    var end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var back = (end.getDay() - 4 + 7) % 7;          // 4 = الخميس
    end.setDate(end.getDate() - back);              // خميس 00:00 (نهاية الأسبوع)
    var start = new Date(end.getTime());
    start.setDate(start.getDate() - 7);
    var wed = new Date(end.getTime());
    wed.setDate(wed.getDate() - 1);
    function f(d) { return d.getDate() + " " + AR_MONTHS[d.getMonth()]; }
    return {
      from: start,
      to: end,
      label: "الأسبوع من الخميس " + f(start) + " إلى الأربعاء " + f(wed) + " " + wed.getFullYear()
    };
  }

  function weeklyTable(p, r) {
    var from = r.from.getTime(), to = r.to.getTime();
    var iv = groupItems(p.items || []);
    var agg = {};
    function slot(name) {
      var k = M.normName(name);
      return agg[k] || (agg[k] = { name: name, count: 0, work: 0, paid: 0 });
    }
    (p.visits || []).forEach(function (v) {
      var t = new Date(v.created_at).getTime();
      if (!(t >= from && t < to)) return;
      var list = iv[v.id] || [];
      if (!list.length) return;
      var c = slot(v.client_name);
      c.count++;
      list.forEach(function (i) { c.work += Number(i.price || 0); });
    });
    (p.payments || []).forEach(function (x) {
      var t = new Date(x.created_at).getTime();
      if (!(t >= from && t < to)) return;
      var c = slot(x.client_name);
      if (x.kind === "charge") c.work += Number(x.amount);
      else c.paid += Number(x.amount);
    });
    var head = ["م", "العميل", "عدد المعاملات", "قيمة الأعمال", "الدفعات", "صافي الأسبوع"];
    var rows = [head];
    var i = 0, tw = 0, tp = 0;
    Object.keys(agg).sort().forEach(function (k) {
      var c = agg[k];
      i++;
      rows.push([i, c.name, c.count, c.work, c.paid, c.work - c.paid]);
      tw += c.work; tp += c.paid;
    });
    rows.push(["إجمالي الأسبوع", "", i, tw, tp, tw - tp]);
    return rows;
  }

  function buildSummary(p, auto, noDownload) {
    var visits = p.visits || [], items = p.items || [], pays = p.payments || [], legacy = p.legacy || [];
    var iv = groupItems(items);
    var svcIds = CFG.services.map(function (x) { return x.id; });
    var agg = {};
    function slot(name, phone) {
      var k = M.normName(name);
      var c = agg[k] || (agg[k] = { name: name, phone: phone || "", count: 0, owed: 0, paid: 0, svc: {} });
      if (phone) c.phone = phone;
      return c;
    }
    visits.slice().sort(byDate).forEach(function (v) {
      var list = iv[v.id] || [];
      if (!list.length) return;
      var c = slot(v.client_name, v.client_phone);
      c.count++;
      list.forEach(function (i) {
        c.owed += Number(i.price || 0);
        c.svc[i.service] = (c.svc[i.service] || 0) + 1;
      });
    });
    pays.forEach(function (x) {
      var c = slot(x.client_name, "");
      if (x.kind === "payment") c.paid += Number(x.amount);
      else if (x.kind === "charge") c.owed += Number(x.amount);
      else c.paid += Number(x.amount);
    });
    var lgBy = {};
    legacy.forEach(function (l) { lgBy[M.normName(l.client_name)] = l; });
    Object.keys(lgBy).forEach(function (k) {
      var l = lgBy[k];
      var c = slot(l.client_name, "");
      if (l.direction === "credit") c.paid += Number(l.amount); else c.owed += Number(l.amount);
    });

    var head = ["م", "العميل", "التليفون", "عدد المعاملات"];
    svcIds.forEach(function (id) { head.push(svcLabel(id)); });
    head.push("إجمالي عليه", "دفعاته", "الصافي");
    var plain = [head];
    var rows = [hdr(head)];
    var i = 0, tOwed = 0, tPaid = 0;
    Object.keys(agg).sort().forEach(function (k) {
      var c = agg[k];
      i++;
      var row = [i, c.name, c.phone, c.count];
      svcIds.forEach(function (id) { row.push(c.svc[id] || ""); });
      row.push(c.owed, c.paid, c.owed - c.paid);
      tOwed += c.owed; tPaid += c.paid;
      rows.push(row);
      plain.push(row);
    });
    plain.push(["إجمالي الكل", "", "", i].concat(svcIds.map(function () { return ""; }), [tOwed, tPaid, tOwed - tPaid]));
    rows.push([]);
    var tot = [{ v: "إجمالي الكل", b: true }, "", "", { v: i, b: true }];
    svcIds.forEach(function () { tot.push(""); });
    tot.push({ v: tOwed, b: true }, { v: tPaid, b: true }, { v: tOwed - tPaid, b: true });
    rows.push(tot);
    var cols = [6, 26, 15, 12];
    svcIds.forEach(function () { cols.push(11); });
    cols.push(13, 12, 13);
    var wk = weekRange();
    var title = "ملخص العملاء — " + wk.label + " · الأرقام تراكمية من أول التشغيل";
    var titled = [[{ v: title, b: true }]].concat(rows);
    var weekly = weeklyTable(p, wk);
    if (!noDownload) {
      var wb = window.MaroorXlsx.build([
        { name: "ملخص العملاء", rows: titled, cols: cols, freeze: 2 },
        { name: "حركة الأسبوع", rows: weekly, cols: [6, 26, 14, 14, 14, 14], freeze: 1 }
      ]);
      saveBlob(wb, "ملخص-العملاء-" + today() + ".xlsx");
    }
    return { clients: i, owed: tOwed, paid: tPaid, table: plain, period: wk.label, weekly: weekly };
  }

  /* للاستخدام الآلي (مهمة الخميس): نفس أرقام الملف بدون تحميل */
  window.MaroorSummaryTable = function () {
    return api("/rest/v1/rpc/maroor_admin_export_all", { method: "POST", body: {} })
      .then(function (p) { return buildSummary(p || {}, true, true); });
  };

  /* ---------- ملخص العميلات الأسبوعي: يتولّد أول ما اللوحة تتفتح بعد خميس 12 بالليل ---------- */
  function lastThursdayMidnight() {
    var n = new Date();
    var d = new Date(n.getFullYear(), n.getMonth(), n.getDate());
    var diff = (d.getDay() - 4 + 7) % 7;   // 4 = الخميس
    d.setDate(d.getDate() - diff);
    return d.getTime();
  }

  function maybeWeeklySummary() {
    if (role !== "manager") return;
    var b = lastThursdayMidnight();
    var last = Number(localStorage.getItem("maroor_weekly_summary") || 0);
    if (last >= b) return;
    api("/rest/v1/rpc/maroor_admin_export_all", { method: "POST", body: {} })
      .then(function (p) {
        var r = buildSummary(p || {}, true) || {};
        localStorage.setItem("maroor_weekly_summary", String(b));
        M.toast("ملخص الأسبوع نزل لوحده (" + (r.clients || 0) + " عميل)", "ok");
      })
      .catch(function () { /* مش مشكلة، الزر اليدوي موجود */ });
  }

  $("ledgerBtn").addEventListener("click", function () {
    var b = $("ledgerBtn"); b.disabled = true;
    api("/rest/v1/rpc/maroor_admin_export_all", { method: "POST", body: {} })
      .then(function (p) { buildLedger(p || {}); M.toast("تم تحميل سجل الحساب", "ok"); })
      .catch(function (e) { M.toast("ماحصلش: " + e.message, "err"); })
      .then(function () { b.disabled = false; });
  });

  $("summaryBtn").addEventListener("click", function () {
    var b = $("summaryBtn"); b.disabled = true;
    api("/rest/v1/rpc/maroor_admin_export_all", { method: "POST", body: {} })
      .then(function (p) { buildSummary(p || {}); M.toast("تم تحميل ملخص العملاء", "ok"); })
      .catch(function (e) { M.toast("ماحصلش: " + e.message, "err"); })
      .then(function () { b.disabled = false; });
  });

  /* ---------- الدخول والخروج ---------- */
  $("loginBtn").addEventListener("click", function () { login().catch(function () {}); });
  $("loginPass").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); $("loginBtn").click(); } });
  $("loginUser").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); $("loginPass").focus(); } });
  $("logoutBtn").addEventListener("click", logout);
  $("refreshBtn").addEventListener("click", function () {
    M.toast("بيتحدث…");
    if (role === "manager") loadAll().then(function () { M.toast("تم التحديث", "ok"); });
    else loadEmp(true);
  });

  /* ---------- بدء ---------- */
  $("loginLogo").innerHTML = window.MAROOR_ICONS.road;
  $("appLogo").innerHTML = window.MAROOR_ICONS.road;
  $("accSearchIco").innerHTML = window.MAROOR_ICONS.search;
  $("empSearchIco").innerHTML = window.MAROOR_ICONS.search;
  if ($("lgSearchIco")) $("lgSearchIco").innerHTML = window.MAROOR_ICONS.search;

  if (loadSession()) {
    if (session.mode === "manager") {
      role = "manager";
      token().then(function () { showApp(); })
        .catch(function () { saveSession(null); showLogin(); });
    } else {
      M.api("/rest/v1/rpc/maroor_staff_me", { method: "POST", body: { p_token: session.token } })
        .then(function (me) {
          if (!me) { saveSession(null); showLogin(); return; }
          role = "employee"; session.full_name = me.full_name; showApp();
        })
        .catch(function () { saveSession(null); showLogin(); });
    }
  } else {
    showLogin();
  }

  setInterval(function () {
    if ($("appView").classList.contains("hidden") || document.visibilityState !== "visible") return;
    if (role === "manager") { loadDashboard(); loadPending(); }
  }, 60000);
})();
