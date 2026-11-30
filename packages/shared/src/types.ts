export type Role = 'buyer' | 'seller' | 'admin' | 'courier' | 'dispatcher';
export type SellerStatus = 'none' | 'pending' | 'approved' | 'rejected' | 'suspended';
export type Locale = 'ar' | 'en';

/** Which client is signing in. Admin and courier apps only admit their own role. */
export type ClientApp = 'mobile' | 'web' | 'admin' | 'courier';

export interface User {
  id: string;
  phone: string;
  name: string | null;
  role: Role;
  sellerStatus: SellerStatus;
  /** Shop name, set once the seller is approved. */
  businessName: string | null;
  /** A seller's own commission rate; null means the platform's general rate. */
  commissionPercent: number | null;
  /** Wallet balance as a decimal string. */
  walletBalance: string;
  locale: Locale;
  isActive: boolean;
  createdAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
}

export interface OtpRequestResult {
  phone: string;
  expiresInSeconds: number;
  resendInSeconds: number;
  /** Only present in development (OTP_DEV_ECHO). */
  devCode?: string;
}

/** Whether this copy of the platform needs an activation code, and the domain it is activated for. */
export interface LicenseStatus {
  required: boolean;
  active: boolean;
  domain: string | null;
  /** `sale`: bought, never runs out. `rent`: paid month by month. Null when not activated. */
  kind: 'sale' | 'rent' | null;
  /** Rented copies: when the paid days end, and when the copy stops (after the days of grace). */
  expiresAt: string | null;
  stopsAt: string | null;
}

export type DemoAccountKind = 'admin' | 'dispatcher' | 'courier' | 'seller' | 'buyer';

export interface DemoAccount {
  kind: DemoAccountKind;
  phone: string;
  name: string | null;
}

/** What the sign-in screen of a public demo offers. Outside a demo: no code, no accounts. */
export interface DemoAccess {
  code: string | null;
  accounts: DemoAccount[];
}

export interface AuthResult extends AuthTokens {
  user: User;
}

