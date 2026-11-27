/**
 * الـ «3» (حرف العين) — ذيله سهم متجه لليسار، من البائع للمشتري.
 * يُرسم كخط (stroke) بدون تعبئة، بنهايات وزوايا دائرية.
 */
export const mark = {
  viewBox: '0 0 40 66',
  width: 40,
  height: 66,
  path: 'M7 15 A12 12 0 1 1 19 27 A12 12 0 0 1 19 51 H4 M12 43 L4 51 L12 59',
  strokeWidth: 7.5,
} as const;

/** السهم تحت كلمة «بيعلي»: خط أفقي ورأس سهم لليسار بنفس سماكة العلامة. */
export const underlineArrow = {
  viewBox: '0 0 120 20',
  width: 120,
  height: 20,
  path: 'M116 10 H5 M13 3 L5 10 L13 17',
  strokeWidth: 4.5,
} as const;

/** أصغر حجم مسموح: الشعار الكامل 80px عرضاً، والأيقونة وحدها 24px. */
export const logoMinSize = { full: 80, icon: 24 } as const;
