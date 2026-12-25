import { Component, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpEventType } from '@angular/common/http';
import {
  AdminMediaLimits,
  AdminProductMedia,
  AdminProductMediaResponse,
  AdminService
} from '../admin.service';
import { resolveMediaUrl } from '../../product.service';

/** Matches the server's limits; the server checks again and has the final say. */
const DEFAULT_LIMITS: AdminMediaLimits = {
  maxItems: 6,
  maxImageBytes: 2 * 1024 * 1024,
  maxVideoBytes: 6 * 1024 * 1024,
  maxTotalBytes: 20 * 1024 * 1024
};

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const VIDEO_TYPES = ['video/mp4', 'video/webm'];

interface QueuedUpload {
  name: string;
  progress: number;
}

@Component({
  selector: 'app-admin-product-media',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './admin-product-media.component.html',
  styleUrls: ['./admin-product-media.component.css']
})
export class AdminProductMediaComponent implements OnInit {
  private readonly adminService = inject(AdminService);

  @Input({ required: true }) productId = '';
  @Input() productName = '';
  /** The product's variants, so each can have its own photos. */
  @Input() variants: { id: string; name: string }[] = [];
  /** Emits the main image URL whenever it changes, so the page can refresh its preview. */
  @Output() primaryChange = new EventEmitter<string | null>();

  media: AdminProductMedia[] = [];
  totalBytes = 0;
  limits: AdminMediaLimits = DEFAULT_LIMITS;

  loading = true;
  busy = false;
  uploading: QueuedUpload | null = null;
  errors: string[] = [];
  message = '';
  dragOver = false;

  readonly accept = [...IMAGE_TYPES, ...VIDEO_TYPES].join(',');

  /** Empty for the shared product photos, else the variant being edited. */
  variantId = '';

  ngOnInit(): void {
    this.loadSet();
  }

  selectSet(variantId: string): void {
    if (this.busy || variantId === this.variantId) return;
    this.variantId = variantId;
    this.loadSet();
  }

  private loadSet(): void {
    const variantId = this.variantId;
    this.loading = true;
    this.media = [];
    this.totalBytes = 0;
    this.errors = [];
    this.message = '';
    this.adminService.getProductMedia(this.productId, variantId).subscribe({
      next: res => {
        if (variantId !== this.variantId) return;
        this.loading = false;
        this.apply(res);
      },
      error: err => {
        if (variantId !== this.variantId) return;
        this.loading = false;
        this.errors = [this.messageOf(err, 'Could not load the product images.')];
      }
    });
  }

  get slotsLeft(): number {
    return Math.max(0, this.limits.maxItems - this.media.length);
  }

  get totalPercent(): number {
    return Math.min(100, Math.round((this.totalBytes / this.limits.maxTotalBytes) * 100));
  }

  src(item: AdminProductMedia): string {
    return resolveMediaUrl(item.url) ?? '';
  }

  formatSize(bytes: number | null): string {
    if (bytes === null || bytes === undefined) return '';
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  /* ---------- Choosing files ---------- */

  onFileInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    this.queue(files);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragOver = true;
  }

  onDragLeave(): void {
    this.dragOver = false;
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver = false;
    this.queue(Array.from(event.dataTransfer?.files ?? []));
  }

