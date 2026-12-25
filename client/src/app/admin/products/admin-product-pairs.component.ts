import { CommonModule } from '@angular/common';
import { Component, Input, OnInit, inject } from '@angular/core';
import { AdminProductPair, AdminService } from '../admin.service';

/** Hand-picked "Pairs well with" products for one product page. Each change is saved at once. */
@Component({
  selector: 'app-admin-product-pairs',
  standalone: true,
  imports: [CommonModule],
  template: `
    <h2 class="section-title">Pairs well with</h2>
    <p class="muted">Pick up to {{ max }} products to suggest on this product's page. Sold-out or hidden ones are skipped automatically.</p>

    <ul class="pairs" *ngIf="pairs.length">
      <li *ngFor="let p of pairs; let i = index">
        <span>{{ p.name }} <small class="muted" *ngIf="!p.isActive">(hidden from shop)</small></span>
        <button type="button" class="btn" [disabled]="busy || i === 0" [attr.aria-label]="'Move ' + p.name + ' up'" (click)="moveUp(i)">↑</button>
        <button type="button" class="btn" [disabled]="busy" [attr.aria-label]="'Remove ' + p.name" (click)="remove(p.id)">Remove</button>
      </li>
    </ul>

    <label *ngIf="loaded && pairs.length < max">Add a product
      <select #pick [disabled]="busy" (change)="add(pick.value); pick.value = ''">
        <option value="">Choose…</option>
        <option *ngFor="let p of choices" [value]="p.id">{{ p.name }}</option>
      </select>
    </label>
    <div class="alert-ok" *ngIf="message" role="status">{{ message }}</div>
    <div class="alert-danger" *ngIf="error" role="alert">{{ error }}</div>
  `,
  styleUrls: ['../admin-shared.css'],
  styles: [`
    .pairs { margin: 12px 0; padding: 0; list-style: none; max-width: 560px; }
    .pairs li { display: flex; align-items: center; gap: 8px; padding: 8px 0; border-bottom: 1px solid #eee7da; }
    .pairs li span { flex: 1; }
    label { display: grid; gap: 6px; max-width: 420px; margin-bottom: 12px; font-weight: 600; }
    select { min-height: 40px; padding: 6px 10px; border: 1px solid #d5d9d6; border-radius: 8px; background: #fff; font: inherit; }
  `],
})
export class AdminProductPairsComponent implements OnInit {
  private readonly adminService = inject(AdminService);

  @Input({ required: true }) productId = '';

  readonly max = 4;
  pairs: AdminProductPair[] = [];
  products: { id: string; name: string }[] = [];
  loaded = false;
  busy = false;
  message = '';
  error = '';

  get choices(): { id: string; name: string }[] {
    return this.products.filter(p => !this.pairs.some(x => x.id === p.id));
  }

  ngOnInit(): void {
    this.adminService.getProductPairs(this.productId).subscribe({
      next: res => { this.pairs = res.pairs; this.products = res.choices; this.loaded = true; },
      error: err => { this.error = err?.error?.message || 'Could not load the paired products.'; },
    });
  }

  add(id: string): void {
    if (id) this.save([...this.pairs.map(p => p.id), id]);
  }

  remove(id: string): void {
    this.save(this.pairs.map(p => p.id).filter(x => x !== id));
  }

  moveUp(index: number): void {
    const ids = this.pairs.map(p => p.id);
    [ids[index - 1], ids[index]] = [ids[index], ids[index - 1]];
    this.save(ids);
  }

  private save(ids: string[]): void {
    this.busy = true;
    this.message = this.error = '';
    this.adminService.setProductPairs(this.productId, ids).subscribe({
      next: res => { this.busy = false; this.pairs = res.pairs; this.message = 'Saved.'; },
      error: err => { this.busy = false; this.error = err?.error?.message || 'Could not save. Please try again.'; },
    });
  }
}
