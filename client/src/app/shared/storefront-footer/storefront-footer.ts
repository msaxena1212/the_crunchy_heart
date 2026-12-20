import { STORE_POLICY } from '../store-policy';

import { Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { StoreInfoService } from '../store-info.service';

@Component({
  selector: 'tch-storefront-footer',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './storefront-footer.html',
  styleUrl: './storefront-footer.css',
})
export class StorefrontFooter {
  readonly policy = STORE_POLICY;
  private readonly router = inject(Router);

  private readonly storeInfo = inject(StoreInfoService);
  readonly fssai = this.storeInfo.fssaiLicenseNumber;
  readonly info = this.storeInfo.info;

  readonly currentYear = new Date().getFullYear();

  goHome(): void {
    void this.router.navigate(['/']);
  }
}
