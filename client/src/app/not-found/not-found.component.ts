import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Meta } from '@angular/platform-browser';

/**
 * Branded 404. nginx returns HTTP 404 for unknown paths and serves the app shell,
 * which routes here; the noindex tag covers any path that still arrives with 200.
 */
@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="nf">
      <p class="nf-code">404</p>
      <h1>We couldn't find that page</h1>
      <p>The link may be old or mistyped. Try one of these instead:</p>

      <form class="nf-search" (ngSubmit)="search()">
        <label for="nf-q" class="sr-only">Search products</label>
        <input id="nf-q" name="q" [(ngModel)]="q" placeholder="Search makhana, dry fruits, spices…" />
        <button type="submit">Search</button>
      </form>

      <nav class="nf-links" aria-label="Popular pages">
        <a routerLink="/shop">Shop all products</a>
        <a routerLink="/category/flavoured-makhana">Flavoured makhana</a>
        <a routerLink="/category/raw-makhana">Raw makhana</a>
        <a routerLink="/category/dry-fruits">Dry fruits</a>
        <a routerLink="/category/festive-gifting">Gifting &amp; hampers</a>
        <a routerLink="/bulk">Bulk &amp; wholesale</a>
      </nav>

      <p class="nf-help">
        Still stuck? <a href="https://wa.me/918800537383?text=Hi,%20I%20need%20help%20finding%20a%20product" target="_blank" rel="noopener">Message us on WhatsApp</a>
        or go back to the <a routerLink="/">homepage</a>.
      </p>
    </main>
  `,
  styles: [`
    .nf { max-width: 680px; margin: 0 auto; padding: 64px 20px 88px; text-align: center; line-height: 1.6; }
    .nf-code { font-family: 'Playfair Display', serif; font-size: 4rem; margin: 0; opacity: .35; }
    h1 { font-family: 'Playfair Display', serif; margin: 8px 0 12px; }
    .nf-search { display: flex; gap: 8px; margin: 28px auto; max-width: 460px; }
    .nf-search input { flex: 1; min-height: 44px; padding: 0 14px; border: 1px solid #cdbfa8; border-radius: 999px; font: inherit; }
    .nf-search button { min-height: 44px; padding: 0 20px; border: 0; border-radius: 999px; background: #3b2a1a; color: #fff; font: inherit; cursor: pointer; }
    .nf-links { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin: 8px 0 28px; }
    .nf-links a { padding: 10px 16px; border: 1px solid #cdbfa8; border-radius: 999px; text-decoration: none; color: inherit; }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  `],
})
export class NotFoundComponent {
  private readonly router = inject(Router);
  q = '';

  constructor() {
    const meta = inject(Meta);
    meta.updateTag({ name: 'robots', content: 'noindex' });
    inject(DestroyRef).onDestroy(() => meta.removeTag("name='robots'"));
  }

  search(): void {
    const q = this.q.trim();
    void this.router.navigate(['/shop'], q ? { queryParams: { q } } : {});
  }
}
