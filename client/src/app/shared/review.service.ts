import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { getApiBaseUrl, resolveMediaUrl } from '../product.service';
import { CustomerAuthService } from './customer-auth.service';

export interface ReviewSummary {
  count: number;
  average: number | null;
  breakdown: Record<string, number>;
}

export interface ReviewPhoto {
  id: string;
  url: string;
}

export interface PublicReview {
  id: string;
  rating: number;
  title: string | null;
  text: string;
  author: string;
  verified: boolean;
  photos: string[];
  createdAt: string;
}

export interface ReviewableProduct {
  productId: string;
  name: string;
  slug: string;
  review: { rating: number; title: string | null; text: string; status: 'pending' | 'approved' | 'rejected'; photos: ReviewPhoto[] } | null;
}

export interface RelatedProduct {
  id: string;
  name: string;
  slug: string;
  shortDescription: string | null;
  category: { name: string; slug: string };
  imageUrl: string | null;
  sku: string;
  fromPrice: number;
}

const withUrl = <T extends { url: string }>(photo: T): T => ({ ...photo, url: resolveMediaUrl(photo.url) ?? photo.url });

@Injectable({ providedIn: 'root' })
export class ReviewService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(CustomerAuthService);
  private readonly api = getApiBaseUrl();

  private get options() {
    const token = this.auth.token;
    return {
      withCredentials: true,
      headers: token ? new HttpHeaders().set('Authorization', `Bearer ${token}`) : new HttpHeaders(),
    };
  }

  getReviews(slug: string, offset = 0): Observable<{ summary: ReviewSummary; reviews: PublicReview[] }> {
    return this.http.get<{ summary: ReviewSummary; reviews: PublicReview[] }>(
      `${this.api}/products/${encodeURIComponent(slug)}/reviews`, { params: { limit: 10, offset } })
      .pipe(map(res => ({ ...res, reviews: res.reviews.map(r => ({ ...r, photos: r.photos.map(url => resolveMediaUrl(url) ?? url) })) })));
  }

  /** `pairs` are picked by the admin; `products` are chosen from the same category. */
  getRelated(slug: string): Observable<{ pairs: RelatedProduct[]; products: RelatedProduct[] }> {
    const withImages = (list: RelatedProduct[]) => list.map(p => ({ ...p, imageUrl: resolveMediaUrl(p.imageUrl) }));
    return this.http.get<{ pairs: RelatedProduct[]; products: RelatedProduct[] }>(`${this.api}/products/${encodeURIComponent(slug)}/related`)
      .pipe(map(res => ({ pairs: withImages(res.pairs), products: withImages(res.products) })));
  }

  /** Products the signed-in customer has received, with their review if they wrote one. */
  getReviewable(): Observable<ReviewableProduct[]> {
    return this.http.get<{ products: ReviewableProduct[] }>(`${this.api}/auth/customer/reviews`, this.options)
      .pipe(map(res => res.products.map(p => ({ ...p, review: p.review && { ...p.review, photos: p.review.photos.map(withUrl) } }))));
  }

  submit(input: { productId: string; rating: number; title: string; text: string }): Observable<unknown> {
    return this.http.post(`${this.api}/auth/customer/reviews`, input, this.options);
  }

  addPhoto(productId: string, photo: Blob): Observable<ReviewPhoto> {
    const { headers, withCredentials } = this.options;
    return this.http.post<{ photo: ReviewPhoto }>(
      `${this.api}/auth/customer/reviews/${encodeURIComponent(productId)}/photos`, photo,
      { withCredentials, headers: headers.set('Content-Type', 'image/jpeg') }
    ).pipe(map(res => withUrl(res.photo)));
  }

  deletePhoto(photoId: string): Observable<unknown> {
    return this.http.delete(`${this.api}/auth/customer/reviews/photos/${encodeURIComponent(photoId)}`, this.options);
  }
}