  /** Checks every file against the limits before anything is sent, then uploads one at a time. */
  private queue(files: File[]): void {
    if (!files.length || this.busy) return;
    this.errors = [];
    this.message = '';

    const accepted: File[] = [];
    let slots = this.slotsLeft;
    let total = this.totalBytes;

    for (const file of files) {
      const isImage = IMAGE_TYPES.includes(file.type);
      const isVideo = VIDEO_TYPES.includes(file.type);
      if (!isImage && !isVideo) {
        const mov = /\.mov$/i.test(file.name) || file.type === 'video/quicktime';
        this.errors.push(
          mov
            ? `${file.name}: MOV videos are not supported. Export it as MP4 first.`
            : `${file.name}: only JPG, PNG or WebP images and MP4 or WebM videos are allowed.`
        );
        continue;
      }
      const max = isImage ? this.limits.maxImageBytes : this.limits.maxVideoBytes;
      if (file.size > max) {
        this.errors.push(`${file.name} is ${this.formatSize(file.size)}. ${isImage ? 'Images' : 'Videos'} can be at most ${this.formatSize(max)}.`);
        continue;
      }
      if (slots <= 0) {
        this.errors.push(`${file.name}: a product can have at most ${this.limits.maxItems} images and videos.`);
        continue;
      }
      if (total + file.size > this.limits.maxTotalBytes) {
        this.errors.push(`${file.name}: adding it would go over the ${this.formatSize(this.limits.maxTotalBytes)} total for this product.`);
        continue;
      }
      accepted.push(file);
      slots -= 1;
      total += file.size;
    }

    this.uploadNext(accepted, 0);
  }

  private uploadNext(files: File[], done: number): void {
    const file = files.shift();
    if (!file) {
      this.busy = false;
      this.uploading = null;
      if (done) this.message = done === 1 ? 'Uploaded. It is live on the storefront.' : `${done} files uploaded. They are live on the storefront.`;
      return;
    }
    this.busy = true;
    this.uploading = { name: file.name, progress: 0 };
    this.adminService.uploadProductMedia(this.productId, file, this.variantId).subscribe({
      next: event => {
        if (event.type === HttpEventType.UploadProgress && this.uploading) {
          this.uploading.progress = event.total ? Math.round((event.loaded / event.total) * 100) : 0;
        } else if (event.type === HttpEventType.Response && event.body) {
          this.apply(event.body);
        }
      },
      error: err => {
        this.errors.push(`${file.name}: ${this.messageOf(err, 'upload failed.')}`);
        this.uploadNext(files, done);
      },
      complete: () => this.uploadNext(files, done + 1)
    });
  }

  /* ---------- Changing the gallery ---------- */

  remove(item: AdminProductMedia): void {
    if (this.busy) return;
    const label = item.type === 'video' ? 'this video' : 'this image';
    if (!confirm(`Remove ${label} from ${this.productName || 'the product'}? This cannot be undone.`)) return;
    this.run(this.adminService.deleteProductMedia(this.productId, item.id, this.variantId), 'Removed.');
  }

  move(index: number, step: -1 | 1): void {
    const target = index + step;
    if (this.busy || target < 0 || target >= this.media.length) return;
    const ids = this.media.map(m => m.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    this.run(this.adminService.reorderProductMedia(this.productId, ids, this.variantId), 'Order saved.');
  }

  makeMain(index: number): void {
    if (this.busy || index === 0) return;
    const ids = this.media.map(m => m.id);
    const [picked] = ids.splice(index, 1);
    ids.unshift(picked);
    this.run(this.adminService.reorderProductMedia(this.productId, ids, this.variantId), 'Main image updated.');
  }

  private run(request: ReturnType<AdminService['getProductMedia']>, success: string): void {
    this.busy = true;
    this.errors = [];
    this.message = '';
    request.subscribe({
      next: res => {
        this.busy = false;
        this.apply(res);
        this.message = success;
      },
      error: err => {
        this.busy = false;
        this.errors = [this.messageOf(err, 'That did not work. Reload the page and try again.')];
      }
    });
  }

  private apply(res: AdminProductMediaResponse): void {
    this.media = res.media ?? [];
    this.totalBytes = res.totalBytes ?? 0;
    this.limits = res.limits ?? DEFAULT_LIMITS;
    if (this.variantId) return; // cards and the cart use the shared set's main image
    const primary = this.media.find(m => m.isPrimary) ?? null;
    this.primaryChange.emit(primary ? primary.url : null);
  }

  private messageOf(err: any, fallback: string): string {
    if (err?.status === 413 && !err?.error?.message) return 'The file is too large.';
    return err?.error?.message || fallback;
  }
}
