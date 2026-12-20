import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Meta } from '@angular/platform-browser';
import { StoreInfoService } from '../shared/store-info.service';

/** /quality: the evidence behind each claim, as verified by the owner in Admin → Settings. */
@Component({
  selector: 'app-quality-page',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="page">
      <nav class="crumbs" aria-label="Breadcrumb"><a routerLink="/">Home</a> / <span>Quality &amp; Certifications</span></nav>
      <h1>Quality &amp; Certifications</h1>
      <p class="lede">The proof behind what we say about our products.</p>

      @for (c of info().claims; track c.claim) {
        <section class="claim">
          <h2>{{ c.claim }}</h2>
          @if (c.evidence) { <p>{{ c.evidence }}</p> }
          @if (c.documentUrl) { <a [href]="c.documentUrl" target="_blank" rel="noopener">View document ↗</a> }
        </section>
      } @empty {
        <p>Certificates and lab reports are being added. Questions? Email {{ info().grievanceOfficerEmail }}.</p>
      }

      <section class="claim">
        <h2>Licences</h2>
        <p>
          {{ info().legalEntityName }}, {{ info().registeredAddress }}.
          @if (info().fssaiLicenseNumber) { FSSAI Lic. No. {{ info().fssaiLicenseNumber }}. }
          @if (info().gstin) { GSTIN {{ info().gstin }}. }
        </p>
      </section>
    </main>
  `,
  styleUrl: './pages.css',
})
export class QualityPageComponent {
  readonly info = inject(StoreInfoService).info;

  constructor() {
    inject(Meta).updateTag({ name: 'description', content: 'Certificates, lab reports and licences behind The Crunchy Heart quality claims.' });
  }
}
