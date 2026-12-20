import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Meta } from '@angular/platform-browser';
import { STORY_PARAGRAPHS } from '../shared/site-content';
import { StoreInfoService } from '../shared/store-info.service';

/** Standalone /our-story page. */
@Component({
  selector: 'app-our-story-page',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="page page-wide">
      <nav class="crumbs" aria-label="Breadcrumb"><a routerLink="/">Home</a> / <span>Our Story</span></nav>
      <div class="story">
        <div>
          <h1>A pantry with a little more heart</h1>
          @for (p of paragraphs; track p) {
            <p>{{ p }}</p>
          }

          <h2>From the wetlands of Mithila</h2>
          <p>
            Our makhana is sourced from farmer collectives across Darbhanga and Madhubani in Bihar, graded by
            traditional Suta sizing and slow roasted. Our dry fruits are sorted by grade, and our spices are packed
            pure, with no fillers.
          </p>

          <h2>How we work</h2>
          <ul>
            <li>Grade-sorted at origin, so every pack is consistent.</li>
            <li>Packed in small batches for freshness.</li>
            <li>Clear labels: ingredients, nutrition, shelf life and FSSAI details on every product page.</li>
          </ul>

          @if (claims().length) {
            <p>See the evidence behind our quality claims on our <a routerLink="/quality">Quality &amp; Certifications</a> page.</p>
          }

          <p class="signature">Made with ♥ by {{ info().legalEntityName }}, {{ info().registeredAddress }}</p>

          <div class="cta-row">
            <a class="btn" routerLink="/shop">Shop the pantry</a>
            <a class="btn btn-ghost" routerLink="/bulk">Bulk &amp; wholesale</a>
          </div>
        </div>
        <img src="assets/our-story.webp" alt="Makhana being hand-sorted for The Crunchy Heart" loading="lazy" width="560" height="560" />
      </div>
    </main>
  `,
  styleUrl: './pages.css',
})
export class OurStoryPageComponent {
  readonly paragraphs = STORY_PARAGRAPHS;
  readonly info = inject(StoreInfoService).info;
  readonly claims = () => this.info().claims;

  constructor() {
    inject(Meta).updateTag({ name: 'description', content: 'The story of The Crunchy Heart: Mithila makhana from the wetlands of Bihar, grade-sorted dry fruits and pure spices.' });
  }
}
