/* إعدادات الموقع — عدّل من هنا بس */
window.MAROOR_CONFIG = {
  officeName: "مكتب المرور",
  tagline: "تسجيل خدمات المرور",

  /* قاعدة البيانات (Supabase) */
  supabaseUrl: "https://hrmdlhxdswdoyovbocsq.supabase.co",
  supabaseKey: "sb_publishable_CBZB8GeEny_fHUPHmk2Blw_sN6UmS3U",

  /* حساب الأدمن — الباسورد بس هو اللي بيتكتب في صفحة الإدارة */
  adminEmail: "admin@maroor.app",

  /* الخدمات بالترتيب */
  services: [
    { id: "transfer_public", label: "نقل ملكية عام",      icon: "car" },
    { id: "transfer_weight", label: "نقل ملكية وزن أو عام", icon: "truck" },
    { id: "renew_normal",    label: "تجديد استمارة عادية",  icon: "doc" },
    { id: "renew_weight",    label: "تجديد استمارة وزن أو عام", icon: "docTruck" }
  ]
};
