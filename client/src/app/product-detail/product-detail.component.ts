import { STORE_POLICY, estimateDeliveryRange } from '../shared/store-policy';

import { StoreInfoService } from '../shared/store-info.service';
import { DOCUMENT, CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  OnInit,
  inject,
} from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { ProductService } from '../product.service';
import { NUTRITION_ROWS, Product, ProductLabelDetails, ProductMedia, ProductVariant } from '../product.model';
import { CartService } from '../cart.service';
import { ProductReviewsComponent } from './product-reviews.component';
import { RelatedProduct, ReviewService, ReviewSummary } from '../shared/review.service';

@Component({
  selector: 'app-product-detail',
  standalone: true,
  imports: [CommonModule, RouterLink, ProductReviewsComponent],
  templateUrl: './product-detail.component.html',
  styleUrl: './product-detail.component.css',
})
export class ProductDetailComponent implements OnInit {
  readonly policy = STORE_POLICY;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly productService = inject(ProductService);
  private readonly cartService = inject(CartService);
  private readonly reviewService = inject(ReviewService);
  private readonly titleService = inject(Title);
  private readonly storeInfoService = inject(StoreInfoService);
  readonly fssai = this.storeInfoService.fssaiLicenseNumber;
  readonly storeInfo = this.storeInfoService.info;
  readonly nutritionRows = NUTRITION_ROWS;
  readonly deliveryEstimate = estimateDeliveryRange();

  /** "Free shipping" when this pack alone crosses the threshold, else how much more to add. */
  get freeShippingNote(): string {
    const price = (this.selectedVariant?.sellingPrice ?? 0) * this.quantity;
    const gap = STORE_POLICY.freeShippingThreshold - price;
    return gap <= 0 ? 'Free shipping on this order' : `Add ₹${Math.ceil(gap)} more for free shipping`;
  }

  get label(): ProductLabelDetails | null {
    return this.product?.labelDetails ?? null;
  }

  perServe(per100: number | null, servingG: number): string {
    return per100 === null ? '' : (Math.round(per100 * servingG) / 100).toString();
  }
  private readonly metaService = inject(Meta);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  product: Product | null = null;
  selectedVariant: ProductVariant | null = null;

  loading = true;
  error = '';
  quantity = 1;
  addedToCart = false;
  reviewSummary: ReviewSummary | null = null;
  /** "Pairs well with" and "You May Also Like"; empty groups are not shown. */
  suggestions: { id: string; title: string; items: RelatedProduct[] }[] = [];

  private jsonLdScript: HTMLScriptElement | null = null;
  private canonicalLink: HTMLLinkElement | null = null;

  private readonly defaultTitle =
    'Premium Pantry Essentials | The Crunchy Heart';

  private readonly defaultDescription =
    'Discover Mithila makhana, grade-sorted dry fruits, pure spices and superfoods from The Crunchy Heart, freshly packed for your everyday pantry.';

