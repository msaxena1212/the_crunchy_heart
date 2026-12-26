import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AdminService, AdminOrderDetailResponse } from '../admin.service';

@Component({
  selector: 'app-admin-order-detail',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './admin-order-detail.component.html',
  styleUrls: ['./admin-order-detail.component.css']
})
export class AdminOrderDetailComponent implements OnInit {
  adminService = inject(AdminService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  orderNumber: string = '';
  detail: AdminOrderDetailResponse | null = null;
  isLoading = true;
  errorMessage = '';
  isDispatching = false;
  actionMessage = '';
  actionError = '';
  showDispatchConfirm = false;
  showCancelConfirm = false;
  isCancelling = false;
  cancelReason = '';
  /** 'cod' cancels a Cash on Delivery order; 'refund' cancels a paid online order and refunds it. */
  cancelMode: 'cod' | 'refund' = 'cod';

  ngOnInit(): void {
    this.route.paramMap.subscribe(params => {
      const num = params.get('orderNumber');
      if (num) {
        this.orderNumber = num;
        this.loadOrderDetail(num);
      } else {
        this.errorMessage = 'No order number provided.';
        this.isLoading = false;
      }
    });
  }

  loadOrderDetail(orderNumber: string): void {
    this.isLoading = true;
    this.errorMessage = '';
    this.actionMessage = '';
    this.actionError = '';

    this.adminService.getOrderDetails(orderNumber).subscribe({
      next: (res) => {
        this.isLoading = false;
        if (res.success) {
          this.detail = res;
          this.reviewRequest = this.buildReviewRequest(res);
        } else {
          this.errorMessage = 'Failed to load order details.';
        }
      },
      error: (err) => {
        this.isLoading = false;
        if (err.status === 401 || err.status === 403) {
          this.router.navigate(['/admin/login']);
        } else if (err.status === 404) {
          this.errorMessage = `Order ${orderNumber} was not found.`;
        } else {
          this.errorMessage = err.error?.error?.message || 'Error loading order details. Please retry.';
        }
      }
    });
  }

  /** Links that open a ready-written review request. Null until the order is dispatched. */
  reviewRequest: { ready: boolean; from: Date; whatsapp: string | null; email: string | null } | null = null;

  private buildReviewRequest(res: AdminOrderDetailResponse): typeof this.reviewRequest {
    const { order } = res;
    if (order.status !== 'dispatched' && order.status !== 'delivered') return null;
    const sent = res.statusHistory.filter(h => h.status === 'dispatched').map(h => new Date(h.createdAt).getTime());
    if (!sent.length && order.status !== 'delivered') return null;
    // Same wait as REVIEW_DELAY_DAYS in the server's review.service.js.
    // A delivered order can be reviewed straight away.
    const from = order.status === 'delivered' ? new Date() : new Date(Math.min(...sent) + 3 * 24 * 60 * 60 * 1000);

    const items = [...new Set(res.items.map(i => i.productName))];
    const what = items.length > 2 ? `${items.slice(0, 2).join(', ')} and more` : items.join(' and ');
    const text = `Hi ${order.customerName.trim().split(/\s+/)[0]}, thank you for ordering ${what} from The Crunchy Heart. `
      + `We would love to hear what you honestly think, good or bad. `
      + `Sign in with this phone number to leave a review: ${location.origin}/account?tab=reviews`;
    const digits = (order.phone || '').replace(/\D/g, '').replace(/^0+/, '');
    const phone = digits.length === 10 ? `91${digits}` : digits;
    return {
      ready: Date.now() >= from.getTime(),
      from,
      whatsapp: phone.length >= 11 ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}` : null,
      email: order.email
        ? `mailto:${encodeURIComponent(order.email)}?subject=${encodeURIComponent('How was your Crunchy Heart order?')}&body=${encodeURIComponent(text)}`
        : null,
    };
  }

  promptDispatch(): void {
    this.actionError = '';
    this.actionMessage = '';
    this.showDispatchConfirm = true;
  }

  cancelDispatch(): void {
    this.showDispatchConfirm = false;
  }

  confirmDispatch(): void {
    if (this.isDispatching || !this.detail?.canDispatch) return;
    this.isDispatching = true;
    this.actionError = '';
    this.actionMessage = '';
    this.showDispatchConfirm = false;

    this.adminService.dispatchCodOrder(this.orderNumber).subscribe({
      next: (res) => {
        this.isDispatching = false;
        if (res.success) {
          // Reload detail to reflect updated status and lock state. It clears old messages, so set the new one after.
          this.loadOrderDetail(this.orderNumber);
          this.actionMessage = `Order ${this.orderNumber} successfully dispatched. Inventory has been permanently deducted.`;
        } else {
          this.actionError = res.error?.message || 'Failed to dispatch order.';
        }
      },
      error: (err) => {
        this.isDispatching = false;
        if (err.status === 409) {
          this.loadOrderDetail(this.orderNumber);
          this.actionError = 'Order has already been dispatched or is currently in an ineligible state.';
        } else if (err.status === 400 && err.error?.error?.code === 'INSUFFICIENT_STOCK') {
          this.actionError = `Stock shortage: ${err.error.error.message || 'One or more items do not have sufficient inventory.'}`;
        } else {
          this.actionError = err.error?.error?.message || 'Failed to dispatch order. Stock deduction was safely rolled back.';
        }
      }
    });
  }

  /** The step waiting for a yes. */
  pendingStep: 'deliver' | 'cash' | 'cash-back' | null = null;
  isSavingStep = false;

  readonly returnReasons = [
    'Customer refused the parcel',
    'Courier could not deliver it',
    'Damaged on the way',
    'Customer sent it back',
    'Other',
  ];
  showReturnConfirm = false;
  returnReason = '';
  /** Null until the admin chooses, so stock never changes by accident. */
  returnRestock: boolean | null = null;

  get canReturn(): boolean {
    return ['dispatched', 'delivered'].includes(this.detail?.order.status ?? '');
  }

  /** A returned COD order whose cash was already collected: the shop owes it back. */
  get canRecordCashBack(): boolean {
    const o = this.detail?.order;
    return !!o && o.paymentMethod === 'COD' && o.status === 'returned' && o.paymentStatus === 'refund_pending';
  }

  /** What happens to the money when this order is returned. */
  get returnMoneyNote(): string {
    const o = this.detail?.order;
    if (o?.paymentStatus !== 'paid') return 'Nothing was paid, so there is nothing to refund.';
    return o.paymentMethod === 'ONLINE'
      ? 'The customer paid online. A refund will wait in Refund reviews for you to check and approve.'
      : 'You have recorded cash for this order. You will need to give it back to the customer.';
  }

  promptReturn(): void {
    this.actionError = '';
    this.actionMessage = '';
    this.returnReason = '';
    this.returnRestock = null;
    this.showReturnConfirm = true;
  }

  confirmReturn(): void {
    if (this.isSavingStep || !this.returnReason || this.returnRestock === null) return;
    this.isSavingStep = true;
    const finish = () => {
      this.isSavingStep = false;
      this.showReturnConfirm = false;
      this.loadOrderDetail(this.orderNumber); // clears old messages, so set the new one after
    };
    this.adminService.markOrderReturned(this.orderNumber, this.returnReason, this.returnRestock).subscribe({
      next: (res) => {
        finish();
        const n = res?.restockedUnits ?? 0;
        this.actionMessage = `Order ${this.orderNumber} is marked as returned. `
          + (n ? `${n} ${n === 1 ? 'pack is' : 'packs are'} back in stock.` : 'Nothing was put back in stock.')
          + (res?.refundId ? ' Its refund is waiting in Refund reviews.' : '');
      },
      error: (err) => {
        finish();
        this.actionError = err.error?.message || err.error?.error?.message || 'Could not update the order. Please try again.';
      }
    });
  }

  get canDeliver(): boolean {
    return this.detail?.order.status === 'dispatched';
  }

  /** Separate from delivery, because a courier often hands the cash over days later. */
  get canRecordCash(): boolean {
    const o = this.detail?.order;
    return !!o && o.paymentMethod === 'COD' && o.paymentStatus !== 'paid' && ['dispatched', 'delivered'].includes(o.status);
  }

  promptStep(step: 'deliver' | 'cash' | 'cash-back'): void {
    this.actionError = '';
    this.actionMessage = '';
    this.pendingStep = step;
  }

  confirmStep(): void {
    const step = this.pendingStep;
    if (!step || this.isSavingStep) return;
    this.isSavingStep = true;
    const request = step === 'deliver'
      ? this.adminService.markOrderDelivered(this.orderNumber)
      : step === 'cash'
        ? this.adminService.recordCashReceived(this.orderNumber)
        : this.adminService.recordCashRefunded(this.orderNumber);
    const finish = () => {
      this.isSavingStep = false;
      this.pendingStep = null;
      this.loadOrderDetail(this.orderNumber); // clears old messages, so set the new one after
    };
    request.subscribe({
      next: () => {
        finish();
        this.actionMessage = step === 'deliver'
          ? `Order ${this.orderNumber} is marked as delivered.`
          : step === 'cash'
            ? `Cash for order ${this.orderNumber} is recorded. It now counts as paid.`
            : `Order ${this.orderNumber} is recorded as refunded.`;
      },
      error: (err) => {
        finish();
        this.actionError = err.error?.message || err.error?.error?.message || 'Could not update the order. Please try again.';
      }
    });
  }

  /** A COD order can be cancelled until it is dispatched. */
  get canCancel(): boolean {
    const o = this.detail?.order;
    return !!o && o.paymentMethod === 'COD' && ['pending', 'confirmed', 'processing'].includes((o.status || '').toLowerCase());
  }

  /** A paid online order can be cancelled with a full refund until it is dispatched. */
  get canCancelRefund(): boolean {
    const o = this.detail?.order;
    return !!o && o.paymentMethod === 'ONLINE' && (o.paymentStatus || '').toLowerCase() === 'paid'
      && ['pending', 'confirmed', 'processing'].includes((o.status || '').toLowerCase());
  }

  promptCancel(mode: 'cod' | 'refund' = 'cod'): void {
    this.actionError = '';
    this.actionMessage = '';
    this.cancelReason = '';
    this.cancelMode = mode;
    this.showCancelConfirm = true;
  }

  dismissCancel(): void {
    this.showCancelConfirm = false;
  }

  confirmCancel(): void {
    const refund = this.cancelMode === 'refund';
    if (this.isCancelling || !(refund ? this.canCancelRefund : this.canCancel)) return;
    this.isCancelling = true;
    const request = refund
      ? this.adminService.cancelAndRefundOrder(this.orderNumber, this.cancelReason.trim())
      : this.adminService.cancelCodOrder(this.orderNumber, this.cancelReason.trim());
    request.subscribe({
      next: (res) => {
        this.isCancelling = false;
        this.showCancelConfirm = false;
        this.loadOrderDetail(this.orderNumber);
        if (!refund) {
          this.actionMessage = `Order ${this.orderNumber} was cancelled and its stock released.`;
        } else if (res?.refundStatus === 'refunded') {
          this.actionMessage = `Order ${this.orderNumber} was cancelled and refunded in full.`;
        } else if (res?.refundStatus === 'manual_review') {
          this.actionError = `Order ${this.orderNumber} was cancelled, but Cashfree did not accept the refund. Check Refund reviews.`;
        } else {
          this.actionMessage = `Order ${this.orderNumber} was cancelled. The refund has been sent to Cashfree and will update here once it completes.`;
        }
      },
      error: (err) => {
        this.isCancelling = false;
        this.showCancelConfirm = false;
        const message = err.error?.message || err.error?.error?.message || 'Could not cancel the order.';
        this.loadOrderDetail(this.orderNumber);
        this.actionError = message;
      }
    });
  }

  getStatusBadgeClass(status: string): string {
    switch (status?.toLowerCase()) {
      case 'confirmed': return 'badge-confirmed';
      case 'dispatched': return 'badge-dispatched';
      case 'delivered': return 'badge-delivered';
      case 'cancelled': case 'returned': return 'badge-cancelled';
      case 'exception_stock_shortage': return 'badge-stock-shortage';
      case 'pending': return 'badge-pending';
      default: return 'badge-default';
    }
  }

  getPaymentBadgeClass(status: string): string {
    switch (status?.toLowerCase()) {
      case 'paid': case 'captured': return 'badge-captured';
      case 'paid_stock_unavailable': return 'badge-stock-shortage';
      case 'paid_duplicate_order_settled': return 'badge-duplicate';
      case 'pending': return 'badge-pending';
      case 'failed': return 'badge-failed';
      case 'refund_pending': return 'badge-pending';
      case 'refunded': case 'partially_refunded': return 'badge-cancelled';
      default: return 'badge-default';
    }
  }

  onLogout(): void {
    this.adminService.logout().subscribe({
      next: () => this.router.navigate(['/admin/login']),
      error: () => this.router.navigate(['/admin/login'])
    });
  }
}
