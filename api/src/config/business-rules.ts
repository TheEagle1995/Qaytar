/**
 * Mahsulot spetsifikatsiyasidan kelgan biznes qoidalari — bir joyda.
 * O'zgartirish faqat shu fayl orqali, kod ichida "sehrli raqam" yo'q.
 */
export const RULES = {
  /** Tashkent: UTC+5, yozgi vaqt yo'q */
  TZ_OFFSET_MIN: 5 * 60,

  request: {
    /** So'rov ochiq turadigan muddat (soat), vaqt oralig'i tugashidan oldin ham yopiladi */
    maxOpenHours: 72,
    minWindowMinutes: 30,
    maxWindowDaysAhead: 14,
    maxPhotos: 6,
    minPhotos: 1,
    /** Shundan kam taxminiy kg → "yig'uvchi kelmasligi mumkin" ogohlantirishi */
    smallVolumeKg: 10,
    /** Bitimgacha manzilni yashirish: koordinatalar shu aniqlikkacha yaxlitlanadi (~110 m) */
    feedCoordPrecision: 3,
  },

  /** Taxminiy birlik → kg (faqat taxmin uchun, haqiqiy vazn tarozida) */
  unitToKg: { KG: 1, BAG: 5, BOX: 0.5, PIECE: 0.03 } as const,

  offer: {
    /** Medianadan shuncha foiz past bo'lsa — "o'rtachadan past" belgisi */
    belowMedianRatio: 0.6,
  },

  pricing: {
    /** Hisoblangan mediana uchun minimal faol narxlar soni, aks holda seed narx */
    minSamplesForComputed: 5,
    /** Yig'uvchi narx ro'yxatini 24 soatda bir marta o'zgartira oladi */
    changeCooldownHours: 24,
    maxPricePerKg: 100_000,
  },

  deal: {
    /** "Yetib keldim" uchun GPS radiusi (metr) */
    arrivalRadiusM: 300,
    /** Vaqt oralig'i tugaganidan keyin shu daqiqadan so'ng topshiruvchi "kelmadi" deya oladi */
    noShowGraceMin: 30,
    /** Topshiruvchi tasdiqlamasa, avtomatik tasdiqlash (soat) */
    autoConfirmHours: 24,
    /** COMPLETED dan keyin nizo ochish muddati (soat) */
    disputeWindowHours: 72,
    maxWeightKgPerItem: 20_000,
  },

  trust: {
    /** Kelmaslik shu songa yetsa — avtomatik to'xtatish (admin ko'rib chiqadi) */
    autoSuspendNoShows: 3,
    autoSuspendDisputesLost: 3,
    /** Haqiqiy/taxminiy vazn nisbati o'rtachasi shundan past bo'lsa — tekshiruvga belgi */
    weightRatioFlag: 0.7,
    weightRatioMinSamples: 5,
  },
} as const;
