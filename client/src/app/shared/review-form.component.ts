import { Component, EventEmitter, Input, OnDestroy, OnInit, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ReviewPhoto, ReviewService, ReviewableProduct } from './review.service';

const MAX_PHOTOS = 3;
const MAX_EDGE = 1600;

/** Write or edit one review, with up to 3 photos. Used on the product page and in My Account. */
@Component({
  selector: 'tch-review-form',
  standalone: true,
  imports: [FormsModule],
  template: `
    <form class="review-form" (ngSubmit)="submit()">
      <fieldset>
        <legend>Your rating for {{ product.name }}</legend>
        <div class="stars">
          @for (n of [1, 2, 3, 4, 5]; track n) {
            <label [class.on]="n <= rating">
              <input type="radio" [name]="'rating-' + product.productId" [value]="n" [(ngModel)]="rating" />
              <span aria-hidden="true">★</span>
              <span class="sr-only">{{ n }} {{ n === 1 ? 'star' : 'stars' }}</span>
            </label>
          }
        </div>
      </fieldset>
      <label>Title (optional)
        <input name="title" [(ngModel)]="title" maxlength="120" />
      </label>
      <label>Your review
        <textarea name="text" [(ngModel)]="text" rows="4" maxlength="2000" required></textarea>
      </label>

      <div>
        <div class="photos">
          @for (p of saved_; track p.id) {
            <span class="photo"><img [src]="p.url" alt="Your photo" />
              <button type="button" aria-label="Remove photo" [disabled]="saving" (click)="removeSaved(p)">×</button></span>
          }
          @for (p of added; track p.url) {
            <span class="photo"><img [src]="p.url" alt="Your photo" />
              <button type="button" aria-label="Remove photo" [disabled]="saving" (click)="removeAdded(p.url)">×</button></span>
          }
        </div>
        @if (saved_.length + added.length < maxPhotos) {
          <label class="add-photo">Add photos (optional, up to {{ maxPhotos }})
            <input type="file" accept="image/*" multiple [disabled]="saving" (change)="pick($event)" />
          </label>
        }
      </div>

      <p class="hint">We show your first name and last initial. Reviews and photos appear after we check them.</p>
      @if (error) { <p class="error" role="alert">{{ error }}</p> }
      <button type="submit" class="send" [disabled]="saving">{{ saving ? 'Sending...' : (product.review ? 'Update review' : 'Send review') }}</button>
    </form>
  `,
  styles: [`
    .review-form { display: grid; gap: 14px; max-width: 520px; }
    fieldset { margin: 0; padding: 0; border: 0; }
    legend, .review-form > label, .add-photo { padding: 0; font-size: 14px; font-weight: 600; color: #1e392a; }
    .stars { display: flex; gap: 4px; }
    .stars label { position: relative; font-size: 32px; line-height: 1.2; color: #d8cfc0; cursor: pointer; }
    .stars label.on { color: #c98a1b; }
    .stars input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
    .stars label:focus-within { outline: 2px solid #14563c; border-radius: 6px; }
    input:not([type=radio]), textarea { display: block; width: 100%; box-sizing: border-box; margin-top: 6px; padding: 11px 13px; border: 1px solid #dcd1c2; border-radius: 10px; background: #fff; font: inherit; font-weight: 400; }
    .photos { display: flex; gap: 10px; }
    .photo { position: relative; margin-bottom: 10px; }
    .photo img { display: block; width: 84px; height: 84px; border-radius: 10px; object-fit: cover; }
    .photo button { position: absolute; top: -8px; right: -8px; width: 28px; height: 28px; border: 1px solid #dcd1c2; border-radius: 50%; background: #fff; font-size: 16px; line-height: 1; cursor: pointer; }
    .hint { margin: 0; font-size: 12.5px; color: #6d675e; }
    .error { margin: 0; font-size: 14px; color: #b42318; }
    .send { justify-self: start; min-height: 44px; padding: 10px 24px; border: 0; border-radius: 10px; background: #14563c; color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
    .send:disabled { opacity: .6; cursor: not-allowed; }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  `],
})
export class ReviewFormComponent implements OnInit, OnDestroy {
  private readonly reviews = inject(ReviewService);

  @Input({ required: true }) product!: ReviewableProduct;
  @Output() readonly saved = new EventEmitter<void>();

  readonly maxPhotos = MAX_PHOTOS;
  rating = 0;
  title = '';
  text = '';
  saving = false;
  error = '';
  /** Photos already on the server, and new ones waiting to be sent. */
  saved_: ReviewPhoto[] = [];
  added: { url: string; blob: Blob }[] = [];

  ngOnInit(): void {
    const existing = this.product.review;
    if (existing) {
      this.rating = existing.rating;
      this.title = existing.title ?? '';
      this.text = existing.text;
      this.saved_ = [...existing.photos];
    }
  }

  ngOnDestroy(): void {
    this.added.forEach(p => URL.revokeObjectURL(p.url));
  }

  async pick(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    this.error = '';
    for (const file of files) {
      if (this.saved_.length + this.added.length >= MAX_PHOTOS) {
        this.error = `You can add up to ${MAX_PHOTOS} photos.`;
        return;
      }
      try {
        const blob = await shrink(file);
        this.added.push({ url: URL.createObjectURL(blob), blob });
      } catch {
        this.error = `"${file.name}" could not be read. Try a JPG or PNG photo.`;
      }
    }
  }

  removeAdded(url: string): void {
    URL.revokeObjectURL(url);
    this.added = this.added.filter(p => p.url !== url);
  }

  removeSaved(photo: ReviewPhoto): void {
    this.reviews.deletePhoto(photo.id).subscribe({
      next: () => { this.saved_ = this.saved_.filter(p => p.id !== photo.id); },
      error: () => { this.error = 'Could not remove that photo. Please try again.'; },
    });
  }

  async submit(): Promise<void> {
    if (this.saving) return;
    this.error = '';
    if (!this.rating) { this.error = 'Choose a star rating.'; return; }
    if (this.text.trim().length < 10) { this.error = 'Write at least 10 characters.'; return; }
    this.saving = true;
    try {
      await firstValueFrom(this.reviews.submit({ productId: this.product.productId, rating: this.rating, title: this.title, text: this.text }));
      // Each photo leaves the waiting list once sent, so a retry never sends it twice.
      while (this.added.length) {
        const next = this.added[0];
        const res = await firstValueFrom(this.reviews.addPhoto(this.product.productId, next.blob));
        this.saved_.push(res);
        this.removeAdded(next.url);
      }
      this.saved.emit();
    } catch (err) {
      this.error = (err as { error?: { message?: string } })?.error?.message || 'Could not send everything. Please try again.';
    } finally {
      this.saving = false;
    }
  }
}

/** Re-draws the photo smaller. This also drops hidden data such as the place it was taken. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('encode failed'))), 'image/jpeg', 0.82));
}
