import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { resolveMediaUrl } from '../../product.service';
import { AdminReview, AdminReviewStatus, AdminService } from '../admin.service';

@Component({
  selector: 'app-admin-reviews',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="page-header">
      <div>
        <h1 class="page-title">Product reviews</h1>
        <p class="page-subtitle">
          Only customers whose order was dispatched at least 3 days ago can write a review. Nothing shows on the shop until you approve it.
          Approve honest reviews whether they are good or bad; reject only spam, abuse or private details.
        </p>
      </div>
    </div>

    <div class="filter-row">
      <button *ngFor="let t of tabs" type="button" class="btn" [class.btn-primary]="t.status === status"
              [attr.aria-pressed]="t.status === status" (click)="show(t.status)">
        {{ t.label }} ({{ counts[t.status] }})
      </button>
    </div>

    <div *ngIf="message" class="alert-ok" role="status">{{ message }}</div>
    <div *ngIf="errorMessage" class="alert-danger" role="alert">
      <span>{{ errorMessage }}</span> <button type="button" class="btn" (click)="load()">Reload</button>
    </div>
    <div *ngIf="isLoading" class="loading-state"><div class="spinner"></div><p>Loading reviews…</p></div>

    <div *ngIf="!isLoading && !errorMessage && !reviews.length" class="card empty-state"><h3>No {{ status }} reviews</h3></div>

    <article *ngFor="let r of reviews" class="card review">
      <div class="top">
        <strong class="stars" [attr.aria-label]="r.rating + ' out of 5 stars'">{{ '★'.repeat(r.rating) + '☆'.repeat(5 - r.rating) }}</strong>
        <a [routerLink]="['/product', r.productSlug]" target="_blank">{{ r.productName }}</a>
      </div>
      <h3 *ngIf="r.title">{{ r.title }}</h3>
      <p class="text">{{ r.text }}</p>
      <div class="photos" *ngIf="r.photos.length">
        <a *ngFor="let url of r.photos" [href]="url" target="_blank" rel="noopener"><img [src]="url" alt="Customer photo" /></a>
      </div>
      <p class="muted">
        {{ r.author }} · {{ r.updatedAt | date:'d MMM y, h:mm a' }}
        <ng-container *ngIf="r.orderNumber"> · <a [routerLink]="['/admin/orders', r.orderNumber]">Order {{ r.orderNumber }}</a></ng-container>
      </p>
      <div class="actions">
        <button *ngIf="r.status !== 'approved'" type="button" class="btn btn-primary" [disabled]="busy" (click)="moderate(r, 'approve')">Approve</button>
        <button *ngIf="r.status !== 'rejected'" type="button" class="btn" [disabled]="busy" (click)="moderate(r, 'reject')">
          {{ r.status === 'approved' ? 'Take down' : 'Reject' }}
        </button>
      </div>
    </article>
  `,
  styleUrls: ['../admin-shared.css'],
  styles: [`
    .review { margin-bottom: 14px; padding: 18px 20px; }
    .top, .actions { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
    .stars { color: #a86f0c; letter-spacing: 2px; }
    .photos { display: flex; flex-wrap: wrap; gap: 10px; margin: 10px 0; }
    .photos img { display: block; width: 110px; height: 110px; border-radius: 10px; object-fit: cover; }
    h3 { margin: 10px 0 0; font-size: 16px; }
    .text { margin: 8px 0; max-width: 75ch; white-space: pre-line; overflow-wrap: anywhere; }
  `],
})
export class AdminReviewsComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly router = inject(Router);

  readonly tabs: { status: AdminReviewStatus; label: string }[] = [
    { status: 'pending', label: 'Waiting' },
    { status: 'approved', label: 'Approved' },
    { status: 'rejected', label: 'Rejected' },
  ];

  status: AdminReviewStatus = 'pending';
  counts: Record<AdminReviewStatus, number> = { pending: 0, approved: 0, rejected: 0 };
  reviews: AdminReview[] = [];
  isLoading = true;
  busy = false;
  message = '';
  errorMessage = '';

  ngOnInit(): void {
    this.load();
  }

  show(status: AdminReviewStatus): void {
    this.status = status;
    this.message = '';
    this.load();
  }

  load(): void {
    const status = this.status;
    this.isLoading = true;
    this.errorMessage = '';
    this.reviews = [];
    this.adminService.getReviews(status).subscribe({
      next: res => {
        if (status !== this.status) return;
        this.isLoading = false;
        this.reviews = res.reviews.map(r => ({ ...r, photos: r.photos.map(url => resolveMediaUrl(url) ?? url) }));
        this.counts = res.counts;
      },
      error: err => { this.isLoading = false; this.onError(err, 'Could not load reviews.'); },
    });
  }

  moderate(review: AdminReview, action: 'approve' | 'reject'): void {
    this.busy = true;
    this.message = this.errorMessage = '';
    this.adminService.moderateReview(review.id, action, review.updatedAt).subscribe({
      next: () => {
        this.busy = false;
        this.message = action === 'approve' ? 'Approved. It is now on the product page.' : 'Rejected. It is not shown on the shop.';
        this.load();
      },
      error: err => { this.busy = false; this.onError(err, 'Could not save that. Reload and try again.'); },
    });
  }

  private onError(err: { status?: number; error?: { message?: string } }, fallback: string): void {
    if (err?.status === 401) { void this.router.navigate(['/admin/login']); return; }
    this.errorMessage = err?.error?.message || fallback;
  }
}
