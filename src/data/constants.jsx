import { OR_IMPORTED_BRANDS, OR_IMPORTED_MODELS } from '../orCatalogData';

export const INITIAL_CURRENCIES = {
  EGP: { code: 'EGP', symbol: 'ج.م', name: 'جنيه مصري', rateFromBase: 1 },
  SAR: { code: 'SAR', symbol: 'ر.س', name: 'ريال سعودي', rateFromBase: 0.075 },
  AED: { code: 'AED', symbol: 'د.إ', name: 'درهم إماراتي', rateFromBase: 0.073 },
  USD: { code: 'USD', symbol: '$', name: 'دولار أمريكي', rateFromBase: 0.020 },
  EUR: { code: 'EUR', symbol: '€', name: 'يورو أوروبي', rateFromBase: 0.0185 }
};

export const INITIAL_GROUPS = [
  {
    id: 'grp_default',
    name: 'المجموعة الأساسية (قطاعي وزوار)',
    currency: 'EGP',
    modifierType: 'none', // 'none' | 'percentage' | 'flat'
    modifierValue: 0,
    deliveryFeeBase: 75,
    isDefault: true,
    description: 'الأسعار الافتراضية للزوار غير المسجلين ومحلات التجزئة العادية'
  },
  {
    id: 'grp_wholesale_a',
    name: 'تجار الجملة - فئة A',
    currency: 'EGP',
    modifierType: 'percentage',
    modifierValue: -14,
    deliveryFeeBase: 50,
    isDefault: false,
    description: 'خصم خاص 14% للعملاء المميزين والتجار المعتمدين + شحن مخفض'
  },
  {
    id: 'grp_vip_flat',
    name: 'موزعين معتمدين VIP',
    currency: 'EGP',
    modifierType: 'flat',
    modifierValue: -250,
    deliveryFeeBase: 0,
    isDefault: false,
    description: 'خصم ثابت 250 ج.م على القطع + توصيل مجاني وأولوية حجز النواقص'
  },
  {
    id: 'grp_export_sar',
    name: 'تجار التصدير والخليج (SAR)',
    currency: 'SAR',
    modifierType: 'percentage',
    modifierValue: -10,
    deliveryFeeBase: 250,
    isDefault: false,
    description: 'تسعير مباشر بالريال السعودي شامل خصم التصدير 10% وشحن دولي'
  }
];

export const INITIAL_BRANDS = ['Apple', 'Samsung', 'Xiaomi', 'Honor', 'Oppo', 'Realme', 'Vivo', 'Infinix', 'Huawei', ...OR_IMPORTED_BRANDS];

export const INITIAL_AUTO_TEMPLATES = [
  {
    id: 'tpl_1',
    skuPrefix: 'SCR-ORG',
    category: 'شاشات كاملة',
    namePattern: 'شاشة {model} أصلية توكيل (Service Pack)',
    qualityGrade: 'أصلي توكيل Service Pack',
    colors: ['أسود', 'أبيض'],
    warrantyText: 'ضمان تجربة ومعاينة 14 يوم بحالته الأصلية',
    imageKey: 'screen',
    defaultStock: 10,
    lowStockThreshold: 4,
    maxOrderQty: 5,
    costPrice: 4200,
    basePrice: 5200,
    enabled: true
  },
  {
    id: 'tpl_2',
    skuPrefix: 'SCR-OLED',
    category: 'شاشات كاملة',
    namePattern: 'شاشة {model} أوليد (Soft OLED)',
    qualityGrade: 'أوليد OLED',
    colors: ['أسود'],
    warrantyText: 'ضمان 30 يوم ضد عيوب الصناعة بشرط سلامة الفلاتة والختم',
    imageKey: 'screen',
    defaultStock: 15,
    lowStockThreshold: 5,
    maxOrderQty: 8,
    costPrice: 2100,
    basePrice: 2750,
    enabled: true
  },
  {
    id: 'tpl_3',
    skuPrefix: 'SCR-INC',
    category: 'شاشات كاملة',
    namePattern: 'شاشة {model} إن سيل اقتصادية (In-Cell)',
    qualityGrade: 'إن سيل In-Cell',
    colors: ['أسود'],
    warrantyText: 'ضمان معاينة وتجربة المنتج قبل الاستخدام',
    imageKey: 'screen',
    defaultStock: 25,
    lowStockThreshold: 6,
    maxOrderQty: 15,
    costPrice: 950,
    basePrice: 1350,
    enabled: true
  },
  {
    id: 'tpl_4',
    skuPrefix: 'BAT-ORG',
    category: 'بطاريات',
    namePattern: 'بطارية {model} أصلية سعة قياسية 100%',
    qualityGrade: 'أصلي توكيل Service Pack',
    colors: ['قياسي'],
    warrantyText: 'ضمان 6 شهور استبدال فوري ضد الانتفاخ أو التسريب',
    imageKey: 'battery',
    defaultStock: 20,
    lowStockThreshold: 5,
    maxOrderQty: 10,
    costPrice: 680,
    basePrice: 950,
    enabled: true
  },
  {
    id: 'tpl_5',
    skuPrefix: 'FLX-CHG',
    category: 'فلاتات وبورد شحن',
    namePattern: 'بوردة / فلاتة شحن {model} أصلية بالمايك وآي سي الشحن السريع',
    qualityGrade: 'أصلي توكيل Service Pack',
    colors: ['أصلي'],
    warrantyText: 'ضمان 14 يوم بدون آثار لحام كاوية',
    imageKey: 'flex',
    defaultStock: 30,
    lowStockThreshold: 8,
    maxOrderQty: 15,
    costPrice: 290,
    basePrice: 450,
    enabled: true
  },
  {
    id: 'tpl_6',
    skuPrefix: 'CAM-REAR',
    category: 'كاميرات',
    namePattern: 'كاميرا خلفية أساسية {model} أصلية خلع',
    qualityGrade: 'خلع أصلي Pulled',
    colors: ['قياسي'],
    warrantyText: 'ضمان تجربة 7 أيام بالختم المائي',
    imageKey: 'camera',
    defaultStock: 6,
    lowStockThreshold: 3,
    maxOrderQty: 3,
    costPrice: 1800,
    basePrice: 2400,
    enabled: true
  },
  {
    id: 'tpl_7',
    skuPrefix: 'BCK-GLS',
    category: 'ظهر وشاسيه وبصمة',
    namePattern: 'ظهر زجاجي / غطاء بطارية {model} أصلي بعدسات الكاميرا',
    qualityGrade: 'أوليد OLED',
    colors: ['أسود', 'أبيض', 'تيتانيوم / أزرق'],
    warrantyText: 'ضمان مطابقة الألوان والمقاس',
    imageKey: 'screen',
    defaultStock: 18,
    lowStockThreshold: 5,
    maxOrderQty: 10,
    costPrice: 350,
    basePrice: 550,
    enabled: true
  }
];

export const INITIAL_MODELS = [
  { id: 'mdl_15pm', brand: 'Apple', name: 'iPhone 15 Pro Max', aliases: 'ايفون 15 برو ماكس 15pm A2849 A3105 A3106', image: "/images/defaults/default-part-1-48077b0033.jpg" },
  { id: 'mdl_13', brand: 'Apple', name: 'iPhone 13 / 13 Pro', aliases: 'ايفون 13 عادي برو A2633 A2482 13pro', image: "/images/defaults/default-part-2-20b69335bb.jpg" },
  { id: 'mdl_s24u', brand: 'Samsung', name: 'Samsung Galaxy S24 Ultra', aliases: 'سامسونج الترا اس 24 s24u SM-S928B', image: "/images/defaults/default-part-3-2f422e92bc.jpg" },
  { id: 'mdl_rn13', brand: 'Xiaomi', name: 'Redmi Note 13 Pro 5G', aliases: 'ريدمي نوت 13 برو شاومي 2312DRA50G', image: "/images/defaults/default-part-1-48077b0033.jpg" },
  { id: 'mdl_a54', brand: 'Samsung', name: 'Samsung Galaxy A54 5G', aliases: 'سامسونج ايه 54 SM-A546B a54', image: "/images/defaults/default-part-4-3b86afecd1.jpg" }
, ...OR_IMPORTED_MODELS
];

export const INITIAL_PROMO_CODES = [
  {
    id: 'prm_spin_freeship',
    code: 'SPIN-FREESHIP',
    type: 'free_delivery',
    value: 100,
    maxDiscountCap: 0,
    minOrderAmount: 0,
    usageLimit: 5000,
    usedCount: 0,
    expiryDate: '2027-12-31',
    description: 'هدية عجلة الحظ: شحن مجاني بالكامل لأول طلب لك!',
    active: true
  },
  {
    id: 'prm_spin_5off',
    code: 'SPIN-5OFF',
    type: 'percentage',
    value: 5,
    maxDiscountCap: 250,
    minOrderAmount: 0,
    usageLimit: 5000,
    usedCount: 0,
    expiryDate: '2027-12-31',
    description: 'هدية عجلة الحظ: خصم 5% فوري على طلبك الأول!',
    active: true
  },
  {
    id: 'prm_spin_gift',
    code: 'SPIN-GIFT',
    type: 'fixed',
    value: 65,
    maxDiscountCap: 65,
    minOrderAmount: 250,
    usageLimit: 5000,
    usedCount: 0,
    expiryDate: '2027-12-31',
    description: 'هدية عجلة الحظ: منتج إضافي مجاني (خصم فوري 65 ج.م)!',
    active: true
  },
  {
    id: 'prm_spin_50egp',
    code: 'SPIN-50EGP',
    type: 'fixed',
    value: 50,
    maxDiscountCap: 50,
    minOrderAmount: 500,
    usageLimit: 5000,
    usedCount: 0,
    expiryDate: '2027-12-31',
    description: 'هدية عجلة الحظ: خصم فوري 50 ج.م على سلة مشترياتك!',
    active: true
  },
  {
    id: 'prm_exit_stay5',
    code: 'STAY5',
    type: 'percentage',
    value: 5,
    maxDiscountCap: 300,
    minOrderAmount: 0,
    usageLimit: 10000,
    usedCount: 0,
    expiryDate: '2027-12-31',
    description: 'عرض خاص قبل المغادرة: خصم فوري 5% على طلبك!',
    active: true
  },
  {
    id: 'prm_renew10',
    code: 'RENEW10',
    type: 'percentage',
    value: 10,
    maxDiscountCap: 300,
    minOrderAmount: 0,
    usageLimit: 10000,
    usedCount: 0,
    expiryDate: '2027-12-31',
    description: 'خصم تجديد وإعادة الشراء لعملائنا المميزين (-10%)',
    active: true
  },
  {
    id: 'prm_bday15',
    code: 'BDAY15',
    type: 'percentage',
    value: 15,
    maxDiscountCap: 400,
    minOrderAmount: 0,
    usageLimit: 10000,
    usedCount: 0,
    expiryDate: '2027-12-31',
    description: 'هدية عيد ميلادك من الزغبي: خصم 15% احتفالاً بك 🎂!',
    active: true
  },
  {
    id: 'prm_season10',
    code: 'SEASON10',
    type: 'percentage',
    value: 10,
    maxDiscountCap: 500,
    minOrderAmount: 0,
    usageLimit: 10000,
    usedCount: 0,
    expiryDate: '2027-12-31',
    description: 'كوبون عروض الموسم الحصري (-10%)!',
    active: true
  },
  {
    id: 'prm_1',
    code: 'VIP5',
    type: 'percentage', // 'percentage' | 'fixed' | 'free_delivery' | 'delivery_discount'
    value: 5,
    maxDiscountCap: 500, // أقصى حد للخصم بالجنيه
    minOrderAmount: 1500, // الحد الأدنى للطلب
    usageLimit: 100,
    usedCount: 14,
    expiryDate: '2026-12-31',
    active: true,
    description: 'خصم 5% بحد أقصى 500 ج.م للطلبات فوق 1500 ج.م'
  },
  {
    id: 'prm_2',
    code: 'CASH200',
    type: 'fixed',
    value: 200,
    maxDiscountCap: 200,
    minOrderAmount: 3000,
    usageLimit: 50,
    usedCount: 8,
    expiryDate: '2026-12-15',
    active: true,
    description: 'خصم نقدي فوري 200 ج.م للطلبيات فوق 3000 ج.م'
  },
  {
    id: 'prm_3',
    code: 'FREESHIP',
    type: 'free_delivery',
    value: 100,
    maxDiscountCap: 250,
    minOrderAmount: 1000,
    usageLimit: 200,
    usedCount: 35,
    expiryDate: '2026-12-31',
    active: true,
    description: 'شحن وتوصيل مجاني بالكامل للطلبات فوق 1000 ج.م'
  }
];