export const API_ERROR_CODES = [
  'validation_failed',
  'phone_invalid',
  'otp_rate_limited',
  'otp_invalid',
  'otp_too_many_attempts',
  'unauthorized',
  'session_expired',
  'account_disabled',
  'wrong_app',
  'forbidden',
  'seller_not_approved',
  'not_found',
  'application_not_allowed',
  'application_already_reviewed',
  'upload_invalid',
  'upload_too_large',
  'video_too_long',
  'seller_state_invalid',
  'category_invalid',
  'category_has_children',
  'listing_invalid',
  'content_not_allowed',
  'real_estate_subscription_required',
  'settings_invalid',
  'order_invalid',
  'order_state_invalid',
  'out_of_stock',
  'own_listing',
  'payment_failed',
  'address_invalid',
  'wallet_insufficient',
  'auction_invalid',
  'auction_not_live',
  'bid_too_low',
  'own_auction',
  'auction_has_bids',
  'auction_entry_required',
  'subscription_invalid',
  'subscription_limit_reached',
  'message_invalid',
  'review_invalid',
  'review_exists',
  'report_invalid',
  'banner_invalid',
  'card_unavailable',
  'company_invalid',
  'topup_pending',
  'topup_reviewed',
  'wallet_invalid',
  'delivery_state_invalid',
  'delivery_code_invalid',
  'delivery_taken',
  'courier_unavailable',
  'courier_invalid',
  'driver_kind_mismatch',
  'sms_unavailable',
  'integration_invalid',
  'demo_restricted',
  'license_required',
  'license_invalid',
  'license_used',
  'license_expired',
  'license_domain_invalid',
  'license_unreachable',
  'internal_error',
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiErrorBody {
  statusCode: number;
  code: ApiErrorCode;
  message: string;
  retryAfterSeconds?: number;
}

export type ApplicationStatus = 'pending' | 'approved' | 'rejected';

/** A private uploaded file (verification document). Fetch it with the API client. */
export interface UploadRef {
  id: string;
  mimeType: string;
  sizeBytes: number;
}

export interface SellerApplicationInput {
  businessName: string;
  contactPhone: string;
  /** Governorate of the pickup location, one of GOVERNORATES. */
  governorate: string;
  city: string;
  address: string;
  activityType: string;
  /** Upload id of the ID document (required). */
  idDocumentId: string;
  /** Upload id of the commercial register, if the seller has one. */
  commercialRegisterId?: string;
  /** The physical place orders are collected from. */
  pickupLat: number;
  pickupLng: number;
  pickupAddress: string;
}

export interface SellerApplication {
  id: string;
  status: ApplicationStatus;
  businessName: string;
  contactPhone: string;
  governorate: string | null;
  city: string;
  address: string;
  activityType: string;
  idDocument: UploadRef;
  commercialRegister: UploadRef | null;
  pickupLat: number;
  pickupLng: number;
  pickupAddress: string;
  rejectReason: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface AdminSellerApplication extends SellerApplication {
  user: User;
  /** How many times this user applied before (rejected applications). */
  previousApplications: number;
}

export type AttributeType = 'text' | 'number' | 'select';

/** One extra field a listing in a category can carry (e.g. car mileage). */
export interface AttributeField {
  key: string;
  labelAr: string;
  labelEn: string;
  type: AttributeType;
  required?: boolean;
  /** For numbers, e.g. "km". */
  unit?: string;
  /** For `select`. */
  options?: { value: string; labelAr: string; labelEn: string }[];
}

export interface Category {
  id: string;
  parentId: string | null;
  slug: string;
  nameAr: string;
  nameEn: string;
  icon: string;
  isRealEstate: boolean;
  attributesSchema: AttributeField[];
  sortOrder: number;
  isActive: boolean;
}

export interface CategoryNode extends Category {
  children: Category[];
}

export interface CategoryInput {
  parentId?: string | null;
  slug: string;
  nameAr: string;
  nameEn: string;
  icon?: string;
  isRealEstate?: boolean;
  attributesSchema?: AttributeField[];
  sortOrder?: number;
  isActive?: boolean;
}

export const NOTIFICATION_TYPES = [
  'seller_application_received',
  'seller_approved',
  'seller_rejected',
  'seller_suspended',
  'seller_reinstated',
  'listing_hidden',
  'listing_restored',
  'order_update',
  'delivery_offered',
  'order_at_warehouse',
  'auction_outbid',
  'auction_won',
  'auction_unsold',
  'auction_entry_forfeited',
  'subscription_renewed',
  'subscription_grace',
  'subscription_expired',
  'chat_message',
  'review_received',
  'topup_approved',
  'topup_rejected',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface AppNotification {
  id: string;
  type: NotificationType;
  data: { reason?: string; title?: string; number?: number; status?: OrderStatus; orderId?: string; auctionId?: string; chatId?: string };
  readAt: string | null;
  createdAt: string;
}

export interface NotificationList {
  items: AppNotification[];
  unread: number;
}

export const UPLOAD_MAX_BYTES = 8 * 1024 * 1024;
export const UPLOAD_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;

/** Live numbers for the admin dashboard home. */
export interface AdminStats {
  applications: { pending: number; approved: number; rejected: number; total: number };
  users: { total: number; sellersApproved: number; sellersSuspended: number };
  categories: { total: number; active: number };
  /** The last 7 days, oldest first (UTC days). */
  days: { date: string; newUsers: number; applications: number; approved: number; rejected: number }[];
  recentApplications: {
    id: string;
    businessName: string;
    status: ApplicationStatus;
    applicantPhone: string;
    applicantName: string | null;
    createdAt: string;
  }[];
  recentUsers: User[];
  mainCategories: { id: string; nameAr: string; nameEn: string; isActive: boolean; children: number }[];
}

export type Market = 'new' | 'used';
export type ListingType = 'photo' | 'reel' | 'auction';
export const ITEM_CONDITIONS = ['excellent', 'very_good', 'good', 'needs_repair'] as const;
export type ItemCondition = (typeof ITEM_CONDITIONS)[number];
export type ListingStatus = 'active' | 'hidden' | 'deleted';
export type ListingSort = 'newest' | 'cheapest';

export const LISTING_MAX_IMAGES = 10;

export type AttributeValues = Record<string, string | number>;

export interface ListingInput {
  categoryId: string;
  market: Market;
  title: string;
  description: string;
  /** Decimal as a string or number, e.g. "149.5". */
  price: string | number;
  /** Required for the used market, not allowed for new. */
  condition?: ItemCondition;
  attributes?: AttributeValues;
  city: string;
  quantity?: number;
  deliveryEnabled?: boolean;
  /** Upload ids of 1–10 listing images, in display order. A reel takes exactly one: its cover. */
  imageIds: string[];
  /** `photo` (default), `reel` or `auction`. */
  listingType?: 'photo' | 'reel' | 'auction';
  /** Required for an auction. Its start price replaces `price`. */
  auction?: AuctionInput;
  /** Upload id of the reel's video. Required for a reel. */
  videoId?: string;
}

/** What a card in a grid needs. */
export interface ListingCard {
  id: string;
  title: string;
  /** Decimal string, e.g. "149.500". Format with `formatPrice`. */
  price: string;
  market: Market;
  listingType: ListingType;
  condition: ItemCondition | null;
  city: string;
  deliveryEnabled: boolean;
  isRealEstate: boolean;
  /** Upload id of the first image; build its URL with `mediaUrl`. */
  coverImageId: string | null;
  /** Upload id of the reel's video, for reels. */
  videoId: string | null;
  /** Set for auction listings. */
  auction: AuctionInfo | null;
  status: ListingStatus;
  createdAt: string;
}

export interface Listing extends ListingCard {
  description: string;
  quantity: number;
  attributes: AttributeValues;
  imageIds: string[];
  hiddenReason: string | null;
  category: { id: string; nameAr: string; nameEn: string; parentId: string | null };
  /** Extra fields of the category (with its main category's), for labels. */
  attributesSchema: AttributeField[];
  seller: { id: string; businessName: string; verified: boolean; /** Average of buyers' ratings, 1–5; null before the first. */ rating: number | null; ratingCount: number };
  /** Times the public opened the listing. */
  viewCount: number;
  /** Real estate only: it is not bought online, the buyer calls or messages the seller. */
  contact: { phone: string } | null;
}

/** A reel in the feed: the card plus what the full-screen player shows. */
export interface ReelItem extends ListingCard {
  quantity: number;
  description: string;
  seller: { id: string; businessName: string; verified: boolean };
}

export interface ListingQuery {
  q?: string;
  market?: Market;
  categoryId?: string;
  priceMin?: number;
  priceMax?: number;
  city?: string;
  condition?: ItemCondition;
  sort?: ListingSort;
  page?: number;
  listingType?: ListingType;
}

export interface ListingPage {
  items: ListingCard[];
  total: number;
  /** Nothing matched the search as typed; these are listings spelled almost like it. */
  approximate?: boolean;
  page: number;
  pageSize: number;
}

export interface AdminListing extends ListingCard {
  hiddenReason: string | null;
  seller: { id: string; businessName: string; phone: string };
}

/** One part of the country the platform works in (a governorate, emirate, state …). */
export interface Region {
  id: string;
  ar: string;
  en: string;
}

/** Platform settings the apps need to render (set by the admin team). */
export interface PublicSettings {
  /** ISO 3166 code of the country the platform works in: local phone numbers are read as this country's. */
  country: string;
  /** The country's regions, for addresses, pickup places and delivery companies. Same-day delivery runs within one region. */
  regions: Region[];
  /** ISO 4217 code, e.g. "JOD". */
  currency: string;
  /** Deposit paid online to confirm an order, as a percentage of the item price. */
  depositPercent: number;
  /** How delivery is priced: by distance, or one fixed fee. */
  deliveryFeeMode: 'distance' | 'fixed';
  sameDayExtraFee: number;
  /** Whether same-day delivery is offered at all. */
  sameDayEnabled: boolean;
  /** Card payments need a gateway; while off, everything is paid from the wallet. */
  cardPaymentsEnabled: boolean;
  /** Where users transfer money to fill their wallet (CliQ alias), and the account holder's name. */
  cliqAlias: string;
  cliqName: string;
}

/** Everything the admin team can tune without a code change. */
export interface AdminSettings extends PublicSettings {
  /** Share of the item price the platform keeps on a completed sale, unless a seller has their own rate. */
  commissionPercent: number;
  /** By distance: fee = base + perKm × distance. Paid by the buyer. */
  deliveryBaseFee: number;
  deliveryFeePerKm: number;
  /** Fixed mode: this fee for every delivery. */
  deliveryFixedFee: number;
  /** Added to the delivery fee when the buyer asks for same-day delivery. */
  sameDayExtraFee: number;
  /** Fixed amount the platform keeps from each same-day delivery; the courier gets the rest of the fee. */
  sameDayPlatformFee: number;
  /** Next-day deliveries: share of the delivery fee that goes to the courier. */
  courierSharePercent: number;
  /** Offer new delivery tasks to the nearest available courier automatically. */
  autoAssign: boolean;
  /** Entering an auction costs this share of its start price. */
  auctionEntryPercent: number;
  /** The platform's share of an auction sale, taken from the seller: below 500, and from 500 up. */
  auctionSellerPercentLow: number;
  auctionSellerPercentHigh: number;
  /** The platform's fee on an auction's buyer: a flat amount below 100, then a share from 100 to 499, and from 500 up. */
  auctionBuyerFlatFee: number;
  auctionBuyerPercentMid: number;
  auctionBuyerPercentHigh: number;
}

/** same_day: توصيل فوري خلال اليوم. next_day: توصيل ثاني يوم. */
export type DeliverySpeed = 'same_day' | 'next_day';

export interface AddressInput {
  label: string;
  /** One of GOVERNORATES. */
  governorate: string;
  city: string;
  details: string;
  phone: string;
  lat: number;
  lng: number;
}
export interface Address extends AddressInput {
  id: string;
}

export interface CartLine {
  listing: ListingCard;
  quantity: number;
  /** False when the listing is gone, hidden or short of stock. */
  available: boolean;
}

export const ORDER_STATUSES = [
  'pending_deposit',
  'deposit_paid',
  'seller_confirmed',
  'picked_up',
  'out_for_delivery',
  'delivered',
  'completed',
  'cancelled',
  'returned',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type FundsStatus = 'none' | 'held' | 'released' | 'refunded';

export interface OrderItemInput {
  listingId: string;
  quantity: number;
}

/** One product inside an order. */
export interface OrderLine {
  listingId: string;
  title: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  coverImageId: string | null;
}

/** Price breakdown of one order, before or after it is placed. */
export interface OrderAmounts {
  itemsTotal: string;
  /** be3li delivery; false means the buyer collects from the seller. */
  delivery: boolean;
  distanceKm: number | null;
  /** One fee per order, however many items it holds. */
  deliveryFee: string;
  /** How this order travels. Same-day needs seller and buyer in one governorate. */
  deliverySpeed: DeliverySpeed;
  depositPercent: number;
  /** Paid online now. */
  depositAmount: string;
  /** Auction orders only: the platform's fee on the buyer ("0.000" otherwise). */
  buyerFee: string;
  /** Paid online later or on delivery: items − deposit + delivery fee (+ the auction buyer fee). */
  remainingAmount: string;
}

/** How long a new order waits for its deposit before it is cancelled. */
export const DEPOSIT_WINDOW_MINUTES = 30;

export interface CheckoutQuote {
  /** One entry per order that will be created: items from one seller travel together. */
  orders: (OrderAmounts & { sellerName: string; items: OrderLine[]; sameDayAvailable: boolean })[];
  depositTotal: string;
  remainingTotal: string;
}

export interface Order extends OrderAmounts {
  id: string;
  number: number;
  status: OrderStatus;
  fundsStatus: FundsStatus;
  items: OrderLine[];
  remainingPaidVia: 'online' | 'cod' | null;
  address: AddressInput;
  seller: { id: string; businessName: string };
  buyer: { id: string; name: string | null; phone: string };
  cancelReason: string | null;
  /** buyer | seller | admin | system (deposit not paid in time). */
  cancelledBy: string | null;
  issueReason: string | null;
  /** While awaiting the deposit: when the order will be cancelled if unpaid. */
  depositDueAt: string;
  events: { status: OrderStatus; note: string | null; createdAt: string }[];
  /** Set when a delivery company moves the order through its warehouse; `at` once the goods are there. */
  warehouse: { at: string | null } | null;
  createdAt: string;
  /** The viewer already rated the other side of this order. */
  reviewed: boolean;
  /** Only for the seller and admins. */
  commissionAmount?: string;
  sellerPayout?: string;
}

export type DeliveryStatus = 'unassigned' | 'offered' | 'accepted' | 'picked_up' | 'out_for_delivery' | 'delivered' | 'cancelled' | 'at_warehouse';

/** What a delivery company's driver does: bring goods from sellers to the warehouse, take them from the warehouse to buyers, or both. */
export type DriverKind = 'pickup' | 'delivery' | 'both';
export const DRIVER_KINDS: DriverKind[] = ['pickup', 'delivery', 'both'];

export interface CourierInput {
  phone: string;
  name: string;
  /** Empty for an independent courier. */
  companyName?: string;
  vehicleType: string;
  vehiclePlate: string;
  /** Company drivers only. Defaults to both. */
  driverKind?: DriverKind;
  /** Upload ids of the verification documents: ID and vehicle licence. */
  idDocumentId: string;
  licenseDocumentId: string;
}

export interface Courier {
  id: string;
  phone: string;
  name: string | null;
  isActive: boolean;
  companyName: string | null;
  driverKind: DriverKind;
  vehicleType: string;
  vehiclePlate: string;
  isAvailable: boolean;
  location: { lat: number; lng: number; at: string } | null;
}

export interface AdminCourier extends Courier {
  idDocument: UploadRef;
  licenseDocument: UploadRef;
  activeTasks: number;
  /** Cash collected from buyers and not yet handed to the platform. */
  cashInHand: string;
}

export interface Place {
  lat: number;
  lng: number;
  address: string;
  name: string;
  phone: string;
}

/** A delivery task as the courier and the admin team see it. */
export interface DeliveryTask {
  id: string;
  orderId: string;
  orderNumber: number;
  status: DeliveryStatus;
  /**
   * A company's next-day task goes in two legs through its warehouse: `pickup`
   * (seller → warehouse) and then `delivery` (warehouse → buyer). Null: one driver end to end.
   */
  stage: 'pickup' | 'delivery' | null;
  speed: DeliverySpeed;
  pickup: Place;
  dropoff: Place;
  distanceKm: number | null;
  itemsCount: number;
  itemsSummary: string;
  /** Cash to collect at the door (0 when the buyer paid online). */
  cashToCollect: string;
  courierEarning: string;
  courier: { id: string; name: string | null; phone: string } | null;
  /** The delivery company the task was handed to, if any. */
  company: { id: string; name: string } | null;
  createdAt: string;
  deliveredAt: string | null;
}

export interface CourierSummary {
  deliveredToday: number;
  earningsToday: string;
  cashInHand: string;
}

export interface CourierHome {
  courier: Courier;
  summary: CourierSummary;
  /** Offers waiting for an answer, then tasks in progress, then today's finished ones. */
  tasks: DeliveryTask[];
}

/** What the buyer sees about the delivery of their order. */
export interface OrderDelivery {
  status: DeliveryStatus;
  /** The buyer gives this code to the courier at the door. */
  confirmCode: string;
  courier: { name: string | null; phone: string; vehicleType: string; vehiclePlate: string } | null;
  /** Shared only while the order is on its way. */
  location: { lat: number; lng: number; at: string } | null;
}

/** Jordan's twelve governorates: the regions of a platform that has not chosen its country yet. */
export const GOVERNORATES = [
  { id: 'amman', ar: 'عمّان', en: 'Amman' },
  { id: 'irbid', ar: 'إربد', en: 'Irbid' },
  { id: 'zarqa', ar: 'الزرقاء', en: 'Zarqa' },
  { id: 'balqa', ar: 'البلقاء', en: 'Balqa' },
  { id: 'madaba', ar: 'مادبا', en: 'Madaba' },
  { id: 'karak', ar: 'الكرك', en: 'Karak' },
  { id: 'tafilah', ar: 'الطفيلة', en: 'Tafilah' },
  { id: 'maan', ar: 'معان', en: "Ma'an" },
  { id: 'aqaba', ar: 'العقبة', en: 'Aqaba' },
  { id: 'mafraq', ar: 'المفرق', en: 'Mafraq' },
  { id: 'jerash', ar: 'جرش', en: 'Jerash' },
  { id: 'ajloun', ar: 'عجلون', en: 'Ajloun' },
] as const;
export type GovernorateId = (typeof GOVERNORATES)[number]['id'];
export const GOVERNORATE_IDS: readonly string[] = GOVERNORATES.map((g) => g.id);

/** How a payment is made: by card through the gateway, or from the wallet balance. */
export type PaymentMethod = 'card' | 'wallet';

export type WalletTransactionKind = 'topup' | 'payment' | 'refund' | 'adjustment' | 'auction_entry' | 'auction_entry_refund' | 'subscription';

export interface WalletTransaction {
  id: string;
  kind: WalletTransactionKind;
  /** Positive when money came in, negative when it went out. */
  amount: string;
  balanceAfter: string;
  orderNumber: number | null;
  note: string | null;
  createdAt: string;
}

export interface Wallet {
  balance: string;
  transactions: WalletTransaction[];
}

export const WALLET_TOPUP_MIN = 1;
export const WALLET_TOPUP_MAX = 1000;

/** Reels: MP4 / MOV, up to two minutes. */
export const VIDEO_MAX_SECONDS = 120;
export const VIDEO_MAX_BYTES = 100 * 1024 * 1024;

export const AUCTION_DURATION_DAYS = [1, 3, 7, 14] as const;
/** After an auction ends, the bidder it is offered to has this long to pay the deposit. */
export const AUCTION_PAYMENT_WINDOW_MINUTES = 60;
/** A bid this close to the end pushes the end back by the same amount. */
export const AUCTION_EXTENSION_SECONDS = 120;
/** Price steps of the auction fees. */
export const AUCTION_FEE_STEPS = [100, 500] as const;

export type AuctionStatus = 'scheduled' | 'live' | 'awaiting_payment' | 'sold' | 'unsold' | 'cancelled';

export interface AuctionInput {
  startPrice: string | number;
  /** A bid must beat the highest one by at least this much. */
  minIncrement: string | number;
  /** Optional price at which anyone can end the auction and buy at once. */
  buyNowPrice?: string | number;
  durationDays: (typeof AUCTION_DURATION_DAYS)[number];
  /** ISO time; defaults to now. */
  startsAt?: string;
}

export interface AuctionInfo {
  id: string;
  status: AuctionStatus;
  startPrice: string;
  minIncrement: string;
  buyNowPrice: string | null;
  /** Highest bid so far, or null before the first one. */
  currentBid: string | null;
  bidCount: number;
  startsAt: string;
  endsAt: string;
}

export interface AuctionBid {
  amount: string;
  /** The bidder's name with most letters hidden. */
  bidder: string;
  mine: boolean;
  createdAt: string;
}

export interface AuctionDetail {
  listing: Listing;
  auction: AuctionInfo;
  /** Latest bids first. */
  bids: AuctionBid[];
  /** The lowest amount the next bid may be. */
  nextMinimum: string;
  /** Paid once to bid; returned unless the bidder wins and walks away. */
  entryFee: string;
  entryPercent: number;
  /** What the platform adds for the buyer at the current price (or at the amount offered to the viewer). */
  buyerFee: string;
  /** For the signed-in viewer. */
  mine: {
    /** Paid the entry fee, so may bid. */
    entered: boolean;
    highest: boolean;
    /** The auction ended and it is this viewer's turn to pay the deposit. */
    offered: boolean;
    offeredAmount: string | null;
    offerExpiresAt: string | null;
    /** The order created once this viewer starts paying. */
    orderId: string | null;
  };
}

/** Pushed to everyone watching an auction when anything about it changes. */
export interface AuctionUpdate {
  type: 'auction';
  auction: AuctionInfo;
  nextMinimum: string;
  lastBid: { amount: string; bidder: string; createdAt: string } | null;
}

/** Days a seller's real-estate listings stay up after the paid month ends. */
export const SUBSCRIPTION_GRACE_DAYS = 3;

/** A monthly package for publishing real-estate listings. */
export interface SubscriptionPlan {
  id: string;
  nameAr: string;
  nameEn: string;
  price: string;
  /** Real-estate listings allowed at once; null = unlimited. */
  maxListings: number | null;
  sortOrder: number;
  isActive: boolean;
}

export interface SubscriptionPlanInput {
  nameAr: string;
  nameEn: string;
  price: number;
  maxListings?: number | null;
  sortOrder?: number;
  isActive?: boolean;
}

/** none: never subscribed. grace: month over, listings still up. expired: listings hidden. */
export type SubscriptionStatus = 'none' | 'active' | 'grace' | 'expired';

export interface SubscriptionInfo {
  status: SubscriptionStatus;
  plan: SubscriptionPlan | null;
  periodEnd: string | null;
  /** When the listings get hidden if the month is not paid. */
  graceEndsAt: string | null;
  autoRenew: boolean;
  /** Real-estate listings counted against the plan. */
  listingsUsed: number;
}

export interface AdminSubscriber {
  userId: string;
  businessName: string;
  phone: string;
  planNameAr: string;
  planNameEn: string;
  status: Exclude<SubscriptionStatus, 'none'>;
  periodEnd: string;
  autoRenew: boolean;
}

// ---------- chats, reviews, reports, seller dashboard ----------

export interface ChatSummary {
  id: string;
  listing: { id: string; title: string; coverImageId: string | null };
  /** The shop's name for the buyer; the buyer's name for the seller. Never a phone number. */
  otherName: string;
  otherId: string;
  /** What the viewer is in this chat. */
  role: 'buyer' | 'seller';
  lastMessage: { body: string; hasImage: boolean; mine: boolean; createdAt: string } | null;
  unread: boolean;
}

export interface ChatMessage {
  id: string;
  /** Phone numbers arrive already hidden. */
  body: string;
  /** A private upload: only the two people in the chat can open it. */
  imageId: string | null;
  mine: boolean;
  createdAt: string;
}

export interface ReviewInput {
  rating: number;
  comment?: string;
}

export interface Review {
  id: string;
  rating: number;
  comment: string;
  /** The author's name with most letters hidden. */
  author: string;
  createdAt: string;
}

export interface RatingSummary {
  average: number | null;
  count: number;
}

export const REPORT_REASONS = ['fraud', 'prohibited', 'inappropriate', 'spam', 'wrong_category', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export type ReportTarget = 'listing' | 'user' | 'message';

export interface ReportInput {
  targetType: ReportTarget;
  targetId: string;
  reason: ReportReason;
  details?: string;
}

export interface AdminReport {
  id: string;
  targetType: ReportTarget;
  reason: ReportReason;
  details: string;
  status: 'open' | 'resolved' | 'dismissed';
  adminNote: string | null;
  reporter: string;
  /** What was reported, with the ids needed to act on it. */
  target: { label: string; listingId: string | null; userId: string | null; conversationId: string | null; listingStatus?: string; userName?: string };
  createdAt: string;
}

export interface AdminChat {
  buyer: string;
  seller: string;
  listingTitle: string;
  messages: (ChatMessage & { sender: 'buyer' | 'seller' })[];
}

export interface SellerDashboard {
  /** Completed sales: price of the goods. */
  salesTotal: string;
  salesCount: number;
  salesLast30Days: string;
  salesCountLast30Days: number;
  commissionTotal: string;
  /** Seller's share of completed sales. */
  earned: string;
  /** Seller's share of orders paid for but not yet confirmed received. */
  pending: string;
  ordersByStatus: Partial<Record<OrderStatus, number>>;
  activeListings: number;
  hiddenListings: number;
  views: number;
  rating: RatingSummary;
  topListings: { listingId: string; title: string; sold: number; revenue: string; views: number }[];
}

// ---------- banners ----------

/** An advertising banner shown at the top of the market, the auctions, or a category. */
export interface Banner {
  id: string;
  /** A public image: use `mediaUrl`. */
  imageId: string;
  title: string;
  /** A path inside the app, an https address, or empty. */
  linkUrl: string;
}

export type BannerPlacement = 'home' | 'auctions' | 'category';

export interface BannerInput {
  placement: BannerPlacement;
  /** Needed when the placement is a category. */
  categoryId?: string;
  imageId: string;
  title?: string;
  linkUrl?: string;
  sortOrder?: number;
  isActive?: boolean;
}

export interface AdminBanner extends Banner {
  placement: BannerPlacement;
  categoryId: string | null;
  categoryNameAr: string | null;
  categoryNameEn: string | null;
  sortOrder: number;
  isActive: boolean;
}

// ---------- wallet top-up by transfer ----------

/** A top-up the user paid by CliQ transfer, waiting for (or after) the admin team's check. */
export interface TopUpRequest {
  id: string;
  amount: string;
  /** What was actually credited, once approved. */
  credited: string | null;
  status: 'pending' | 'approved' | 'rejected';
  /** The reason, when rejected. */
  note: string | null;
  createdAt: string;
}

export interface AdminTopUpRequest extends TopUpRequest {
  /** A private upload: open with `downloadDocument`. */
  receiptId: string;
  userId: string;
  userName: string;
  userPhone: string;
}

// ---------- delivery companies ----------

/** `app`: drivers use the be3li courier app. `api`: the company runs its own system and uses the partner API. */
export type DeliveryCompanyMode = 'app' | 'api';

export interface DeliveryCompanyInput {
  name: string;
  contactPhone: string;
  /** The phone of the company's dispatcher, who signs in to the panel. */
  dispatcherPhone: string;
  mode: DeliveryCompanyMode;
  /** Governorates it covers. */
  governorates?: string[];
  /** Send next-day orders picked up in those governorates to this company by themselves. */
  autoAssign?: boolean;
  /** Send same-day orders there to this company, instead of offering them to every courier on shift. */
  autoSameDay?: boolean;
  /** Mode `api`: where be3li tells the company about a new task (https). */
  webhookUrl?: string;
  /** Where its pickup drivers bring the goods. */
  warehouseAddress?: string;
}

export interface DeliveryCompanyDto {
  id: string;
  name: string;
  contactPhone: string;
  mode: DeliveryCompanyMode;
  governorates: string[];
  autoAssign: boolean;
  autoSameDay: boolean;
  isActive: boolean;
  webhookUrl: string | null;
  warehouseAddress: string | null;
  hasApiKey: boolean;
  dispatcherPhone: string | null;
  /** Everyone at the company who can sign in to its page. */
  dispatchers: { id: string; name: string | null; phone: string }[];
  drivers: number;
  openTasks: number;
  delivered: number;
  /** Delivery fees be3li owes the company for deliveries not yet settled. */
  earningsDue: string;
  /** Cash its drivers collected from buyers and still hold for be3li. */
  cashInHand: string;
}

/** What a partner's system sees of a task: the delivery itself, nothing about be3li's couriers. */
export type PartnerDelivery = Omit<DeliveryTask, 'courier' | 'company'>;
export type PartnerStatus = 'accepted' | 'rejected' | 'picked_up' | 'out_for_delivery' | 'delivered';

// ---------- outside services, connected from the admin panel ----------

export type IntegrationKind = 'sms' | 'push' | 'storage';

/**
 * Text messages through the provider's HTTP API. The address and the body are
 * templates: {phone} (+9627…), {phone_digits} (9627…), {message} and {sender}
 * are filled in for each message.
 */
export interface SmsIntegrationInput {
  enabled: boolean;
  url: string;
  method: 'GET' | 'POST';
  /** For POST: how the body is sent. */
  bodyType: 'json' | 'form';
  body: string;
  sender: string;
  /** An optional header carrying the provider's key, e.g. Authorization. */
  headerName: string;
  /** Secret. Leave empty to keep the stored one. */
  headerValue?: string;
}

/** Push notifications through Firebase Cloud Messaging. */
export interface PushIntegrationInput {
  enabled: boolean;
  /** Secret: the service-account JSON file from the Firebase console. Leave empty to keep the stored one. */
  serviceAccount?: string;
}

/** File storage in an S3-compatible bucket (Wasabi). */
export interface StorageIntegrationInput {
  enabled: boolean;
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  /** Secret. Leave empty to keep the stored one. */
  secretAccessKey?: string;
}

/** What the panel gets back: everything but the secrets, and whether each is stored. */
export interface IntegrationsView {
  sms: Omit<SmsIntegrationInput, 'headerValue'> & { hasHeaderValue: boolean };
  push: { enabled: boolean; hasServiceAccount: boolean; projectId: string | null; devices: number };
  storage: Omit<StorageIntegrationInput, 'secretAccessKey'> & { hasSecretAccessKey: boolean };
}

export interface IntegrationTestResult {
  ok: boolean;
  /** What the service answered, for the admin to read. */
  detail: string;
}
