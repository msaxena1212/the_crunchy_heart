import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, DestroyRef, EventEmitter, Input, OnChanges, OnInit, Output, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { distinctUntilChanged, map } from 'rxjs';
import { CustomerAuthService } from '../shared/customer-auth.service';
import { ReviewFormComponent } from '../shared/review-form.component';
import { PublicReview, ReviewService, ReviewSummary, ReviewableProduct } from '../shared/review.service';

/** Approved, verified-buyer reviews with the score breakdown, plus the form for buyers. */
@Component({
  selector: 'tch-product-reviews',
  standalone: true,
  imports: [DatePipe, DecimalPipe, ReviewFormComponent],
  template: `
    <div class="reviews" id="reviews">
      <h2>Ratings &amp; Reviews</h2>

      @if (failed) {
        <p class="muted">Reviews could not be loaded right now.</p>
      } @else if (summary) {
        @if (summary.count) {
          <div class="summary">
            <div class="score">
              <strong>{{ summary.average | number:'1.1-1' }}</strong>
              <span class="stars average" aria-hidden="true" [style.--score]="(summary.average ?? 0) * 20 + '%'">★★★★★</span>
              <span class="muted">out of 5, from {{ summary.count }} {{ summary.count === 1 ? 'verified buyer' : 'verified buyers' }}</span>
            </div>
            <ul class="bars">
              @for (n of [5, 4, 3, 2, 1]; track n) {
                <li [attr.aria-label]="n + ' stars: ' + summary.breakdown[n]">
                  <span>{{ n }} ★</span>
                  <span class="bar"><span [style.width.%]="summary.breakdown[n] / summary.count * 100"></span></span>
                  <span>{{ summary.breakdown[n] }}</span>
                </li>
              }
            </ul>
          </div>
        } @else {
          <p class="muted">No reviews yet. Only customers who bought this product can review it.</p>
        }
      }

      @if (sent) {
        <p class="notice" role="status">Thank you. Your review will appear once we have checked it.</p>
      } @else if (writing && mine) {
        <tch-review-form [product]="mine" (saved)="onSaved()" />
      } @else if (mine) {
        <button type="button" class="write" (click)="writing = true">{{ mine.review ? 'Edit your review' : 'Write a review' }}</button>
      } @else if (!signedIn && !failed) {
        <button type="button" class="write" (click)="signIn()">Bought this? Sign in to review</button>
      }

      <ul class="list">
        @for (r of reviews; track r.id) {
          <li>
            <div class="stars" role="img" [attr.aria-label]="r.rating + ' out of 5 stars'">{{ stars(r.rating) }}</div>
            @if (r.title) { <h3>{{ r.title }}</h3> }
            <p>{{ r.text }}</p>
            @if (r.photos.length) {
              <div class="photos">
                @for (url of r.photos; track url) {
                  <a [href]="url" target="_blank" rel="noopener"><img [src]="url" [alt]="'Photo from ' + r.author" loading="lazy" /></a>
                }
              </div>
            }
            <p class="muted">{{ r.author }}@if (r.verified) { <span class="verified">✓ Verified buyer</span> } · {{ r.createdAt | date:'d MMM y' }}</p>
          </li>
        }
      </ul>
      @if (summary && reviews.length < summary.count) {
        <button type="button" class="write" [disabled]="loadingMore" (click)="loadMore()">Show more reviews</button>
      }
    </div>
  `,
  styles: [`
    .reviews { scroll-margin-top: 130px; margin-top: 56px; padding-top: 32px; border-top: 1px solid rgba(44, 34, 23, .11); }
    h2 { margin: 0 0 18px; font-family: 'Playfair Display', Georgia, serif; font-size: 28px; color: #14563c; }
    .muted { color: #6d675e; font-size: 14px; }
    .summary { display: flex; flex-wrap: wrap; gap: 20px 56px; align-items: center; margin-bottom: 22px; }
    .score { display: grid; gap: 2px; }
    .score strong { font-size: 44px; line-height: 1; color: #0b3c29; }
    .stars { color: #a86f0c; letter-spacing: 2px; }
    /* Fills the stars exactly to the score, so 4.5 is never drawn as 5. */
    .average { justify-self: start; letter-spacing: 0; font-size: 18px; color: transparent; background: linear-gradient(90deg, #a86f0c var(--score), #ddd3c2 var(--score)); -webkit-background-clip: text; background-clip: text; }
    .photos { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 10px; }
    .photos img { display: block; width: 96px; height: 96px; border-radius: 10px; object-fit: cover; }
    .bars, .list { margin: 0; padding: 0; list-style: none; }
    .bars { flex: 1 1 260px; max-width: 420px; }
    .bars li { display: grid; grid-template-columns: 36px 1fr 32px; gap: 10px; align-items: center; font-size: 13px; line-height: 1.9; }
    .bar { height: 8px; border-radius: 9px; background: #ece4d6; overflow: hidden; }
    .bar span { display: block; height: 100%; background: #c98a1b; }
    .write { min-height: 44px; padding: 10px 20px; border: 1px solid #14563c; border-radius: 10px; background: transparent; color: #14563c; font: inherit; font-weight: 700; cursor: pointer; }
    .notice { padding: 12px 16px; border-radius: 10px; background: #e5efe9; color: #0b3c29; }
    .list { margin-top: 20px; }
    .list li { padding: 18px 0; border-top: 1px solid rgba(44, 34, 23, .11); }
    .list h3 { margin: 6px 0 0; font-size: 16px; }
    .list p { margin: 6px 0 0; max-width: 70ch; overflow-wrap: anywhere; white-space: pre-line; }
    .verified { margin-left: 8px; color: #14563c; font-weight: 600; }
  `],
})
export class ProductReviewsComponent implements OnInit, OnChanges {
  private readonly service = inject(ReviewService);
  private readonly auth = inject(CustomerAuthService);
  private readonly destroyRef = inject(DestroyRef);

