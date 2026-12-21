import { STORE_POLICY } from '../store-policy';
import { CommonModule } from '@angular/common';
import { Component, ElementRef, HostListener, OnDestroy, computed, inject } from '@angular/core';
import { StoreInfoService } from '../store-info.service';
import { Router, RouterLink } from '@angular/router';
import { CartService } from '../../cart.service';
import { CustomerAuthService, CustomerUser } from '../customer-auth.service';
import { ScrollLockService } from '../scroll-lock.service';

@Component({
  selector: 'tch-storefront-header',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './storefront-header.html',
  styleUrl: './storefront-header.css',
})
export class StorefrontHeader implements OnDestroy {
  readonly policy = STORE_POLICY;
  private readonly router = inject(Router);
  private readonly storeInfo = inject(StoreInfoService).info;

  /** Each item is either a store policy (always true) or a claim the owner has verified with evidence. */
  readonly tickerItems = computed(() => {
    const info = this.storeInfo();
    return [
      this.policy.freeShippingLine,
      this.policy.dispatchLine,
      'Cash on delivery available',
      ...info.claims.map(c => c.claim),
      ...(info.fssaiLicenseNumber ? ['FSSAI licensed'] : []),
      'Damaged on arrival? We replace or refund',
    ];
  });
  private readonly cartService = inject(CartService);
  private readonly customerAuthService = inject(CustomerAuthService);
  private readonly scrollLockService = inject(ScrollLockService);
  private readonly elementRef = inject(ElementRef);

  mobileMenuOpen = false;
  shopMenuOpen = false;

  get cartCount(): number {
    return this.cartService.count;
  }

  get isLoggedIn(): boolean {
    return this.customerAuthService.isLoggedIn;
  }

  get customer(): CustomerUser | null {
    return this.customerAuthService.currentCustomer;
  }

  openAccountOrLogin(): void {
    this.closeMenus();
    if (this.isLoggedIn) {
      void this.router.navigate(['/account']);
    } else {
      this.customerAuthService.openLoginModal('/account');
    }
  }

  openCartDrawer(event?: Event): void {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    this.closeMenus();
    this.cartService.openDrawer();
  }

  goHome(): void {
    this.closeMenus();
    void this.router.navigate(['/']);
  }

  goToCategory(slug: string): void {
    this.closeMenus();
    if (slug === 'all') {
      void this.router.navigate(['/shop']);
    } else {
      void this.router.navigate(['/category', slug]);
    }
  }

  goToBulk(): void {
    this.closeMenus();
    void this.router.navigate(['/bulk']);
  }

  navigateToSection(section: string): void {
    this.closeMenus();

    if (this.router.url === '/') {
      document.getElementById(section)?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
      return;
    }

    void this.router.navigate(['/'], {
      fragment: section,
    });
  }

  toggleMobileMenu(): void {
    this.setMobileMenuOpen(!this.mobileMenuOpen);
  }

  private setMobileMenuOpen(open: boolean): void {
    if (this.mobileMenuOpen === open) return;
    this.mobileMenuOpen = open;
    this.shopMenuOpen = false;
    if (open) {
      this.scrollLockService.lock();
    } else {
      this.scrollLockService.unlock();
    }
  }

  toggleShopMenu(event: Event): void {
    // Hover already opens the menu on desktop, so a click must not toggle it shut again.
    event.stopPropagation();
    this.shopMenuOpen = true;
  }

  openShopMenu(): void {
    this.shopMenuOpen = true;
  }

  closeShopMenu(): void {
    this.shopMenuOpen = false;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target) {
      this.closeMenus();
      return;
    }

    const clickedInsideDropdown = !!target.closest('.nav-dropdown');
    if (!clickedInsideDropdown) {
      this.shopMenuOpen = false;
    }

    const clickedInsideMobileNav = !!target.closest('.mobile-navigation') || !!target.closest('.mobile-menu-toggle');
    if (this.mobileMenuOpen && !clickedInsideMobileNav) {
      this.setMobileMenuOpen(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeMenus();
  }

  closeMenus(): void {
    if (this.mobileMenuOpen) {
      this.scrollLockService.unlock();
    }
    this.mobileMenuOpen = false;
    this.shopMenuOpen = false;
  }

  ngOnDestroy(): void {
    if (this.mobileMenuOpen) {
      this.scrollLockService.unlock();
    }
  }
}
