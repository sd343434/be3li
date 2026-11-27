import type { ApiErrorCode, Locale, Role, SellerStatus } from './types';

/** Arabic is the source language; English must have the same keys. */
const ar = {
  'brand.name': 'بيعلي',
  'brand.tagline': 'اعرض، بيع، وإحنا منوصّل.',
  'brand.courier': 'توصيل بيعلي',
  'brand.admin': 'لوحة الإدارة',

  'auth.title': 'تسجيل الدخول',
  'auth.subtitle': 'دخّل رقم هاتفك وبنبعتلك رمز تحقق.',
  'auth.phone': 'رقم الهاتف',
  'auth.phoneHint': 'بالصيغة الدولية مع مفتاح الدولة (+)',
  'auth.sendCode': 'ابعت الرمز',
  'auth.codeTitle': 'رمز التحقق',
  'auth.codeSubtitle': 'بعتنا رمز من 6 أرقام على {phone}',
  'auth.code': 'الرمز',
  'auth.verify': 'تأكيد',
  'auth.resend': 'ابعت الرمز مرة ثانية',
  'auth.resendIn': 'بتقدر تطلب رمز جديد بعد {seconds} ثانية',
  'auth.changePhone': 'غيّر الرقم',
  'auth.devCode': 'وضع التطوير — الرمز: {code}',
  'auth.logout': 'تسجيل الخروج',
  'auth.language': 'اللغة',
  'auth.adminOnly': 'الدخول للمشرفين فقط.',
  'auth.courierOnly': 'الدخول للمندوبين المفعّلين من الإدارة فقط.',

  'account.title': 'حسابي',
  'account.hello': 'أهلاً {name}',
  'account.name': 'الاسم',
  'account.namePlaceholder': 'اكتب اسمك',
  'account.save': 'حفظ',
  'account.saved': 'تم الحفظ',
  'account.role': 'نوع الحساب',
  'account.sellerStatus': 'حالة حساب البائع',
  'account.phone': 'رقم الهاتف',

  'home.heroTitle1': 'اعرض، بيع،',
  'home.heroTitle2': 'وإحنا منوصّل.',
  'home.heroBody': 'سوق للجديد وسوق للمستعمل بنفس التصنيفات. انشر منتجك كإعلان أو ريلز أو مزاد، وبيعلي توصّله لباب المشتري.',
  'home.waysTitle': 'ثلاث طرق لتعرض بضاعتك',
  'home.photoTitle': 'إعلان بالصور',
  'home.photoBody': 'صور واضحة وسعر ثابت. الطريقة الأسرع للبيع.',
  'home.reelTitle': 'ريلز',
  'home.reelBody': 'فيديو قصير يورجي المنتج على الطبيعة، والمشتري يطلبه من نفس الشاشة.',
  'home.auctionTitle': 'مزاد',
  'home.auctionBody': 'حدّد سعر البداية والمدة، وخلّي المشترين يتنافسوا.',
  'home.deliveryTitle': 'توصيل بيعلي',
  'home.deliveryBody': 'المنصة تستلم من البائع وتوصّل للمشتري، لكل الأقسام ما عدا العقارات.',
  'home.trustTitle': 'البيع بثقة',
  'home.trustBody': 'كل بائع يقدّم طلب، وما بينفتح حسابه إلا بعد مراجعة فريق بيعلي.',
  'home.badgeNew': 'جديد',
  'home.badgeUsed': 'مستعمل',
  'home.badgeAuction': 'مزاد',

  'nav.home': 'الرئيسية',
  'nav.reels': 'ريلز',
  'nav.add': 'أضف إعلان',
  'nav.auctions': 'مزادات',
  'nav.account': 'حسابي',
  'nav.newMarket': 'سوق الجديد',
  'nav.usedMarket': 'سوق المستعمل',
  'nav.realEstate': 'عقارات',
  'nav.login': 'دخول',
  'nav.startSelling': 'ابدأ البيع',

  'common.loading': 'لحظة…',
  'common.soon': 'قريباً',
  'common.soonBody': 'هذا القسم بينضاف بالمراحل الجاية.',
  'common.search': 'بحث',
  'common.active': 'فعّال',
  'common.disabled': 'موقوف',
  'common.all': 'الكل',
  'common.previous': 'السابق',
  'common.next': 'التالي',

  'admin.users': 'المستخدمون',
  'admin.usersCount': '{count} مستخدم',
  'admin.searchUsers': 'ابحث بالاسم أو رقم الهاتف',
  'admin.disable': 'إيقاف',
  'admin.enable': 'تفعيل',
  'admin.makeAdmin': 'اجعله مشرف',
  'admin.removeAdmin': 'إلغاء الإشراف',
  'admin.status': 'الحالة',
  'admin.actions': 'إجراءات',
  'admin.joined': 'تاريخ التسجيل',
  'admin.noUsers': 'ما في مستخدمين مطابقين.',
  'admin.you': 'أنت',

  'courier.ready': 'حسابك مفعّل',
  'courier.readyBody': 'مهام التوصيل بتظهر هون لما ينضاف قسم التوصيل.',

  'role.buyer': 'مشتري',
  'role.seller': 'بائع',
  'role.admin': 'مشرف',
  'role.courier': 'مندوب',

  'seller.none': 'ما قدّمت طلب',
  'seller.pending': 'قيد المراجعة',
  'seller.approved': 'بائع موثّق',
  'seller.rejected': 'مرفوض',
  'seller.suspended': 'موقوف',

  'error.validation_failed': 'تأكد من البيانات المدخلة.',
  'error.phone_invalid': 'رقم الهاتف مش صحيح. اكتبه بالصيغة الدولية.',
  'error.otp_rate_limited': 'طلبت رموز كثير. جرّب بعد شوي.',
  'error.otp_invalid': 'الرمز غلط أو انتهت صلاحيته.',
  'error.otp_too_many_attempts': 'محاولات كثيرة. اطلب رمز جديد.',
  'error.unauthorized': 'لازم تسجّل دخول.',
  'error.session_expired': 'انتهت الجلسة. سجّل دخول من جديد.',
  'error.account_disabled': 'الحساب موقوف. تواصل مع الإدارة.',
  'error.wrong_app': 'هذا الحساب ما بيقدر يدخل من هذا التطبيق.',
  'error.forbidden': 'ما عندك صلاحية.',
  'error.seller_not_approved': 'النشر متاح للبائعين الموثّقين فقط.',
  'error.not_found': 'مش موجود.',
  'error.internal_error': 'صار خطأ. جرّب مرة ثانية.',
} as const;