  ngOnInit(): void {
    this.setBasicMetadata();

    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        const slug = params.get('slug');

        this.product = null;
        this.selectedVariant = null;
        this.addedToCart = false;
        this.quantity = 1;
        this.reviewSummary = null;
        this.suggestions = [];

        if (!slug) {
          this.loading = false;
          this.error = 'Product not found.';
          this.setBasicMetadata();
          this.removeProductStructuredData();
          return;
        }

        this.loadProduct(slug);
      });
  }

  private loadProduct(slug: string): void {
    this.loading = true;
    this.error = '';

    this.productService
      .getProductBySlug(slug)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: product => {
          this.product = product;
          this.activeMediaIndex = 0;
          this.selectedVariant = this.variantFromUrl(product);

          this.loading = false;

          this.updateProductMetadata();
          this.loadRelated(slug);
        },
        error: (error: HttpErrorResponse) => {
          console.error('Product detail error:', error);

          this.product = null;
          this.selectedVariant = null;
          this.loading = false;

          this.error =
            error.status === 404
              ? 'This product could not be found.'
              : 'We could not load this product right now. Please try again.';

          this.setBasicMetadata();
          this.removeProductStructuredData();
        },
      });
  }

  private loadRelated(slug: string): void {
    this.reviewService.getRelated(slug).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: res => {
        if (this.product?.slug !== slug) return;
        this.suggestions = [
          { id: 'pairs', title: 'Pairs Well With', items: res.pairs },
          { id: 'related', title: 'You May Also Like', items: res.products },
        ].filter(group => group.items.length);
      },
      error: () => { /* the section stays hidden */ },
    });
  }

  relatedImage(item: RelatedProduct): string {
    return item.imageUrl || this.imageForSku(item.sku);
  }

  onReviewSummary(summary: ReviewSummary): void {
    this.reviewSummary = summary;
    this.updateProductMetadata();
  }

  scrollToReviews(): void {
    this.document.getElementById('reviews')?.scrollIntoView({ behavior: 'smooth' });
  }

  /** Variant named by ?variant=<sku> (case-insensitive), else the product's default. */
  private variantFromUrl(product: Product): ProductVariant | null {
    const fallback = product.variant ?? product.variants?.[0] ?? null;
    const wanted = this.route.snapshot.queryParamMap.get('variant')?.toLowerCase();
    if (!wanted) return fallback;
    const match = product.variants?.find(v => v.sku.toLowerCase() === wanted);
    if (!match) {
      void this.router.navigate([], { relativeTo: this.route, queryParams: { variant: null }, queryParamsHandling: 'merge', replaceUrl: true }).then(() => this.updateProductMetadata());
    }
    return match ?? fallback;
  }

  selectVariant(variant: ProductVariant): void {
    this.selectedVariant = variant;
    this.showMedia(0);
    this.quantity = 1;
    this.addedToCart = false;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { variant: variant.sku.toLowerCase() },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    }).then(() => this.updateProductMetadata()); // the router re-applies the route title on every navigation

    this.updateProductMetadata();
  }

  increaseQuantity(): void {
    const available =
      this.selectedVariant?.inventory?.availableQuantity ?? 0;

    if (this.quantity < available) {
      this.quantity++;
    }
  }

  decreaseQuantity(): void {
    if (this.quantity > 1) {
      this.quantity--;
    }
  }

  get availableQuantity(): number {
    return this.selectedVariant?.inventory?.availableQuantity ?? 0;
  }

  get isAvailable(): boolean {
    return this.availableQuantity > 0;
  }

  get selectedPrice(): number {
    return Number(this.selectedVariant?.sellingPrice ?? 0);
  }

  get discountPercent(): number {
    const mrp = Number(this.selectedVariant?.mrp ?? 0);
    const price = this.selectedPrice;

    return mrp > price && price > 0
      ? Math.round(((mrp - price) / mrp) * 100)
      : 0;
  }

  get lowStockNote(): string {
    const available = this.availableQuantity;

    return available > 0 && available <= 10
      ? `Only ${available} left in stock`
      : '';
  }

  /** Rate per kilogram for weight-priced items (dry fruits, spices); null otherwise. */
  get pricePerKg(): number | null {
    const grams = Number(this.selectedVariant?.weightGrams ?? 0);
    const category = this.product?.category?.slug;

    if (!grams || (category !== 'dry-fruits' && category !== 'spices')) {
      return null;
    }

    return Math.round((this.selectedPrice * 1000) / grams);
  }

  /** Index into gallery of the item shown large. */
  activeMediaIndex = 0;

  /** Tap or click to magnify the photo at that point. */
  zoomed = false;
  zoomOrigin = '50% 50%';
  private touchStartX: number | null = null;

  toggleZoom(event: MouseEvent): void {
    if (this.swiped) { this.swiped = false; return; }
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    // A keyboard "click" has no position: zoom to the centre.
    this.zoomOrigin = event.detail === 0 ? '50% 50%'
      : `${((event.clientX - box.left) / box.width) * 100}% ${((event.clientY - box.top) / box.height) * 100}%`;
    this.zoomed = !this.zoomed;
  }

  private swiped = false;

  onTouchStart(event: TouchEvent): void {
    this.swiped = false;
    this.touchStartX = event.touches.length === 1 && !this.zoomed ? event.touches[0].clientX : null;
  }

  onTouchEnd(event: TouchEvent): void {
    const count = this.gallery.length;
    if (this.touchStartX === null || count < 2) return;
    const moved = event.changedTouches[0].clientX - this.touchStartX;
    this.touchStartX = null;
    if (Math.abs(moved) < 45) return;
    this.swiped = true;
    this.showMedia((this.activeMediaIndex + (moved < 0 ? 1 : -1) + count) % count);
  }

  /** The chosen variant's own photos, else the shared product photos, else the single product image. */
  get gallery(): ProductMedia[] {
    const own = this.selectedVariant?.media ?? [];
    if (own.length) return own;
    const media = this.product?.media ?? [];
    if (media.length) return media;
    return [{ url: this.selectedImage, type: 'image' }];
  }

  get activeMedia(): ProductMedia {
    const items = this.gallery;
    return items[Math.min(this.activeMediaIndex, items.length - 1)];
  }

  showMedia(index: number): void {
    this.activeMediaIndex = index;
    this.zoomed = false;
  }

  onGalleryKeydown(event: KeyboardEvent): void {
    const count = this.gallery.length;
    if (count < 2) return;
    if (event.key === 'ArrowRight') {
      this.showMedia((this.activeMediaIndex + 1) % count);
      event.preventDefault();
    } else if (event.key === 'ArrowLeft') {
      this.showMedia((this.activeMediaIndex - 1 + count) % count);
      event.preventDefault();
    }
  }

  get selectedImage(): string {
    // A product image set in the owner console always wins over the built-in SKU mapping.
    if (this.product?.imageUrl) {
      return this.product.imageUrl;
    }

    return this.imageForSku(this.selectedVariant?.sku ?? '');
  }

  private imageForSku(sku: string): string {
    const imageMap: Record<string, string> = {
      'TCH-RAW-100': 'assets/raw-makhana-100g.webp',
      'TCH-RAW-200': 'assets/raw-makhana-200g.webp',
      'TCH-RAW-500': 'assets/raw-makhana-500g.webp',
      'TCH-RAW-1KG': 'assets/raw-makhana-1kg.webp',

      'TCH-FLV-HIMALAYAN': 'assets/himalayan-salt.webp',
      'TCH-FLV-PERI': 'assets/peri-peri.webp',
      'TCH-FLV-PUDINA': 'assets/pudina.webp',
      'TCH-FLV-ONION': 'assets/cream-onion.webp',
      'TCH-FLV-TOMATO': 'assets/tomato-tangy.webp',
      'TCH-FLV-CHILLI': 'assets/chilli-garlic.webp',
      'TCH-FLV-BIHARI': 'assets/bihari-chat.webp',
      'TCH-FLV-CHEESE': 'assets/cheese-herbs.webp',
      'TCH-GIFT-ALL8': 'assets/festive-box.webp',
      'TCH-GIFT-4PACK': 'assets/festive-box.webp',
      'TCH-BLK-5KG': 'assets/bulk-makhana.webp',
      'TCH-BLK-10KG': 'assets/bulk-makhana.webp',
      'TCH-BLK-5S-5KG': 'assets/bulk-makhana.webp',
      'TCH-BLK-5S-10KG': 'assets/bulk-makhana.webp',
      'TCH-BLK-6S-5KG': 'assets/bulk-makhana.webp',
      'TCH-BLK-6S-10KG': 'assets/bulk-makhana.webp',
      'TCH-BLK-7S-5KG': 'assets/bulk-makhana.webp',
      'TCH-BLK-7S-10KG': 'assets/bulk-makhana.webp',
    };

    if (imageMap[sku]) {
      return imageMap[sku];
    }
    if (sku.startsWith('TCH-BLK')) {
      return 'assets/bulk-makhana.webp';
    }
    if (sku.startsWith('TCH-GIFT')) {
      return 'assets/festive-box.webp';
    }
    if (sku.startsWith('TCH-DF')) {
      return 'assets/categories/dry-fruits.webp';
    }
    if (sku.startsWith('TCH-SP')) {
      return 'assets/categories/spices.webp';
    }
    if (sku.startsWith('TCH-RAW') || sku.startsWith('TCH-FLV')) {
      return 'assets/raw-makhana-100g.webp';
    }

    return 'assets/hero-image.webp';
  }

  /** Four icon highlights, worded for the product's category (one line each). */
  get highlights(): Array<{ icon: string; title: string; text: string; trust: string }> {
    const slug = this.product?.category?.slug ?? '';
    const grams = this.selectedVariant?.weightGrams;
    const pack = grams ? (grams >= 1000 ? `${grams / 1000} kg` : `${grams} g`) : '';
    if (slug === 'flavoured-makhana') {
      return [
        { icon: '🔥', title: 'Roasted, Never Fried', text: 'Slow-roasted for a light, clean crunch.', trust: 'Slow-roasted, never fried' },
        { icon: '🚫', title: 'Zero Palm Oil', text: 'No palm oil and no trans fat.', trust: '' },
        { icon: '💪', title: 'Protein & Fibre', text: 'Makhana is naturally rich in plant protein and fibre.', trust: '' },
        { icon: '🎒', title: pack ? `${pack} On-the-Go Pack` : 'On-the-Go Pack', text: 'Sized for desks, travel and tea-time.', trust: '' },
      ];
    }
    if (slug.includes('makhana') || slug.startsWith('bulk')) {
      return [
        { icon: '🌾', title: 'Mithila Origin', text: 'From the wetlands of Darbhanga and Madhubani, Bihar.', trust: 'Sourced from Mithila, Bihar' },
        { icon: '📏', title: 'Suta-Graded', text: 'Sorted by size for big, uniform pops.', trust: '' },
        { icon: '✨', title: 'No Broken Pieces', text: 'Hand-sorted to remove broken and black-shell seeds.', trust: '' },
        { icon: '🍳', title: 'Roast, Cook or Snack', text: 'Roast at home, add to kheer or curries, or snack plain.', trust: '' },
      ];
    }
    if (slug === 'dry-fruits') {
      return [
        { icon: '📏', title: 'Grade-Sorted', text: 'Sorted by size and grade for consistent quality.', trust: 'Sorted by grade, packed fresh' },
        { icon: '🌿', title: 'Naturally Wholesome', text: 'No added colours or preservatives.', trust: '' },
        { icon: '📦', title: 'Packed Fresh', text: 'Sealed in small batches to keep them crunchy.', trust: '' },
        { icon: '🎁', title: 'Snack, Cook or Gift', text: 'Great on its own, in recipes or in a festive box.', trust: '' },
      ];
    }
    if (slug.includes('gift') || slug.includes('festive')) {
      return [
        { icon: '⭐', title: 'Curated With Care', text: 'A hand-picked mix of our best products.', trust: 'Curated from our best sellers' },
        { icon: '🎁', title: 'Gift-Ready', text: 'Beautifully packed and ready to give.', trust: '' },
        { icon: '🎉', title: 'For Every Occasion', text: 'Festivals, weddings and corporate gifting.', trust: '' },
        { icon: '💬', title: 'Bulk Orders Welcome', text: 'Custom quantities and message cards on WhatsApp.', trust: '' },
      ];
    }
    return [
      { icon: '🌿', title: 'Pure & Authentic', text: 'Single-origin pantry staples with zero fillers.', trust: 'Sourced from trusted growers' },
      { icon: '🔬', title: 'Small-Batch Craft', text: 'Sorted for natural aroma and flavour.', trust: '' },
      { icon: '📦', title: 'Packed Fresh', text: 'Sealed carefully to keep it fresh.', trust: '' },
      { icon: '🍲', title: 'Everyday Essential', text: 'Ideal for everyday Indian cooking.', trust: '' },
    ];
  }

  get variantLabel(): string {
    if (!this.selectedVariant) {
      return '';
    }

    if (this.selectedVariant.name) {
      return this.selectedVariant.name;
    }

    if (this.selectedVariant.flavor) {
      return this.selectedVariant.flavor;
    }

    if (this.selectedVariant.weightGrams) {
      if (this.selectedVariant.weightGrams >= 1000) {
        return `${this.selectedVariant.weightGrams / 1000}kg`;
      }
      return `${this.selectedVariant.weightGrams}g`;
    }

    return '';
  }

  addToCart(): void {
    if (!this.product || !this.selectedVariant || !this.isAvailable) {
      return;
    }

    this.cartService.addToCart({
      product: this.product,
      variant: this.selectedVariant,
      quantity: this.quantity,
    }, { openDrawer: true });

    this.addedToCart = true;
  }

  buyNow(): void {
    if (!this.product || !this.selectedVariant || !this.isAvailable) {
      return;
    }

    this.cartService.addToCart({
      product: this.product,
      variant: this.selectedVariant,
      quantity: this.quantity,
    }, { openDrawer: false });

    this.addedToCart = true;
    void this.router.navigate(['/checkout']);
  }

  private setBasicMetadata(): void {
    this.titleService.setTitle(this.defaultTitle);

    this.metaService.updateTag({
      name: 'description',
      content: this.defaultDescription,
    });

    this.metaService.updateTag({
      name: 'robots',
      content: 'index, follow',
    });

    this.metaService.updateTag({
      property: 'og:type',
      content: 'website',
    });

    this.metaService.updateTag({
      property: 'og:site_name',
      content: 'The Crunchy Heart',
    });

    this.metaService.updateTag({
      property: 'og:title',
      content: this.defaultTitle,
    });

    this.metaService.updateTag({
      property: 'og:description',
      content: this.defaultDescription,
    });
  }

  private updateProductMetadata(): void {
    const product = this.product;

    if (!product) {
      return;
    }

    const variant = this.selectedVariant;
    // One page per product: only a linked variant (or the only one) belongs in the title.
    const linked = this.route.snapshot.queryParamMap.has('variant') || product.variants?.length === 1;
    const label = variant && linked ? this.variantTitleLabel(variant) : '';
    const productTitle = label
      ? `${product.name} ${label} | The Crunchy Heart`
      : `${product.name} | The Crunchy Heart`;

    const description = this.cleanText(
      product.shortDescription ||
      product.description ||
      `${product.name} from The Crunchy Heart, freshly packed for your everyday pantry.`,
    ).slice(0, 300);

    const canonicalUrl = this.getCanonicalUrl();

    this.titleService.setTitle(productTitle);

    this.metaService.updateTag({
      name: 'description',
      content: description,
    });

    this.metaService.updateTag({
      name: 'robots',
      content: 'index, follow',
    });

    this.metaService.updateTag({
      property: 'og:type',
      content: 'product',
    });

    this.metaService.updateTag({
      property: 'og:site_name',
      content: 'The Crunchy Heart',
    });

    this.metaService.updateTag({
      property: 'og:title',
      content: productTitle,
    });

    this.metaService.updateTag({
      property: 'og:description',
      content: description,
    });

    this.metaService.updateTag({
      property: 'og:url',
      content: canonicalUrl,
    });

    this.metaService.updateTag({
      property: 'og:image',
      content: this.getAbsoluteImageUrl(),
    });

    this.metaService.updateTag({
      name: 'twitter:card',
      content: 'summary_large_image',
    });

    this.metaService.updateTag({
      name: 'twitter:title',
      content: productTitle,
    });

    this.metaService.updateTag({
      name: 'twitter:description',
      content: description,
    });

    this.updateCanonicalLink(canonicalUrl);
    this.updateProductStructuredData(product, variant, description, canonicalUrl);
  }

  private updateProductStructuredData(
    product: Product,
    variant: ProductVariant | null,
    description: string,
    canonicalUrl: string,
  ): void {
    const productUrl = canonicalUrl;
    const imageUrl = this.getAbsoluteImageUrl();
    const available =
      (variant?.inventory?.availableQuantity ?? 0) > 0;

    const data: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      description,
      image: [imageUrl],
      url: productUrl,
      brand: {
        '@type': 'Brand',
        name: product.brand || 'The Crunchy Heart',
      },
      category: product.category?.name,
    };

    // Only ever from approved, verified-buyer reviews.
    if (this.reviewSummary?.count) {
      data['aggregateRating'] = {
        '@type': 'AggregateRating',
        ratingValue: this.reviewSummary.average,
        reviewCount: this.reviewSummary.count,
        bestRating: 5,
        worstRating: 1,
      };
    }

    if (variant) {
      data['sku'] = variant.sku;

      const allVariants = product.variants?.length ? product.variants : [variant];
      const prices = allVariants
        .map(v => Number(v.sellingPrice))
        .filter(p => Number.isFinite(p) && p > 0);
      const minPrice = prices.length ? Math.min(...prices) : Number(variant.sellingPrice);
      const maxPrice = prices.length ? Math.max(...prices) : Number(variant.sellingPrice);

      const offersList = allVariants.map(v => ({
        '@type': 'Offer',
        sku: v.sku,
        name: `${product.name} - ${v.name}`,
        url: productUrl,
        priceCurrency: 'INR',
        price: Number(v.sellingPrice).toFixed(2),
        availability:
          (v.inventory?.availableQuantity ?? 0) > 0
            ? 'https://schema.org/InStock'
            : 'https://schema.org/OutOfStock',
        itemCondition: 'https://schema.org/NewCondition',
      }));

      data['offers'] =
        allVariants.length > 1
          ? {
              '@type': 'AggregateOffer',
              url: productUrl,
              priceCurrency: 'INR',
              lowPrice: minPrice.toFixed(2),
              highPrice: maxPrice.toFixed(2),
              offerCount: allVariants.length,
              availability: available
                ? 'https://schema.org/InStock'
                : 'https://schema.org/OutOfStock',
              offers: offersList,
            }
          : offersList[0];
    }

    this.upsertProductJsonLd(data);
  }

  private upsertProductJsonLd(data: Record<string, unknown>): void {
    if (!this.document?.head) {
      return;
    }

    if (!this.jsonLdScript) {
      const existing = this.document.head.querySelector(
        'script[data-tch-product-jsonld]',
      ) as HTMLScriptElement | null;

      this.jsonLdScript = existing ?? this.document.createElement('script');

      this.jsonLdScript.type = 'application/ld+json';
      this.jsonLdScript.setAttribute('data-tch-product-jsonld', 'true');

      if (!existing) {
        this.document.head.appendChild(this.jsonLdScript);
      }
    }

    this.jsonLdScript.textContent = JSON.stringify(data);
  }

  private removeProductStructuredData(): void {
    if (!this.document?.head) {
      return;
    }

    const existing =
      this.jsonLdScript ??
      (this.document.head.querySelector(
        'script[data-tch-product-jsonld]',
      ) as HTMLScriptElement | null);

    existing?.remove();
    this.jsonLdScript = null;
  }

  private updateCanonicalLink(url: string): void {
    if (!this.document?.head) {
      return;
    }

    this.canonicalLink =
      this.document.head.querySelector(
        'link[rel="canonical"]',
      ) as HTMLLinkElement | null;

    if (!this.canonicalLink) {
      this.canonicalLink = this.document.createElement('link');
      this.canonicalLink.rel = 'canonical';
      this.document.head.appendChild(this.canonicalLink);
    }

    this.canonicalLink.href = url;
  }

  private getCanonicalUrl(): string {
    const base = this.document?.baseURI || 'https://thecrunchyheart.com';

    try {
      const baseUrl = new URL(base);
      const path = `/product/${encodeURIComponent(
        this.product?.slug ?? '',
      )}`;

      return new URL(path, baseUrl.origin).toString();
    } catch {
      return `https://thecrunchyheart.com/product/${encodeURIComponent(this.product?.slug ?? '')}`;
    }
  }

  private getAbsoluteImageUrl(): string {
    const imagePath = this.gallery.find(m => m.type === 'image')?.url ?? this.selectedImage;
    const base = this.document?.baseURI || 'https://thecrunchyheart.com';

    try {
      return new URL(imagePath, base).toString();
    } catch {
      return imagePath;
    }
  }

  /** Same wording as variantTitleLabel() in the server's storefront-page.service.js. */
  private variantTitleLabel(variant: ProductVariant): string {
    const grams = variant.weightGrams;
    const weight = !grams ? '' : grams >= 1000 ? `${grams / 1000} kg` : `${grams} g`;
    return [variant.flavor, weight].filter(Boolean).join(' ') || variant.name;
  }

  private cleanText(value: string): string {
    return value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}
