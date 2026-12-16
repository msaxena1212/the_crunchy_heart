import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Observable } from 'rxjs';
import {
  AdminIntegrationsResponse,
  AdminService,
  SocialDraft,
  SocialPlatform,
  SocialStatus,
} from '../admin.service';

export const SOCIAL_PLATFORM_LABELS: Record<SocialPlatform, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  x: 'X',
  pinterest: 'Pinterest',
  tiktok: 'TikTok',
  youtube: 'YouTube',
};

export const BODY_LIMITS: Record<SocialPlatform, number> = {
  instagram: 2200, facebook: 5000, x: 280, pinterest: 800, tiktok: 2200, youtube: 5000,
};

const TITLE_LIMIT = 200;

export type SocialView = 'review' | 'scheduled' | 'published' | 'rejected';

/** Which statuses each view shows. */
export const VIEW_STATUSES: Record<SocialView, SocialStatus[]> = {
  review: ['review', 'draft', 'failed'],
  scheduled: ['approved', 'publishing'],
  published: ['published'],
  rejected: ['rejected'],
};

interface EditState { title: string; body: string; altText: string; when: string; }

/** ISO -> value for <input type="datetime-local"> in India time. */
export function toIstInput(iso: string | null): string {
  if (!iso) return '';
  return new Date(new Date(iso).getTime() + 330 * 60000).toISOString().slice(0, 16);
}

