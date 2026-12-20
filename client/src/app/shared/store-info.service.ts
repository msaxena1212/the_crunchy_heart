import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { getApiBaseUrl } from '../product.service';

/** Business details managed from Admin → Settings and shown on the storefront. */
export interface StoreInfo {
  fssaiLicenseNumber: string | null;
  gstin: string | null;
  legalEntityName: string;
  registeredAddress: string;
  grievanceOfficerEmail: string;
  claims: StoreClaim[];
}

/** A marketing claim and the evidence behind it. Admin sees all; the storefront gets verified ones only. */
export interface StoreClaim {
  claim: string;
  evidence: string;
  documentUrl: string | null;
  verified?: boolean;
}

export const STORE_INFO_DEFAULTS: StoreInfo = {
  fssaiLicenseNumber: null,
  gstin: null,
  legalEntityName: 'The Crunchy Heart',
  registeredAddress: 'Uttar Pradesh',
  grievanceOfficerEmail: 'hello@thecrunchyheart.com',
  claims: [],
};

@Injectable({ providedIn: 'root' })
export class StoreInfoService {
  private readonly http = inject(HttpClient);
  readonly info = signal<StoreInfo>(STORE_INFO_DEFAULTS);
  readonly fssaiLicenseNumber = computed(() => this.info().fssaiLicenseNumber);

  constructor() {
    this.refresh();
  }

  refresh(): void {
    this.http
      .get<{ success: boolean } & Partial<StoreInfo>>(`${getApiBaseUrl()}/store-info`)
      .subscribe({
        next: (res) => this.info.set({
          fssaiLicenseNumber: res.fssaiLicenseNumber || null,
          gstin: res.gstin || null,
          legalEntityName: res.legalEntityName || STORE_INFO_DEFAULTS.legalEntityName,
          registeredAddress: res.registeredAddress || STORE_INFO_DEFAULTS.registeredAddress,
          grievanceOfficerEmail: res.grievanceOfficerEmail || STORE_INFO_DEFAULTS.grievanceOfficerEmail,
          claims: res.claims ?? [],
        }),
        error: () => this.info.set(STORE_INFO_DEFAULTS),
      });
  }
}
