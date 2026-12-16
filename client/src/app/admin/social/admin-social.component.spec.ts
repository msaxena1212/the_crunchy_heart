import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminService } from '../admin.service';
import { AdminSocialComponent, fromIstInput, toIstInput } from './admin-social.component';

const base = {
  mediaType: 'image', coverUrl: null, altText: null, source: 'claude', batchId: 'b1', brief: { idea: 'Evening chai' },
  scheduledFor: null, approvedAt: null, externalPostId: null, permalink: null, publishedAt: null, lastError: null, attempts: 0,
  createdAt: '2026-11-02T08:00:00Z', updatedAt: '2026-11-02T08:00:00Z',
};
const REVIEW = { ...base, id: 'r1', platform: 'instagram', title: 'Chai', body: 'Evening chai deserves a crunch.', mediaUrl: 'https://api.example.test/media/social/a.jpg', status: 'review' };
const SCHEDULED = { ...base, id: 's1', platform: 'x', title: 'Movie', body: 'Movie night.', mediaUrl: null, mediaType: null, status: 'approved', scheduledFor: '2026-11-03T13:30:00Z' };
const FAILED = { ...base, id: 'f1', platform: 'facebook', title: 'Oops', body: 'Retry me', mediaUrl: null, mediaType: null, status: 'failed', lastError: 'Meta: token expired' };

function integrations(connected: Record<string, boolean>) {
  const names = ['instagram', 'facebook', 'x', 'pinterest', 'tiktok', 'youtube'];
  return {
    success: true,
    analytics: { connected: false, missingConfig: ['GA_PROPERTY_ID'] },
    socialAccounts: Object.fromEntries(names.map(n => [n, { connected: !!connected[n], missingConfig: connected[n] ? [] : [`${n.toUpperCase()}_TOKEN`] }])),
  };
}

describe('AdminSocialComponent', () => {
  let service: any;
  let fixture: ComponentFixture<AdminSocialComponent>;
  let component: AdminSocialComponent;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const button = (label: string): HTMLButtonElement | undefined =>
    Array.from(el().querySelectorAll('button')).find(b => b.textContent?.trim().startsWith(label)) as HTMLButtonElement | undefined;

  beforeEach(async () => {
    service = {
      currentAdmin: signal(null),
      getIntegrations: vi.fn(() => of(integrations({ instagram: true }))),
      getSocialDrafts: vi.fn(() => of({ success: true, drafts: [REVIEW, SCHEDULED, FAILED], slots: ['09:00', '13:00', '19:00'] })),
      createSocialDraft: vi.fn(() => of({ success: true, draft: REVIEW })),
      updateSocialDraft: vi.fn(() => of({ success: true, draft: REVIEW })),
      approveSocialDraft: vi.fn(() => of({ success: true, draft: REVIEW })),
      publishSocialDraft: vi.fn(() => of({ success: true, draft: REVIEW })),
      rejectSocialDraft: vi.fn(() => of({ success: true, draft: REVIEW })),
      unscheduleSocialDraft: vi.fn(() => of({ success: true, draft: SCHEDULED })),
      uploadSocialMedia: vi.fn(() => of({ success: true, media: { url: 'https://api.example.test/media/social/n.jpg', type: 'image' } })),
    };
    await TestBed.configureTestingModule({
      imports: [AdminSocialComponent],
      providers: [provideRouter([]), { provide: AdminService, useValue: service }],
    }).compileComponents();
    fixture = TestBed.createComponent(AdminSocialComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('opens on Needs review with review and failed posts, and counts each view', () => {
    expect(component.drafts.map(d => d.id)).toEqual(['r1', 'f1']);
    expect(component.countFor('scheduled')).toBe(1);
    expect(el().textContent).toContain('Meta: token expired');
    expect(el().querySelector('img')?.getAttribute('src')).toContain('/media/social/a.jpg');
  });

  it('approves for the next free slot when no time is chosen', () => {
    component.approve(REVIEW as any);
    expect(service.approveSocialDraft).toHaveBeenCalledWith('r1', null);
  });

  it('approves for the chosen India time', () => {
    component.edits['r1'].when = '2026-11-05T19:00';
    component.approve(REVIEW as any);
    expect(service.approveSocialDraft).toHaveBeenCalledWith('r1', '2026-11-05T13:30:00.000Z');
  });

  it('refuses to approve with unsaved caption edits', () => {
    component.edits['r1'].body = 'Changed';
    component.approve(REVIEW as any);
    expect(service.approveSocialDraft).not.toHaveBeenCalled();
    expect(component.errorMessage).toContain('Save your caption');
  });

  it('saves caption edits through the update call, keeping the media', () => {
    component.edits['r1'].body = 'New caption';
    component.saveEdit(REVIEW as any);
    expect(service.updateSocialDraft).toHaveBeenCalledWith('r1', expect.objectContaining({ body: 'New caption', mediaUrl: REVIEW.mediaUrl }));
  });

  it('disables approval for a platform that is not connected', () => {
    // FAILED is a Facebook post; Facebook is not connected in this fixture.
    const cards = Array.from(el().querySelectorAll('.post-card'));
    const fbCard = cards.find(c => c.textContent?.includes('token expired')) as HTMLElement;
    const approve = Array.from(fbCard.querySelectorAll('button')).find(b => b.textContent?.includes('Approve')) as HTMLButtonElement;
    expect(approve.disabled).toBe(true);
    expect(fbCard.textContent).toContain('Connect Facebook to approve');
  });

  it('publishes now only after confirmation', () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
    component.publishNow(REVIEW as any);
    expect(service.publishSocialDraft).not.toHaveBeenCalled();
    confirmSpy.mockReturnValueOnce(true);
    component.publishNow(REVIEW as any);
    expect(service.publishSocialDraft).toHaveBeenCalledWith('r1');
  });

  it('shows scheduled posts read-only with Unschedule', () => {
    component.view = 'scheduled';
    fixture.detectChanges();
    expect(el().textContent).toContain('Movie night.');
    button('Unschedule')!.click();
    expect(service.unscheduleSocialDraft).toHaveBeenCalledWith('s1');
  });

  it('reports a server refusal', () => {
    service.approveSocialDraft.mockReturnValueOnce(throwError(() => ({ status: 409, error: { message: 'Instagram only accepts JPEG images.' } })));
    component.approve(REVIEW as any);
    fixture.detectChanges();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('JPEG');
  });

  it('sends the operator to login on 403', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    service.rejectSocialDraft.mockReturnValueOnce(throwError(() => ({ status: 403, error: {} })));
    component.reject(REVIEW as any);
    expect(navigate).toHaveBeenCalledWith(['/admin/login']);
  });

  it('creates a manual draft with uploaded media', () => {
    component.onFile({ target: { files: [new Blob(['x'], { type: 'image/jpeg' })] } } as any);
    component.newPost = { ...component.newPost, title: 'Hand made', body: 'Caption' };
    component.createPost();
    expect(service.createSocialDraft).toHaveBeenCalledWith(expect.objectContaining({ title: 'Hand made', mediaUrl: 'https://api.example.test/media/social/n.jpg' }));
  });

  it('converts between ISO and India-time inputs', () => {
    expect(toIstInput('2026-11-03T13:30:00Z')).toBe('2026-11-03T19:00');
    expect(fromIstInput('2026-11-03T19:00')).toBe('2026-11-03T13:30:00.000Z');
    expect(fromIstInput('')).toBeNull();
  });
});