export type MessageKey = keyof typeof ar;

const en: Record<MessageKey, string> = {
  'brand.name': 'be3li',
  'brand.tagline': 'List it, sell it, we deliver it.',
  'brand.courier': 'be3li Delivery',
  'brand.admin': 'Admin panel',

  'auth.title': 'Sign in',
  'auth.subtitle': 'Enter your phone number and we will text you a code.',
  'auth.phone': 'Phone number',
  'auth.phoneHint': 'International format, starting with + and the country code',
  'auth.sendCode': 'Send code',
  'auth.codeTitle': 'Verification code',
  'auth.codeSubtitle': 'We sent a 6-digit code to {phone}',
  'auth.code': 'Code',
  'auth.verify': 'Verify',
  'auth.resend': 'Send the code again',
  'auth.resendIn': 'You can request a new code in {seconds}s',
  'auth.changePhone': 'Change number',
  'auth.devCode': 'Development mode — code: {code}',
  'auth.logout': 'Sign out',
  'auth.language': 'Language',
  'auth.adminOnly': 'Administrators only.',
  'auth.courierOnly': 'Only couriers activated by the admin team can sign in.',

  'account.title': 'My account',
  'account.hello': 'Hi {name}',
  'account.name': 'Name',
  'account.namePlaceholder': 'Your name',
  'account.save': 'Save',
  'account.saved': 'Saved',
  'account.role': 'Account type',
  'account.sellerStatus': 'Seller account status',
  'account.phone': 'Phone number',

  'home.heroTitle1': 'List it, sell it,',
  'home.heroTitle2': 'we deliver it.',
  'home.heroBody': 'One market for new and one for used, with the same categories. Publish as a photo listing, a reel or an auction, and be3li delivers to the buyer\'s door.',
  'home.waysTitle': 'Three ways to show your goods',
  'home.photoTitle': 'Photo listing',
  'home.photoBody': 'Clear photos and a fixed price. The fastest way to sell.',
  'home.reelTitle': 'Reels',
  'home.reelBody': 'A short video shows the product for real, and the buyer orders from the same screen.',
  'home.auctionTitle': 'Auction',
  'home.auctionBody': 'Set a starting price and a duration, and let buyers compete.',
  'home.deliveryTitle': 'be3li Delivery',
  'home.deliveryBody': 'The platform collects from the seller and delivers to the buyer, for every section except real estate.',
  'home.trustTitle': 'Sell with trust',
  'home.trustBody': 'Every seller applies, and the account opens only after the be3li team reviews it.',
  'home.badgeNew': 'New',
  'home.badgeUsed': 'Used',
  'home.badgeAuction': 'Auction',

  'nav.home': 'Home',
  'nav.reels': 'Reels',
  'nav.add': 'Add listing',
  'nav.auctions': 'Auctions',
  'nav.account': 'Account',
  'nav.newMarket': 'New market',
  'nav.usedMarket': 'Used market',
  'nav.realEstate': 'Real estate',
  'nav.login': 'Sign in',
  'nav.startSelling': 'Start selling',

  'common.loading': 'One moment…',
  'common.soon': 'Coming soon',
  'common.soonBody': 'This section arrives in a later phase.',
  'common.search': 'Search',
  'common.active': 'Active',
  'common.disabled': 'Disabled',
  'common.all': 'All',
  'common.previous': 'Previous',
  'common.next': 'Next',

  'admin.users': 'Users',
  'admin.usersCount': '{count} users',
  'admin.searchUsers': 'Search by name or phone',
  'admin.disable': 'Disable',
  'admin.enable': 'Enable',
  'admin.makeAdmin': 'Make admin',
  'admin.removeAdmin': 'Remove admin',
  'admin.status': 'Status',
  'admin.actions': 'Actions',
  'admin.joined': 'Joined',
  'admin.noUsers': 'No matching users.',
  'admin.you': 'You',

  'courier.ready': 'Your account is active',
  'courier.readyBody': 'Delivery tasks will show up here once delivery is added.',

  'role.buyer': 'Buyer',
  'role.seller': 'Seller',
  'role.admin': 'Admin',
  'role.courier': 'Courier',

  'seller.none': 'No application',
  'seller.pending': 'Under review',
  'seller.approved': 'Verified seller',
  'seller.rejected': 'Rejected',
  'seller.suspended': 'Suspended',

  'error.validation_failed': 'Please check what you entered.',
  'error.phone_invalid': 'That phone number is not valid. Use the international format.',
  'error.otp_rate_limited': 'Too many codes requested. Try again shortly.',
  'error.otp_invalid': 'The code is wrong or has expired.',
  'error.otp_too_many_attempts': 'Too many attempts. Request a new code.',
  'error.unauthorized': 'Please sign in.',
  'error.session_expired': 'Your session expired. Sign in again.',
  'error.account_disabled': 'This account is disabled. Contact support.',
  'error.wrong_app': 'This account cannot sign in from this app.',
  'error.forbidden': 'You do not have permission.',
  'error.seller_not_approved': 'Only verified sellers can publish.',
  'error.not_found': 'Not found.',
  'error.internal_error': 'Something went wrong. Try again.',
};

export const messages: Record<Locale, Record<MessageKey, string>> = { ar, en };

export const DEFAULT_LOCALE: Locale = 'ar';

export function isRtl(locale: Locale): boolean {
  return locale === 'ar';
}

export function translate(
  locale: Locale,
  key: MessageKey,
  vars: Record<string, string | number> = {},
): string {
  const template = messages[locale][key] ?? messages.ar[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}

export type Translator = (key: MessageKey, vars?: Record<string, string | number>) => string;

export function createTranslator(locale: Locale): Translator {
  return (key, vars) => translate(locale, key, vars);
}

export const errorKey = (code: ApiErrorCode): MessageKey => `error.${code}`;
export const roleKey = (role: Role): MessageKey => `role.${role}`;
export const sellerStatusKey = (status: SellerStatus): MessageKey => `seller.${status}`;
