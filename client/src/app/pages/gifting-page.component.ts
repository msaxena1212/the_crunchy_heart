import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Meta } from '@angular/platform-browser';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of } from 'rxjs';
import { ProductService } from '../product.service';
import { Product } from '../product.model';

/** Standalone /gifting page: curated hampers, the custom box builder, and wedding/corporate orders. */
@Component({
  selector: 'app-gifting-page',
  standalone: true,
  imports: [CommonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="page page-wide">
      <nav class="crumbs" aria-label="Breadcrumb"><a routerLink="/">Home</a> / <span>Gifting</span></nav>
      <h1>Gifting &amp; Hampers</h1>
      <p class="lede">
        A healthier gifting alternative: slow-roasted makhana, dry fruits and spices in festive boxes
        for Diwali, weddings, Rakhi and corporate celebrations.
      </p>

      <h2>Curated gift boxes</h2>
      @if (products(); as list) {
        @if (list.length) {
          <div class="gift-grid">
            @for (p of list; track p.slug + p.variant.sku) {
              <a class="gift-card" [routerLink]="['/product', p.slug]" [queryParams]="p.variant.sku ? { variant: p.variant.sku.toLowerCase() } : null">
                <strong>{{ p.name }}</strong>
                @if (p.shortDescription) { <span>{{ p.shortDescription }}</span> }
                @if (p.variant) { <span class="price">₹{{ p.variant.sellingPrice | number:'1.0-0' }}</span> }
              </a>
            }
          </div>
        } @else {
          <p>New gift boxes are on the way. <a routerLink="/category/festive-gifting">Browse the gifting category</a>.</p>
        }
      } @else {
        <p>Loading gift boxes…</p>
      }

      <h2>Build your own box</h2>
      <p>Pick any four flavours and we'll pack them in a festive box, with a free gift. <a routerLink="/" fragment="festive-gifting">Open the box builder</a>.</p>

      <h2>Weddings &amp; corporate orders</h2>
      <p>
        Custom hampers in any quantity, with your message card or logo sleeve and a GST invoice.
        Tell us the quantity, budget and date and we'll send options and a quote.
      </p>
      <div class="cta-row">
        <a class="btn" href="https://wa.me/918800537383?text=Hi,%20I%20want%20a%20quote%20for%20gift%20hampers" target="_blank" rel="noopener">Get a gifting quote on WhatsApp</a>
        <a class="btn btn-ghost" routerLink="/bulk">Bulk &amp; wholesale</a>
      </div>
    </main>
  `,
  styleUrl: './pages.css',
})
export class GiftingPageComponent {
  readonly products = toSignal(
    inject(ProductService).getProducts({ category: 'festive-gifting' }).pipe(
      map((rows: Product[]) => rows.filter(r => r.category?.slug === 'festive-gifting')),
      catchError(() => of([] as Product[])),
    ),
  );

  constructor() {
    inject(Meta).updateTag({ name: 'description', content: 'Makhana and dry fruit gift boxes and hampers for festivals, weddings and corporate gifting from The Crunchy Heart.' });
  }
}
