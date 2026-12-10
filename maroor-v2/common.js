/* ===== أدوات مشتركة ===== */
(function () {
  var CFG = window.MAROOR_CONFIG;

  window.Maroor = {
    cfg: CFG,

    /* نداء REST على Supabase */
    api: function (path, opts) {
      opts = opts || {};
      var headers = {
        "apikey": CFG.supabaseKey,
        "Content-Type": "application/json"
      };
      if (opts.token) headers["Authorization"] = "Bearer " + opts.token;
      else headers["Authorization"] = "Bearer " + CFG.supabaseKey;
      if (opts.prefer) headers["Prefer"] = opts.prefer;

      return fetch(CFG.supabaseUrl + path, {
        method: opts.method || "GET",
        headers: headers,
        body: opts.body ? JSON.stringify(opts.body) : undefined
      }).then(function (res) {
        if (res.status === 204) return null;
        return res.text().then(function (t) {
          var data = null;
          if (t) { try { data = JSON.parse(t); } catch (e) { data = t; } }
          if (!res.ok) {
            var msg = (data && (data.message || data.error_description || data.error || data.hint)) || ("خطأ " + res.status);
            var err = new Error(msg);
            err.status = res.status;
            throw err;
          }
          return data;
        });
      });
    },

    serviceLabel: function (id) {
      for (var i = 0; i < CFG.services.length; i++) {
        if (CFG.services[i].id === id) return CFG.services[i].label;
      }
      return id || "";
    },

    serviceIcon: function (id) {
      for (var i = 0; i < CFG.services.length; i++) {
        if (CFG.services[i].id === id) return CFG.services[i].icon;
      }
      return "doc";
    },

    /* تاريخ بالعربي بأرقام إنجليزية */
    fmtDate: function (iso) {
      if (!iso) return "";
      var d = new Date(iso);
      if (isNaN(d.getTime())) return "";
      try {
        return d.toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "long", year: "numeric" });
      } catch (e) {
        return d.toISOString().slice(0, 10);
      }
    },

    fmtTime: function (iso) {
      if (!iso) return "";
      var d = new Date(iso);
      if (isNaN(d.getTime())) return "";
      try {
        return d.toLocaleTimeString("ar-EG-u-nu-latn", { hour: "2-digit", minute: "2-digit" });
      } catch (e) {
        return "";
      }
    },

    money: function (n) {
      var v = Number(n || 0);
      var s = v.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
      return s + " ج.م";
    },

    /* توحيد الاسم للمقارنة: نفس الاسم = نفس العميل */
    normName: function (s) {
      return String(s == null ? "" : s)
        .replace(/[\u0640\u064B-\u0652\u0670]/g, "")
        .replace(/[أإآٱ]/g, "ا")
        .replace(/ى/g, "ي")
        .replace(/ة/g, "ه")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
    },

    initials: function (name) {
      var parts = String(name || "").trim().split(/\s+/);
      if (!parts[0]) return "؟";
      return parts[0].charAt(0);
    },

    toast: function (msg, kind) {
      var el = document.getElementById("toast");
      if (!el) return;
      el.textContent = msg;
      el.className = "toast show " + (kind || "");
      clearTimeout(el._t);
      el._t = setTimeout(function () { el.className = "toast " + (kind || ""); }, 3200);
    }
  };
})();
