import type {
  AdminBanner,
  DeliveryCompanyDto,
  DeliveryCompanyInput,
  AdminTopUpRequest,
  TopUpRequest,
  AdminChat,
  Banner,
  BannerInput,
  AdminReport,
  AdminSubscriber,
  ChatMessage,
  ChatSummary,
  RatingSummary,
  ReportInput,
  Review,
  ReviewInput,
  SellerDashboard,
  AuctionDetail,
  SubscriptionInfo,
  SubscriptionPlan,
  SubscriptionPlanInput,
  PaymentMethod,
  Wallet,
  AdminCourier,
  Courier,
  CourierHome,
  CourierInput,
  DeliverySpeed,
  DeliveryStatus,
  DeliveryTask,
  DriverKind,
  OrderDelivery,
  Address,
  AddressInput,
  AdminListing,
  AdminSettings,
  CartLine,
  CheckoutQuote,
  Order,
  OrderItemInput,
  OrderStatus,
  AdminSellerApplication,
  AdminStats,
  ApiErrorBody,
  ApplicationStatus,
  Category,
  CategoryInput,
  Listing,
  ListingCard,
  ListingInput,
  ListingPage,
  ListingQuery,
  ReelItem,
  PublicSettings,
  CategoryNode,
  NotificationList,
  SellerApplication,
  SellerApplicationInput,
  UploadRef,
  ApiErrorCode,
  AuthResult,
  DemoAccess,
  LicenseStatus,
  AuthTokens,
  ClientApp,
  Locale,
  OtpRequestResult,
  User,
  IntegrationKind,
  IntegrationsView,
  IntegrationTestResult,
  SmsIntegrationInput,
  PushIntegrationInput,
  StorageIntegrationInput,
} from './types';

/** Where a client keeps its tokens (SecureStore on mobile, localStorage on web). */
export interface TokenStore {
  get(): Promise<AuthTokens | null>;
  set(tokens: AuthTokens | null): Promise<void>;
}

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ApiErrorCode,
    message: string,
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  app: ClientApp;
  tokens: TokenStore;
  fetch?: typeof fetch;
  /** Called when the session cannot be refreshed any more. */
  onSignedOut?: () => void;
}

export interface AdminUserList {
  items: User[];
  total: number;
}