  @Input({ required: true }) slug = '';
  @Output() readonly summaryLoaded = new EventEmitter<ReviewSummary>();

  summary: ReviewSummary | null = null;
  reviews: PublicReview[] = [];
  mine: ReviewableProduct | null = null;
  signedIn = false;
  writing = false;
  sent = false;
  failed = false;
  loadingMore = false;

  ngOnInit(): void {
    this.auth.currentCustomer$
      .pipe(map(c => c?.id ?? null), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(id => {
        this.signedIn = !!id;
        this.loadMine();
      });
  }

  ngOnChanges(): void {
    const slug = this.slug;
    this.summary = null;
    this.reviews = [];
    this.writing = this.sent = this.failed = false;
    this.service.getReviews(slug).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: res => {
        if (slug !== this.slug) return;
        this.summary = res.summary;
        this.reviews = res.reviews;
        this.summaryLoaded.emit(res.summary);
      },
      error: () => { if (slug === this.slug) this.failed = true; },
    });
    this.loadMine();
  }

  private loadMine(): void {
    this.mine = null;
    if (!this.signedIn) return;
    const slug = this.slug;
    this.service.getReviewable().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: products => { if (slug === this.slug) this.mine = products.find(p => p.slug === slug) ?? null; },
      error: () => { /* the reviews themselves still show */ },
    });
  }

  signIn(): void {
    this.auth.openLoginModal(`/product/${this.slug}`);
  }

  onSaved(): void {
    this.writing = false;
    this.sent = true;
  }

  loadMore(): void {
    this.loadingMore = true;
    this.service.getReviews(this.slug, this.reviews.length).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: res => { this.loadingMore = false; this.reviews = [...this.reviews, ...res.reviews]; },
      error: () => { this.loadingMore = false; },
    });
  }

  stars(rating: number): string {
    return '★'.repeat(rating) + '☆'.repeat(5 - rating);
  }
}
