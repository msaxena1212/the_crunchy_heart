import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Meta } from '@angular/platform-browser';
import { FAQ_GROUPS } from '../shared/site-content';

/** Standalone /faq page with FAQPage structured data. */
@Component({
  selector: 'app-faq-page',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="page">
      <nav class="crumbs" aria-label="Breadcrumb"><a routerLink="/">Home</a> / <span>FAQs</span></nav>
      <h1>Frequently Asked Questions</h1>
      <p class="lede">Makhana, sourcing, shipping, returns, bulk orders and gifting, all in one place.</p>

      @for (group of groups; track group.topic) {
        <section class="faq-group">
          <h2>{{ group.topic }}</h2>
          @for (item of group.items; track item.q) {
            <details class="faq">
              <summary>{{ item.q }}</summary>
              <p>{{ item.a }}</p>
            </details>
          }
        </section>
      }

      <p class="more">
        Didn't find your answer? <a href="https://wa.me/918800537383" target="_blank" rel="noopener">Message us on WhatsApp</a>
        or read our <a routerLink="/policy/shipping">shipping</a> and <a routerLink="/policy/refunds">returns</a> policies.
      </p>
    </main>
  `,
  styleUrl: './pages.css',
})
export class FaqPageComponent {
  readonly groups = FAQ_GROUPS;

  constructor() {
    const doc = inject(DOCUMENT);
    inject(Meta).updateTag({ name: 'description', content: 'Answers about The Crunchy Heart makhana, sourcing, shipping, returns, GST, bulk orders and gifting.' });
    const script = doc.createElement('script');
    script.type = 'application/ld+json';
    script.text = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQ_GROUPS.flatMap(g => g.items).map(f => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    });
    doc.head.appendChild(script);
    inject(DestroyRef).onDestroy(() => script.remove());
  }
}
