import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AdminService, AdminRefundException } from '../admin.service';

@Component({
  selector: 'app-admin-refunds',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  templateUrl: './admin-refunds.component.html',
  styleUrls: ['./admin-refunds.component.css']
})
export class AdminRefundsComponent implements OnInit {
  adminService = inject(AdminService);
  private router = inject(Router);

  exceptions: AdminRefundException[] = [];
  isLoading = true;
  errorMessage = '';

  currentPage = 1;
  pageSize = 20;
  totalExceptions = 0;
  totalPages = 1;

  /** Refund being approved, with the amount the admin will actually refund. */
  approvingId: string | null = null;
  approveAmount: number | null = null;
  approveNote = '';
  approveError = '';
  isApproving = false;

  canApprove(item: AdminRefundException): boolean {
    return !!item.refundId && item.refundStatus?.toLowerCase() === 'pending';
  }

  startApprove(item: AdminRefundException): void {
    this.approvingId = item.refundId;
    this.approveAmount = item.amount;
    this.approveNote = '';
    this.approveError = '';
  }

  cancelApprove(): void {
    this.approvingId = null;
    this.approveError = '';
  }

  deductionFor(item: AdminRefundException): number {
    const amt = Number(this.approveAmount);
    return Number.isFinite(amt) ? Math.max(0, item.amount - amt) : 0;
  }

  confirmApprove(item: AdminRefundException): void {
    if (!item.refundId || this.isApproving) return;
    const amt = Number(this.approveAmount);
    if (!Number.isFinite(amt) || amt <= 0 || amt > item.amount) {
      this.approveError = `Enter an amount between ₹0.01 and ₹${item.amount.toFixed(2)}.`;
      return;
    }
    if (amt < item.amount && !this.approveNote.trim()) {
      this.approveError = 'Add a short reason for the deduction.';
      return;
    }
    this.isApproving = true;
    this.approveError = '';
    this.adminService.approveRefund(item.refundId, amt < item.amount ? amt : null, this.approveNote.trim() || null).subscribe({
      next: () => {
        this.isApproving = false;
        this.approvingId = null;
        this.loadRefundExceptions(this.currentPage);
      },
      error: (err) => {
        this.isApproving = false;
        this.approveError = err.error?.message || err.error?.error?.message || 'Could not approve this refund.';
      }
    });
  }

  ngOnInit(): void {
    this.loadRefundExceptions();
  }

  loadRefundExceptions(page: number = 1): void {
    this.isLoading = true;
    this.errorMessage = '';
    this.currentPage = page;

    this.adminService.getPendingRefunds({
      page: this.currentPage,
      limit: this.pageSize
    }).subscribe({
      next: (res) => {
        this.isLoading = false;
        if (res.success) {
          this.exceptions = res.exceptions;
          this.totalExceptions = res.pagination.total;
          this.totalPages = res.pagination.totalPages;
        } else {
          this.errorMessage = 'Failed to load pending refund exceptions.';
        }
      },
      error: (err) => {
        this.isLoading = false;
        if (err.status === 401 || err.status === 403) {
          this.router.navigate(['/admin/login']);
        } else {
          this.errorMessage = err.error?.error?.message || 'Error loading refund exceptions. Please retry.';
        }
      }
    });
  }

  goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages && page !== this.currentPage) {
      this.loadRefundExceptions(page);
    }
  }

  getExceptionBadgeClass(type: string): string {
    switch (type) {
      case 'STOCK_SHORTAGE_HOLD': return 'badge-stock-shortage';
      case 'DUPLICATE_CAPTURE_REVIEW': return 'badge-duplicate';
      case 'RECORDED_REFUND_PENDING': return 'badge-pending';
      default: return 'badge-default';
    }
  }

  getRefundStatusBadgeClass(status: string): string {
    switch (status?.toLowerCase()) {
      case 'refunded': return 'badge-refunded';
      case 'pending': return 'badge-pending';
      case 'processing': return 'badge-processing';
      case 'failed': return 'badge-failed';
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
