import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ProposalCard } from './proposal-card';
import { DecisionResult, Proposal } from './proposals-api';

const proposal: Proposal = {
  id: 'p1',
  accountName: 'Boulangerie synthétique',
  actionType: 'create_deal',
  status: 'pending',
  payload: { name: 'Boulangerie synthétique', amount: 1500 },
  preview: { before: null, after: { name: 'Boulangerie synthétique', amount: 1500, stage: 'first stage of the pipeline' } },
  approach: { segment: 'Boulangerie sans site', angle: 'Avis Google non exploités', channel: 'email' },
  createdAt: '2026-11-04T09:00:00.000Z',
  failure: null,
  citations: [
    { role: 'supports', type: 'budget', attribute: 'budget', statement: 'Budget maximum de 1500 euros', authority: 'model_extraction', quote: 'Pas plus de 1500 euros', speaker: 'Mme Durand', sourceKind: 'call_transcript', sourceDate: '2026-11-03' },
    { role: 'supports', type: 'icp_attribute', attribute: 'has_website', statement: 'No website', authority: 'third_party_data', quote: null, speaker: null, sourceKind: 'lead_record', sourceDate: '2026-11-02' },
  ],
};

describe('ProposalCard', () => {
  let fixture: ComponentFixture<ProposalCard>;
  let http: HttpTestingController;
  let page: HTMLElement;
  let decisions: DecisionResult[];

  async function render(p: Proposal = proposal) {
    await TestBed.configureTestingModule({ imports: [ProposalCard], providers: [provideHttpClient(), provideHttpClientTesting()] }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ProposalCard);
    fixture.componentRef.setInput('proposal', p);
    decisions = [];
    fixture.componentInstance.decided.subscribe((d) => decisions.push(d));
    await fixture.whenStable();
    page = fixture.nativeElement;
  }

  const button = (label: string) => [...page.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(label))!;
  async function click(label: string) {
    button(label).click();
    await fixture.whenStable();
  }
  async function type(selector: string, value: string) {
    const field = page.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  it('says in plain words what would happen, and to whom', async () => {
    await render();
    expect(page.querySelector('h2')?.textContent).toContain('Create the deal Boulangerie synthétique');
    expect(page.textContent).toContain('Boulangerie sans site');
  });

  it('shows what the CRM holds now next to what it would hold after approval', async () => {
    await render();
    const amount = [...page.querySelectorAll('tbody tr')].find((r) => r.textContent?.includes('Amount'))!;
    expect(amount.querySelector('.before')?.textContent).toContain('does not exist');
    expect(amount.querySelector('.after')?.textContent).toContain('1500');
  });

  it('lists fields in a fixed, readable order', async () => {
    await render({ ...proposal, preview: { before: null, after: { stage: 'first', amount: 1500, name: 'X' } } });
    expect([...page.querySelectorAll('tbody th')].map((th) => th.textContent?.trim())).toEqual(['Name', 'Amount', 'Stage']);
  });

  it("shows the prospect's exact words with who said them and when, apart from structured data", async () => {
    await render();
    const quote = page.querySelector('blockquote')!;
    expect(quote.textContent).toContain('Pas plus de 1500 euros');
    expect(quote.textContent).toContain('Mme Durand, 2026-11-03');
    expect(page.querySelectorAll('blockquote')).toHaveLength(1);
    expect(page.textContent).toContain('Google Maps record');
  });

  it('names the kind of each cited fact', async () => {
    await render();
    expect([...page.querySelectorAll('.kind')].map((k) => k.textContent)).toEqual(['Budget', 'Website']);
  });

  it('approving sends the decision and reports the result', async () => {
    await render();
    await click('Approve');
    const request = http.expectOne('/api/proposals/p1/decision');
    expect(request.request.body).toEqual({ decision: 'approve' });
    request.flush({ status: 'verified' });
    expect(decisions).toEqual([{ status: 'verified' }]);
  });

  it('an edited amount is sent as a number, next to the untouched fields', async () => {
    await render();
    await click('Edit');
    await type('input[aria-label="Amount after approval"]', '1800');
    await click('Approve with my changes');
    expect(http.expectOne('/api/proposals/p1/decision').request.body).toEqual({
      decision: 'approve',
      editedPayload: { name: 'Boulangerie synthétique', amount: 1800 },
    });
  });

  it('rejecting is impossible without a reason', async () => {
    await render();
    await click('Reject…');
    expect(button('Reject').disabled).toBe(true);

    await type('textarea', 'Already works with another agency.');
    expect(button('Reject').disabled).toBe(false);
    await click('Reject');
    expect(http.expectOne('/api/proposals/p1/decision').request.body).toEqual({ decision: 'reject', reason: 'Already works with another agency.' });
  });

  it('a server refusal is shown in its own words, and no decision is reported', async () => {
    await render();
    await click('Approve');
    http.expectOne('/api/proposals/p1/decision').flush({ error: 'This proposal is already rejected. A decision cannot be changed.' }, { status: 409, statusText: 'Conflict' });
    await fixture.whenStable();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('already rejected');
    expect(decisions).toEqual([]);
  });

  it('a failed write shows why and offers to try again', async () => {
    await render({ ...proposal, status: 'failed', failure: 'The CRM did not answer in time.' });
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('The CRM did not answer in time.');
    await click('Try again');
    http.expectOne('/api/proposals/p1/execute').flush({ status: 'verified' });
    expect(decisions).toEqual([{ status: 'verified' }]);
  });
});