export const INITIAL_STORE_ADS = [
  {
    id: 'ad_1',
    badge: 'شحنة جديدة حصرية 🔥',
    title: 'شاشات iPhone 15 Pro Max أصلية خلع وبضمان التوكيل',
    subtitle: 'متوفرة الآن بكميات محدودة مع دعم نقل الداتا 120Hz ProMotion بدون رسائل تحذير وبسعر خاص للمحلات.',
    gradient: 'from-slate-900 via-indigo-950 to-blue-900',
    image: "/images/defaults/default-part-1-48077b0033.jpg",
    linkedPartId: 'prt_1',
    buttonText: 'اعرض تفاصيل الشاشة واطلبها الآن',
    active: true
  },
  {
    id: 'ad_2',
    badge: 'عرض الأسبوع للمراكز ⚡',
    title: 'شاشات وبورد شحن Samsung S24 Ultra أصلية Service Pack',
    subtitle: 'شاشات كاملة بالفريم الأصلي وبوردات شحن 45W أصلية بضمان استبدال فوري وتوصيل سريع.',
    gradient: 'from-emerald-950 via-teal-900 to-slate-900',
    image: "/images/defaults/default-part-3-2f422e92bc.jpg",
    linkedPartId: 'prt_5',
    buttonText: 'تصفح العرض واطلب للسلة',
    active: true
  },
  {
    id: 'ad_3',
    badge: 'بطاريات تشخيص أبل 100% 🔋',
    title: 'بطاريات iPhone 15 & 13 بشريحة Diagnostics الأصلية',
    subtitle: 'تقرأ حالة البطارية 100% مباشرة على السيستم بدون لحام فلاتات وبضمان 6 شهور ضد الانتفاخ.',
    gradient: 'from-amber-950 via-stone-900 to-slate-900',
    image: "/images/defaults/default-part-2-20b69335bb.jpg",
    linkedPartId: 'prt_3',
    buttonText: 'اطلب البطارية الآن',
    active: true
  }
];

export const INITIAL_SHOWCASE_BARS = [
  {
    id: 'bar_0',
    title: '🎧 أحدث إكسسوارات الموبايل والشواحن والسماعات والجرابات',
    subtitle: 'تشكيلة متكاملة من الشواحن الأصلية، الجرابات الماج سيف، السماعات، واسكرينات الحماية بأسعار الجملة والقطاعي',
    badgeColor: 'bg-teal-500 text-fg',
    partIds: ['prt_11', 'prt_12', 'prt_13', 'prt_6'],
    active: true
  },
  {
    id: 'bar_1',
    title: '🔥 الأكثر مبيعاً من الشاشات وقطع الغيار الأصلية',
    subtitle: 'المنتجات الأكثر طلباً ومبيعاً مع توفر فوري في المخزن وشحن سريع',
    badgeColor: 'bg-[#0071E3] text-fg',
    partIds: ['prt_1', 'prt_5', 'prt_3', 'prt_2'],
    active: true
  },
  {
    id: 'bar_2',
    title: '⚡ شاشات أوليد وإن سيل اقتصادية عالية الإضاءة',
    subtitle: 'أفضل توازن بين السعر والجودة مع ضمان استبدال ومعاينة 30 يوم',
    badgeColor: 'bg-blue-600 text-white',
    partIds: ['prt_2', 'prt_7', 'prt_9'],
    active: true
  },
  {
    id: 'bar_3',
    title: '🔋 بطاريات وفلاتات شحن أصلية بضمان استبدال',
    subtitle: 'بطاريات تقرأ 100% وبوردات شحن أصلية سريعة بجميع الفلاتر',
    badgeColor: 'bg-emerald-600 text-white',
    partIds: ['prt_3', 'prt_6', 'prt_8', 'prt_10'],
    active: true
  }
];

export const ELZOGHBI_LOGO = "data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20viewBox%3D%220%200%20240%20240%22%20fill%3D%22none%22%3E%20%20%20%3Cdefs%3E%20%20%20%20%20%3ClinearGradient%20id%3D%22bgG%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%22240%22%20y2%3D%22240%22%20gradientUnits%3D%22userSpaceOnUse%22%3E%20%20%20%20%20%20%20%3Cstop%20offset%3D%220%25%22%20stop-color%3D%22%23050814%22/%3E%20%20%20%20%20%20%20%3Cstop%20offset%3D%2255%25%22%20stop-color%3D%22%2309122B%22/%3E%20%20%20%20%20%20%20%3Cstop%20offset%3D%22100%25%22%20stop-color%3D%22%23040711%22/%3E%20%20%20%20%20%3C/linearGradient%3E%20%20%20%20%20%3ClinearGradient%20id%3D%22blueG%22%20x1%3D%2245%22%20y1%3D%2235%22%20x2%3D%22195%22%20y2%3D%22200%22%20gradientUnits%3D%22userSpaceOnUse%22%3E%20%20%20%20%20%20%20%3Cstop%20offset%3D%220%25%22%20stop-color%3D%22%232563EB%22/%3E%20%20%20%20%20%20%20%3Cstop%20offset%3D%2250%25%22%20stop-color%3D%22%2338BDF8%22/%3E%20%20%20%20%20%20%20%3Cstop%20offset%3D%22100%25%22%20stop-color%3D%22%231D4ED8%22/%3E%20%20%20%20%20%3C/linearGradient%3E%20%20%20%20%20%3ClinearGradient%20id%3D%22platG%22%20x1%3D%2255%22%20y1%3D%2240%22%20x2%3D%22185%22%20y2%3D%22195%22%20gradientUnits%3D%22userSpaceOnUse%22%3E%20%20%20%20%20%20%20%3Cstop%20offset%3D%220%25%22%20stop-color%3D%22%23F8FAFC%22/%3E%20%20%20%20%20%20%20%3Cstop%20offset%3D%2248%25%22%20stop-color%3D%22%2394A3B8%22/%3E%20%20%20%20%20%20%20%3Cstop%20offset%3D%22100%25%22%20stop-color%3D%22%23E2E8F0%22/%3E%20%20%20%20%20%3C/linearGradient%3E%20%20%20%20%20%3CradialGradient%20id%3D%22glowG%22%20cx%3D%2250%25%22%20cy%3D%2245%25%22%20r%3D%2248%25%22%3E%20%20%20%20%20%20%20%3Cstop%20offset%3D%220%25%22%20stop-color%3D%22%2338BDF8%22%20stop-opacity%3D%220.34%22/%3E%20%20%20%20%20%20%20%3Cstop%20offset%3D%22100%25%22%20stop-color%3D%22%232563EB%22%20stop-opacity%3D%220%22/%3E%20%20%20%20%20%3C/radialGradient%3E%20%20%20%3C/defs%3E%20%20%20%3Crect%20x%3D%224%22%20y%3D%224%22%20width%3D%22232%22%20height%3D%22232%22%20rx%3D%2252%22%20fill%3D%22url%28%23bgG%29%22%20stroke%3D%22url%28%23blueG%29%22%20stroke-width%3D%224%22/%3E%20%20%20%3Ccircle%20cx%3D%22120%22%20cy%3D%22102%22%20r%3D%2282%22%20fill%3D%22url%28%23glowG%29%22/%3E%20%20%20%3C%21--%20Geometric%20Interlocking%20Z%20Monogram%20%28Matching%20Brand%20Identity%29%20--%3E%20%20%20%3Cpath%20d%3D%22M58%2046H164L96%20154H182L160%20120%22%20stroke%3D%22url%28%23blueG%29%22%20stroke-width%3D%2214%22%20stroke-linecap%3D%22square%22%20stroke-linejoin%3D%22miter%22/%3E%20%20%20%3Cpath%20d%3D%22M78%2082L58%2046%22%20stroke%3D%22url%28%23blueG%29%22%20stroke-width%3D%2212%22%20stroke-linecap%3D%22square%22/%3E%20%20%20%3Cpath%20d%3D%22M184%2046L134%20126%22%20stroke%3D%22url%28%23platG%29%22%20stroke-width%3D%2212%22%20stroke-linecap%3D%22square%22/%3E%20%20%20%3Cpath%20d%3D%22M108%2092L58%20170H156%22%20stroke%3D%22url%28%23platG%29%22%20stroke-width%3D%2212%22%20stroke-linecap%3D%22square%22%20stroke-linejoin%3D%22miter%22/%3E%20%20%20%3Cpath%20d%3D%22M96%2072H132%22%20stroke%3D%22url%28%23platG%29%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22square%22/%3E%20%20%20%3Ctext%20x%3D%22120%22%20y%3D%22201%22%20text-anchor%3D%22middle%22%20font-family%3D%22Cairo%2C%20Inter%2C%20system-ui%2C%20sans-serif%22%20font-weight%3D%22900%22%20font-size%3D%2225%22%20letter-spacing%3D%222.5%22%20fill%3D%22url%28%23platG%29%22%3EELZOGHBI%3C/text%3E%20%20%20%3Ctext%20x%3D%22120%22%20y%3D%22219%22%20text-anchor%3D%22middle%22%20font-family%3D%22Inter%2C%20Cairo%2C%20system-ui%2C%20sans-serif%22%20font-weight%3D%22700%22%20font-size%3D%229.5%22%20letter-spacing%3D%224.2%22%20fill%3D%22%2360A5FA%22%3EE-COMMERCE%3C/text%3E%20%3C/svg%3E";

export const PART_IMAGES = {
  screen: "/images/defaults/default-part-1-48077b0033.jpg",
  battery: "/images/defaults/default-part-2-20b69335bb.jpg",
  flex: "/images/defaults/default-part-4-3b86afecd1.jpg",
  camera: "/images/defaults/default-part-3-2f422e92bc.jpg",
  logo: ELZOGHBI_LOGO
};

export const DEFAULT_REGISTRATION_TERMS = `1) قبول الشروط
بمجرد ما تعمل حساب أو تطلب من الموقع، فإنت موافق على الشروط دي كلها. لو مش موافق على أي بند، ماتكمّلش التسجيل.

2) بيانات الحساب
- لازم بياناتك (الاسم، الموبايل، العنوان) تكون صحيحة ومحدّثة، وإنت المسؤول عن صحتها.
- كلمة المرور سر، وإنت المسؤول عن أي عملية بتتم من حسابك. لو شكّيت إن حد دخل على حسابك بلّغنا فوراً.
- من حقنا نوقف أو نلغي أي حساب بيانات غلط أو بيتستخدم استخدام مخالف أو بقصد الإضرار.

3) الأسعار والعروض
- الأسعار بالعملة الظاهرة على حسابك، وممكن تتغيّر في أي وقت من غير إشعار، والسعر المعتمد هو سعر وقت تأكيد الطلب.
- في حالة الخطأ الواضح في السعر أو الكمية، من حقنا نلغي الطلب أو نعدّله بعد التواصل معاك.
- أسعار الجملة والخصومات مخصوصة لحسابات التجار المعتمدة بس.

4) الطلب والتأكيد
- تسجيل الطلب مش معناه قبوله النهائي، والطلب بيتأكد بعد توفّر الكمية ومراجعته من فريقنا.
- الكميات المتاحة هي اللي ظاهرة في المخزن، ومن حقنا نوفّر جزء من الطلب لو الباقي مش متاح.

5) الدفع
- بنقبل طرق الدفع المعروضة في صفحة إتمام الطلب بس، وممكن نضيف أو نوقف أي طريقة في أي وقت.
- الدفع الآجل متاح للحسابات اللي اتحدد لها سقف ائتماني فقط، وإنت ملتزم بالسداد في الميعاد المتفق عليه.

6) الشحن والتوصيل
- التوصيل لكل المحافظات في المدة المعلنة بالتقريب، ومواعيدها تقديرية وممكن تتأخر بسبب ظروف خارجة عن إرادتنا.
- من حقك تعاين الطلب وقت الاستلام قبل الدفع، وأي ملاحظة لازم تتبلّغ للمندوب في نفس لحظة الاستلام.
- مسؤولية صحة العنوان ورقم التليفون عليك، وتكلفة إعادة التوصيل بسبب بيانات غلط عليك.

7) الاستبدال والاسترجاع والضمان
- ده كله بما لا يخل بحقوقك في قانون حماية المستهلك رقم 181 لسنة 2018.
- من حقك تبلّغنا بأي عيب صناعة في خلال مدة الضمان المعلنة على كل منتج، ونستبدل القطعة أو نرجّع قيمتها حسب الحالة.
- لازم القطعة ترجع بحالتها الأصلية وبالعلبة والختم المائي والاستيكر والسيريال، وبدون أي لحام أو لزق أو تركيب نهائي أو كسر أو سوائل.
- الضمان مايشملش: سوء الاستخدام، الكسر، المياه والرطوبة، التركيب الغلط، أو فتح القطعة أو تعديلها بعد الاستلام.
- القطع الإلكترونية اللي اتركّبت أو اتشغّلت نهائياً ماتتردّش إلا لو ثبت إن فيها عيب صناعة بفحص فني.
- قطع الغيار اللي اتصنّفت "خلع أصلي" ضمانها تجربة قصيرة قبل التركيب حسب المدة المكتوبة في المنتج.

8) مواصفات المنتجات والتوافق
- درجة الجودة (أصلي توكيل، أوليد، إن سيل...) مكتوبة في بيانات كل قطعة، وإنت المسؤول إنك تتأكد من توافق القطعة مع موديل جهازك قبل الطلب.
- الصور للتوضيح وممكن يكون في اختلاف بسيط في اللون أو شكل العلبة.

9) الخصوصية وبياناتك
- بنستخدم بياناتك لتنفيذ الطلبات والتوصيل والتواصل معاك وتحسين الخدمة بس.
- مش بنبيع بياناتك لأي طرف، وبنشاركها بس مع جهات التوصيل والدفع اللازمة لإتمام طلبك.
- ممكن نتواصل معاك بخصوص طلباتك وعروضنا، وتقدر توقف رسايل العروض في أي وقت.

10) المسؤولية
- مش مسؤولين عن أي خسائر غير مباشرة أو عن أي استخدام غلط للمنتجات بعد الاستلام، وبحد أقصى قيمة الطلب محل النزاع.
- الموقع ممكن يتوقف مؤقتاً للصيانة أو لأسباب فنية.

11) الملكية الفكرية
الصور والشعارات والنصوص ملك المتجر أو أصحابها، وماينفعش نسخها أو استخدامها تجارياً من غير إذن كتابي.

12) تعديل الشروط
من حقنا نعدّل الشروط دي في أي وقت، والتعديل بيسري من وقت نشره على الموقع، واستمرارك في الاستخدام معناه موافقتك عليه.

13) القانون المطبّق وحل النزاعات
الشروط دي بتخضع للقانون المصري. نحاول نحل أي خلاف ودياً الأول، ولو ماتحلّش يتحال للجهة المختصة (ومنها جهاز حماية المستهلك) أو المحاكم المصرية المختصة.`;

