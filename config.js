/* إعدادات الموقع — عدّل من هنا بس */
window.MAROOR_CONFIG = {
  officeName: "مكتب المرور",
  tagline: "تسجيل خدمات المرور",

  /* قاعدة البيانات (Supabase) */
  supabaseUrl: "https://hrmdlhxdswdoyovbocsq.supabase.co",
  supabaseKey: "sb_publishable_CBZB8GeEny_fHUPHmk2Blw_sN6UmS3U",

  /* حساب المدير — الباسورد بس هو اللي بيتكتب في صفحة الإدارة */
  adminEmail: "admin@maroor.app",

  /* الخدمات الستة بالترتيب */
  services: [
    { id: "transfer_public",    label: "نقل عادي",         icon: "car" },
    { id: "transfer_weight",    label: "نقل وزن أو عام",   icon: "truck" },
    { id: "transfer_guarantor", label: "نقل ضامن",         icon: "shield" },
    { id: "renew_normal",       label: "تجديد عادي",       icon: "doc" },
    { id: "renew_weight",       label: "تجديد وزن",        icon: "docTruck" },
    { id: "renew_user",         label: "مستخدم",           icon: "user" }
  ]
};