export function createApiClient(options: ApiClientOptions) {
  const doFetch = options.fetch ?? fetch;
  const base = options.baseUrl.replace(/\/$/, '');
  let refreshing: Promise<AuthTokens | null> | null = null;

  async function raw(path: string, init: RequestInit, accessToken?: string): Promise<Response> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    // FormData sets its own multipart content type (with the boundary).
    if (typeof init.body === 'string') headers['Content-Type'] = 'application/json';
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    try {
      return await doFetch(`${base}${path}`, { ...init, headers });
    } catch {
      throw new ApiClientError(0, 'internal_error', 'Network error');
    }
  }

  async function parse<T>(res: Response): Promise<T> {
    if (res.status === 204) return undefined as T;
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const err = body as Partial<ApiErrorBody> | null;
      throw new ApiClientError(
        res.status,
        err?.code ?? 'internal_error',
        err?.message ?? res.statusText,
        err?.retryAfterSeconds,
      );
    }
    return body as T;
  }

  /** Concurrent 401s share one refresh call: refresh tokens are single-use. */
  function refresh(current: AuthTokens): Promise<AuthTokens | null> {
    refreshing ??= (async () => {
      try {
        const res = await raw('/auth/refresh', {
          method: 'POST',
          body: JSON.stringify({ refreshToken: current.refreshToken }),
        });
        if (!res.ok) {
          // Only a definite rejection signs the user out; a server hiccup does not.
          if (res.status === 401 || res.status === 403) {
            await options.tokens.set(null);
            options.onSignedOut?.();
          }
          return null;
        }
        const next = (await res.json()) as AuthTokens;
        await options.tokens.set(next);
        return next;
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  async function authedRaw(path: string, init: RequestInit = {}): Promise<Response> {
    const tokens = await options.tokens.get();
    if (!tokens) throw new ApiClientError(401, 'unauthorized', 'Not signed in');
    let res = await raw(path, init, tokens.accessToken);
    if (res.status === 401) {
      const next = await refresh(tokens);
      if (!next) throw new ApiClientError(401, 'session_expired', 'Session expired');
      res = await raw(path, init, next.accessToken);
    }
    return res;
  }

  async function authed<T>(path: string, init: RequestInit = {}): Promise<T> {
    return parse<T>(await authedRaw(path, init));
  }

  const post = <T>(path: string, body?: unknown) =>
    authed<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
  const patch = <T>(path: string, body: unknown) =>
    authed<T>(path, { method: 'PATCH', body: JSON.stringify(body) });

  return {
    async requestOtp(phone: string): Promise<OtpRequestResult> {
      return parse(await raw('/auth/otp/request', { method: 'POST', body: JSON.stringify({ phone }) }));
    },

    /** Whether this copy needs an activation code (a sold copy, before its buyer activates it). */
    async license(): Promise<LicenseStatus> {
      return parse(await raw('/license', { method: 'GET' }));
    },

    /** The demo accounts this app's sign-in screen can offer (empty outside a public demo). */
    async demoAccess(): Promise<DemoAccess> {
      return parse(await raw(`/auth/demo?app=${options.app}`, { method: 'GET' }));
    },

    async verifyOtp(phone: string, code: string, locale?: Locale): Promise<AuthResult> {
      const result = await parse<AuthResult>(
        await raw('/auth/otp/verify', {
          method: 'POST',
          body: JSON.stringify({ phone, code, app: options.app, locale }),
        }),
      );
      const { user: _user, ...tokens } = result;
      await options.tokens.set(tokens);
      return result;
    },

    async logout(): Promise<void> {
      const tokens = await options.tokens.get();
      await options.tokens.set(null);
      if (!tokens) return;
      await raw('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      }).catch(() => undefined);
    },

    async isSignedIn(): Promise<boolean> {
      return (await options.tokens.get()) !== null;
    },

    me: () => authed<User>('/me'),

    updateMe: (patch: { name?: string; locale?: Locale }) =>
      authed<User>('/me', { method: 'PATCH', body: JSON.stringify(patch) }),

    /**
     * Uploads a private verification document. `file` is a Blob/File on the web,
     * or `{ uri, name, type }` in React Native.
     */
    uploadDocument(file: Blob | { uri: string; name: string; type: string }): Promise<UploadRef> {
      const form = new FormData();
      form.append('file', file as Blob);
      return authed<UploadRef>('/uploads', { method: 'POST', body: form });
    },

    /** Uploads a reel's video (MP4 / MOV, up to two minutes). Approved sellers only. */
    uploadListingVideo(file: Blob | { uri: string; name: string; type: string }): Promise<UploadRef> {
      const form = new FormData();
      form.append('file', file as Blob);
      return authed<UploadRef>('/uploads?purpose=listing_video', { method: 'POST', body: form });
    },

    /** Uploads a public listing photo (images only). */
    uploadListingImage(file: Blob | { uri: string; name: string; type: string }): Promise<UploadRef> {
      const form = new FormData();
      form.append('file', file as Blob);
      return authed<UploadRef>('/uploads?purpose=listing_image', { method: 'POST', body: form });
    },

    /** Public URL of a listing photo. */
    mediaUrl: (uploadId: string) => `${base}/media/${uploadId}`,

    /** Public: the banners for the top of the market (optionally one category) or of the auctions. */
    async banners(placement: 'home' | 'auctions' = 'home', categoryId?: string | null): Promise<Banner[]> {
      return parse(await raw(`/banners?placement=${placement}${categoryId ? `&categoryId=${categoryId}` : ''}`, { method: 'GET' }));
    },

    /** Public: currency and other display settings. */
    async settings(): Promise<PublicSettings> {
      return parse(await raw('/settings', { method: 'GET' }));
    },

    listings: {
      /** Public search. */
      async search(query: ListingQuery = {}): Promise<ListingPage> {
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(query)) {
          if (value !== undefined && value !== '') params.set(key, String(value));
        }
        const qs = params.toString();
        return parse(await raw(`/listings${qs ? `?${qs}` : ''}`, { method: 'GET' }));
      },
      /**
       * Public detail. When signed in, the request carries the session so an
       * owner can also open their own hidden listing.
       */
      async get(id: string): Promise<Listing> {
        if (await options.tokens.get()) return authed<Listing>(`/listings/${id}`);
        return parse(await raw(`/listings/${id}`, { method: 'GET' }));
      },
      /** Public: reels, newest first, optionally for one market. */
      async reels(query: { market?: 'new' | 'used'; page?: number; q?: string } = {}): Promise<{ items: ReelItem[]; total: number }> {
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(query)) if (value) params.set(key, String(value));
        return parse(await raw(`/reels?${params}`, { method: 'GET' }));
      },
      create: (input: ListingInput) => post<Listing>('/listings', input),
      update: (id: string, input: Partial<ListingInput>) => patch<Listing>(`/listings/${id}`, input),
      remove: (id: string) => authed<void>(`/listings/${id}`, { method: 'DELETE' }),
      dashboard: () => authed<SellerDashboard>('/seller/dashboard'),
      /** The signed-in seller's own listings, hidden ones included. */
      mine: () => authed<ListingCard[]>('/seller/listings'),
    },

    addresses: {
      list: () => authed<Address[]>('/addresses'),
      create: (input: AddressInput) => post<Address>('/addresses', input),
      remove: (id: string) => authed<void>(`/addresses/${id}`, { method: 'DELETE' }),
    },

    cart: {
      list: () => authed<CartLine[]>('/cart'),
      set: (listingId: string, quantity: number) =>
        authed<void>(`/cart/${listingId}`, { method: 'PUT', body: JSON.stringify({ quantity }) }),
      remove: (listingId: string) => authed<void>(`/cart/${listingId}`, { method: 'DELETE' }),
    },

    orders: {
      /** Prices an order before it is placed: delivery fee, deposit now, remaining later. */
      quote: (items: OrderItemInput[], addressId: string, deliverySpeed: DeliverySpeed = 'next_day') =>
        post<CheckoutQuote>('/checkout/quote', { items, addressId, deliverySpeed }),
      /** Places one order per item, each waiting for its deposit. */
      place: (items: OrderItemInput[], addressId: string, deliverySpeed: DeliverySpeed = 'next_day') =>
        post<Order[]>('/orders', { items, addressId, deliverySpeed }),
      /** The courier, the confirmation code and (while on the way) where the courier is. */
      delivery: (id: string) => authed<OrderDelivery | null>(`/orders/${id}/delivery`),
      payDeposit: (id: string, method: PaymentMethod = 'card') => post<Order>(`/orders/${id}/pay-deposit`, { method }),
      payRemaining: (id: string, method: PaymentMethod = 'card') => post<Order>(`/orders/${id}/pay-remaining`, { method }),
      mine: () => authed<Order[]>('/orders'),
      selling: () => authed<Order[]>('/seller/orders'),
      get: (id: string) => authed<Order>(`/orders/${id}`),
      cancel: (id: string, reason: string) => post<Order>(`/orders/${id}/cancel`, { reason }),
      sellerConfirm: (id: string) => post<Order>(`/orders/${id}/seller-confirm`),
      handOver: (id: string) => post<Order>(`/orders/${id}/hand-over`),
      /** «استلمت الطلب كما كان موضّح بالإعلان» — releases the money to the seller. */
      confirmReceived: (id: string) => post<Order>(`/orders/${id}/confirm-received`),
      reportIssue: (id: string, reason: string) => post<Order>(`/orders/${id}/report-issue`, { reason }),
    },

    auctions: {
      /** Public: auctions open for bidding (and ones about to start), ending soonest first. */
      async list(q?: string): Promise<ListingCard[]> {
        return parse(await raw(`/auctions${q ? `?q=${encodeURIComponent(q)}` : ''}`, { method: 'GET' }));
      },
      /** Public; with a session it also says where the viewer stands. */
      async get(id: string): Promise<AuctionDetail> {
        if (await options.tokens.get()) return authed<AuctionDetail>(`/auctions/${id}`);
        return parse(await raw(`/auctions/${id}`, { method: 'GET' }));
      },
      /** Pays the entry fee; needed once before bidding. */
      join: (id: string, method: PaymentMethod = 'card') => post<AuctionDetail>(`/auctions/${id}/join`, { method }),
      bid: (id: string, amount: string | number) => post<AuctionDetail>(`/auctions/${id}/bids`, { amount: String(amount) }),
      buyNow: (id: string) => post<AuctionDetail>(`/auctions/${id}/buy-now`),
      /** The winner chooses where it goes; this creates the order whose deposit they then pay. */
      checkout: (id: string, addressId: string, deliverySpeed: DeliverySpeed = 'next_day') =>
        post<Order>(`/auctions/${id}/checkout`, { addressId, deliverySpeed }),
      /** Address of the live-updates socket for one auction. */
      socketUrl: (id: string) => `${base.replace(/^http/, 'ws')}/ws?auction=${id}`,
    },

    chats: {
      /** Opens (or returns) the viewer's chat with the seller of a listing. */
      start: (listingId: string) => post<ChatSummary>('/conversations', { listingId }),
      list: () => authed<ChatSummary[]>('/conversations'),
      unreadCount: () => authed<{ count: number }>('/conversations/unread-count'),
      /** Opening a chat marks it read. */
      messages: (id: string) => authed<{ chat: ChatSummary; messages: ChatMessage[] }>(`/conversations/${id}/messages`),
      send: (id: string, input: { body?: string; imageId?: string }) => post<ChatMessage>(`/conversations/${id}/messages`, input),
      uploadImage(file: Blob | { uri: string; name: string; type: string }): Promise<UploadRef> {
        const form = new FormData();
        form.append('file', file as Blob);
        return authed<UploadRef>('/uploads?purpose=chat_image', { method: 'POST', body: form });
      },
    },

    reviews: {
      /** Rates the other side of a completed order. */
      create: (orderId: string, input: ReviewInput) => post<Review>(`/orders/${orderId}/review`, input),
      async ofSeller(sellerId: string): Promise<RatingSummary & { reviews: Review[] }> {
        return parse(await raw(`/sellers/${sellerId}/reviews`, { method: 'GET' }));
      },
    },

    reports: {
      create: (input: ReportInput) => post<{ id: string }>('/reports', input),
    },

    subscription: {
      /** Public: the real-estate packages on offer. */
      async plans(): Promise<SubscriptionPlan[]> {
        return parse(await raw('/subscription-plans', { method: 'GET' }));
      },
      get: () => authed<SubscriptionInfo>('/subscription'),
      /** Pays one month on a plan: subscribes, renews, or switches. */
      subscribe: (planId: string, method: PaymentMethod = 'card', autoRenew?: boolean) => post<SubscriptionInfo>('/subscription', { planId, method, autoRenew }),
      setAutoRenew: (autoRenew: boolean) => authed<SubscriptionInfo>('/subscription/auto-renew', { method: 'PUT', body: JSON.stringify({ autoRenew }) }),
    },

    wallet: {
      get: () => authed<Wallet>('/wallet'),
      /** Adds money to the wallet through the payment gateway. */
      topUp: (amount: number) => post<Wallet>('/wallet/topup', { amount }),
      /** After a CliQ transfer: the amount and a photo of the receipt, for the admin team to confirm. */
      requestTopUp: (amount: number, receiptId: string) => post<TopUpRequest>('/wallet/topup-requests', { amount, receiptId }),
      topUpRequests: () => authed<TopUpRequest[]>('/wallet/topup-requests'),
      uploadReceipt(file: Blob | { uri: string; name: string; type: string }): Promise<UploadRef> {
        const form = new FormData();
        form.append('file', file as Blob);
        return authed<UploadRef>('/uploads?purpose=transfer_receipt', { method: 'POST', body: form });
      },
    },

    /** A delivery company's dispatcher: the company's tasks and drivers. */
    company: {
      get: () => authed<DeliveryCompanyDto>('/company'),
      deliveries: (status: DeliveryStatus | 'open' = 'open') => authed<DeliveryTask[]>(`/company/deliveries?status=${status}`),
      couriers: () => authed<AdminCourier[]>('/company/couriers'),
      addCourier: (input: CourierInput) => post<AdminCourier>('/company/couriers', input),
      assign: (deliveryId: string, courierId: string) => post<DeliveryTask>(`/company/deliveries/${deliveryId}/assign`, { courierId }),
      /** The goods reached the warehouse: the task now waits for a delivery driver. */
      receive: (deliveryId: string) => post<DeliveryTask>(`/company/deliveries/${deliveryId}/receive`),
      setDriverKind: (courierId: string, driverKind: DriverKind) => post<AdminCourier>(`/company/couriers/${courierId}/kind`, { driverKind }),
      setWarehouse: (warehouseAddress: string) => post<DeliveryCompanyDto>('/company/warehouse', { warehouseAddress }),
    },

    /** Phones that receive push notifications for the signed-in user. */
    devices: {
      register: (token: string, platform: 'ios' | 'android', locale: string) => post<void>('/devices', { token, platform, locale }),
      remove: (token: string) => post<void>('/devices/remove', { token }),
    },

    /** The courier app. */
    courier: {
      home: () => authed<CourierHome>('/courier/home'),
      setAvailable: (available: boolean) => post<Courier>('/courier/availability', { available }),
      sendLocation: (lat: number, lng: number) => post<void>('/courier/location', { lat, lng }),
      accept: (taskId: string) => post<DeliveryTask>(`/courier/tasks/${taskId}/accept`),
      reject: (taskId: string) => post<void>(`/courier/tasks/${taskId}/reject`),
      pickedUp: (taskId: string) => post<DeliveryTask>(`/courier/tasks/${taskId}/picked-up`),
      onTheWay: (taskId: string) => post<DeliveryTask>(`/courier/tasks/${taskId}/out-for-delivery`),
      /** Proof of delivery: a photo and the code the buyer gives at the door. */
      deliver: (taskId: string, input: { code: string; proofUploadId: string }) =>
        post<DeliveryTask>(`/courier/tasks/${taskId}/deliver`, input),
      uploadProof(file: Blob | { uri: string; name: string; type: string }): Promise<UploadRef> {
        const form = new FormData();
        form.append('file', file as Blob);
        return authed<UploadRef>('/uploads?purpose=delivery_proof', { method: 'POST', body: form });
      },
    },

    favorites: {
      list: () => authed<ListingCard[]>('/favorites'),
      ids: () => authed<string[]>('/favorites/ids'),
      add: (listingId: string) => authed<void>(`/favorites/${listingId}`, { method: 'PUT' }),
      remove: (listingId: string) => authed<void>(`/favorites/${listingId}`, { method: 'DELETE' }),
    },

    /** Downloads a private document (owner or admin only). */
    async downloadDocument(id: string): Promise<Blob> {
      const res = await authedRaw(`/uploads/${id}`);
      if (!res.ok) await parse(res);
      return res.blob();
    },

    seller: {
      /** The user's latest application, or null if they never applied. */
      application: () => authed<SellerApplication | null>('/seller/application'),
      apply: (input: SellerApplicationInput) => post<SellerApplication>('/seller/application', input),
    },

    /** Active categories as a two-level tree. Public: works signed out. */
    async categories(): Promise<CategoryNode[]> {
      return parse(await raw('/categories', { method: 'GET' }));
    },

    notifications: {
      list: () => authed<NotificationList>('/notifications'),
      markAllRead: () => post<void>('/notifications/read-all'),
    },

    admin: {
      activateLicense: (code: string, domain: string) => post<LicenseStatus>('/admin/license', { code, domain }),
      requestCustomization: (details: string, whatsapp: string) => post<void>('/admin/license/customization', { details, whatsapp }),
      integrations: () => authed<IntegrationsView>('/admin/integrations'),
      saveIntegration: (kind: IntegrationKind, input: SmsIntegrationInput | PushIntegrationInput | StorageIntegrationInput) => post<IntegrationsView>(`/admin/integrations/${kind}`, input),
      testIntegration: (kind: IntegrationKind, body: { phone?: string } = {}) => post<IntegrationTestResult>(`/admin/integrations/${kind}/test`, body),
      listListings: (query: { q?: string; status?: string; page?: number } = {}) => {
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(query)) if (value) params.set(key, String(value));
        return authed<{ items: AdminListing[]; total: number }>(`/admin/listings?${params}`);
      },
      hideListing: (id: string, reason: string) => post<AdminListing>(`/admin/listings/${id}/hide`, { reason }),
      restoreListing: (id: string) => post<AdminListing>(`/admin/listings/${id}/restore`),
      listCompanies: () => authed<DeliveryCompanyDto[]>('/admin/delivery-companies'),
      /** The answer carries the API key once, for a company on its own system. */
      createCompany: (input: DeliveryCompanyInput) => post<DeliveryCompanyDto & { apiKey?: string }>('/admin/delivery-companies', input),
      updateCompany: (id: string, input: Partial<DeliveryCompanyInput> & { isActive?: boolean }) => patch<DeliveryCompanyDto>(`/admin/delivery-companies/${id}`, input),
      addCompanyDispatcher: (id: string, phone: string, name?: string) => post<DeliveryCompanyDto>(`/admin/delivery-companies/${id}/dispatchers`, { phone, name }),
      removeCompanyDispatcher: (id: string, userId: string) => authed<DeliveryCompanyDto>(`/admin/delivery-companies/${id}/dispatchers/${userId}`, { method: 'DELETE' }),
      rotateCompanyKey: (id: string) => post<{ apiKey: string }>(`/admin/delivery-companies/${id}/api-key`),
      settleCompany: (id: string) => post<DeliveryCompanyDto>(`/admin/delivery-companies/${id}/settle`),
      assignDeliveryToCompany: (deliveryId: string, companyId: string) => post<DeliveryTask>(`/admin/deliveries/${deliveryId}/assign-company`, { companyId }),
      listTopUpRequests: (status: 'pending' | 'approved' | 'rejected' = 'pending') => authed<AdminTopUpRequest[]>(`/admin/topup-requests?status=${status}`),
      /** Confirms the transfer and credits the wallet; pass the amount that actually arrived if it differs. */
      approveTopUp: (id: string, amount?: number) => post<void>(`/admin/topup-requests/${id}/approve`, { amount }),
      rejectTopUp: (id: string, reason: string) => post<void>(`/admin/topup-requests/${id}/reject`, { reason }),
      listBanners: () => authed<AdminBanner[]>('/admin/banners'),
      createBanner: (input: BannerInput) => post<AdminBanner>('/admin/banners', input),
      updateBanner: (id: string, input: Partial<BannerInput>) => patch<AdminBanner>(`/admin/banners/${id}`, input),
      removeBanner: (id: string) => authed<void>(`/admin/banners/${id}`, { method: 'DELETE' }),
      uploadBanner(file: Blob): Promise<UploadRef> {
        const form = new FormData();
        form.append('file', file);
        return authed<UploadRef>('/uploads?purpose=banner_image', { method: 'POST', body: form });
      },
      listReports: (status: 'open' | 'resolved' | 'dismissed' = 'open') => authed<AdminReport[]>(`/admin/reports?status=${status}`),
      closeReport: (id: string, status: 'resolved' | 'dismissed', note?: string) => post<AdminReport>(`/admin/reports/${id}/close`, { status, note }),
      readChat: (id: string) => authed<AdminChat>(`/admin/conversations/${id}`),
      listPlans: () => authed<SubscriptionPlan[]>('/admin/subscription-plans'),
      createPlan: (input: SubscriptionPlanInput) => post<SubscriptionPlan>('/admin/subscription-plans', input),
      updatePlan: (id: string, input: SubscriptionPlanInput) => authed<SubscriptionPlan>(`/admin/subscription-plans/${id}`, { method: 'PUT', body: JSON.stringify(input) }),
      listSubscribers: () => authed<AdminSubscriber[]>('/admin/subscriptions'),
      /** Stops an auction for good, even after bids. */
      cancelAuction: (auctionId: string, reason: string) => post<void>(`/admin/auctions/${auctionId}/cancel`, { reason }),
      listCouriers: () => authed<AdminCourier[]>('/admin/couriers'),
      createCourier: (input: CourierInput) => post<AdminCourier>('/admin/couriers', input),
      /** Records that the courier handed the collected cash to the platform. */
      settleCourier: (courierId: string) => post<AdminCourier>(`/admin/couriers/${courierId}/settle`),
      listDeliveries: (status?: DeliveryStatus | 'open') =>
        authed<DeliveryTask[]>(`/admin/deliveries${status ? `?status=${status}` : ''}`),
      assignDelivery: (deliveryId: string, courierId: string) =>
        post<DeliveryTask>(`/admin/deliveries/${deliveryId}/assign`, { courierId }),
      getSettings: () => authed<AdminSettings>('/admin/settings'),
      updateSettings: (input: Partial<AdminSettings>) => patch<AdminSettings>('/admin/settings', input),
      listOrders: (query: { status?: OrderStatus | 'issues'; page?: number } = {}) => {
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(query)) if (value) params.set(key, String(value));
        return authed<{ items: Order[]; total: number }>(`/admin/orders?${params}`);
      },
      advanceOrder: (id: string, status: 'picked_up' | 'out_for_delivery' | 'delivered') =>
        post<Order>(`/admin/orders/${id}/advance`, { status }),
      resolveOrder: (id: string, input: { outcome: 'completed' | 'returned' | 'cancelled'; reason: string }) =>
        post<Order>(`/admin/orders/${id}/resolve`, input),
      stats: () => authed<AdminStats>('/admin/stats'),
      listApplications: (status: ApplicationStatus = 'pending', page = 1) =>
        authed<{ items: AdminSellerApplication[]; total: number }>(
          `/admin/seller-applications?status=${status}&page=${page}`,
        ),
      getApplication: (id: string) => authed<AdminSellerApplication>(`/admin/seller-applications/${id}`),
      approveApplication: (id: string) =>
        post<AdminSellerApplication>(`/admin/seller-applications/${id}/approve`),
      rejectApplication: (id: string, reason: string) =>
        post<AdminSellerApplication>(`/admin/seller-applications/${id}/reject`, { reason }),
      suspendSeller: (userId: string, reason: string) =>
        post<User>(`/admin/sellers/${userId}/suspend`, { reason }),
      reinstateSeller: (userId: string) => post<User>(`/admin/sellers/${userId}/reinstate`),
      /** Adds to (or, with a negative amount, takes from) a user's wallet, with a written reason. */
      adjustWallet: (userId: string, amount: number, reason: string) =>
        post<User>(`/admin/users/${userId}/wallet`, { amount, reason }),
      /** A seller's own commission rate; null goes back to the general rate. */
      setSellerCommission: (userId: string, percent: number | null) =>
        patch<User>(`/admin/sellers/${userId}/commission`, { percent }),

      listCategories: () => authed<CategoryNode[]>('/admin/categories'),
      createCategory: (input: CategoryInput) => post<Category>('/admin/categories', input),
      updateCategory: (id: string, input: Partial<CategoryInput>) =>
        patch<Category>(`/admin/categories/${id}`, input),
      deleteCategory: (id: string) => authed<void>(`/admin/categories/${id}`, { method: 'DELETE' }),

      listUsers: (query: { q?: string; role?: string; page?: number } = {}) => {
        const params = new URLSearchParams();
        if (query.q) params.set('q', query.q);
        if (query.role) params.set('role', query.role);
        if (query.page) params.set('page', String(query.page));
        const qs = params.toString();
        return authed<AdminUserList>(`/admin/users${qs ? `?${qs}` : ''}`);
      },
      updateUser: (id: string, patch: { isActive?: boolean; role?: 'buyer' | 'admin' }) =>
        authed<User>(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