export const EMPTY_REG_FORM = {
  accountCategory: 'individual',
  shopName: '',
  ownerName: '',
  phone: '',
  email: '',
  birthDate: '',
  referredByCode: '',
  password: '',
  confirmPassword: '',
  address: '',
  shopType: 'عميل فردي (استخدام شخصي)',
  notes: '',
  acceptTerms: false
};

export const DEFAULT_REGISTRATION_TERMS_EN = `1) Acceptance
By creating an account or placing an order on this site you agree to these terms. If you do not agree with any clause, please do not continue.

2) Your account
- Your details (name, phone, address) must be correct and up to date, and you are responsible for their accuracy.
- Your password is confidential; you are responsible for every action taken from your account. Tell us immediately if you suspect unauthorized access.
- We may suspend or close any account with false details or that is used abusively.

3) Prices and offers
- Prices are shown in your account currency and may change at any time without notice; the price at the time of order confirmation applies.
- In case of an obvious price or quantity error we may cancel or amend the order after contacting you.
- Wholesale prices and discounts are for approved trader accounts only.

4) Orders
- Placing an order is not final acceptance; the order is confirmed after stock availability is verified by our team.
- Available quantities are those shown in stock; we may fulfil part of an order if the rest is unavailable.

5) Payment
- We accept only the payment methods shown at checkout, and may add or remove methods at any time.
- Credit (pay later) is available only to accounts with an assigned credit limit, and you agree to settle on the agreed date.

6) Shipping and delivery
- We deliver to all governorates within the stated time; delivery times are estimates and may be delayed by circumstances beyond our control.
- You may inspect the order on delivery before paying; any remark must be reported to the courier at that moment.
- You are responsible for the correct address and phone number; re-delivery costs caused by wrong details are on you.

7) Exchange, return and warranty
- This is without prejudice to your rights under the Egyptian Consumer Protection Law No. 181 of 2018.
- You may report any manufacturing defect within the warranty period stated on each product; we will exchange the item or refund its value as applicable.
- Items must be returned in original condition with box, water seal, sticker and serial number, with no soldering, adhesive, final installation, breakage or liquids.
- The warranty does not cover misuse, breakage, water or humidity, wrong installation, or opening/modifying the item after delivery.
- Electronic parts that were installed or powered on permanently cannot be returned unless a technical inspection proves a manufacturing defect.

8) Product specifications and compatibility
- Quality grade (original, OLED, aftermarket...) is stated in each product's details, and you are responsible for checking compatibility with your device model before ordering.
- Images are illustrative; slight differences in color or packaging may occur.

9) Privacy
- We use your data only to fulfil orders, deliver, contact you and improve the service.
- We do not sell your data; we share it only with delivery and payment partners as needed to complete your order.
- We may contact you about your orders and offers, and you can opt out of promotions at any time.

10) Liability
- We are not liable for indirect losses or for misuse of products after delivery, and our liability is limited to the value of the disputed order.
- The site may be temporarily unavailable for maintenance or technical reasons.

11) Intellectual property
Images, logos and texts belong to the store or their owners and may not be copied or used commercially without written permission.

12) Changes to these terms
We may amend these terms at any time; changes apply from the moment they are published, and continued use means you accept them.

13) Governing law and disputes
These terms are governed by Egyptian law. We try to resolve any dispute amicably first; otherwise it is referred to the competent authority (including the Consumer Protection Agency) or the competent Egyptian courts.`;

export const AD_THEMES = {
  indigo: {
    label: 'أزرق ملكي (VVIP)',
    grad: 'from-[#1D1D1F] via-[#1D1D1F] to-[#0071E3]',
    cssGrad: '#0F2557',
    endColor: '#0F2557',
    accentColor: '#3B82F6',
    light: false
  },
  violet: {
    label: 'بنفسجي ملكي',
    grad: 'from-[#1D1D1F] via-[#3B0F70] to-[#6D28D9]',
    cssGrad: '#3B0F70',
    endColor: '#3B0F70',
    accentColor: '#A855F7',
    light: false
  },
  emerald: {
    label: 'أخضر زمردي',
    grad: 'from-[#1D1D1F] via-[#1D1D1F] to-[#059669]',
    cssGrad: '#065F46',
    endColor: '#065F46',
    accentColor: '#10B981',
    light: false
  },
  rose: {
    label: 'أحمر ياقوتي',
    grad: 'from-[#2A0410] via-[#881337] to-[#E11D48]',
    cssGrad: '#881337',
    endColor: '#881337',
    accentColor: '#F43F5E',
    light: false
  },
  cyan: {
    label: 'سماوي محيطي',
    grad: 'from-[#1D1D1F] via-[#155E75] to-[#0891B2]',
    cssGrad: '#155E75',
    endColor: '#155E75',
    accentColor: '#06B6D4',
    light: false
  },
  amber: {
    label: 'كهرماني برونزي',
    grad: 'from-[#271202] via-[#78350F] to-[#D97706]',
    cssGrad: '#78350F',
    endColor: '#78350F',
    accentColor: '#F59E0B',
    light: false
  },
  slate: {
    label: 'كربوني فخم',
    grad: 'from-[#1D1D1F] via-[#1D1D1F] to-[#1D1D1F]',
    cssGrad: '#1E293B',
    endColor: '#1E293B',
    accentColor: '#64748B',
    light: false
  },
  gold: {
    label: 'ذهبي مضيء',
    grad: 'from-amber-300 via-amber-200 to-yellow-100',
    cssGrad: '#FBBF24',
    endColor: '#FBBF24',
    accentColor: '#B45309',
    light: true
  },
  light: {
    label: 'أبيض ثلجي فاتح',
    grad: 'from-white via-blue-50 to-slate-100',
    cssGrad: '#EFF6FF',
    endColor: '#EFF6FF',
    accentColor: '#2563EB',
    light: true
  }
};

export const STUDIO_AD_LAYOUT_TEMPLATES = [
  ['editorial_split', '✨ تقسيم استوديو متوازن (النص بجانب الصورة بدون أي قص — موصى به)'],
  ['seamless_blend', '🌊 دمج سينمائي انسيابي (تلاشي جانبي ناعم للصورة مع لون البانر)'],
  ['full_clean', '🖼️ بانر إعلاني مصمم جاهز بالكامل (ملء 100% من الحافة للحافة)'],
  ['full', '🌌 صورة خلفية كاملة مع طبقة تدرج ونصوص بارزة'],
  ['icon_3d_studio', '💎 استوديو الأيقونات الـ 3D (بدون صورة أو مع أيقونة 3D مرافقة)'],
  ['text', '📝 بانر نصي ترويجي أنيق (بدون صورة)']
];

export const AD_IMAGE_FRAME_OPTIONS = [
  ['white_pedestal', '🤍 كارت استوديو أبيض نقي (مثالي للصور ذات الخلفية البيضاء)'],
  ['clean_float', '✨ عائم بدون إطار (مثالي للصور الشفافة المفرغة PNG)'],
  ['ambient_fill', '🎨 ملء ضبابي ذكي من ألوان الصورة (صفر قص وصفر فراغات)'],
  ['frosted_glass', '💎 إطار زجاجي شفاف أنيق (Glassmorphism)'],
  ['circle_pedestal', '🔮 منصة دائرية مضيئة'],
  ['white_cutout', '✨ عزل البياض']
];

export const VISIT_SOURCE_LABELS = { direct: 'مباشر / رابط', facebook: 'فيسبوك', instagram: 'إنستجرام', google: 'جوجل', tiktok: 'تيك توك', whatsapp: 'واتساب', twitter: 'تويتر / X', youtube: 'يوتيوب', other: 'مواقع تانية' };

export const DEFAULT_SOURCING_BANNER = {
  active: true,
  badge: 'خدمة جديدة 🌍',
  title: 'اطلب منتجك من أي مكان في العالم',
  subtitle: 'ابعتلنا اسم المنتج وصورته ومواصفاته، ونجيبهولك لحد باب بيتك.',
  buttonText: 'اطلب منتجك دلوقتي',
  image: '',
  theme: 'indigo',
  layout: 'editorial_split',
  imageFrameStyle: 'white_pedestal',
  imagePos: 'left',
  imageScale: 100,
  imageOffsetX: 0,
  imageOffsetY: 0,
  align: 'start',
  imageFit: 'contain',
  overlay: 55,
  showBadge: true,
  showButton: true
};

export const DEFAULT_SOURCING_DEPOSIT_INFO = 'العربون بيتدفع كاش، أو تحويل إنستا باي، أو على محفظة (فودافون كاش أو غيرها). هنبعتلك الرقم المناسب في المحادثة.';

export const DEFAULT_SOURCING_TERMS = `1) الخدمة
بنجيبلك المنتج اللي إنت طلبته من أي مكان، بالمواصفات اللي إنت كتبتها في الطلب وفي المحادثة.

2) مواصفات الطلب
- إحنا مسؤولين نشحنلك المنتج مطابق للمواصفات اللي اتفقنا عليها (الاسم، المقاس، اللون، الموديل... وأي تفصيلة اتكتبت في الطلب أو الشات).
- إنت المسؤول عن دقة المواصفات والصور اللي بتبعتها. اتأكد منها كويس قبل ما تبعت الطلب.

3) السعر
السعر بيتحدد بعد مراجعة الطلب والتواصل معاك، ومش ملزم بيه لحد ما توافق وتدفع العربون.

4) العربون
- بنستلم عربون من العميل (كاش، أو تحويل إنستا باي، أو محفظة زي فودافون كاش) لضمان جدية الطلب.
- العربون مسترد بالكامل لحد ما حالة الطلب تتحول لـ "جاري التوصيل".
- بعد "جاري التوصيل" العربون بيتحسب من تمن المنتج وما يتردش لو رفضت الاستلام من غير سبب.

5) الاسترجاع
- لو المنتج وصل بمواصفات مختلفة عن اللي اتطلب (موديل أو لون أو قدرة شحن مختلفة...) من حقك ترجّعه.
- مفيش استرجاع لو المنتج مطابق للمواصفات اللي إنت حددتها. مثال: لو طلبت شاحن أيفون 40W أو جراب لموديل معين واتسلّم بنفس المواصفات واللون، وبعدين قررت تغيّر رأيك أو لقيت إنه مش مناسب لجهازك، الاسترجاع هنا مرفوض لأن المواصفات هي اللي إنت اخترتها.

6) الشحن والمدة
مدة التوصيل تقريبية وبتتحدد في المحادثة حسب مكان الشراء والشحن والجمارك لو في.

7) المنتجات الممنوعة
مش بنقبل طلب أي منتج ممنوع أو مخالف للقانون المصري.

8) التواصل
التواصل بيتم من خلال المحادثة جوه الموقع ورقم الموبايل اللي بتسجله في الطلب.

9) رفض الطلب
من حقنا نعتذر عن أي طلب، وفي الحالة دي أي عربون مدفوع بيترد كامل.`;

