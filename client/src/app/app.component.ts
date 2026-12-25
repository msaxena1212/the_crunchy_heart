
import { CommonModule, DOCUMENT } from '@angular/common';
import { Component, DestroyRef, inject } from '@angular/core';
import {
  NavigationEnd,
  Router,
  RouterOutlet,
} from '@angular/router';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { StorefrontHeader } from './shared/storefront-header/storefront-header';
import { StorefrontFooter } from './shared/storefront-footer/storefront-footer';
import { MiniCartDrawerComponent } from './shared/mini-cart-drawer/mini-cart-drawer.component';
import { CustomerLoginModalComponent } from './shared/customer-login-modal/customer-login-modal.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    StorefrontHeader,
    StorefrontFooter,
    MiniCartDrawerComponent,
    CustomerLoginModalComponent,
  ],
  template: `
    <tch-storefront-header
      *ngIf="showStorefrontShell">
    </tch-storefront-header>

    <router-outlet></router-outlet>

    <tch-mini-cart-drawer
      *ngIf="showStorefrontShell">
    </tch-mini-cart-drawer>

    <tch-customer-login-modal></tch-customer-login-modal>

    <tch-storefront-footer
      *ngIf="showStorefrontShell">
    </tch-storefront-footer>
  `,
})
export class AppComponent {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);

  showStorefrontShell = !this.router.url.startsWith('/admin');

  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd =>
          event instanceof NavigationEnd
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => {
        this.updatePageUrl(event.urlAfterRedirects);
        this.showStorefrontShell =
          !event.urlAfterRedirects.startsWith('/admin');
      });
  }

  /** The server sends these for the first page opened; keep them right as the visitor moves around. */
  private updatePageUrl(url: string): void {
    const page = this.document.location.origin + url.split(/[?#]/)[0];
    this.document.head.querySelector('link[rel="canonical"]')?.setAttribute('href', page);
    this.document.head.querySelector('meta[property="og:url"]')?.setAttribute('content', page);
  }
}
