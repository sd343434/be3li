export type Role = 'buyer' | 'seller' | 'admin' | 'courier';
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
  'seller_state_invalid',
  'category_invalid',
  'category_has_children',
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
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface AppNotification {
  id: string;
  type: NotificationType;
  data: { reason?: string };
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