export const DEFAULT_SOURCING_TERMS_EN = `1) The service
We source the product you request from anywhere, matching the specifications you write in the request and in the chat.

2) Specifications
- We are responsible for shipping the product matching the specifications we agreed on (name, size, color, model and any detail written in the request or chat).
- You are responsible for the accuracy of the specifications and photos you send. Please double-check before submitting.

3) Price
The price is set after we review your request and contact you. You are not bound to it until you agree and pay the deposit.

4) Deposit
- We receive a deposit (cash, InstaPay transfer, or a wallet such as Vodafone Cash) to ensure the order is serious.
- The deposit is fully refundable until the order status changes to "Out for delivery".
- After "Out for delivery" the deposit counts toward the product price and is non-refundable if you refuse delivery without reason.

5) Returns
- If the product arrives with specifications different from what was requested (wrong size, color, model...) you may return it.
- No returns if the product matches the specifications you chose. Example: if you ordered shoes in a specific size and received that exact size, then later find them big, small or not to your taste, the return is refused because you chose that size.

6) Shipping time
Delivery time is approximate and agreed in the chat depending on source, shipping and customs if any.

7) Prohibited products
We do not accept requests for prohibited items or anything violating Egyptian law.

8) Communication
Communication happens through the in-site chat and the phone number you provide.

9) Declining requests
We may decline any request, and any deposit paid is then fully refunded.`;

export const SRC_STATUSES = ['جديد', 'قيد المراجعة', 'تم تحديد السعر', 'تم استلام العربون', 'جاري التجهيز', 'جاري التوصيل', 'تم التسليم', 'ملغي'];

export const SRC_STATUS_STYLE = {
  'جديد': 'bg-accent/15 text-accent-text border border-accent/30',
  'قيد المراجعة': 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30',
  'تم تحديد السعر': 'bg-surface2 text-fg border border-line',
  'تم استلام العربون': 'bg-accent/15 text-accent-text border border-accent/30',
  'جاري التجهيز': 'bg-surface2 text-fg border border-line',
  'جاري التوصيل': 'bg-accent/15 text-accent-text border border-accent/30',
  'تم التسليم': 'bg-emerald-600 text-white',
  'ملغي': 'bg-surface2 text-muted'
};

export const SRC_STEPS = ['جديد', 'قيد المراجعة', 'تم تحديد السعر', 'تم استلام العربون', 'جاري التجهيز', 'جاري التوصيل', 'تم التسليم'];

export const SRC_DEPOSIT_LABEL = {
  none: 'لسه مفيش عربون',
  requested: 'مطلوب منك عربون',
  received: 'تم استلام العربون ✓',
  refund_due: 'العربون في انتظار الرد',
  refunded: 'تم رد العربون ✓'
};

export const CREDIT_PAYMENT_ID = 'آجل / على الحساب';

export const INITIAL_PAYMENT_METHODS = [
  { id: 'كاش عند الاستلام', label: 'كاش عند الاستلام', desc: 'ادفع كاش للمندوب وقت ما تستلم وتعاين القطع', enabled: true, type: 'cash' },
  { id: CREDIT_PAYMENT_ID, label: 'آجل / على الحساب', desc: 'الفاتورة بتتسجّل على كشف حساب المحل بتاعك', enabled: true, type: 'credit' },
  { id: 'حساب بنكي / إنستا باي', label: 'حساب بنكي / إنستا باي', desc: 'حوّل على حساب الشركة (CIB) أو إنستا باي', enabled: true, type: 'transfer' },
  { id: 'Apple Pay / بطاقة بنكية', label: 'بطاقة بنكية / Apple Pay', desc: 'دفع إلكتروني فوري وآمن من غير أي رسوم زيادة', enabled: true, type: 'card' }
];

export const DEFAULT_SPIN_PRIZES = [
  { id: 'spin_1', label: 'شحن مجاني بالكامل 🚚', shortLabel: 'شحن مجاني 🚚', code: 'SPIN-FREESHIP', type: 'free_delivery', value: 100, desc: 'توصيل مجاني 100% على طلبك الأول', color: '#0d9488' },
  { id: 'spin_2', label: 'خصم 5% فوري 🔥', shortLabel: 'خصم 5% 🔥', code: 'SPIN-5OFF', type: 'percentage', value: 5, desc: 'خصم 5% فوري على إجمالي السلة', color: '#0284c7' },
  { id: 'spin_3', label: 'هدية مجانية 65 ج.م 🎁', shortLabel: 'هدية 65 ج.م 🎁', code: 'SPIN-GIFT', type: 'fixed', value: 65, desc: 'هدية مجانية بقيمة 65 ج.م على طلبك', color: '#7c3aed' },
  { id: 'spin_4', label: 'خصم 50 ج.م نقدي 💸', shortLabel: 'خصم 50 ج.م 💸', code: 'SPIN-50EGP', type: 'fixed', value: 50, desc: 'خصم فوري 50 ج.م للطلبات فوق 500 ج.م', color: '#e11d48' },
  { id: 'spin_5', label: 'كوبون خصم 5% ⭐', shortLabel: 'كوبون 5% ⭐', code: 'SPIN-5OFF', type: 'percentage', value: 5, desc: 'خصم 5% فوري على طلبك', color: '#d97706' },
  { id: 'spin_6', label: 'توصيل مجاني سريع 🚀', shortLabel: 'توصيل مجاني 🚀', code: 'SPIN-FREESHIP', type: 'free_delivery', value: 100, desc: 'توصيل مجاني بالكامل لأي محافظة', color: '#059669' }
];

export const makeTechSvgIcon = (accentColor, innerPaths) => () => (
  <svg viewBox="0 0 80 80" className="w-12 h-12 sm:w-14 sm:h-14 drop-shadow-[0_8px_14px_rgba(37,99,235,0.28)]" fill="none">
    <rect x="12" y="12" width="56" height="56" rx="16" fill="#0F172A" stroke={accentColor} strokeWidth="2" />
    <circle cx="40" cy="40" r="20" fill={accentColor} fillOpacity="0.14" />
    {innerPaths}
  </svg>
);

