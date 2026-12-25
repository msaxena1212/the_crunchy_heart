import { ProductLabelDetails } from './product.model';
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import {
  Product,
  ProductVariant
} from './product.model';


/* =========================================================
   PRODUCT DETAIL RESPONSE
   ========================================================= */

export interface ProductDetail {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  shortDescription: string | null;
  brand: string;
  featured: boolean;
  imageUrl?: string | null;
  media?: { url: string; type: 'image' | 'video'; alt?: string | null }[];
  subcategory?: { name: string; slug: string } | null;
  labelDetails?: ProductLabelDetails | null;

  category: {
    name: string;
    slug: string;
  };

  variants: ProductVariant[];
}


/** Production API origin (AWS, separate subdomain). */
export const PRODUCTION_API_BASE_URL = 'https://api.thecrunchyheart.com/api';

const PRODUCTION_STOREFRONT_HOSTS = ['thecrunchyheart.com', 'www.thecrunchyheart.com'];

export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined' && (window as any).__API_BASE_URL__) {
    return (window as any).__API_BASE_URL__;
  }
  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname;
    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') {
      return 'http://localhost:5000/api';
    }
    if (PRODUCTION_STOREFRONT_HOSTS.includes(hostname)) {
      return PRODUCTION_API_BASE_URL;
    }
  }
  // Staging and any other host keep a same-origin /api proxy.
  return '/api';
}

/**
 * Uploaded media is stored as /media/products/... . On the live site nginx serves it from the
 * storefront's own domain; in local development it is served by the API on port 5000.
 */
export function resolveMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('/media/')) {
    const base = getApiBaseUrl();
    if (/^https?:\/\/localhost(:\d+)?\//.test(base)) {
      return base.replace(/\/api\/?$/, '') + url;
    }
  }
  return url;
}

/* =========================================================
   PRODUCT SERVICE
   ========================================================= */

@Injectable({
  providedIn: 'root'
})
export class ProductService {

  private readonly http =
    inject(HttpClient);


  private readonly api = getApiBaseUrl();


  /* =======================================================
     GET PRODUCTS
     ======================================================= */

  getProducts(
    options?: {
      category?: string;
      featured?: boolean;
    }
  ): Observable<Product[]> {

    let params =
      new HttpParams();


    if (options?.category) {

      params =
        params.set(
          'category',
          options.category
        );

    }


    if (
      options?.featured !== undefined
    ) {

      params =
        params.set(
          'featured',
          String(
            options.featured
          )
        );

    }


    return this.http.get<Product[]>(
      `${this.api}/products`,
      { params }
    );

  }


  /* =======================================================
     GET PRODUCT BY SLUG
     ======================================================= */

  getProduct(
    slug: string
  ): Observable<ProductDetail> {

    return this.http.get<ProductDetail>(
      `${this.api}/products/${slug}`
    );

  }


  /* =======================================================
     GET PRODUCT BY SLUG â€” FRONTEND MODEL

     This converts the backend ProductDetail response
     into the Product model already used throughout
     the Angular application.
     ======================================================= */

  getProductBySlug(
    slug: string
  ): Observable<Product> {

    return this.getProduct(slug).pipe(

      map(
        (
          detail: ProductDetail
        ): Product => {

          const withUrls = (media: ProductDetail['media']) =>
            (media ?? []).map(m => ({ ...m, url: resolveMediaUrl(m.url) ?? m.url }));

          const variants =
            (detail.variants ?? []).map(v => ({ ...v, media: withUrls(v.media) }));


          const firstVariant =
            variants[0];


          return {

            id:
              detail.id,

            name:
              detail.name,

            slug:
              detail.slug,

            description:
              detail.description,

            shortDescription:
              detail.shortDescription,

            brand:
              detail.brand,

            featured:
              detail.featured,

            imageUrl:
              resolveMediaUrl(detail.imageUrl),

            media:
              withUrls(detail.media),

            subcategory:
              detail.subcategory ?? null,

            labelDetails:
              detail.labelDetails ?? null,

            category:
              detail.category,

            variant:
              firstVariant,

            variants

          };

        }
      )

    );

  }

}
