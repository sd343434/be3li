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
  'internal_error',
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiErrorBody {
  statusCode: number;
  code: ApiErrorCode;
  message: string;
  retryAfterSeconds?: number;
}