/** <input type="datetime-local"> value, read as India time -> ISO. */
export function fromIstInput(value: string): string | null {
  if (!value) return null;
  const t = Date.parse(`${value}:00+05:30`);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

@Component({
  selector: 'app-admin-social',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-social.component.html',
  styleUrls: ['../admin-shared.css'],
  styles: [`
    .post-grid { display: grid; grid-template-columns: 240px 1fr; gap: 18px; }
    .post-media img, .post-media video { width: 100%; border-radius: 10px; background: #f4efe6; display: block; }
    .post-media .no-media { aspect-ratio: 4 / 5; display: grid; place-items: center; border-radius: 10px; background: #f4efe6; color: #8a8378; font-size: .85rem; }
    .caption { white-space: pre-wrap; margin: 8px 0; }
    .brief { font-size: .85rem; color: #6d675e; background: #faf6ef; border-radius: 8px; padding: 8px 10px; margin: 8px 0; }
    .count { display: inline-block; min-width: 20px; padding: 0 6px; margin-left: 6px; border-radius: 10px; background: #14563c; color: #fff; font-size: .75rem; }
    .platform-row { display: flex; flex-wrap: wrap; gap: 8px; }
    .filters { display: flex; gap: 10px; align-items: center; margin-bottom: 14px; }
    .error-text { color: #7a1717; font-size: .88rem; }
    textarea.caption-edit { width: 100%; }
    @media (max-width: 720px) { .post-grid { grid-template-columns: 1fr; } }
  `],
})
export class AdminSocialComponent implements OnInit {
  private adminService = inject(AdminService);
  private router = inject(Router);

  readonly platforms: SocialPlatform[] = ['instagram', 'facebook', 'x', 'pinterest', 'tiktok', 'youtube'];
  readonly labels = SOCIAL_PLATFORM_LABELS;
  readonly limits = BODY_LIMITS;
  readonly titleLimit = TITLE_LIMIT;
  readonly views: { id: SocialView; label: string }[] = [
    { id: 'review', label: 'Needs review' },
    { id: 'scheduled', label: 'Scheduled' },
    { id: 'published', label: 'Published' },
    { id: 'rejected', label: 'Rejected' },
  ];

  view: SocialView = 'review';
  platformFilter: SocialPlatform | '' = '';
  integrations: AdminIntegrationsResponse | null = null;
  allDrafts: SocialDraft[] = [];
  slots: string[] = [];

  edits: Record<string, EditState> = {};
  newPost = { platform: 'instagram' as SocialPlatform, title: '', body: '', altText: '', mediaUrl: '' };
  showNew = false;
  uploading = false;

  isLoading = true;
  busyId: string | null = null;
  errorMessage = '';
  infoMessage = '';

  ngOnInit(): void {
    this.loadIntegrations();
    this.loadDrafts();
  }

  /* ---------- data ---------- */

  get drafts(): SocialDraft[] {
    const statuses = VIEW_STATUSES[this.view];
    return this.allDrafts.filter(d => statuses.includes(d.status) && (!this.platformFilter || d.platform === this.platformFilter));
  }

  countFor(view: SocialView): number {
    return this.allDrafts.filter(d => VIEW_STATUSES[view].includes(d.status)).length;
  }

  connected(platform: SocialPlatform): boolean {
    return Boolean(this.integrations?.socialAccounts?.[platform]?.connected);
  }

  missing(platform: SocialPlatform): string[] {
    return this.integrations?.socialAccounts?.[platform]?.missingConfig ?? [];
  }

  editable(d: SocialDraft): boolean {
    return ['draft', 'review', 'failed'].includes(d.status);
  }

  briefText(d: SocialDraft): string {
    const b = d.brief as Record<string, unknown> | null;
    if (!b) return '';
    return ['idea', 'concept', 'visual', 'model'].map(k => b[k] ? `${k}: ${b[k]}` : '').filter(Boolean).join(' · ');
  }

  loadIntegrations(): void {
    this.adminService.getIntegrations().subscribe({
      next: res => { this.integrations = res; },
      error: err => this.onError(err),
    });
  }

  loadDrafts(keepMessages = false): void {
    this.isLoading = true;
    if (!keepMessages) this.clearMessages();
    this.adminService.getSocialDrafts().subscribe({
      next: res => {
        this.isLoading = false;
        this.allDrafts = res.drafts;
        this.slots = res.slots ?? [];
        this.edits = {};
        for (const d of res.drafts) {
          this.edits[d.id] = { title: d.title, body: d.body, altText: d.altText ?? '', when: toIstInput(d.scheduledFor) };
        }
      },
      error: err => this.onError(err),
    });
  }

  /* ---------- actions ---------- */

  private run(id: string, request: Observable<unknown>, message: string): void {
    if (this.busyId) return;
    this.busyId = id;
    this.clearMessages();
    request.subscribe({
      next: () => { this.busyId = null; this.infoMessage = message; this.loadDrafts(true); },
      error: err => { this.busyId = null; this.handleError(err); },
    });
  }

  changed(d: SocialDraft): boolean {
    const e = this.edits[d.id];
    return !!e && (e.title !== d.title || e.body !== d.body || e.altText !== (d.altText ?? ''));
  }

  saveEdit(d: SocialDraft): void {
    const e = this.edits[d.id];
    this.run(d.id, this.adminService.updateSocialDraft(d.id, {
      platform: d.platform, title: e.title.trim(), body: e.body.trim(), altText: e.altText.trim() || null,
      mediaUrl: d.mediaUrl, coverUrl: d.coverUrl,
    }), 'Changes saved.');
  }

  approve(d: SocialDraft): void {
    if (this.changed(d)) { this.errorMessage = 'Save your caption changes before approving.'; return; }
    const when = fromIstInput(this.edits[d.id]?.when || '');
    this.run(d.id, this.adminService.approveSocialDraft(d.id, when),
      when ? 'Approved and scheduled.' : 'Approved for the next free posting slot.');
  }

  publishNow(d: SocialDraft): void {
    if (this.changed(d)) { this.errorMessage = 'Save your caption changes before publishing.'; return; }
    if (!confirm(`Publish this post to ${this.labels[d.platform]} now? This cannot be undone from here.`)) return;
    this.run(d.id, this.adminService.publishSocialDraft(d.id), 'Approved. It will be posted within about a minute.');
  }

  reject(d: SocialDraft): void {
    this.run(d.id, this.adminService.rejectSocialDraft(d.id), 'Rejected. It will not be posted.');
  }

  unschedule(d: SocialDraft): void {
    this.run(d.id, this.adminService.unscheduleSocialDraft(d.id), 'Moved back to review.');
  }

  /* ---------- manual post ---------- */

  get newValid(): boolean {
    const body = this.newPost.body.trim();
    return this.newPost.title.trim().length > 0 && this.newPost.title.length <= TITLE_LIMIT
      && body.length > 0 && body.length <= this.limits[this.newPost.platform] && !this.uploading;
  }

  onFile(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.uploading = true;
    this.clearMessages();
    this.adminService.uploadSocialMedia(file).subscribe({
      next: res => { this.uploading = false; this.newPost.mediaUrl = res.media.url; },
      error: err => { this.uploading = false; this.handleError(err); },
    });
  }

  createPost(): void {
    if (!this.newValid) return;
    const p = this.newPost;
    this.run('new', this.adminService.createSocialDraft({
      platform: p.platform, title: p.title.trim(), body: p.body.trim(),
      altText: p.altText.trim() || null, mediaUrl: p.mediaUrl || null,
    }), 'Draft saved. Approve it below to schedule it.');
    this.newPost = { platform: p.platform, title: '', body: '', altText: '', mediaUrl: '' };
    this.showNew = false;
    this.view = 'review';
  }

  /* ---------- errors ---------- */

  private handleError(err: { status?: number; error?: { message?: string } }): void {
    if (err?.status === 401 || err?.status === 403) {
      this.router.navigate(['/admin/login']);
      return;
    }
    this.errorMessage = err?.error?.message || 'The request failed. Please retry.';
  }

  private onError(err: { status?: number; error?: { message?: string } }): void {
    this.isLoading = false;
    this.handleError(err);
  }

  private clearMessages(): void {
    this.errorMessage = '';
    this.infoMessage = '';
  }
}
