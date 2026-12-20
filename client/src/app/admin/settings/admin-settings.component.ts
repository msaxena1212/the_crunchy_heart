import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AdminService } from '../admin.service';
import { STORE_INFO_DEFAULTS, StoreInfo, StoreInfoService } from '../../shared/store-info.service';

@Component({
  selector: 'app-admin-settings',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section class="settings-page">
      <header class="page-head">
        <h1>Business settings</h1>
        <p>Details shown to customers across the storefront.</p>
      </header>

      <form class="settings-card" (ngSubmit)="save()" #f="ngForm">
        <label for="fssai">FSSAI licence number</label>
        <input id="fssai" name="fssai" type="text" inputmode="numeric" maxlength="14"
               autocomplete="off" placeholder="14-digit licence number"
               [(ngModel)]="form.fssaiLicenseNumber" [disabled]="loading || saving" />
        <p class="hint">Shown in the footer, on product pages and on order pages. Leave empty to hide it.</p>

        <label for="gstin">GSTIN</label>
        <input id="gstin" name="gstin" type="text" maxlength="15" autocomplete="off"
               placeholder="15-character GST number" style="text-transform: uppercase"
               [(ngModel)]="form.gstin" [disabled]="loading || saving" />
        <p class="hint">Shown in the footer legal block and on the Grievance Redressal page. Leave empty to hide it.</p>

        <label for="entity">Registered legal entity</label>
        <input id="entity" name="entity" type="text" maxlength="150"
               [(ngModel)]="form.legalEntityName" [disabled]="loading || saving" />

        <label for="address">Registered address</label>
        <textarea id="address" name="address" rows="3" maxlength="500"
                  [(ngModel)]="form.registeredAddress" [disabled]="loading || saving"></textarea>

        <label for="grievance">Grievance officer email</label>
        <input id="grievance" name="grievance" type="email" maxlength="150"
               [(ngModel)]="form.grievanceOfficerEmail" [disabled]="loading || saving" />
        <p class="hint">Customers are told complaints are acknowledged within 48 hours and resolved within 30 days.</p>

        <h2 class="sub-head">Claims &amp; evidence</h2>
        <p class="hint">
          Every quality claim on the site (e.g. GI-tag, Satvik, zero palm oil) should have proof on file.
          Only claims ticked "Evidence verified" appear on the public Quality &amp; Certifications page.
        </p>
        <div class="claim" *ngFor="let c of form.claims; let i = index">
          <input [name]="'claim' + i" [(ngModel)]="c.claim" maxlength="150" placeholder="Claim, e.g. GI-tagged Mithila Makhana" />
          <textarea [name]="'evidence' + i" [(ngModel)]="c.evidence" rows="2" maxlength="1000"
                    placeholder="Evidence, e.g. GI authorised-user certificate no. …, issued by …, valid till …"></textarea>
          <input [name]="'doc' + i" [(ngModel)]="c.documentUrl" maxlength="500" placeholder="Document link (https://… or /media/…)" />
          <div class="claim-row">
            <label class="check"><input type="checkbox" [name]="'verified' + i" [(ngModel)]="c.verified" /> Evidence verified, publish</label>
            <button type="button" class="link-btn" (click)="form.claims.splice(i, 1)">Remove</button>
          </div>
        </div>
        <button type="button" class="add-btn" (click)="addClaim()">+ Add claim</button>

        <p *ngIf="message" class="msg ok" role="status">{{ message }}</p>
        <p *ngIf="error" class="msg bad" role="alert">{{ error }}</p>

        <button type="submit" class="save-btn" [disabled]="loading || saving">
          {{ saving ? 'Saving...' : 'Save changes' }}
        </button>
      </form>
    </section>
  `,
  styles: [`
    .settings-page { max-width: 640px; }
    .page-head h1 { margin: 0 0 4px; font-size: 2rem; }
    .page-head p { margin: 0 0 20px; color: #667085; }
    .settings-card { background: #fff; border: 1px solid #e4e7ec; border-radius: 14px; padding: 20px; display: grid; gap: 10px; }
    label { font-weight: 600; }
    input, textarea { padding: 10px 12px; border: 1px solid #d0d5dd; border-radius: 8px; font: inherit; letter-spacing: .06em; }
    .hint { margin: 0; color: #667085; font-size: .9rem; }
    .msg { margin: 0; padding: 10px 12px; border-radius: 8px; }
    .ok { background: #ecfdf3; color: #067647; }
    .bad { background: #fdecea; color: #b42318; }
    .sub-head { margin: 16px 0 0; font-size: 1.15rem; }
    .claim { display: grid; gap: 6px; padding: 12px; border: 1px solid #e4e7ec; border-radius: 10px; }
    .claim-row { display: flex; justify-content: space-between; align-items: center; }
    .check { font-weight: 500; display: flex; gap: 6px; align-items: center; }
    .link-btn { background: none; border: 0; color: #b42318; cursor: pointer; }
    .add-btn { justify-self: start; background: #fff; border: 1px dashed #98a2b3; border-radius: 8px; padding: 8px 14px; cursor: pointer; }
    .save-btn { justify-self: start; background: #1e392a; color: #fff; border: 0; border-radius: 10px; padding: 10px 20px; font-weight: 600; cursor: pointer; }
    .save-btn:disabled { opacity: .6; cursor: not-allowed; }
  `],
})
export class AdminSettingsComponent implements OnInit {
  private readonly admin = inject(AdminService);
  private readonly storeInfo = inject(StoreInfoService);

  form: StoreInfo = { ...STORE_INFO_DEFAULTS, claims: [] };
  loading = true;
  saving = false;
  message = '';
  error = '';

  ngOnInit(): void {
    this.admin.getBusinessSettings().subscribe({
      next: (res) => { this.form = this.pick(res); this.loading = false; },
      error: () => { this.error = 'Could not load settings.'; this.loading = false; },
    });
  }

  save(): void {
    this.message = '';
    this.error = '';
    const fssai = (this.form.fssaiLicenseNumber || '').replace(/\s+/g, '');
    const gstin = (this.form.gstin || '').replace(/\s+/g, '').toUpperCase();
    if (fssai && !/^\d{14}$/.test(fssai)) {
      this.error = 'FSSAI licence number must be exactly 14 digits.';
      return;
    }
    if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
      this.error = 'GSTIN must be a valid 15-character GST number (e.g. 09ABCDE1234F1Z5).';
      return;
    }
    this.saving = true;
    this.admin.saveBusinessSettings({ ...this.form, fssaiLicenseNumber: fssai, gstin }).subscribe({
      next: (res) => {
        this.saving = false;
        this.form = this.pick(res);
        this.message = 'Business details saved and now visible on the storefront.';
        this.storeInfo.refresh();
      },
      error: (err) => {
        this.saving = false;
        this.error = err.error?.message || err.error?.error?.message || 'Could not save settings.';
      },
    });
  }

  addClaim(): void {
    this.form.claims.push({ claim: '', evidence: '', documentUrl: '', verified: false });
  }

  private pick(res: Partial<StoreInfo>): StoreInfo {
    return {
      fssaiLicenseNumber: res.fssaiLicenseNumber || '',
      gstin: res.gstin || '',
      legalEntityName: res.legalEntityName || STORE_INFO_DEFAULTS.legalEntityName,
      registeredAddress: res.registeredAddress || STORE_INFO_DEFAULTS.registeredAddress,
      grievanceOfficerEmail: res.grievanceOfficerEmail || STORE_INFO_DEFAULTS.grievanceOfficerEmail,
      claims: (res.claims ?? []).map(c => ({ ...c, documentUrl: c.documentUrl ?? '', verified: !!c.verified })),
    };
  }
}
