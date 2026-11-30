import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ServerStatus } from '../server-status';
import { ApprovalsPage } from './approvals-page';
import { NOW } from './labels';
import { Proposal } from './proposals-api';

const make = (id: string, over: Partial<Proposal> = {}): Proposal => ({
  id,
  accountName: `Compte ${id} (synthétique)`,
  synthetic: true,
  actionType: 'create_company',
  status: 'pending',
  payload: { name: `Compte ${id}` },
  preview: { before: null, after: { name: `Compte ${id}` } },
  approach: null,
  createdAt: '2026-11-03T09:00:00.000Z',
  failure: null,
  lowestConfidence: 1,
  citations: [],
  ...over,
});

describe('ApprovalsPage', () => {
  let fixture: ComponentFixture<ApprovalsPage>;
  let http: HttpTestingController;
  let page: HTMLElement;

  async function flush(pending: Proposal[], failed: Proposal[] = []) {
    http.expectOne((r) => r.url === '/api/proposals' && r.params.get('status') === 'failed').flush(failed);
    http.expectOne((r) => r.url === '/api/proposals' && r.params.get('status') === 'pending').flush(pending);
    await fixture.whenStable();
  }

  const confirmWrites = signal(false);

  async function render(pending: Proposal[] | 'error' | 'never', failed: Proposal[] = []) {
    await TestBed.configureTestingModule({
      imports: [ApprovalsPage],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: NOW, useValue: () => new Date('2026-11-04T10:00:00.000Z') }, { provide: ServerStatus, useValue: { confirmWrites } }],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ApprovalsPage);
    page = fixture.nativeElement;
    await fixture.whenStable();
    if (pending === 'never') return;
    if (pending === 'error') {
      http.match(() => true)[0]!.error(new ProgressEvent('error'));
      await fixture.whenStable();
    } else await flush(pending, failed);
  }

  async function press(key: string, target: EventTarget = document.body) {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    await fixture.whenStable();
    return event;
  }
  const cards = () => [...page.querySelectorAll<HTMLButtonElement>('.card')];
  const current = () => page.querySelector('.card[aria-current]')?.querySelector('.name')?.textContent;
  const title = () => page.querySelector('h2')?.textContent?.replace(/\s+/g, ' ').trim();

  it('lists what is waiting as compact cards: company, synthetic badge, action, age, and the weakest proof in full words', async () => {
    await render([make('A'), make('B', { actionType: 'create_deal', lowestConfidence: 0.8 })]);
    const [a, b] = cards();
    expect(a!.querySelector('.name')?.textContent).toBe('Compte A');
    expect(a!.querySelector('.badge.synthetic')?.textContent).toBe('synthetic');
    expect(a!.querySelector('.age')?.textContent).toBe('yesterday');
    expect(b!.querySelector('.meta')?.textContent).toContain('New deal');
    expect(b!.querySelector('.confidence')?.textContent?.trim()).toBe('Lowest confidence among cited facts: 80%');
    expect(page.textContent).not.toMatch(/(^|[^a-z] )Confidence: /);
  });

  it('a proposal that cites nothing shows no confidence at all', async () => {
    await render([make('A', { lowestConfidence: null })]);
    expect(page.querySelector('.confidence')).toBeNull();
  });

  it('a failed write comes first and says so', async () => {
    await render([make('A')], [make('F', { status: 'failed', failure: 'The CRM did not answer in time.' })]);
    expect(cards()[0]!.textContent).toContain('Write failed');
    expect(current()).toBe('Compte F');
  });

  it('opens on the first proposal; J and K move through the queue and stop at its ends', async () => {
    await render([make('A'), make('B'), make('C')]);
    expect(title()).toContain('Create the company Compte A');
    await press('j');
    expect(current()).toBe('Compte B');
    expect(title()).toContain('Compte B');
    expect(page.querySelector('.position')?.textContent).toBe('2 of 3');
    await press('j');
    await press('j');
    expect(current()).toBe('Compte C');
    await press('k');
    await press('k');
    await press('k');
    expect(current()).toBe('Compte A');
  });

  it('clicking a card selects it', async () => {
    await render([make('A'), make('B')]);
    cards()[1]!.click();
    await fixture.whenStable();
    expect(title()).toContain('Compte B');
  });

  it('A approves the selected proposal, and the next one takes its place', async () => {
    await render([make('A'), make('B'), make('C')]);
    await press('j');
    const event = await press('a');
    expect(event.defaultPrevented).toBe(true);
    const request = http.expectOne('/api/proposals/B/decision');
    expect(request.request.body).toEqual({ decision: 'approve' });
    request.flush({ status: 'verified' });
    await fixture.whenStable();
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Compte B: written to the CRM and checked by reading it back.');
    await flush([make('A'), make('C')]);
    expect(current()).toBe('Compte C');
  });

  it('on the real CRM, A opens the confirmation instead of writing; Enter writes, and J, K, A wait behind it', async () => {
    confirmWrites.set(true);
    await render([make('A'), make('B')]);
    await press('a');
    http.expectNone('/api/proposals/A/decision');
    expect(page.querySelector('.confirm .summary')?.textContent).toBe('Create company "Compte A", 1 field in HubSpot');
    await press('a');
    http.expectNone('/api/proposals/A/decision');
    await press('Enter');
    http.expectOne('/api/proposals/A/decision').flush({ status: 'verified' });
    await fixture.whenStable();
    await flush([make('B')]);
    confirmWrites.set(false);
  });

  it('on the real CRM, Escape leaves the confirmation without writing', async () => {
    confirmWrites.set(true);
    await render([make('A')]);
    await press('a');
    await press('Escape');
    expect(page.querySelector('.confirm')).toBeNull();
    http.expectNone('/api/proposals/A/decision');
    confirmWrites.set(false);
  });

  it('E opens the fields for editing and sends nothing', async () => {
    await render([make('A')]);
    await press('e');
    expect(page.querySelector('input[aria-label="Name after approval"]')).toBeTruthy();
    http.expectNone('/api/proposals/A/decision');
  });

  it('R asks for a reason before anything is sent', async () => {
    await render([make('A')]);
    await press('r');
    expect(page.querySelector('textarea')).toBeTruthy();
    http.expectNone('/api/proposals/A/decision');
  });

  it('a shortcut never fires while typing, with a modifier key, or on a failed write', async () => {
    await render([make('A'), make('B')], [make('F', { status: 'failed', failure: 'Timeout.' })]);
    await press('a');
    http.expectNone('/api/proposals/F/decision');

    await press('j');
    await press('r');
    const reason = page.querySelector('textarea')!;
    await press('a', reason);
    await press('j', reason);
    expect(current()).toBe('Compte A');

    const withMeta = new KeyboardEvent('keydown', { key: 'a', metaKey: true, bubbles: true });
    document.body.dispatchEvent(withMeta);
    await fixture.whenStable();
    http.expectNone('/api/proposals/A/decision');
    // A reason is being typed: A does not approve behind it.
    await press('a');
    http.expectNone('/api/proposals/A/decision');
  });

  it('a retry refused because memory moved reloads the queue and says why: the proposal waits for approval again', async () => {
    await render([], [make('F', { status: 'failed', failure: 'Timeout.' })]);
    [...page.querySelectorAll('button')].find((b) => b.textContent?.includes('Try again'))!.click();
    http.expectOne('/api/proposals/F/execute').flush({ status: 'pending', error: 'Memory changed since this proposal was approved. Nothing was written.' }, { status: 409, statusText: 'Conflict' });
    await fixture.whenStable();
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Compte F: Memory changed since this proposal was approved.');
    await flush([make('F')]);
    expect(page.querySelector('.card')?.textContent).not.toContain('Write failed');
    expect([...page.querySelectorAll('button')].some((b) => b.textContent?.includes('Approve and write to the CRM'))).toBe(true);
  });

  it('says so when nothing is waiting', async () => {
    await render([]);
    expect(page.querySelector('h2')?.textContent).toBe('Nothing is waiting');
    expect(page.querySelector('.card')).toBeNull();
  });

  it('shows placeholders while loading and tells assistive technology', async () => {
    await render('never');
    expect(page.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Loading proposals');
    http.match(() => true);
  });

  it('a failed load explains itself and offers to try again', async () => {
    await render('error');
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('could not be loaded');
    [...page.querySelectorAll('button')].find((b) => b.textContent?.includes('Try again'))!.click();
    await flush([make('A')]);
    expect(current()).toBe('Compte A');
  });
});
