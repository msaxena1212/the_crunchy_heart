import { StoreInfoService } from '../shared/store-info.service';
import { Component, OnInit, inject, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CheckoutService, OrderDetailsResponse, PaymentStatusResponse } from '../checkout.service';
import { CartService } from '../cart.service';
import { CustomerAuthService } from '../shared/customer-auth.service';

@Component({
  selector: 'tch-order-confirmation',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  templateUrl: './order-confirmation.component.html',
  styleUrls: ['./order-confirmation.component.css']
})
export class OrderConfirmationComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly checkoutService = inject(CheckoutService);
  private readonly destroyRef = inject(DestroyRef);
  readonly cartService = inject(CartService);
  readonly customerAuthService = inject(CustomerAuthService);

  orderNumber: string = '';
  guestToken: string | null = null;
  readonly fssai = inject(StoreInfoService).fssaiLicenseNumber;
  isCancelling = false;
  showCancelConfirm = false;
  cancelErrorMessage = '';
  cancelSuccessMessage = '';
  private static readonly MAX_POLLS = 24;
  private pollAttempts = 0;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;

  orderDetails: OrderDetailsResponse | null = null;
  paymentStatus: PaymentStatusResponse | null = null;

  isLoading = true;
  isRetrying = false;
  isTokenMissing = false;
  errorMessage = '';
  retryErrorMessage = '';
  cartRestoredMessage = '';

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.clearPoll());
    // Read orderNumber from route param or query params
    const routeParam = this.route.snapshot.paramMap.get('orderNumber');
    const queryParam = this.route.snapshot.queryParamMap.get('order_id') ||
                       this.route.snapshot.queryParamMap.get('orderNumber');

    const rawOrder = (routeParam || queryParam || '').trim();

    if (!rawOrder) {
      this.isLoading = false;
      this.errorMessage = 'No order reference provided in request.';
      return;
    }

    // Strip Cashfree attempt suffix if present (e.g. TCH-20261124-0001-R1 -> TCH-20261124-0001)
    const cleanOrder = rawOrder.replace(/-R\d+$/i, '');
    this.orderNumber = cleanOrder;

    // Check for guest token under clean order, raw order, or logged-in customer session token
    this.guestToken = this.checkoutService.getGuestToken(cleanOrder) ||
                      this.checkoutService.getGuestToken(rawOrder) ||
                      this.customerAuthService.token;

    // Reactively refresh if customer logs in via modal while viewing restricted notice
    this.customerAuthService.currentCustomer$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(cust => {
        if (cust && this.isTokenMissing) {
          const freshToken = this.customerAuthService.token;
          if (freshToken) {
            this.guestToken = freshToken;
            this.isTokenMissing = false;
            this.loadOrderData();
          }
        }
      });

    if (!this.guestToken) {
      this.isLoading = false;
      this.isTokenMissing = true;
      return;
    }

    this.loadOrderData();
  }

  loadOrderData(): void {
    if (!this.orderNumber || !this.guestToken) {
      return;
    }

    this.isLoading = true;
    this.errorMessage = '';
    this.retryErrorMessage = '';

    // Fetch order details with guest token
    this.checkoutService.getOrderDetails(this.orderNumber, this.guestToken).subscribe({
      next: (details) => {
        this.orderDetails = details;
        this.isLoading = false;
        this.isTokenMissing = false;

        // Also fetch live payment status if ONLINE payment
        if (details.order.paymentMethod === 'ONLINE') {
          this.fetchPaymentStatus();
        }
      },
      error: (err) => {
        this.isLoading = false;
        if (err.status === 401) {
          this.isTokenMissing = true;
          this.errorMessage = 'Access denied. The guest token is either missing, invalid, or expired for this order.';
        } else if (err.status === 404) {
          this.errorMessage = `Order ${this.orderNumber} was not found.`;
        } else {
          this.errorMessage = err.error?.message || 'Unable to retrieve order details. Please check your network connection.';
        }
      }
    });
  }

  /** True while an online order is waiting for its payment to be confirmed. */
  isAwaitingPayment(): boolean {
    const o = this.orderDetails?.order;
    return !!o && o.paymentMethod === 'ONLINE' && o.paymentStatus !== 'paid' &&
      !['cancelled', 'returned', 'confirmed', 'paid'].includes(o.status);
  }

  /**
   * The server checks Cashfree directly on every status call and settles a
   * confirmed payment, so polling here confirms the order without waiting
   * for the webhook. Polls every 5s for about 2 minutes after landing.
   */
  fetchPaymentStatus(): void {
    if (!this.orderNumber || !this.guestToken) return;
    this.clearPoll();

    this.checkoutService.getPaymentStatus(this.orderNumber, this.guestToken).subscribe({
      next: (status) => {
        this.paymentStatus = status;
        if (status.settled && this.isAwaitingPayment()) {
          this.pollAttempts = 0;
          this.loadOrderData();
          return;
        }
        this.schedulePoll();
      },
      error: (err) => {
        console.warn('Could not refresh payment status:', err);
        this.schedulePoll();
      }
    });
  }

  private schedulePoll(): void {
    if (!this.isAwaitingPayment() || this.pollAttempts >= OrderConfirmationComponent.MAX_POLLS) return;
    this.pollAttempts++;
    this.pollTimer = setTimeout(() => this.fetchPaymentStatus(), 5000);
  }

  private clearPoll(): void {
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
  }

  get isCheckingPayment(): boolean {
    return this.isAwaitingPayment() && this.pollAttempts > 0 && this.pollAttempts < OrderConfirmationComponent.MAX_POLLS;
  }

  isPaidOnline(): boolean {
    const o = this.orderDetails?.order;
    return !!o && o.paymentMethod === 'ONLINE' && o.paymentStatus === 'paid';
  }

  /** On its way (or already delivered), so "will be dispatched" no longer applies. */
  isDispatched(): boolean {
    return ['dispatched', 'delivered'].includes(this.orderDetails?.order.status ?? '');
  }

  isCancelled(): boolean {
    return this.orderDetails?.order.status === 'cancelled';
  }

  /** The parcel came back to the shop, refused at the door or sent back later. */
  isReturned(): boolean {
    return this.orderDetails?.order.status === 'returned';
  }

  /** Any order can be cancelled by the customer until it is dispatched. Paid online orders are refunded in full. */
  canCancelOrder(): boolean {
    const o = this.orderDetails?.order;
    return !!o && ['pending', 'confirmed', 'processing'].includes(o.status);
  }

  onCancelOrder(): void {
    if (!this.orderNumber || !this.guestToken || this.isCancelling) return;
    this.isCancelling = true;
    this.cancelErrorMessage = '';
    this.cancelSuccessMessage = '';
    this.clearPoll();
    this.checkoutService.cancelCodOrder(this.orderNumber, this.guestToken).subscribe({
      next: (res) => {
        this.cancelSuccessMessage = res?.message || 'Your order has been cancelled.';
        this.isCancelling = false;
        this.showCancelConfirm = false;
        this.loadOrderData();
      },
      error: (err) => {
        this.isCancelling = false;
        this.showCancelConfirm = false;
        this.cancelErrorMessage = err.error?.message || 'We could not cancel this order. Please contact support on WhatsApp.';
        this.loadOrderData();
      }
    });
  }

  onRetryPayment(): void {
    if (!this.orderNumber || !this.guestToken || this.isRetrying) {
      return;
    }

    this.isRetrying = true;
    this.retryErrorMessage = '';

    const retryIdempotencyKey = this.checkoutService.generateIdempotencyKey();

    this.checkoutService.retryPayment(this.orderNumber, this.guestToken, retryIdempotencyKey).subscribe({
      next: async (res) => {
        this.isRetrying = false;
        if (res.cashfree?.paymentSessionId) {
          try {
            await this.checkoutService.launchCashfreePayment(res.cashfree.paymentSessionId, (res.cashfree as any).mode);
          } catch (sdkError: any) {
            this.retryErrorMessage = 'We couldn\'t open the payment page just now. Your order is saved and no money has been taken. Please tap "Retry payment" again in a moment.';
          }
        } else {
          this.loadOrderData();
        }
      },
      error: (err) => {
        this.isRetrying = false;
        if (err.status === 409) {
          this.retryErrorMessage = err.error?.message || 'Payment retry cannot be initiated because an earlier attempt is still being verified.';
        } else {
          this.retryErrorMessage = err.error?.message || 'Failed to initialize payment retry. Please try again.';
        }
      }
    });
  }

  /* =======================================================
     CART RECOVERY HELPER
     ======================================================= */

  hasCartRecovery(): boolean {
    return this.cartService.hasCartSnapshot();
  }

  restoreCart(): void {
    const success = this.cartService.restoreCartSnapshot(
      this.cartService.items.length === 0 ? 'replace' : 'merge'
    );
    if (success) {
      this.cartRestoredMessage = 'Your previous cart items have been restored!';
    }
  }

  /* =======================================================
     STATUS STATE DETECTORS
     ======================================================= */

  isStockShortage(): boolean {
    if (!this.orderDetails) return false;
    return this.orderDetails.order.status === 'exception_stock_shortage' ||
           this.orderDetails.payment?.gatewayStatus === 'PAID_STOCK_UNAVAILABLE';
  }

  isDuplicatePaymentSettled(): boolean {
    if (!this.orderDetails) return false;
    return this.orderDetails.payment?.gatewayStatus === 'PAID_DUPLICATE_ORDER_SETTLED';
  }

  isAmbiguousTimeout(): boolean {
    if (!this.orderDetails) return false;
    const gw = this.orderDetails.payment?.gatewayStatus;
    return gw === 'GATEWAY_AMBIGUOUS_TIMEOUT' || gw === 'SETTLEMENT_AMBIGUOUS';
  }

  /* =======================================================
     DISPLAY BADGES, TITLES & NARRATIVES (PRECEDENCE-ENFORCED)
     ======================================================= */

  getStatusBadgeClass(): string {
    if (!this.orderDetails) return 'badge-neutral';

    if (this.isCancelled()) {
      return 'badge-danger';
    }
    if (this.isReturned()) {
      return 'badge-info';
    }

    // 1. Exceptions and Ambiguous states get warning badges
    if (this.isStockShortage() || this.isDuplicatePaymentSettled() || this.isAmbiguousTimeout()) {
      return 'badge-warning';
    }

    const status = this.orderDetails.order.status;
    const paymentStatus = this.orderDetails.order.paymentStatus;

    // 2. Normal confirmed / paid orders
    if (this.isDispatched() || status === 'confirmed' || status === 'paid' || paymentStatus === 'paid') {
      return 'badge-success';
    }

    // 3. Failed orders
    if (status === 'failed' || paymentStatus === 'failed') {
      return 'badge-danger';
    }

    return 'badge-info';
  }

  getStatusDisplayTitle(): string {
    if (!this.orderDetails) return 'Order Status';
    const order = this.orderDetails.order;

    if (this.isCancelled()) {
      return 'Order Cancelled';
    }
    if (this.isReturned()) {
      return 'Order Returned';
    }

    // Precedence 1: Stock Shortage Exception
    if (this.isStockShortage()) {
      return 'Payment Received — Stock Shortage Review';
    }

    // Precedence 2: Duplicate Payment Attempt Captured
    if (this.isDuplicatePaymentSettled()) {
      return 'Payment Received (Duplicate Attempt)';
    }

    // Precedence 3: Ambiguous Gateway Verification
    if (this.isAmbiguousTimeout()) {
      return 'Payment Verification in Progress';
    }

    if (this.isDispatched()) {
      return order.status === 'delivered' ? 'Order Delivered' : 'Order Dispatched';
    }

    // Precedence 4: Cash on Delivery Confirmed
    if (order.paymentMethod === 'COD') {
      return 'Order Confirmed (Cash on Delivery)';
    }

    // Precedence 5: Standard Online Paid & Confirmed
    if (order.paymentStatus === 'paid' || order.status === 'paid' || order.status === 'confirmed') {
      return 'Payment Successful & Order Confirmed';
    }

    // Precedence 6: Payment Failed
    if (order.paymentStatus === 'failed' || order.status === 'failed') {
      return 'Payment Incomplete / Failed';
    }

    return 'Order Placed (Payment Pending)';
  }

  getStatusMessage(): string {
    if (!this.orderDetails) return '';
    const order = this.orderDetails.order;

    if (this.isCancelled()) {
      return order.paymentMethod === 'COD'
        ? 'This order has been cancelled. Nothing was charged. You can place a new order any time.'
        : 'This order has been cancelled. If you were charged, the amount will be refunded.';
    }

    if (this.isReturned()) {
      const back = 'This parcel came back to us.';
      switch (order.paymentStatus) {
        case 'refund_pending': return `${back} Our team is arranging your refund.`;
        case 'refunded': return `${back} Your refund has been made.`;
        case 'partially_refunded': return `${back} Your refund has been made, less any charges.`;
        default: return `${back} Nothing was charged. You can place a new order any time.`;
      }
    }

    // Precedence 1: Stock shortage message
    if (this.isStockShortage()) {
      let msg = `Your payment of ₹${order.totalAmount} was safely received. However, because requested stock was exhausted by a concurrent order right before confirmation, this order cannot be fulfilled as placed.`;
      if (this.orderDetails.refund && this.orderDetails.refund.status === 'pending') {
        msg += ` A pending refund record of ₹${this.orderDetails.refund.amount} has been queued for review by our operations team.`;
      } else {
        msg += ' Our customer care team is reviewing your order to process a full refund or provide an alternative item.';
      }
      return msg;
    }

    // Precedence 2: Duplicate payment message
    if (this.isDuplicatePaymentSettled()) {
      let msg = 'This payment attempt was captured by the bank, but your order was already settled by an earlier attempt.';
      if (this.orderDetails.refund && this.orderDetails.refund.status === 'pending') {
        msg += ` A pending refund record of ₹${this.orderDetails.refund.amount} has been queued for review.`;
      } else {
        msg += ' A refund for this additional payment is under review.';
      }
      return msg;
    }

    // Precedence 3: Ambiguous timeout message
    if (this.isAmbiguousTimeout()) {
      return 'We are verifying your transaction outcome with the payment gateway. Please do not submit a duplicate order. Click "Refresh Status" in a moment.';
    }

    if (this.isDispatched()) {
      if (order.status === 'delivered') return 'Your order has been delivered. We hope you enjoy it!';
      return order.paymentMethod === 'COD' && order.paymentStatus !== 'paid'
        ? 'Your order is on its way. Please have cash or UPI ready at the time of delivery.'
        : 'Your order is on its way.';
    }

    // Precedence 4: COD message
    if (order.paymentMethod === 'COD') {
      return 'Thank you for your order! Your items will be freshly packed and dispatched. Please have cash or UPI ready at the time of delivery.';
    }

    // Precedence 5: Normal paid message
    if (order.paymentStatus === 'paid' || order.status === 'paid' || order.status === 'confirmed') {
      return 'Your payment has been verified by the bank. We are preparing your order for dispatch.';
    }

    // Precedence 6: Failed message
    if (order.paymentStatus === 'failed' || order.status === 'failed') {
      return 'The previous payment attempt was not completed or failed at the gateway. You may retry safely below.';
    }

    return 'We have created your order. Please complete the payment to confirm your purchase.';
  }
}
