import type { NotificationType } from '@be3li/shared';

/**
 * What a push notification says. The server cannot load the apps' message
 * catalogue, so the short texts live here; the type makes sure none is missing.
 * {number} and {title} are filled from the notification.
 */
export const PUSH_TEXTS: Record<NotificationType, { ar: string; en: string }> = {
  seller_application_received: { ar: 'استلمنا طلب حساب البائع، وهو قيد المراجعة.', en: 'We received your seller application. It is under review.' },
  seller_approved: { ar: 'مبروك! تمت الموافقة على حساب البائع. صار بإمكانك النشر.', en: 'Congratulations! Your seller account is approved. You can publish now.' },
  seller_rejected: { ar: 'تم رفض طلب حساب البائع.', en: 'Your seller application was rejected.' },
  seller_suspended: { ar: 'تم إيقاف حساب البائع.', en: 'Your seller account was suspended.' },
  seller_reinstated: { ar: 'تم إرجاع تفعيل حساب البائع.', en: 'Your seller account is active again.' },
  listing_hidden: { ar: 'الإدارة أخفت إعلانك: {title}', en: 'The admin team hid your listing: {title}' },
  listing_restored: { ar: 'رجع إعلانك ظاهر: {title}', en: 'Your listing is visible again: {title}' },
  order_update: { ar: 'تحديث على طلب رقم {number}', en: 'Order #{number} was updated' },
  delivery_offered: { ar: 'مهمة توصيل جديدة: طلب رقم {number}', en: 'New delivery task: order #{number}' },
  order_at_warehouse: { ar: 'طلب رقم {number} وصل مستودع شركة التوصيل', en: 'Order #{number} reached the delivery company warehouse' },
  auction_outbid: { ar: 'في حدا زايد عليك بمزاد «{title}». ارجع وزايد قبل ما يخلص.', en: 'Someone outbid you on “{title}”. Bid again before it ends.' },
  auction_won: { ar: 'مبروك! ربحت مزاد «{title}». ادفع العربون خلال ساعة لتثبيت الطلب.', en: 'Congratulations! You won “{title}”. Pay the deposit within one hour to confirm.' },
  auction_unsold: { ar: 'انتهى مزاد «{title}» بدون بيع.', en: 'Your auction “{title}” ended without a sale.' },
  auction_entry_forfeited: { ar: 'ما دفعت عربون مزاد «{title}» بالمهلة، فراحت عليك رسوم الدخول وانتقل العرض لغيرك.', en: 'You did not pay the deposit for “{title}” in time, so the entry fee was kept and the offer moved on.' },
  subscription_renewed: { ar: 'تم تفعيل اشتراك العقارات (باقة {title}) لشهر.', en: 'Your real-estate subscription ({title}) is active for a month.' },
  subscription_grace: { ar: 'انتهى اشتراك العقارات. معك 3 أيام تجدّد قبل ما تنخفى إعلاناتك.', en: 'Your real-estate subscription ended. You have 3 days to renew before your listings are hidden.' },
  subscription_expired: { ar: 'انخفت إعلانات العقار لأن الاشتراك ما تجدّد. جدّد وبترجع فوراً.', en: 'Your real-estate listings are hidden because the subscription was not renewed. Renew and they return at once.' },
  chat_message: { ar: 'رسالة جديدة بخصوص «{title}».', en: 'New message about “{title}”.' },
  review_received: { ar: 'وصلك تقييم جديد على طلب رقم {number}.', en: 'You received a new rating on order #{number}.' },
  topup_approved: { ar: 'تم تأكيد حوالتك وانشحنت محفظتك بمبلغ {title}.', en: 'Your transfer was confirmed and {title} was added to your wallet.' },
  topup_rejected: { ar: 'ما تأكدت حوالة شحن المحفظة.', en: 'Your wallet top-up transfer was not confirmed.' },
};

export function pushText(type: NotificationType, locale: string, data: Record<string, unknown>): string {
  const text = PUSH_TEXTS[type]?.[locale === 'en' ? 'en' : 'ar'] ?? '';
  return text.replace(/\{(\w+)\}/g, (_, name: string) => (data[name] === undefined || data[name] === null ? '' : String(data[name])));
}