export const SHORTCUT_ICON_PRESETS = {
  flagship_iphones: {
    label: '🌟 موبايلين 3D (نفس تصميم تسوق بذكاء المرجعي)',
    svg: (
      <svg viewBox="0 0 520 380" className="w-full h-full drop-shadow-[0_20px_35px_rgba(0,0,0,0.55)]" fill="none">
        <g transform="translate(115, 22) rotate(-6)">
          <rect x="0" y="0" width="148" height="295" rx="26" fill="url(#flgBack)" stroke="#64748B" strokeWidth="3" />
          <rect x="10" y="10" width="66" height="68" rx="16" fill="url(#flgIsland)" stroke="#475569" strokeWidth="1.5" />
          <circle cx="28" cy="28" r="13" fill="#090D16" stroke="#94A3B8" strokeWidth="2.5" />
          <circle cx="28" cy="60" r="13" fill="#090D16" stroke="#94A3B8" strokeWidth="2.5" />
          <circle cx="56" cy="44" r="13" fill="#090D16" stroke="#94A3B8" strokeWidth="2.5" />
          <circle cx="56" cy="22" r="4.5" fill="#E2E8F0" />
          <circle cx="56" cy="66" r="5" fill="#334155" />
          <circle cx="74" cy="148" r="15" fill="#1E293B" fillOpacity="0.7" />
        </g>
        <g transform="translate(230, 12) rotate(4)">
          <rect x="0" y="0" width="152" height="302" rx="28" fill="#090D16" stroke="#60A5FA" strokeWidth="3" />
          <rect x="6" y="6" width="140" height="290" rx="23" fill="url(#flgScr)" />
          <path d="M6 120 C 55 70, 95 190, 146 95 L 146 296 L 6 296 Z" fill="url(#flgWave)" />
          <path d="M6 185 C 65 140, 105 240, 146 165 L 146 296 L 6 296 Z" fill="#3B82F6" fillOpacity="0.45" />
          <rect x="50" y="15" width="52" height="14" rx="7" fill="#030712" />
          <circle cx="92" cy="22" r="3" fill="#1E3A8A" />
        </g>
        <defs>
          <linearGradient id="flgBack" x1="0" y1="0" x2="148" y2="295" gradientUnits="userSpaceOnUse">
            <stop stopColor="#475569" />
            <stop offset="0.5" stopColor="#1E293B" />
            <stop offset="1" stopColor="#0F172A" />
          </linearGradient>
          <linearGradient id="flgIsland" x1="10" y1="10" x2="76" y2="78" gradientUnits="userSpaceOnUse">
            <stop stopColor="#334155" />
            <stop offset="1" stopColor="#0F172A" />
          </linearGradient>
          <linearGradient id="flgScr" x1="6" y1="6" x2="146" y2="296" gradientUnits="userSpaceOnUse">
            <stop stopColor="#030712" />
            <stop offset="0.55" stopColor="#0F296B" />
            <stop offset="1" stopColor="#2563EB" />
          </linearGradient>
          <linearGradient id="flgWave" x1="6" y1="95" x2="146" y2="296" gradientUnits="userSpaceOnUse">
            <stop stopColor="#60A5FA" stopOpacity="0.85" />
            <stop offset="0.5" stopColor="#2563EB" stopOpacity="0.65" />
            <stop offset="1" stopColor="#090D16" stopOpacity="0.9" />
          </linearGradient>
        </defs>
      </svg>
    )
  },
  phone: {
    label: '1. موبايل / هاتف ذكي',
    render: () => (
      <svg viewBox="0 0 80 80" className="w-12 h-12 sm:w-14 sm:h-14 drop-shadow-[0_10px_14px_rgba(37,99,235,0.35)]" fill="none">
        <rect x="22" y="8" width="36" height="64" rx="8" fill="#1E293B" stroke="#60A5FA" strokeWidth="2" />
        <rect x="25" y="12" width="30" height="56" rx="5" fill="#1D4ED8" />
        <path d="M25 28C35 20 45 36 55 24V68H25V28Z" fill="#60A5FA" fillOpacity="0.45" />
        <rect x="35" y="15" width="10" height="3" rx="1.5" fill="#0F172A" />
      </svg>
    )
  },
  headphones: {
    label: '2. سماعات رأس (Headphones)',
    render: () => (
      <svg viewBox="0 0 80 80" className="w-12 h-12 sm:w-14 sm:h-14 drop-shadow-[0_10px_14px_rgba(0,0,0,0.35)]" fill="none">
        <path d="M20 44V38C20 26.9543 28.9543 18 40 18C51.0457 18 60 26.9543 60 38V44" stroke="#94A3B8" strokeWidth="6" strokeLinecap="round" />
        <rect x="14" y="40" width="12" height="22" rx="6" fill="#E2E8F0" stroke="#64748B" strokeWidth="1.5" />
        <rect x="54" y="40" width="12" height="22" rx="6" fill="#E2E8F0" stroke="#64748B" strokeWidth="1.5" />
      </svg>
    )
  },
  watch: {
    label: '3. ساعات ذكية (Smart Watch)',
    render: () => (
      <svg viewBox="0 0 80 80" className="w-12 h-12 sm:w-14 sm:h-14 drop-shadow-[0_10px_14px_rgba(37,99,235,0.3)]" fill="none">
        <path d="M31 10H49L47 23H33L31 10Z" fill="#334155" />
        <path d="M33 57H47L49 70H31L33 57Z" fill="#334155" />
        <rect x="23" y="21" width="34" height="38" rx="10" fill="#0F172A" stroke="#60A5FA" strokeWidth="2" />
        <circle cx="40" cy="40" r="11" stroke="#3B82F6" strokeWidth="2.5" />
        <path d="M40 34V40L44 43" stroke="#60A5FA" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    )
  },
  laptop: {
    label: '4. لاب توب وكمبيوتر',
    render: () => (
      <svg viewBox="0 0 80 80" className="w-12 h-12 sm:w-14 sm:h-14 drop-shadow-[0_10px_14px_rgba(37,99,235,0.3)]" fill="none">
        <rect x="16" y="18" width="48" height="32" rx="4" fill="#0F172A" stroke="#60A5FA" strokeWidth="2" />
        <rect x="19" y="21" width="42" height="26" rx="2" fill="#2563EB" />
        <path d="M8 52H72L67 58H13L8 52Z" fill="#94A3B8" />
      </svg>
    )
  },
  accessories: {
    label: '5. إيربودز وسماعات بلوتوث',
    render: () => (
      <svg viewBox="0 0 80 80" className="w-12 h-12 sm:w-14 sm:h-14 drop-shadow-[0_10px_14px_rgba(0,0,0,0.3)]" fill="none">
        <rect x="20" y="26" width="40" height="38" rx="14" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="1.8" />
        <line x1="20" y1="41" x2="60" y2="41" stroke="#64748B" strokeWidth="1.5" />
        <circle cx="40" cy="48" r="2.2" fill="#3B82F6" />
        <path d="M28 26V20C28 16.6863 30.6863 14 34 14H36V26" fill="#E2E8F0" />
        <path d="M52 26V20C52 16.6863 49.3137 14 46 14H44V26" fill="#E2E8F0" />
      </svg>
    )
  },
  gaming: {
    label: '6. ألعاب وبلايستيشن',
    render: () => (
      <svg viewBox="0 0 80 80" className="w-12 h-12 sm:w-14 sm:h-14 drop-shadow-[0_10px_14px_rgba(37,99,235,0.3)]" fill="none">
        <path d="M18 32C18 25.3726 23.3726 20 30 20H50C56.6274 20 62 25.3726 62 32L66 50C67.1 55.5 62.8 60 57.2 60C53.5 60 50.2 57.8 48.8 54.4L46 48H34L31.2 54.4C29.8 57.8 26.5 60 22.8 60C17.2 60 12.9 55.5 14 50L18 32Z" fill="#1E293B" stroke="#60A5FA" strokeWidth="1.8" />
        <path d="M28 31V39M24 35H32" stroke="#F8FAFC" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="51" cy="32" r="2.2" fill="#60A5FA" />
        <circle cx="56" cy="36" r="2.2" fill="#F43F5E" />
        <circle cx="46" cy="36" r="2.2" fill="#34D399" />
        <circle cx="51" cy="40" r="2.2" fill="#FBBF24" />
      </svg>
    )
  },
  appliance: {
    label: '7. أجهزة ذكية ومنزلية',
    render: () => (
      <svg viewBox="0 0 80 80" className="w-12 h-12 sm:w-14 sm:h-14 drop-shadow-[0_10px_14px_rgba(0,0,0,0.3)]" fill="none">
        <rect x="24" y="14" width="32" height="52" rx="10" fill="#CBD5E1" stroke="#60A5FA" strokeWidth="1.8" />
        <circle cx="40" cy="32" r="7" fill="#0F172A" stroke="#3B82F6" strokeWidth="2" />
        <rect x="31" y="48" width="18" height="10" rx="4" fill="#1E293B" />
      </svg>
    )
  },
  charger: {
    label: '8. شواحن سريعة PD / GaN',
    render: () => (
      <svg viewBox="0 0 80 80" className="w-12 h-12 sm:w-14 sm:h-14 drop-shadow-[0_10px_14px_rgba(37,99,235,0.35)]" fill="none">
        <rect x="24" y="22" width="32" height="36" rx="8" fill="#0F172A" stroke="#60A5FA" strokeWidth="2" />
        <path d="M43 29L34 41H41L37 51L47 38H40L43 29Z" fill="#60A5FA" />
        <rect x="31" y="12" width="5" height="10" rx="2" fill="#94A3B8" />
        <rect x="44" y="12" width="5" height="10" rx="2" fill="#94A3B8" />
      </svg>
    )
  },
  battery: {
    label: '9. بطاريات موبايل أصلية',
    render: () => (
      <svg viewBox="0 0 80 80" className="w-12 h-12 sm:w-14 sm:h-14 drop-shadow-[0_10px_14px_rgba(16,185,129,0.3)]" fill="none">
        <rect x="24" y="16" width="32" height="52" rx="7" fill="#0F172A" stroke="#34D399" strokeWidth="2" />
        <rect x="34" y="10" width="12" height="6" rx="2" fill="#34D399" />
        <rect x="29" y="26" width="22" height="36" rx="4" fill="#10B981" fillOpacity="0.25" />
        <path d="M42 32L35 43H41L38 52L46 40H40L42 32Z" fill="#34D399" />
      </svg>
    )
  },
  camera: {
    label: '10. رينج لايت وإضاءة تصوير',
    render: () => (
      <svg viewBox="0 0 80 80" className="w-12 h-12 sm:w-14 sm:h-14 drop-shadow-[0_10px_14px_rgba(37,99,235,0.3)]" fill="none">
        <circle cx="40" cy="36" r="20" stroke="#60A5FA" strokeWidth="6" />
        <circle cx="40" cy="36" r="9" fill="#1E293B" stroke="#93C5FD" strokeWidth="2" />
        <rect x="37" y="56" width="6" height="14" rx="2" fill="#64748B" />
      </svg>
    )
  },
  offers: {
    label: '11. عروض وخصومات نارية',
    render: () => (
      <svg viewBox="0 0 80 80" className="w-12 h-12 sm:w-14 sm:h-14 drop-shadow-[0_10px_14px_rgba(244,63,94,0.3)]" fill="none">
        <path d="M40 12L47 26L62 28L51 39L54 54L40 47L26 54L29 39L18 28L33 26L40 12Z" fill="#2563EB" stroke="#93C5FD" strokeWidth="2" />
        <circle cx="40" cy="35" r="7" fill="#FBBF24" />
      </svg>
    )
  },
  more: {
    label: '12. المزيد (شبكة دائرية)',
    render: () => (
      <div className="grid grid-cols-2 gap-2">
        <span className="w-4 h-4 rounded-full border-[2.5px] border-[#0071E3] dark:border-[#0071E3]" />
        <span className="w-4 h-4 rounded-full border-[2.5px] border-[#0071E3] dark:border-[#0071E3]" />
        <span className="w-4 h-4 rounded-full border-[2.5px] border-[#0071E3] dark:border-[#0071E3]" />
        <span className="w-4 h-4 rounded-full border-[2.5px] border-[#0071E3] dark:border-[#0071E3]" />
      </div>
    )
  },
  screen_oled: {
    label: '13. شاشات موبايل أصلية OLED',
    render: makeTechSvgIcon('#3B82F6', <><rect x="26" y="18" width="28" height="44" rx="5" fill="#1D4ED8" stroke="#93C5FD" strokeWidth="2"/><path d="M30 52L50 28" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round"/></>)
  },
  screen_glass: {
    label: '14. باغات وعدسات شاشة',
    render: makeTechSvgIcon('#60A5FA', <><rect x="24" y="20" width="26" height="38" rx="4" stroke="#93C5FD" strokeWidth="2"/><rect x="30" y="24" width="26" height="38" rx="4" fill="#2563EB" fillOpacity="0.5" stroke="#FFFFFF" strokeWidth="2"/></>)
  },
  cable_usb: {
    label: '15. كابلات شحن Type-C / آيفون',
    render: makeTechSvgIcon('#38BDF8', <><rect x="33" y="18" width="14" height="14" rx="3" fill="#E2E8F0"/><path d="M40 32V52C40 58 48 58 48 48V26" stroke="#38BDF8" strokeWidth="4" strokeLinecap="round"/></>)
  },
  powerbank: {
    label: '16. باور بانك وشحن متنقل',
    render: makeTechSvgIcon('#10B981', <><rect x="24" y="18" width="32" height="44" rx="7" fill="#064E3B" stroke="#34D399" strokeWidth="2"/><path d="M42 28L34 40H41L38 50L47 37H40L42 28Z" fill="#34D399"/></>)
  },
  case_armor: {
    label: '17. جرابات ماج سيف وحماية',
    render: makeTechSvgIcon('#8B5CF6', <><rect x="25" y="17" width="30" height="46" rx="7" fill="#1E1B4B" stroke="#A78BFA" strokeWidth="2"/><circle cx="40" cy="42" r="9" stroke="#C4B5FD" strokeWidth="2.5"/><rect x="29" y="21" width="10" height="10" rx="3" fill="#4C1D95"/></>)
  },
  protector_9h: {
    label: '18. اسكرينات حماية زجاج 9H',
    render: makeTechSvgIcon('#06B6D4', <><path d="M40 18L56 24V38C56 49 49 57 40 61C31 57 24 49 24 38V24L40 18Z" fill="#0891B2" fillOpacity="0.4" stroke="#67E8F9" strokeWidth="2.2"/><text x="40" y="43" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="900">9H</text></>)
  },
  back_cover: {
    label: '19. ظهر موبايل وشاسيه كامل',
    render: makeTechSvgIcon('#64748B', <><rect x="25" y="17" width="30" height="46" rx="7" fill="#334155" stroke="#CBD5E1" strokeWidth="2"/><circle cx="33" cy="25" r="3" fill="#0F172A"/><circle cx="33" cy="33" r="3" fill="#0F172A"/><circle cx="40" cy="29" r="3" fill="#0F172A"/></>)
  },
  charging_port: {
    label: '20. فلاتات وبورد شحن',
    render: makeTechSvgIcon('#F59E0B', <><rect x="22" y="34" width="36" height="14" rx="4" fill="#78350F" stroke="#FBBF24" strokeWidth="2"/><rect x="33" y="48" width="14" height="8" rx="2" fill="#FDE68A"/><circle cx="28" cy="41" r="2" fill="#FBBF24"/><circle cx="52" cy="41" r="2" fill="#FBBF24"/></>)
  },
  rear_camera: {
    label: '21. كاميرات خلفية وأمامية',
    render: makeTechSvgIcon('#EC4899', <><rect x="22" y="22" width="36" height="36" rx="10" fill="#1E293B" stroke="#F472B6" strokeWidth="2"/><circle cx="33" cy="33" r="6" fill="#0F172A" stroke="#F9A8D4" strokeWidth="2"/><circle cx="33" cy="47" r="6" fill="#0F172A" stroke="#F9A8D4" strokeWidth="2"/><circle cx="47" cy="40" r="6" fill="#0F172A" stroke="#F9A8D4" strokeWidth="2"/></>)
  },
  speaker_buzzer: {
    label: '22. جرس وسماعة مكالمات ومايك',
    render: makeTechSvgIcon('#3B82F6', <><path d="M26 34H34L44 24V56L34 46H26V34Z" fill="#60A5FA"/><path d="M50 32C54 36 54 44 50 48M55 27C61 34 61 46 55 53" stroke="#93C5FD" strokeWidth="2.5" strokeLinecap="round"/></>)
  },
  sim_adapter: {
    label: '23. أجهزة تشغيل شريحة IKOS وخطوط',
    render: makeTechSvgIcon('#2563EB', <><path d="M26 20H46L54 28V60H26V20Z" fill="#1E3A8A" stroke="#93C5FD" strokeWidth="2"/><rect x="32" y="34" width="16" height="18" rx="3" fill="#FBBF24"/></>)
  },
  car_holder: {
    label: '24. حامل وشاحن سيارة',
    render: makeTechSvgIcon('#0EA5E9', <><path d="M22 46L27 30H53L58 46H22Z" fill="#0284C7" stroke="#7DD3FC" strokeWidth="2"/><circle cx="28" cy="50" r="5" fill="#F8FAFC"/><circle cx="52" cy="50" r="5" fill="#F8FAFC"/></>)
  },
  memory_storage: {
    label: '25. كروت ميموري وفلاشات وتخزين',
    render: makeTechSvgIcon('#6366F1', <><path d="M26 20H50L54 26V60H26V20Z" fill="#312E81" stroke="#A5B4FC" strokeWidth="2"/><rect x="30" y="24" width="3" height="8" fill="#FBBF24"/><rect x="36" y="24" width="3" height="8" fill="#FBBF24"/><rect x="42" y="24" width="3" height="8" fill="#FBBF24"/></>)
  },
  repair_tools: {
    label: '26. معدات وأدوات صيانة وفحص',
    render: makeTechSvgIcon('#F97316', <><path d="M26 54L52 28M28 26L54 52" stroke="#FDBA74" strokeWidth="4" strokeLinecap="round"/><circle cx="27" cy="27" r="5" fill="#EA580C"/><circle cx="53" cy="27" r="5" fill="#EA580C"/></>)
  },
  soldering_iron: {
    label: '27. كاوية وهوت إير ومستلزمات فنيين',
    render: makeTechSvgIcon('#EF4444', <><path d="M24 56L48 32L54 38L30 62L24 56Z" fill="#DC2626" stroke="#FCA5A5" strokeWidth="2"/><path d="M48 32L58 22" stroke="#FDE047" strokeWidth="3.5" strokeLinecap="round"/></>)
  },
  ic_motherboard: {
    label: '28. آيسيهات وبورد ومكونات دقيقة',
    render: makeTechSvgIcon('#10B981', <><rect x="26" y="26" width="28" height="28" rx="4" fill="#065F46" stroke="#6EE7B7" strokeWidth="2"/><rect x="33" y="33" width="14" height="14" fill="#34D399"/><path d="M32 20V26M40 20V26M48 20V26M32 54V60M40 54V60M48 54V60" stroke="#6EE7B7" strokeWidth="2"/></>)
  },
  tablet_ipad: {
    label: '29. تابلت وآيباد (Tablets & iPad)',
    render: makeTechSvgIcon('#3B82F6', <><rect x="20" y="16" width="40" height="48" rx="6" fill="#1E3A8A" stroke="#93C5FD" strokeWidth="2"/><circle cx="40" cy="59" r="2" fill="#FFFFFF"/></>)
  },
  smart_pen: {
    label: '30. قلم تاتش ذكي (Stylus Pen)',
    render: makeTechSvgIcon('#A855F7', <><path d="M24 56L28 44L50 22L58 30L36 52L24 56Z" fill="#E9D5FF" stroke="#C084FC" strokeWidth="2"/></>)
  },
  microphone: {
    label: '31. مايك احترافي لاسلكي للبلوجرز',
    render: makeTechSvgIcon('#EC4899', <><rect x="33" y="18" width="14" height="24" rx="7" fill="#F472B6"/><path d="M26 36C26 44 32 50 40 50C48 50 54 44 54 36M40 50V60M32 60H48" stroke="#FBCFE8" strokeWidth="2.5" strokeLinecap="round"/></>)
  },
  tripod_gimbal: {
    label: '32. حامل ثلاثي ومانع اهتزاز',
    render: makeTechSvgIcon('#06B6D4', <><rect x="30" y="18" width="20" height="12" rx="3" fill="#22D3EE"/><path d="M40 30V44M40 44L26 60M40 44L54 60M40 44V60" stroke="#A5F3FC" strokeWidth="3" strokeLinecap="round"/></>)
  },
  router_wifi: {
    label: '33. راوتر وشبكات وواي فاي',
    render: makeTechSvgIcon('#3B82F6', <><rect x="20" y="44" width="40" height="14" rx="4" fill="#1D4ED8" stroke="#93C5FD" strokeWidth="2"/><path d="M28 44V26M52 44V26M34 30C38 26 42 26 46 30" stroke="#60A5FA" strokeWidth="2.5" strokeLinecap="round"/></>)
  },
  smart_tv: {
    label: '34. شاشات وتلفزيونات وTV Box',
    render: makeTechSvgIcon('#2563EB', <><rect x="18" y="22" width="44" height="28" rx="4" fill="#1E3A8A" stroke="#93C5FD" strokeWidth="2"/><path d="M32 56H48M40 50V56" stroke="#93C5FD" strokeWidth="3" strokeLinecap="round"/></>)
  },
  keyboard_mouse: {
    label: '35. كيبورد وماوس وملحقات كمبيوتر',
    render: makeTechSvgIcon('#8B5CF6', <><rect x="18" y="28" width="44" height="24" rx="4" fill="#2E1065" stroke="#C4B5FD" strokeWidth="2"/><circle cx="26" cy="36" r="2" fill="#FFFFFF"/><circle cx="34" cy="36" r="2" fill="#FFFFFF"/><circle cx="42" cy="36" r="2" fill="#FFFFFF"/><rect x="28" y="44" width="24" height="3" rx="1.5" fill="#C4B5FD"/></>)
  },
  cooling_fan: {
    label: '36. مراوح تبريد الموبايل للألعاب',
    render: makeTechSvgIcon('#0EA5E9', <><circle cx="40" cy="40" r="18" stroke="#38BDF8" strokeWidth="2.5"/><circle cx="40" cy="40" r="5" fill="#38BDF8"/><path d="M40 22C45 28 45 32 40 35M58 40C52 45 48 45 45 40M40 58C35 52 35 48 40 45M22 40C28 35 32 35 35 40" stroke="#7DD3FC" strokeWidth="3" strokeLinecap="round"/></>)
  },
  used_phones: {
    label: '37. أجهزة كسر زيرو ومستعمل مضمون',
    render: makeTechSvgIcon('#10B981', <><rect x="26" y="16" width="28" height="48" rx="6" fill="#064E3B" stroke="#34D399" strokeWidth="2"/><path d="M33 40L38 45L48 35" stroke="#6EE7B7" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></>)
  },
  vip_crown: {
    label: '38. قسم كبار العملاء (VIP)',
    render: makeTechSvgIcon('#F59E0B', <><path d="M22 52L26 28L35 38L40 24L45 38L54 28L58 52H22Z" fill="#FBBF24" stroke="#FDE68A" strokeWidth="2"/></>)
  },
  cashback_wallet: {
    label: '39. منتجات كاش باك وتوفير',
    render: makeTechSvgIcon('#10B981', <><rect x="20" y="26" width="40" height="30" rx="6" fill="#065F46" stroke="#34D399" strokeWidth="2"/><circle cx="50" cy="41" r="4" fill="#FBBF24"/></>)
  },
  global_import: {
    label: '40. استيراد وطلبات خاصة من الصين',
    render: makeTechSvgIcon('#3B82F6', <><circle cx="40" cy="40" r="18" stroke="#60A5FA" strokeWidth="2.2"/><ellipse cx="40" cy="40" rx="9" ry="18" stroke="#93C5FD" strokeWidth="1.8"/><line x1="22" y1="40" x2="58" y2="40" stroke="#93C5FD" strokeWidth="1.8"/></>)
  }
};

export const DEFAULT_HOME_SHORTCUT_ICONS = [
  { id: 'sc_1', label: 'شواحن', mode: 'preset', preset: 'charger', image: '', category: 'شواحن', filterMode: 'ALL', visible: true, showInSearch: true },
  { id: 'sc_2', label: 'كابلات ومحولات', mode: 'preset', preset: 'cable_usb', image: '', category: 'كابلات ومحولات', filterMode: 'ALL', visible: true, showInSearch: true },
  { id: 'sc_3', label: 'باور بانك', mode: 'preset', preset: 'powerbank', image: '', category: 'باور بانك', filterMode: 'ALL', visible: true, showInSearch: true },
  { id: 'sc_4', label: 'سماعات ومايكات', mode: 'preset', preset: 'headphones', image: '', category: 'سماعات ومايكات', filterMode: 'ALL', visible: true, showInSearch: true },
  { id: 'sc_5', label: 'اسكرينات', mode: 'preset', preset: 'screen_glass', image: '', category: 'اسكرينات وحماية كاميرا', filterMode: 'ALL', visible: true, showInSearch: true },
  { id: 'sc_6', label: 'جرابات', mode: 'preset', preset: 'case_armor', image: '', category: 'جرابات الموبايل', filterMode: 'ALL', visible: true, showInSearch: true },
  { id: 'sc_7', label: 'ساعات ذكية', mode: 'preset', preset: 'watch', image: '', category: 'ساعات وأساور ذكية', filterMode: 'ALL', visible: true, showInSearch: true },
  { id: 'sc_8', label: 'العروض', mode: 'preset', preset: 'offers', image: '', category: 'ALL', filterMode: 'DISCOUNTS', visible: true, showInSearch: false }
];

export const INITIAL_SITE_SETTINGS = {
  storeName: 'ELZOGHBI',
  storeSubtitle: 'SMART SHOPPING & ORIGINAL PRODUCTS',
  storeTagline: 'تشكيلة مختارة من المنتجات الأصلية بأعلى معايير الجودة • ضمان معتمد وشحن سريع لجميع المحافظات',
  homeSearchTitle: 'ابحث في الكتالوج الشامل',
  homeSearchSubtitle: 'تصفّح المنتجات الأصلية والمختارة بعناية وجاهزة للشحن الفوري',
  homeSearchPlaceholder: 'ابحث باسم المنتج، القسم، الماركة، أو الكود...',
  homeTopCategoriesTitle: 'الأقسام الأكثر طلباً:',
  homeModelsSectionTitle: 'تصفّح التشكيلة حسب القسم أو الموديل',
  homeModelsSectionSubtitle: 'اختر القسم أو الموديل لاستعراض كافة المنتجات المتوافقة فوراً',
  whatsappUrl: 'https://wa.me/447412835581',
  whatsappNumber: '+44 7412 835581',
  facebookUrl: 'https://facebook.com/elzoghbi.official',
  instagramUrl: 'https://instagram.com/elzoghbi.official',
  hotline: '19950',
  workingHours: 'كل يوم من 10 الصبح لحد 11 بالليل',
  termsTitle: 'قواعد الشغل والشروط العامة',
  termsText: 'كل المنتجات في ELZOGHBI مفحوصة ومضمونة. الأسعار بتتحدّث لحظياً، والكمية بتتحجزلك أول ما تكمّل الطلب.',
  returnPolicyTitle: 'سياسة الاسترجاع والضمان المعتمدة',
  returnPolicyText: 'الضمان ساري حسب المدة الموضحة لكل منتج من يوم الاستلام، مع بشرط الحفاظ على الحالة الأصلية والملحقات.',
  deliveryPolicyTitle: 'سياسة الشحن والتوصيل السريع',
  deliveryPolicyText: 'بنوصّل لكل المحافظات في خلال 24 لـ 48 ساعة، وتقدر تعاين وتفحص طلبك وقت الاستلام قبل الدفع.',
  paymentMethods: INITIAL_PAYMENT_METHODS,
  showHomeAds: true,
  showHomeModels: true,
  tickerEnabled: false,
  tickerText: '',
  tickerSpeed: 25,
  tickerColor: 'blue',
  bannerEnabled: false,
  bannerText: '',
  bannerColor: 'amber',
  registrationTermsTitle: 'الشروط والأحكام',
  registrationTermsText: DEFAULT_REGISTRATION_TERMS,
  supabaseUrl: 'https://pomuumsgsujcgvamaxmr.supabase.co',
  supabaseAnonKey: 'sb_publishable_Y4XbNsaCNXR9_VUctCpimg_P2C7Cu_Q',

  // --- Super Admin Feature Flags & CRO Controls ---
  enableLiveSocialProof: true,
  socialProofIntervalSec: 35,
  socialProofDemoEnabled: true,
  socialProofCustomCities: 'المنصورة - الدقهلية, أجا - الدقهلية, ميت غمر - الدقهلية, السنبلاوين - الدقهلية, طلخا - الدقهلية, القاهرة, الإسكندرية, طنطا, الزقازيق, دمياط',

  enableSpinToWin: true,
  spinWheelTitle: '🎁 لف عجلة الحظ واكسب هديتك الفورية!',
  spinWheelSubtitle: 'فرصة حقيقية لكل زائر جديد: شحن مجاني، خصم فوري، أو هدية مجانية!',
  spinWheelPrizes: DEFAULT_SPIN_PRIZES,

  enableFreeShippingBar: true,
  freeShippingTargetBase: 2000,

  enableSmartCrossSell: true,
  crossSellBundleDiscountPct: 10,
  pinnedCrossSellPartIds: [],

  enableWalletCashback: true,
  defaultCashbackPct: 2,
  cashbackMaxPartPrice: 1500,
  cashbackPartMap: {},

  enableQualityTiers: true,
  tierOriginalLabel: 'أصلي 100%',
  tierFirstClassLabel: 'فرز أول',
  tierFirstClassRatio: 60,
  tierEconomyLabel: 'اقتصادي',
  tierEconomyRatio: 35,

  enableTrustBadges: true,
  enableExitIntentPopup: true,
  exitIntentDiscountPct: 5,
  exitIntentPromoCode: 'STAY5',
  lowStockUrgencyThreshold: 5,

  enableBuyMoreSaveMore: true,
  qtyTier2Min: 2,
  qtyTier2DiscountPct: 5,
  qtyTier3Min: 3,
  qtyTier3DiscountPct: 10,

  enableCashierImpulse: true,
  cashierMaxPrice: 1000,

  enableLoyaltyTiers: true,
  loyaltySilverMinOrders: 4,
  loyaltyGoldMinOrders: 10,
  loyaltyDiamondMinOrders: 20,
  loyaltyInactivityDays: 90,

  enableFamilySavedDevices: true,
  enableRepurchaseReminders: true,
  repurchaseReminderMonths: 6,
  repurchaseDiscountPct: 10,
  repurchasePromoCode: 'RENEW10',

  enableVipSecretRoute: true,
  vipMinOrdersRequired: 3,
  vipSecretToken: 'elzoghbi-vip',

  enableWarrantyLookup: true,
  defaultWarrantyDays: 90,

  enableReferralProgram: true,
  referralRewardType: 'fixed', // 'fixed' | 'percentage'
  referralRewardFixedAmount: 50,
  referralRewardPct: 5,

  enableBirthdayAndSeasonal: true,
  birthdayCouponCode: 'BDAY15',
  birthdayDiscountPct: 15,
  seasonalCampaignActive: false,
  seasonalCampaignName: 'عروض الجمعة البيضاء والموسم 🖤',
  seasonalCouponCode: 'SEASON10',
  seasonalDiscountPct: 10,

  keepOutOfStockVisible: true,
  restockWaitlist: [],
  analyticsRecoveredCartsCount: 0,
  analyticsRecoveredCartsValue: 0,
  analyticsCouponsUsedCount: 0
};

export const QUALITY_GRADE_SUGGESTIONS = [
  'أصلي توكيل Service Pack',
  'خلع أصلي Pulled',
  'أوليد OLED',
  'إن سيل In-Cell',
  'كوبي High Copy',
  'سعة أصلية 100% Diagnostics',
  'سعة مضاعفة High Capacity',
  'أصلي بضمان سنة (إكسسوارات)',
  'درجة أولى A+ ممتاز',
  'درجة اقتصادية تجاري',
  'مجدد بحالة الزيرو Refurbished'
];

export const INITIAL_PARTS = [
  {
    id: 'prt_acc_1',
    createdAt: '2026-11-01 10:00',
    sku: 'ACC-CASE-MAG',
    modelId: 'mdl_15pm',
    category: 'جرابات وحمايات',
    name: 'جراب حماية ماج سيف مقاوم للصدمات (شفاف مضاد للاصفرار)',
    qualityGrade: 'أصلي بضمان سنة (إكسسوارات)',
    colors: ['شفاف كريستال', 'أسود مطفي', 'كحلي'],
    compatibleModels: ['iPhone 15 Pro Max', 'iPhone 14 Pro Max', 'Samsung S24 Ultra'],
    searchAliases: 'جراب كفر حماية ماج سيف اصلي فرز اول اقتصادي',
    description: 'حماية فائقة للكاميرا والحواف مع حلقة مغناطيسية قوية للشحن اللاسلكي.',
    warrantyText: 'ضمان استبدال 60 يوم ضد الاصفرار والعيوب',
    image: PART_IMAGES.backglass,
    stock: 35,
    lowStockThreshold: 5,
    maxOrderQty: 20,
    costPrice: 65,
    basePrice: 300,
    cashbackEnabled: true,
    cashbackPct: 3,
    customGroupPrices: {
      _cashbackEnabled: true,
      _cashbackPct: 3,
      _tierOriginalPrice: 300,
      _tierFirstClassPrice: 180,
      _tierEconomyPrice: 90
    },
    waitlistCount: 0
  },
  {
    id: 'prt_acc_2',
    createdAt: '2026-11-01 11:00',
    sku: 'ACC-GLASS-9H',
    modelId: 'mdl_15pm',
    category: 'جرابات وحمايات',
    name: 'إسكرينة زجاج نانو 9H مضادة للبصمة والصدمات (Full Glue)',
    qualityGrade: 'أصلي بضمان سنة (إكسسوارات)',
    colors: ['شفاف HD', 'برايفسي (مضاد للتجسس)'],
    compatibleModels: ['iPhone 15 Pro Max', 'iPhone 13 Pro Max', 'Samsung S24 Ultra', 'Redmi Note 13'],
    searchAliases: 'اسكرينة سكرينة حماية زجاج نانو 9H',
    description: 'طبقة حماية نانو ضد الخدش والكسر مع ملمس ناعم جداً وحواف دائرية.',
    warrantyText: 'ضمان 30 يوم ضد العيوب',
    image: PART_IMAGES.screen,
    stock: 80,
    lowStockThreshold: 10,
    maxOrderQty: 30,
    costPrice: 18,
    basePrice: 85,
    cashbackEnabled: true,
    cashbackPct: 3,
    customGroupPrices: {
      _cashbackEnabled: true,
      _cashbackPct: 3,
      _tierOriginalPrice: 85,
      _tierFirstClassPrice: 50,
      _tierEconomyPrice: 25
    },
    waitlistCount: 0
  },
  {
    id: 'prt_acc_3',
    createdAt: '2026-11-01 12:00',
    sku: 'ACC-CABLE-PD',
    modelId: 'mdl_15pm',
    category: 'شواحن وكابلات',
    name: 'كابل شحن سريع قماش ضد القطع (Type-C PD 60W)',
    qualityGrade: 'أصلي بضمان سنة (إكسسوارات)',
    colors: ['أبيض', 'أسود'],
    compatibleModels: ['جميع الأجهزة المتوافقة مع Type-C'],
    searchAliases: 'كابل وصلة شاحن تايب سي سريع',
    description: 'كابل شحن ونقل بيانات فائق السرعة مغلف بطبقة قماش مقواة تتحمل الثني المستمر.',
    warrantyText: 'ضمان استبدال 6 شهور بالرقم',
    image: PART_IMAGES.flex,
    stock: 45,
    lowStockThreshold: 6,
    maxOrderQty: 25,
    costPrice: 35,
    basePrice: 150,
    cashbackEnabled: true,
    cashbackPct: 2,
    customGroupPrices: {
      _cashbackEnabled: true,
      _cashbackPct: 2,
      _tierOriginalPrice: 150,
      _tierFirstClassPrice: 95,
      _tierEconomyPrice: 45
    },
    waitlistCount: 0
  },
  {
    id: 'prt_acc_4',
    createdAt: '2026-11-01 12:30',
    sku: 'ACC-CLEAN-KIT',
    modelId: 'mdl_15pm',
    category: 'إكسسوارات وعناية',
    name: 'طقم تنظيف وعناية متعدد الاستخدامات + حامل مكتب ذكي',
    qualityGrade: 'درجة أولى A+ ممتاز',
    colors: ['أبيض', 'أسود'],
    compatibleModels: ['مناسب لجميع الأجهزة والاستخدام اليومي'],
    searchAliases: 'حامل ستاند منظف طقم عناية كاشير',
    description: 'إضافة عملية بسيطة ومميزة للمكتب والسيارة بسعر اقتصادي.',
    warrantyText: 'ضمان 30 يوم',
    image: PART_IMAGES.camera,
    stock: 60,
    lowStockThreshold: 8,
    maxOrderQty: 20,
    costPrice: 12,
    basePrice: 30,
    cashbackEnabled: true,
    cashbackPct: 2,
    customGroupPrices: {
      _cashbackEnabled: true,
      _cashbackPct: 2,
      _tierOriginalPrice: 30,
      _tierFirstClassPrice: 20,
      _tierEconomyPrice: 15
    },
    waitlistCount: 0
  },
  {
    id: 'prt_vip_1',
    createdAt: '2026-11-01 13:00',
    sku: 'VIP-BOX-PRO',
    modelId: 'mdl_15pm',
    category: 'عروض وباكدجات VIP',
    name: 'باكدج VIP الحصري (شاحن فائق السرعة + كابل أصلي + جراب + حماية كاملة)',
    qualityGrade: 'أصلي بضمان سنة (إكسسوارات)',
    colors: ['أسود ملكي', 'أبيض'],
    compatibleModels: ['حصري لعملاء الرابط الخاص VIP'],
    searchAliases: 'باكدج عرض جملة vip',
    description: 'باكدج متكامل بسعر الجملة الحصري لعملاء الـ VIP فقط.',
    warrantyText: 'ضمان ذهبي شامل لمدة سنة بالرقم',
    image: PART_IMAGES.battery,
    stock: 20,
    lowStockThreshold: 4,
    maxOrderQty: 10,
    costPrice: 550,
    basePrice: 1250,
    vipPrice: 790,
    isVipOnly: true,
    cashbackEnabled: false,
    cashbackPct: 0,
    customGroupPrices: {
      'grp_vip_flat': 790,
      _isVipOnly: true,
      _vipPrice: 790,
      _oldPrice: 1250,
      _cashbackEnabled: false,
      _cashbackPct: 0
    },
    waitlistCount: 0
  },
  {
    id: 'prt_1',
    createdAt: '2026-10-30 10:00',
    sku: 'SCR-15PM-ORG',
    modelId: 'mdl_15pm',
    category: 'شاشات كاملة',
    name: 'شاشة iPhone 15 Pro Max أصلية خلع (Pulled)',
    qualityGrade: 'خلع أصلي Pulled',
    colors: ['أسود تيتانيوم'],
    compatibleModels: ['iPhone 15 Pro Max'],
    searchAliases: 'شاشه ايفون ١٥ برو ماكس اصلي خلع تاتش',
    description: 'شاشة أصلية خلع جهاز بحالة الزيرو تدعم 120Hz ProMotion ونقل الداتا بدون رسالة تحذير.',
    warrantyText: 'ضمان تجربة ومعاينة 14 يوم بحالته الأصلية',
    image: PART_IMAGES.screen,
    stock: 9,
    lowStockThreshold: 5,
    maxOrderQty: 3,
    costPrice: 13800,
    basePrice: 16500,
    customGroupPrices: { 'grp_vip_flat': 15200 },
    waitlistCount: 0
  },
  {
    id: 'prt_2',
    createdAt: '2026-10-29 14:20',
    sku: 'SCR-15PM-OLED',
    modelId: 'mdl_15pm',
    category: 'شاشات كاملة',
    name: 'شاشة iPhone 15 Pro Max أوليد GX-Pro (Soft OLED)',
    qualityGrade: 'أوليد OLED',
    colors: ['أسود'],
    compatibleModels: ['iPhone 15 Pro Max'],
    searchAliases: 'شاشه ايفون 15 برو ماكس اوليد جي اكس gx oled',
    description: 'شاشة سوفت أوليد درجة أولى ألوان مطابقة للأصلي، حواف نحيفة، قابلة لنقل آي سي الشاشة.',
    warrantyText: 'ضمان 30 يوم ضد عيوب الصناعة بشرط سلامة الفلاتة والختم',
    image: PART_IMAGES.screen,
    stock: 3,
    lowStockThreshold: 5,
    maxOrderQty: 5,
    costPrice: 5400,
    basePrice: 6800,
    customGroupPrices: {},
    waitlistCount: 0
  },
  {
    id: 'prt_3',
    createdAt: '2026-10-31 09:15',
    sku: 'BAT-15PM-DIAG',
    modelId: 'mdl_15pm',
    category: 'بطاريات',
    name: 'بطارية iPhone 15 Pro Max أصلية تظهر نسبة 100% (Diagnostics)',
    qualityGrade: 'أصلي توكيل Service Pack',
    colors: ['قياسي'],
    compatibleModels: ['iPhone 15 Pro Max'],
    searchAliases: 'بطاريه ايفون 15 برو ماكس اصليه سيرفس باك',
    description: 'بطارية سعة 4441mAh تدعم الضبط الرسمي Apple Diagnostics وتظهر نسبة صحة البطارية 100% مباشرة.',
    warrantyText: 'ضمان 6 شهور استبدال فوري ضد الانتفاخ أو التسريب',
    image: PART_IMAGES.battery,
    stock: 18,
    lowStockThreshold: 6,
    maxOrderQty: 10,
    costPrice: 1450,
    basePrice: 1950,
    customGroupPrices: {},
    waitlistCount: 0
  },
  {
    id: 'prt_4',
    createdAt: '2026-10-25 11:00',
    sku: 'CAM-15PM-REAR',
    modelId: 'mdl_15pm',
    category: 'كاميرات',
    name: 'وحدة كاميرا خلفية ثلاثية iPhone 15 Pro Max 5x Zoom',
    qualityGrade: 'خلع أصلي Pulled',
    colors: ['قياسي'],
    compatibleModels: ['iPhone 15 Pro Max'],
    searchAliases: 'كاميرا خلفيه ايفون 15 برو ماكس زووم',
    description: 'كاميرا خلفية أصلية خلع مضمونة الفوكس والتثبيت البصري OIS وعدسة البيريسكوب 5x.',
    warrantyText: 'ضمان تجربة 7 أيام بالختم المائي',
    image: PART_IMAGES.camera,
    stock: 0,
    lowStockThreshold: 3,
    maxOrderQty: 2,
    costPrice: 4900,
    basePrice: 6200,
    customGroupPrices: {},
    waitlistCount: 7
  },
  {
    id: 'prt_5',
    createdAt: '2026-10-31 18:40',
    sku: 'SCR-S24U-SP',
    modelId: 'mdl_s24u',
    category: 'شاشات كاملة',
    name: 'شاشة Samsung S24 Ultra أصلية توكيل بالفريم (Service Pack)',
    qualityGrade: 'أصلي توكيل Service Pack',
    colors: ['تيتانيوم رمادي', 'تيتانيوم أسود', 'تيتانيوم بنفسجي'],
    compatibleModels: ['Samsung Galaxy S24 Ultra', 'SM-S928B'],
    searchAliases: 'شاشه سامسونج اس 24 الترا اصلي توكيل بالفريم s24 ultra',
    description: 'شاشة Dynamic AMOLED 2X أصلية بعلبة التوكيل شاملة الإطار المعدني وفلاتة البصمة الالتراسونيك.',
    warrantyText: 'ضمان توكيل قبل فك الاستيكر الداخلي',
    image: PART_IMAGES.screen,
    stock: 4,
    lowStockThreshold: 5,
    maxOrderQty: 2,
    costPrice: 11200,
    basePrice: 13400,
    customGroupPrices: {},
    waitlistCount: 0
  },
  {
    id: 'prt_6',
    createdAt: '2026-10-28 16:30',
    sku: 'FLX-S24U-CHG',
    modelId: 'mdl_s24u',
    category: 'فلاتات وبورد شحن',
    name: 'بوردة شحن Samsung S24 Ultra أصلية تدعم 45W Super Fast',
    qualityGrade: 'أصلي توكيل Service Pack',
    colors: ['أخضر أصلي'],
    compatibleModels: ['Samsung Galaxy S24 Ultra', 'Samsung Galaxy S23 Ultra (فلاتة مشتركة فرعية)'],
    searchAliases: 'فلاته شحن بورده شحن سامسونج اس 24 الترا سوكت تايب سي',
    description: 'بوردة شحن أصلية بجميع الآيسيهات وفلاتر الشبكة والمايك الأصلي تدعم الشحن السريع 45 وات ونقل البيانات.',
    warrantyText: 'ضمان 14 يوم بدون آثار لحام كاوية',
    image: PART_IMAGES.flex,
    stock: 25,
    lowStockThreshold: 8,
    maxOrderQty: 15,
    costPrice: 420,
    basePrice: 650,
    customGroupPrices: {},
    waitlistCount: 0
  },
  {
    id: 'prt_7',
    createdAt: '2026-10-24 12:10',
    sku: 'SCR-13-INCELL',
    modelId: 'mdl_13',
    category: 'شاشات كاملة',
    name: 'شاشة iPhone 13 / 13 Pro إن سيل عالية الإضاءة (FHD In-Cell)',
    qualityGrade: 'إن سيل In-Cell',
    colors: ['أسود'],
    compatibleModels: ['iPhone 13', 'iPhone 13n'],
    searchAliases: 'شاشه ايفون 13 ان سيل اقتصاديه تاتش',
    description: 'شاشة اقتصادية FHD In-Cell بإضاءة 650 شمعة واستجابة تاتش سريعة جداً مناسبة للتجديد الاقتصادي.',
    warrantyText: 'ضمان 30 يوم استبدال ومعاينة بحالته الأصلية',
    image: PART_IMAGES.screen,
    stock: 32,
    lowStockThreshold: 10,
    maxOrderQty: 20,
    costPrice: 1150,
    basePrice: 1550,
    customGroupPrices: {},
    waitlistCount: 0
  },
  {
    id: 'prt_8',
    createdAt: '2026-10-27 15:00',
    sku: 'BAT-13-HIGH',
    modelId: 'mdl_13',
    category: 'بطاريات',
    name: 'بطارية iPhone 13 / 13 Pro سعة مضاعفة 3550mAh بشريحة TI',
    qualityGrade: 'أوليد OLED',
    colors: ['أسود ذهبي'],
    compatibleModels: ['iPhone 13', 'iPhone 13 Pro'],
    searchAliases: 'بطاريه ايفون ١٣ سعه عاليه',
    description: 'بطارية خلايا كوبالت صافي بشريحة Texas Instruments الأصلية مع لاصق ووتربروف مجاني.',
    warrantyText: 'ضمان 6 شهور استبدال',
    image: PART_IMAGES.battery,
    stock: 2,
    lowStockThreshold: 5,
    maxOrderQty: 10,
    costPrice: 520,
    basePrice: 780,
    customGroupPrices: {},
    waitlistCount: 0
  },
  {
    id: 'prt_9',
    createdAt: '2026-10-30 20:00',
    sku: 'SCR-RN13-AMO',
    modelId: 'mdl_rn13',
    category: 'شاشات كاملة',
    name: 'شاشة Redmi Note 13 Pro 5G / Poco X6 أموليد تدعم البصمة',
    qualityGrade: 'أوليد OLED',
    colors: ['أسود بدون فريم', 'أسود بالفريم'],
    compatibleModels: ['Redmi Note 13 Pro 5G', 'Poco X6 5G'],
    searchAliases: 'شاشه ريدمي نوت 13 برو بوكو اكس 6 اموليد بصمه',
    description: 'شاشة أموليد مشتركة متوافقة مع Redmi Note 13 Pro 5G و Poco X6 5G وتدعم بصمة الشاشة و120Hz.',
    warrantyText: 'ضمان معاينة وتجربة المنتج قبل الاستخدام',
    image: PART_IMAGES.screen,
    stock: 14,
    lowStockThreshold: 5,
    maxOrderQty: 8,
    costPrice: 1650,
    basePrice: 2200,
    customGroupPrices: {},
    waitlistCount: 0
  },
  {
    id: 'prt_10',
    createdAt: '2026-10-26 13:45',
    sku: 'FLX-UNI-TYPEC',
    modelId: 'mdl_a54',
    category: 'فلاتات وبورد شحن',
    name: 'بوردة شحن Samsung A54 5G / A34 5G أصلية مع آي سي الحماية',
    qualityGrade: 'أصلي توكيل Service Pack',
    colors: ['أزرق أصلي'],
    compatibleModels: ['Samsung Galaxy A54 5G', 'Samsung Galaxy A34 5G'],
    searchAliases: 'فلاته شحن سامسونج a54 a34 بورده شحن',
    description: 'بوردة شحن أصلية توكيل تعالج مشكلة علامة الرطوبة والمثلث الأصفر وتدعم الشحن السريع 25W.',
    warrantyText: 'ضمان 14 يوم بالختم',
    image: PART_IMAGES.flex,
    stock: 0,
    lowStockThreshold: 5,
    maxOrderQty: 10,
    costPrice: 280,
    basePrice: 440,
    customGroupPrices: {},
    waitlistCount: 12
  },
  {
    id: 'prt_11',
    createdAt: '2026-11-01 09:00',
    sku: 'ACC-MAG-CASE15',
    modelId: 'mdl_15pm',
    category: 'جرابات وإكسسوارات حماية',
    name: 'جراب ماج سيف شفاف مقاوم للصدمات iPhone 15 Pro Max + اسكرينة 9H',
    qualityGrade: 'أصلي توكيل Service Pack',
    colors: ['شفاف بحلقة ماج سيف', 'أسود مطفي', 'تيتانيوم'],
    compatibleModels: ['iPhone 15 Pro Max'],
    searchAliases: 'جراب كفر ماج سيف اسكرينة حماية ايفون 15 برو ماكس اكسسوار',
    description: 'طقم حماية متكامل لـ iPhone 15 Pro Max يشمل جراب MagSafe مضاد للاصفرار مع اسكرينة زجاج مقوى 9H ضد الكسر.',
    warrantyText: 'ضمان استبدال ضد عيوب الصناعة',
    image: PART_IMAGES.camera,
    stock: 45,
    lowStockThreshold: 10,
    maxOrderQty: 30,
    costPrice: 180,
    basePrice: 320,
    customGroupPrices: {},
    waitlistCount: 0
  },
  {
    id: 'prt_12',
    createdAt: '2026-11-01 09:30',
    sku: 'ACC-GAN-45W',
    modelId: 'mdl_s24u',
    category: 'شواحن وكابلات أصلية',
    name: 'شاحن جداري فائق السرعة 45W GaN PD Type-C مع كابل 5A أصلي',
    qualityGrade: 'أصلي توكيل Service Pack',
    colors: ['أسود', 'أبيض'],
    compatibleModels: ['Samsung Galaxy S24 Ultra', 'iPhone 15 Pro Max', 'جميع أجهزة Type-C'],
    searchAliases: 'شاحن اصلي 45 وات كابل تايب سي شحن سريع سامسونج ايفون اكسسوار',
    description: 'شاحن GaN ذكي 45 وات يدعم Super Fast Charging 2.0 لسامسونج والشحن السريع للآيفون مع حماية ضد الحرارة.',
    warrantyText: 'ضمان سنة كاملة استبدال فوري',
    image: PART_IMAGES.flex,
    stock: 38,
    lowStockThreshold: 8,
    maxOrderQty: 25,
    costPrice: 390,
    basePrice: 580,
    customGroupPrices: {},
    waitlistCount: 0
  },
  {
    id: 'prt_13',
    createdAt: '2026-11-01 10:00',
    sku: 'ACC-PODS-PRO2',
    modelId: 'mdl_15pm',
    category: 'سماعات وساعات ذكية',
    name: 'سماعة لاسلكية Pro 2 عزل ضوضاء ANC مايك نقي لمكالمات الموبايل',
    qualityGrade: 'أوليد OLED',
    colors: ['أبيض'],
    compatibleModels: ['iPhone 15 Pro Max', 'iPhone 13', 'Samsung Galaxy S24 Ultra', 'جميع الموديلات والأقسام'],
    searchAliases: 'سماعه بلوتوث ايربودز برو تو سماعات لاسلكيه اكسسوار موبايل',
    description: 'سماعة بلوتوث 5.3 بصوت محيطي وعزل ضوضاء نشط ANC وعلبة شحن تدعم الشحن اللاسلكي ومنفذ Type-C.',
    warrantyText: 'ضمان 3 شهور ضد عيوب الصوت والشحن',
    image: PART_IMAGES.battery,
    stock: 22,
    lowStockThreshold: 5,
    maxOrderQty: 15,
    costPrice: 480,
    basePrice: 750,
    customGroupPrices: {},
    waitlistCount: 0
  }
];

export const AVATAR_PRESETS = [
  { id: 'av_blue', label: 'أيقونة حساب تجاري (أزرق)', bg: 'from-blue-600 to-indigo-700', text: 'TF' },
  { id: 'av_emerald', label: 'أيقونة تاجر معتمد (أخضر)', bg: 'from-emerald-600 to-teal-700', text: 'VIP' },
  { id: 'av_amber', label: 'أيقونة موزع ذهبي (ذهبي)', bg: 'from-amber-500 to-orange-600', text: 'PRO' },
  { id: 'av_purple', label: 'أيقونة شركة/مؤسسة (بنفسجي)', bg: 'from-purple-600 to-fuchsia-700', text: 'CO' },
  { id: 'av_slate', label: 'أيقونة كلاسيكية (داكن)', bg: 'from-nav to-nav', text: 'SH' }
];

export const INITIAL_CLIENTS = []; // Demo accounts removed for production security

export const INITIAL_ACCOUNT_REQUESTS = []; // Fake demo rows removed (PDF audit B3) — real data loads from the server; a fresh browser must never show invented customers/orders.

export const INITIAL_ORDERS = []; // Fake demo rows removed (PDF audit B3) — real data loads from the server; a fresh browser must never show invented customers/orders.

export const INITIAL_RETURNS = []; // Fake demo rows removed (PDF audit B3) — real data loads from the server; a fresh browser must never show invented customers/orders.

export const INITIAL_COMPLAINTS = []; // Fake demo rows removed (PDF audit B3) — real data loads from the server; a fresh browser must never show invented customers/orders.

export const ORDER_STATUSES = [
  'تم الاستلام',
  'جاري التجهيز',
  'جاهز للتسليم',
  'في الطريق (دليفري)',
  'تم التسليم',
  'ملغي'
];
