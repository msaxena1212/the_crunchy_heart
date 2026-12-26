import { ProductLabelDetails } from '../product.model';
import { StoreInfo } from '../shared/store-info.service';
import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpEvent, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { getApiBaseUrl } from '../product.service';

export interface AdminUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
}

export interface AdminOrderSummary {
  id: string;
  orderNumber: string;
  customerName: string;
  phone: string;
  email: string | null;
  subtotal: number;
  discountAmount: number;
  shippingAmount: number;
  taxAmount: number;
  totalAmount: number;
  currency: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  notes: string | null;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
  canDispatch: boolean;
}

export interface AdminOrderListResponse {
  success: boolean;
  orders: AdminOrderSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface AdminOrderDetailResponse {
  success: boolean;
  order: {
    id: string;
    orderNumber: string;
    customerName: string;
    phone: string;
    email: string | null;
    shippingAddress: any;
    billingAddress: any;
    subtotal: number;
    discountAmount: number;
    shippingAmount: number;
    taxAmount: number;
    totalAmount: number;
    currency: string;
    status: string;
    paymentStatus: string;
    paymentMethod: string;
    notes: string | null;
    createdAt: string;
    updatedAt: string;
  };
  items: Array<{
    id: string;
    variantId: string;
    productName: string;
    variantName: string;
    sku: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    taxableValue: number;
    taxRate: number;
    taxAmount: number;
  }>;
  payments: Array<{
    id: string;
    provider: string;
    providerOrderId: string;
    providerPaymentId: string | null;
    amount: number;
    currency: string;
    status: string;
    gatewayStatus: string | null;
    createdAt: string;
    updatedAt: string;
  }>;
  refunds: Array<{
    id: string;
    paymentId: string | null;
    amount: number;
    reason: string | null;
    status: string;
    providerRefundId: string | null;
    createdAt: string;
    updatedAt: string;
  }>;
  statusHistory: Array<{
    id: string;
    status: string;
    note: string | null;
    createdAt: string;
  }>;
  canDispatch: boolean;
}

export interface AdminRefundException {
  refundId: string | null;
  orderNumber: string;
  customerName: string;
  phone: string;
  email: string | null;
  amount: number;
  reason: string;
  refundStatus: string;
  exceptionType: string;
  orderStatus: string;
  orderPaymentStatus: string;
  paymentGatewayStatus: string | null;
  providerPaymentId: string | null;
  orderNotes: string | null;
  createdAt: string;
}

export interface AdminPendingRefundsResponse {
  success: boolean;
  exceptions: AdminRefundException[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface PaymentAttemptReviewItem {
  paymentId: string;
  orderNumber: string;
  providerOrderId: string | null;
  gatewayStatus: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  legacyUnbound: boolean;
}

export interface PaymentAttemptReviewResponse {
  success: boolean;
  attempts: PaymentAttemptReviewItem[];
  conflicts: Array<{ orderNumber: string; liveSessions: number }>;
}

export interface PaymentStateAttempt {
  paymentId: string;
  providerOrderId: string | null;
  gatewayStatus: string;
  status: string;
  hasSession: boolean;
  createdAt: string;
  legacyUnbound: boolean;
}

export type PaymentAttemptState =
  | 'PAID'
  | 'CONFLICT'
  | 'UNRESOLVED'
  | 'RESUMABLE'
  | 'NO_LIVE'
  | 'NO_ATTEMPT';

export interface PaymentStateOrder {
  orderNumber: string;
  orderStatus: string;
  paymentStatus: string;
  totalAmount: number;
  createdAt: string;
  paymentState: PaymentAttemptState;
  reasons: string[];
  attempts: PaymentStateAttempt[];
}

export interface PaymentStateOrdersResponse {
  success: boolean;
  orders: PaymentStateOrder[];
}

export interface AdminDashboardResponse {
  success: boolean;
  orders: { last24Hours: number; last7Days: number; total: number; awaitingOnlinePayment: number };
  revenue: { paidLast30Days: number };
  attention: { paymentsToReview: number; refundExceptions: number; lowStockVariants: number };
  catalogue: { activeProducts: number; activeCoupons: number };
}

export interface AdminProduct {
  id: string;
  name: string;
  slug: string;
  brand: string;
  category: string | null;
  categorySlug: string | null;
  subcategory: string | null;
  imageUrl: string | null;
  isActive: boolean;
  isFeatured: boolean;
  publicationStatus?: string;
  variantCount: number;
  /** Lowest active pack price, or null when there is none. */
  fromPrice: number | null;
  availableUnits: number;
  updatedAt: string;
}

export interface AdminVariant {
  id: string;
  sku: string;
  name: string;
  weightGrams: number | null;
  mrp: number;
  sellingPrice: number;
  costPrice?: number;
  taxRate: number;
  badge: string | null;
  isActive: boolean;
  onHand: number;
  reserved: number;
  available: number;
  reorderLevel: number;
  /** Price per kg implied by this pack, for weight-based packs. */
  pricePerKg: number | null;
}

export interface AdminSupplierBenchmark {
  id: string;
  variantId: string;
  sku: string;
  variantName: string;
  quotedPrice: number;
  unitBasis: string;
  effectiveDate: string;
  verificationStatus: string;
  notes: string | null;
  supplierName: string;
}

export interface AdminProductDetail {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  shortDescription: string | null;
  brand: string;
  category: string | null;
  categorySlug: string | null;
  subcategory: string | null;
  imageUrl: string | null;
  isActive: boolean;
  isFeatured: boolean;
  publicationStatus?: string;
  variety?: string | null;
  grade?: string | null;
  origin?: string | null;
  productForm?: string | null;
  heatLevel?: string | null;
  hsnCode?: string | null;
  fssaiLicenseNumber?: string | null;
  labelDetails?: ProductLabelDetails | null;
  labelMissing?: string[];
  updatedAt: string;
}

export interface AdminProductDetailResponse {
  success: boolean;
  product: AdminProductDetail;
  variants: AdminVariant[];
  supplierHistory?: AdminSupplierBenchmark[];
}

export interface AdminProductPair {
  id: string;
  name: string;
  isActive: boolean;
}

export type AdminReviewStatus = 'pending' | 'approved' | 'rejected';

export interface AdminReview {
  id: string;
  rating: number;
  title: string | null;
  text: string;
  author: string;
  status: AdminReviewStatus;
  photos: string[];
  productName: string;
  productSlug: string;
  orderNumber: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminReviewsResponse {
  success: boolean;
  reviews: AdminReview[];
  counts: Record<AdminReviewStatus, number>;
}

export interface AdminProductMedia {
  id: string;
  url: string;
  type: 'image' | 'video';
  mimeType: string | null;
  sizeBytes: number | null;
  isPrimary: boolean;
  sortOrder: number;
  altText: string | null;
}

export interface AdminMediaLimits {
  maxItems: number;
  maxImageBytes: number;
  maxVideoBytes: number;
  maxTotalBytes: number;
}

export interface AdminProductMediaResponse {
  success: boolean;
  media: AdminProductMedia[];
  totalBytes: number;
  limits: AdminMediaLimits;
}

export interface AdminProductInput {
  name: string;
  shortDescription: string;
  description: string;
  isActive: boolean;
  isFeatured: boolean;
  imageUrl?: string | null;
  publicationStatus?: string;
  variety?: string | null;
  grade?: string | null;
  origin?: string | null;
  productForm?: string | null;
  heatLevel?: string | null;
  hsnCode?: string | null;
  fssaiLicenseNumber?: string | null;
  labelDetails?: ProductLabelDetails | null;
}

export interface AdminVariantInput {
  sellingPrice: number;
  mrp: number;
  costPrice?: number;
  isActive: boolean;
  badge: string;
  quantityOnHand: number;
  reorderLevel: number;
}

export interface AdminCatalogueImportResult {
  success: boolean;
  dryRun: boolean;
  validRowsCount?: number;
  updatedCount?: number;
  skippedCount?: number;
  errors: Array<{ row: number; sku?: string; message: string }>;
}

export interface AdminProductsResponse { success: boolean; products: AdminProduct[]; }

export interface AdminInventoryVariant {
  id: string;
  sku: string;
  productName: string;
  variantName: string;
  isActive: boolean;
  onHand: number;
  reserved: number;
  available: number;
  reorderLevel: number;
  lowStock: boolean;
}

export interface AdminInventoryResponse { success: boolean; variants: AdminInventoryVariant[]; }

export interface AdminCoupon {
  id: string;
  code: string;
  description: string | null;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minimumOrderValue: number;
  maximumDiscount: number | null;
  usageLimit: number | null;
  usageCount: number;
  perCustomerLimit: number | null;
  startsAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
  firstOrderOnly?: boolean;
}

/** Fields the coupon editor sends. Everything is optional on update. */
export interface CouponInput {
  code?: string;
  description?: string | null;
  discountType?: 'percentage' | 'fixed';
  discountValue?: number | null;
  minimumOrderValue?: number;
  maximumDiscount?: number | null;
  usageLimit?: number | null;
  perCustomerLimit?: number | null;
  startsAt?: string | null;
  expiresAt?: string | null;
  firstOrderOnly?: boolean;
  isActive?: boolean;
}

export interface AdminCouponsResponse { success: boolean; coupons: AdminCoupon[]; }

export interface AdminCustomer {
  phone: string;
  name: string | null;
  email: string | null;
  orderCount: number;
  paidTotal: number;
  lastOrderAt: string;
}

export interface AdminCustomersResponse { success: boolean; customers: AdminCustomer[]; }

export interface IntegrationStatus { connected: boolean; missingConfig: string[]; }

export interface AdminIntegrationsResponse {
  success: boolean;
  analytics: IntegrationStatus;
  socialAccounts: Record<SocialPlatform, SocialAccountStatus>;
}

export type SocialPlatform = 'instagram' | 'facebook' | 'x' | 'pinterest' | 'tiktok' | 'youtube';
export type SocialStatus = 'draft' | 'review' | 'approved' | 'publishing' | 'published' | 'failed' | 'rejected' | 'scheduled';

export interface SocialAccountStatus extends IntegrationStatus { supported?: boolean; }

export interface SocialDraft {
  id: string;
  platform: SocialPlatform;
  title: string;
  body: string;
  mediaUrl: string | null;
  mediaType: 'image' | 'video' | null;
  coverUrl: string | null;
  altText: string | null;
  status: SocialStatus;
  source: 'manual' | 'claude';
  batchId: string | null;
  brief: Record<string, unknown> | null;
  scheduledFor: string | null;
  approvedAt: string | null;
  externalPostId: string | null;
  permalink: string | null;
  publishedAt: string | null;
  lastError: string | null;
  attempts: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminSocialDraftsResponse {
  success: boolean;
  drafts: SocialDraft[];
  counts?: Partial<Record<SocialStatus, number>>;
  slots?: string[];
}

export interface SocialDraftInput {
  platform: SocialPlatform;
  title: string;
  body: string;
  mediaUrl?: string | null;
  coverUrl?: string | null;
  altText?: string | null;
}

export interface SocialMediaUpload { url: string; type: 'image' | 'video'; mime: string; sizeBytes: number; }

export interface PaymentAttemptActionResult {
  success: boolean;
  paymentId: string;
  outcome?: string;
  reason?: string | null;
  changed?: boolean;
  action?: string | null;
  reconciled?: boolean;
  gatewayStatus?: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class AdminService {
  private http = inject(HttpClient);
  private api = `${getApiBaseUrl()}/admin`;

  // Reactive state
  currentAdmin = signal<AdminUser | null>(this.getStoredAdminUser());
  csrfToken = signal<string | null>(this.getStoredCsrfToken());

  private getStoredAdminUser(): AdminUser | null {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    try {
      const data = sessionStorage.getItem('tch_admin_user');
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  }

  private getStoredCsrfToken(): string | null {
    if (typeof window === 'undefined') return null;
    // Try cookie first
    if (document.cookie) {
      const match = document.cookie.match(/tch_csrf_token=([^;]+)/);
      if (match) return decodeURIComponent(match[1]);
    }
    if (window.sessionStorage) {
      return sessionStorage.getItem('tch_csrf_token');
    }
    return null;
  }

  isAuthenticated(): boolean {
    return this.currentAdmin() !== null;
  }

  login(email: string, password: string):Observable<any> {
    return this.http.post<any>(
      `${this.api}/auth/login`,
      { email, password },
      { withCredentials: true }
    ).pipe(
      tap((res) => {
        if (res.success && res.admin) {
          this.currentAdmin.set(res.admin);
          if (res.csrfToken) {
            this.csrfToken.set(res.csrfToken);
            if (typeof window !== 'undefined' && window.sessionStorage) {
              sessionStorage.setItem('tch_csrf_token', res.csrfToken);
            }
          }
          if (typeof window !== 'undefined' && window.sessionStorage) {
            sessionStorage.setItem('tch_admin_user', JSON.stringify(res.admin));
          }
        }
      })
    );
  }

  logout(): Observable<any> {
    const headers = this.getCsrfHeaders();
    return this.http.post<any>(
      `${this.api}/auth/logout`,
      {},
      { withCredentials: true, headers }
    ).pipe(
      tap(() => {
        this.clearSession();
      })
    );
  }

  clearSession(): void {
    this.currentAdmin.set(null);
    this.csrfToken.set(null);
    if (typeof window !== 'undefined' && window.sessionStorage) {
      sessionStorage.removeItem('tch_admin_user');
      sessionStorage.removeItem('tch_csrf_token');
    }
  }

  getMe(): Observable<any> {
    return this.http.get<any>(
      `${this.api}/auth/me`,
      { withCredentials: true }
    ).pipe(
      tap({
        next: (res) => {
          if (res.success && res.admin) {
            this.currentAdmin.set(res.admin);
          }
        },
        error: () => {
          this.clearSession();
        }
      })
    );
  }

  getOrders(params: {
    page?: number;
    limit?: number;
    status?: string;
    paymentMethod?: string;
    paymentStatus?: string;
    search?: string;
  } = {}): Observable<AdminOrderListResponse> {
    let httpParams = new HttpParams();
    if (params.page) httpParams = httpParams.set('page', params.page.toString());
    if (params.limit) httpParams = httpParams.set('limit', params.limit.toString());
    if (params.status) httpParams = httpParams.set('status', params.status);
    if (params.paymentMethod) httpParams = httpParams.set('paymentMethod', params.paymentMethod);
    if (params.paymentStatus) httpParams = httpParams.set('paymentStatus', params.paymentStatus);
    if (params.search) httpParams = httpParams.set('search', params.search);

    return this.http.get<AdminOrderListResponse>(
      `${this.api}/orders`,
      { withCredentials: true, params: httpParams }
    );
  }

  getOrderDetails(orderNumber: string): Observable<AdminOrderDetailResponse> {
    return this.http.get<AdminOrderDetailResponse>(
      `${this.api}/orders/${encodeURIComponent(orderNumber)}`,
      { withCredentials: true }
    );
  }

  cancelCodOrder(orderNumber: string, reason?: string): Observable<any> {
    return this.http.post<any>(
      `${this.api}/orders/${encodeURIComponent(orderNumber)}/cancel`,
      { reason: reason || undefined },
      { withCredentials: true, headers: this.getCsrfHeaders() }
    );
  }

  /** Cancel a paid online order and refund the full amount through Cashfree. */
  cancelAndRefundOrder(orderNumber: string, reason?: string): Observable<any> {
    return this.http.post<any>(
      `${this.api}/orders/${encodeURIComponent(orderNumber)}/cancel-refund`,
      { reason: reason || undefined },
      { withCredentials: true, headers: this.getCsrfHeaders() }
    );
  }

  getBusinessSettings(): Observable<{ success: boolean } & StoreInfo> {
    return this.http.get<{ success: boolean } & StoreInfo>(
      `${this.api}/settings/business`, { withCredentials: true });
  }

  saveBusinessSettings(settings: Partial<StoreInfo>): Observable<{ success: boolean } & StoreInfo> {
    return this.http.put<{ success: boolean } & StoreInfo>(
      `${this.api}/settings/business`, settings, { withCredentials: true, headers: this.getCsrfHeaders() });
  }

  dispatchCodOrder(orderNumber: string): Observable<any> {
    const headers = this.getCsrfHeaders();
    return this.http.post<any>(
      `${this.api}/orders/${encodeURIComponent(orderNumber)}/dispatch`,
      {},
      { withCredentials: true, headers }
    );
  }

  markOrderDelivered(orderNumber: string): Observable<any> {
    return this.http.post<any>(`${this.api}/orders/${encodeURIComponent(orderNumber)}/deliver`,
      {}, { withCredentials: true, headers: this.getCsrfHeaders() });
  }

  /** Records that the full cash for a Cash on Delivery order has reached the shop. */
  recordCashReceived(orderNumber: string): Observable<any> {
    return this.http.post<any>(`${this.api}/orders/${encodeURIComponent(orderNumber)}/cash-received`,
      {}, { withCredentials: true, headers: this.getCsrfHeaders() });
  }

  /** The parcel came back. `restock` says whether the packs can be sold again. */
  markOrderReturned(orderNumber: string, reason: string, restock: boolean): Observable<any> {
    return this.http.post<any>(`${this.api}/orders/${encodeURIComponent(orderNumber)}/return`,
      { reason, restock }, { withCredentials: true, headers: this.getCsrfHeaders() });
  }

  /** Records that a returned Cash on Delivery customer has their money back. */
  recordCashRefunded(orderNumber: string): Observable<any> {
    return this.http.post<any>(`${this.api}/orders/${encodeURIComponent(orderNumber)}/cash-refunded`,
      {}, { withCredentials: true, headers: this.getCsrfHeaders() });
  }

  getPendingRefunds(params: { page?: number; limit?: number } = {}): Observable<AdminPendingRefundsResponse> {
    let httpParams = new HttpParams();
    if (params.page) httpParams = httpParams.set('page', params.page.toString());
    if (params.limit) httpParams = httpParams.set('limit', params.limit.toString());

    return this.http.get<AdminPendingRefundsResponse>(
      `${this.api}/refunds/pending`,
      { withCredentials: true, params: httpParams }
    );
  }

  /** Approve a pending refund, optionally for a lower amount (a deduction). */
  approveRefund(refundId: string, amount?: number | null, deductionNote?: string | null): Observable<{ success: boolean; status?: string }> {
    return this.http.post<{ success: boolean; status?: string }>(
      `${this.api}/refunds/${encodeURIComponent(refundId)}/approve`,
      { amount: amount ?? null, deductionNote: deductionNote || null },
      { withCredentials: true }
    );
  }

  /* ---------- Dashboard, catalogue, inventory, coupons, customers, integrations, social ---------- */

  getDashboard(): Observable<AdminDashboardResponse> {
    return this.http.get<AdminDashboardResponse>(`${this.api}/dashboard`, { withCredentials: true });
  }

  getAdminProducts(params: { search?: string; limit?: number; category?: string } = {}): Observable<AdminProductsResponse> {
    let httpParams = new HttpParams().set('limit', String(params.limit ?? 100));
    if (params.search) httpParams = httpParams.set('search', params.search);
    if (params.category) httpParams = httpParams.set('category', params.category);
    return this.http.get<AdminProductsResponse>(`${this.api}/catalogue/products`, { withCredentials: true, params: httpParams });
  }

  /* ---------- Catalogue editing ---------- */

  getAdminProduct(productId: string): Observable<AdminProductDetailResponse> {
    return this.http.get<AdminProductDetailResponse>(
      `${this.api}/catalogue/products/${encodeURIComponent(productId)}`,
      { withCredentials: true }
    );
  }

  updateAdminProduct(productId: string, input: AdminProductInput): Observable<AdminProductDetailResponse> {
    return this.http.put<AdminProductDetailResponse>(
      `${this.api}/catalogue/products/${encodeURIComponent(productId)}`,
      input,
      { withCredentials: true, headers: this.getCsrfHeaders() }
    );
  }

  /* ---------- "Pairs well with" products ---------- */

  getProductPairs(productId: string): Observable<{ pairs: AdminProductPair[]; choices: { id: string; name: string }[] }> {
    return this.http.get<{ pairs: AdminProductPair[]; choices: { id: string; name: string }[] }>(
      `${this.api}/catalogue/products/${encodeURIComponent(productId)}/pairs`, { withCredentials: true });
  }

  setProductPairs(productId: string, ids: string[]): Observable<{ pairs: AdminProductPair[] }> {
    return this.http.put<{ pairs: AdminProductPair[] }>(
      `${this.api}/catalogue/products/${encodeURIComponent(productId)}/pairs`, { ids },
      { withCredentials: true, headers: this.getCsrfHeaders() });
  }

  /* ---------- Product reviews ---------- */

  getReviews(status: AdminReviewStatus): Observable<AdminReviewsResponse> {
    return this.http.get<AdminReviewsResponse>(`${this.api}/reviews`, { withCredentials: true, params: { status } });
  }

  /** `updatedAt` is the version the admin read; the server refuses if the customer has edited it since. */
  moderateReview(reviewId: string, action: 'approve' | 'reject', updatedAt: string): Observable<{ success: boolean }> {
    return this.http.post<{ success: boolean }>(
      `${this.api}/reviews/${encodeURIComponent(reviewId)}/${action}`,
      { updatedAt },
      { withCredentials: true, headers: this.getCsrfHeaders() }
    );
  }

  /* ---------- Product media ---------- */
  /* Pass a variantId to work on that variant's own photos instead of the product's shared set. */

  private mediaUrl(productId: string): string {
    return `${this.api}/catalogue/products/${encodeURIComponent(productId)}/media`;
  }

  private mediaParams(variantId?: string | null): Record<string, string> {
    return variantId ? { variantId } : {};
  }

  getProductMedia(productId: string, variantId?: string | null): Observable<AdminProductMediaResponse> {
    return this.http.get<AdminProductMediaResponse>(this.mediaUrl(productId), { withCredentials: true, params: this.mediaParams(variantId) });
  }

  /** Sends the file as the raw request body, with upload progress events. */
  uploadProductMedia(productId: string, file: File, variantId?: string | null): Observable<HttpEvent<AdminProductMediaResponse>> {
    const headers = this.getCsrfHeaders().set('Content-Type', file.type || 'application/octet-stream');
    return this.http.post<AdminProductMediaResponse>(this.mediaUrl(productId), file, {
      withCredentials: true,
      headers,
      params: this.mediaParams(variantId),
      reportProgress: true,
      observe: 'events'
    });
  }

  deleteProductMedia(productId: string, mediaId: string, variantId?: string | null): Observable<AdminProductMediaResponse> {
    return this.http.delete<AdminProductMediaResponse>(`${this.mediaUrl(productId)}/${encodeURIComponent(mediaId)}`, {
      params: this.mediaParams(variantId),
      withCredentials: true,
      headers: this.getCsrfHeaders()
    });
  }

  reorderProductMedia(productId: string, ids: string[], variantId?: string | null): Observable<AdminProductMediaResponse> {
    return this.http.put<AdminProductMediaResponse>(`${this.mediaUrl(productId)}/order`, { ids }, {
      params: this.mediaParams(variantId),
      withCredentials: true,
      headers: this.getCsrfHeaders()
    });
  }

  setProductRatePerKg(productId: string, ratePerKg: number): Observable<AdminProductDetailResponse> {
    return this.http.put<AdminProductDetailResponse>(
      `${this.api}/catalogue/products/${encodeURIComponent(productId)}/rate-per-kg`,
      { ratePerKg },
      { withCredentials: true, headers: this.getCsrfHeaders() }
    );
  }

  updateAdminVariant(variantId: string, input: AdminVariantInput): Observable<AdminProductDetailResponse> {
    return this.http.put<AdminProductDetailResponse>(
      `${this.api}/catalogue/variants/${encodeURIComponent(variantId)}`,
      input,
      { withCredentials: true, headers: this.getCsrfHeaders() }
    );
  }

  exportCatalogueCsv(): Observable<string> {
    return this.http.get(`${this.api}/catalogue/export`, {
      withCredentials: true,
      responseType: 'text',
    });
  }

  importCatalogueCsv(csvText: string, dryRun = false): Observable<AdminCatalogueImportResult> {
    return this.http.post<AdminCatalogueImportResult>(
      `${this.api}/catalogue/import`,
      { csvText, dryRun },
      { withCredentials: true, headers: this.getCsrfHeaders() }
    );
  }

  getAdminInventory(params: { lowStock?: boolean } = {}): Observable<AdminInventoryResponse> {
    let httpParams = new HttpParams();
    if (params.lowStock) httpParams = httpParams.set('lowStock', 'true');
    return this.http.get<AdminInventoryResponse>(`${this.api}/catalogue/inventory`, { withCredentials: true, params: httpParams });
  }

  createCoupon(input: CouponInput): Observable<{ success: boolean; couponId: string; code: string }> {
    return this.http.post<{ success: boolean; couponId: string; code: string }>(
      `${this.api}/catalogue/coupons`, input, { withCredentials: true, headers: this.getCsrfHeaders() });
  }

  updateCoupon(couponId: string, input: CouponInput): Observable<{ success: boolean; couponId: string; code: string }> {
    return this.http.put<{ success: boolean; couponId: string; code: string }>(
      `${this.api}/catalogue/coupons/${encodeURIComponent(couponId)}`, input, { withCredentials: true, headers: this.getCsrfHeaders() });
  }

  getAdminCoupons(): Observable<AdminCouponsResponse> {
    return this.http.get<AdminCouponsResponse>(`${this.api}/catalogue/coupons`, { withCredentials: true });
  }

  getAdminCustomers(params: { search?: string; limit?: number } = {}): Observable<AdminCustomersResponse> {
    let httpParams = new HttpParams().set('limit', String(params.limit ?? 100));
    if (params.search) httpParams = httpParams.set('search', params.search);
    return this.http.get<AdminCustomersResponse>(`${this.api}/customers`, { withCredentials: true, params: httpParams });
  }

  getIntegrations(): Observable<AdminIntegrationsResponse> {
    return this.http.get<AdminIntegrationsResponse>(`${this.api}/integrations`, { withCredentials: true });
  }

  getSocialDrafts(platform?: string, status?: string): Observable<AdminSocialDraftsResponse> {
    let httpParams = new HttpParams();
    if (platform) httpParams = httpParams.set('platform', platform);
    if (status) httpParams = httpParams.set('status', status);
    return this.http.get<AdminSocialDraftsResponse>(`${this.api}/social/drafts`, { withCredentials: true, params: httpParams });
  }

  createSocialDraft(input: SocialDraftInput): Observable<{ success: boolean; draft: SocialDraft }> {
    return this.http.post<{ success: boolean; draft: SocialDraft }>(
      `${this.api}/social/drafts`, input, { withCredentials: true, headers: this.getCsrfHeaders() }
    );
  }

  updateSocialDraft(draftId: string, input: SocialDraftInput): Observable<{ success: boolean; draft: SocialDraft }> {
    return this.http.put<{ success: boolean; draft: SocialDraft }>(
      `${this.api}/social/drafts/${encodeURIComponent(draftId)}`, input, { withCredentials: true, headers: this.getCsrfHeaders() }
    );
  }

  /** Approve for immediate publishing (the worker posts it within about a minute). */
  publishSocialDraft(draftId: string): Observable<{ success: boolean; draft: SocialDraft }> {
    return this.socialAction(draftId, 'publish', {});
  }

  /** Approve for a time (ISO). Without one, the server picks the next free posting slot. */
  approveSocialDraft(draftId: string, scheduledFor?: string | null): Observable<{ success: boolean; draft: SocialDraft }> {
    return this.socialAction(draftId, 'approve', scheduledFor ? { scheduledFor } : {});
  }

  rejectSocialDraft(draftId: string, reason?: string): Observable<{ success: boolean; draft: SocialDraft }> {
    return this.socialAction(draftId, 'reject', reason ? { reason } : {});
  }

  unscheduleSocialDraft(draftId: string): Observable<{ success: boolean; draft: SocialDraft }> {
    return this.socialAction(draftId, 'unschedule', {});
  }

  uploadSocialMedia(file: Blob): Observable<{ success: boolean; media: SocialMediaUpload }> {
    return this.http.post<{ success: boolean; media: SocialMediaUpload }>(
      `${this.api}/social/media`, file, { withCredentials: true, headers: this.getCsrfHeaders() }
    );
  }

  private socialAction(draftId: string, action: string, body: object): Observable<{ success: boolean; draft: SocialDraft }> {
    return this.http.post<{ success: boolean; draft: SocialDraft }>(
      `${this.api}/social/drafts/${encodeURIComponent(draftId)}/${action}`, body, { withCredentials: true, headers: this.getCsrfHeaders() }
    );
  }

  /* ---------- Payment attempt operations ---------- */

  getPaymentReview(limit = 50): Observable<PaymentAttemptReviewResponse> {
    const params = new HttpParams().set('limit', String(limit));
    return this.http.get<PaymentAttemptReviewResponse>(
      `${this.api}/payment-attempts/review`,
      { withCredentials: true, params }
    );
  }

  getPaymentOrders(params: { state?: PaymentAttemptState | ''; limit?: number } = {}): Observable<PaymentStateOrdersResponse> {
    let httpParams = new HttpParams().set('limit', String(params.limit ?? 50));
    if (params.state) httpParams = httpParams.set('state', params.state);
    return this.http.get<PaymentStateOrdersResponse>(
      `${this.api}/payment-attempts/orders`,
      { withCredentials: true, params: httpParams }
    );
  }

  lookupPaymentAttempt(paymentId: string): Observable<PaymentAttemptActionResult> {
    return this.http.post<PaymentAttemptActionResult>(
      `${this.api}/payment-attempts/${encodeURIComponent(paymentId)}/lookup`,
      {},
      { withCredentials: true, headers: this.getCsrfHeaders() }
    );
  }

  reconcilePaymentAttempt(paymentId: string): Observable<PaymentAttemptActionResult> {
    return this.http.post<PaymentAttemptActionResult>(
      `${this.api}/payment-attempts/${encodeURIComponent(paymentId)}/reconcile`,
      {},
      { withCredentials: true, headers: this.getCsrfHeaders() }
    );
  }

  /** Closes an attempt as not submitted. Requires the exact attestation value and a note. */
  closePaymentAttempt(paymentId: string, note: string): Observable<PaymentAttemptActionResult> {
    return this.http.post<PaymentAttemptActionResult>(
      `${this.api}/payment-attempts/${encodeURIComponent(paymentId)}/close-not-submitted`,
      { confirmation: 'ABSENT_IN_PROVIDER_DASHBOARD', note },
      { withCredentials: true, headers: this.getCsrfHeaders() }
    );
  }

  private getCsrfHeaders(): HttpHeaders {
    let headers = new HttpHeaders();
    const token = this.csrfToken() || this.getStoredCsrfToken();
    if (token) {
      headers = headers.set('x-csrf-token', token);
    }
    return headers;
  }
}
