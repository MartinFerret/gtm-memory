import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ServerStatus } from '../server-status';
import { ProposalDetail } from './proposal-detail';
import { DecisionResult, Proposal } from './proposals-api';

const proposal: Proposal = {
  id: 'p1',
  accountName: 'Boulangerie Test (synthétique)',
  synthetic: true,
  actionType: 'create_deal',
  status: 'pending',
  payload: { name: 'Boulangerie Test (synthétique)', amount: 1500 },
  preview: { before: null, after: { name: 'Boulangerie Test (synthétique)', amount: 1500, stage: 'first stage of the pipeline' } },
  approach: { segment: 'Boulangerie sans site', angle: 'Avis Google non exploités', channel: 'email' },
  createdAt: '2026-11-04T09:00:00.000Z',
  failure: null,
  lowestConfidence: 0.8,
  citations: [
    { role: 'supports', type: 'budget', attribute: 'budget', statement: 'Budget maximum de 1500 euros', authority: 'model_extraction', quote: 'Pas plus de 1500 euros', speaker: 'Mme Durand', sourceKind: 'call_transcript', sourceDate: '2026-11-03', confidence: 0.8, value: { amount: 1500 }, context: 'Pas plus de 1500 euros. Et de toute façon c\'est mon mari qui décide.' },
    { role: 'supports', type: 'next_step', attribute: 'next_step', statement: 'Rappel', authority: 'model_extraction', quote: 'Je vous rappelle mardi prochain', speaker: 'Martin', sourceKind: 'call_transcript', sourceDate: '2026-11-03', confidence: 1, value: { dueDate: '2026-11-10', dueText: 'mardi prochain' }, context: 'Entendu. Je vous rappelle mardi prochain.' },
    { role: 'supports', type: 'icp_attribute', attribute: 'has_website', statement: 'No website', authority: 'third_party_data', quote: null, speaker: null, sourceKind: 'lead_record', sourceDate: '2026-11-02', confidence: 1, value: { present: false }, context: null },
  ],
};

describe('ProposalDetail', () => {
  let fixture: ComponentFixture<ProposalDetail>;
  let http: HttpTestingController;
  let page: HTMLElement;
  let decisions: DecisionResult[];

  async function render(p: Proposal = proposal, crm: 'simulated' | 'real' = 'simulated') {
    await TestBed.configureTestingModule({
      imports: [ProposalDetail],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: ServerStatus, useValue: { confirmWrites: signal(crm === 'real') } }],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ProposalDetail);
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

  it('says in plain words what would happen, and to whom, with the synthetic marker as a badge', async () => {
    await render();
    const title = page.querySelector('h2')!;
    expect(title.textContent).toContain('Create the deal Boulangerie Test');
    expect(title.textContent).not.toContain('(synthétique)');
    expect(title.querySelector('.badge.synthetic')?.textContent).toBe('synthetic');
    expect(page.querySelector('.approach')?.textContent).toContain('Boulangerie sans site');
  });

  it('a real account carries no synthetic badge, and a proposal without an approach shows no approach line', async () => {
    await render({ ...proposal, accountName: 'Boulangerie Test', synthetic: false, approach: null });
    expect(page.querySelector('.badge.synthetic')).toBeNull();
    expect(page.querySelector('.approach')).toBeNull();
  });

  it('shows what the CRM holds now next to what it would hold after approval', async () => {
    await render();
    expect(page.querySelector('.record.now')?.textContent).toContain('does not exist in the CRM yet');
    const after = page.querySelector('.record.next')!;
    expect([...after.querySelectorAll('dt')].map((d) => d.textContent?.trim())).toEqual(['Name', 'Amount', 'Stage']);
    // The value written to the CRM is shown exactly, marker included.
    expect([...after.querySelectorAll('dd')].map((d) => d.textContent?.trim())).toEqual(['Boulangerie Test (synthétique)', '1500', 'first stage of the pipeline']);
  });

  it('an update shows the current values, field by field', async () => {
    await render({ ...proposal, preview: { before: { amount: 1200 }, after: { amount: 1500 } } });
    expect(page.querySelector('.record.now dd')?.textContent).toContain('1200');
  });

  it("shows the prospect's exact words in a quotation, with who said them, apart from structured data", async () => {
    await render();
    const quotes = [...page.querySelectorAll('blockquote')];
    expect(quotes).toHaveLength(2);
    expect(quotes[0]!.querySelector('mark')?.textContent).toBe('Pas plus de 1500 euros');
    expect(page.querySelectorAll('.who')[0]!.textContent).toContain('Mme Durand');
    expect([...page.querySelectorAll('.plain')].map((e) => e.textContent)).toEqual(['No website']);
  });

  it('names the kind of each cited fact, its source with its date, and its authority rank', async () => {
    await render();
    expect([...page.querySelectorAll('.kind')].map((k) => k.textContent)).toEqual(['Budget', 'Next step', 'Website']);
    const chips = [...page.querySelectorAll('.chip')].map((c) => c.textContent?.replace(/\s+/g, ' ').trim());
    expect(chips).toEqual(['Call, 3 Nov 2026', 'Call, 3 Nov 2026', 'Google Maps, 2 Nov 2026']);
    const ranks = [...page.querySelectorAll('app-authority-rank')].map((r) => r.textContent?.trim());
    expect(ranks).toEqual(['Rank 1 of 4, read by the model', 'Rank 1 of 4, read by the model', 'Rank 2 of 4, third-party data']);
  });

  it('a date comes from the data or is not shown; a confidence is shown only when the model was unsure', async () => {
    await render();
    const who = [...page.querySelectorAll('.who')].map((w) => w.textContent?.replace(/\s+/g, ' ').trim());
    expect(who).toEqual(['Mme Durand, model confidence 80%', 'Martin, due Tue 10 Nov 2026']);
  });

  it('a source opens on the words around the quote', async () => {
    await render();
    const chip = page.querySelector<HTMLButtonElement>('.chip')!;
    expect(chip.getAttribute('aria-expanded')).toBe('false');
    chip.click();
    await fixture.whenStable();
    expect(chip.getAttribute('aria-expanded')).toBe('true');
    const context = page.querySelector('#' + chip.getAttribute('aria-controls'))!;
    expect(context.textContent).toContain("c'est mon mari qui décide");
    expect(context.querySelector('mark')?.textContent).toBe('Pas plus de 1500 euros');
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
      editedPayload: { name: 'Boulangerie Test (synthétique)', amount: 1800 },
    });
  });

  it('rejecting is impossible without a reason', async () => {
    await render();
    await click('Reject');
    expect(button('Reject the proposal').disabled).toBe(true);

    await type('textarea', 'Already works with another agency.');
    expect(button('Reject the proposal').disabled).toBe(false);
    await click('Reject the proposal');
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

  it('Try again, clicked twice in a row, sends one retry: the button is off until the server answers', async () => {
    await render({ ...proposal, status: 'failed', failure: 'The CRM did not answer in time.' });
    const again = button('Try again');
    again.click();
    again.click();
    await fixture.whenStable();
    expect(again.disabled).toBe(true);
    again.click();
    expect(http.match('/api/proposals/p1/execute').length).toBe(1);
  });

  it('once a retry has failed, Try again works again, and each click is still one request', async () => {
    await render({ ...proposal, status: 'failed', failure: 'The CRM did not answer in time.' });
    await click('Try again');
    http.expectOne('/api/proposals/p1/execute').flush({ error: 'The CRM did not answer in time.' }, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();
    expect(button('Try again').disabled).toBe(false);
    await click('Try again');
    http.expectOne('/api/proposals/p1/execute').flush({ status: 'verified' });
    expect(decisions).toEqual([{ status: 'verified' }]);
  });

  it('what was typed for one proposal does not follow to the next', async () => {
    await render();
    await click('Reject');
    await type('textarea', 'Not a fit.');
    fixture.componentRef.setInput('proposal', { ...proposal, id: 'p2' });
    await fixture.whenStable();
    expect(page.querySelector('textarea')).toBeNull();
    expect(button('Approve and write to the CRM')).toBeTruthy();
  });

  describe('on the real CRM', () => {
    const press = async (key: string) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      (document.activeElement ?? document.body).dispatchEvent(event);
      await fixture.whenStable();
      return event;
    };

    it('approving first opens a confirmation that sums up the write, and sends nothing', async () => {
      await render(proposal, 'real');
      await click('Approve and write to the CRM');
      http.expectNone('/api/proposals/p1/decision');
      expect(page.querySelector('.confirm .summary')?.textContent).toBe('Create deal "Boulangerie Test", 3 fields in HubSpot');
      expect(document.activeElement?.textContent).toContain('Confirm and write');
    });

    it('Enter confirms and writes once', async () => {
      await render(proposal, 'real');
      await click('Approve and write to the CRM');
      const enter = await press('Enter');
      expect(enter.defaultPrevented).toBe(true);
      const request = http.expectOne('/api/proposals/p1/decision');
      expect(request.request.body).toEqual({ decision: 'approve' });
      await press('Enter');
      http.expectNone('/api/proposals/p1/decision');
      request.flush({ status: 'verified' });
      expect(decisions).toEqual([{ status: 'verified' }]);
    });

    it('Escape cancels, nothing is sent, and the three answers are back', async () => {
      await render(proposal, 'real');
      await click('Approve and write to the CRM');
      await press('Escape');
      http.expectNone('/api/proposals/p1/decision');
      expect(page.querySelector('.confirm')).toBeNull();
      expect(button('Approve and write to the CRM')).toBeTruthy();
    });

    it('the confirm button, clicked, writes; the cancel button does not', async () => {
      await render(proposal, 'real');
      await click('Approve and write to the CRM');
      await click('Cancel');
      http.expectNone('/api/proposals/p1/decision');
      await click('Approve and write to the CRM');
      await click('Confirm and write');
      http.expectOne('/api/proposals/p1/decision').flush({ status: 'verified' });
    });

    it('edited values go through the same confirmation, and the summary counts what will really be written', async () => {
      await render(proposal, 'real');
      await click('Edit');
      await type('input[aria-label="Amount after approval"]', '');
      await click('Approve with my changes');
      http.expectNone('/api/proposals/p1/decision');
      expect(page.querySelector('.confirm .summary')?.textContent).toBe('Create deal "Boulangerie Test", 2 fields in HubSpot');
      await click('Confirm and write');
      expect(http.expectOne('/api/proposals/p1/decision').request.body).toEqual({
        decision: 'approve',
        editedPayload: { name: 'Boulangerie Test (synthétique)', amount: null },
      });
    });

    it('a single field is counted in the singular', async () => {
      await render({ ...proposal, payload: { name: 'X' }, preview: { before: null, after: { name: 'X' } } }, 'real');
      await click('Approve and write to the CRM');
      expect(page.querySelector('.confirm .summary')?.textContent).toContain('1 field in HubSpot');
    });
  });

  it('a cited fact that stopped being true since the proposal was made is struck, with the day it ended', async () => {
    const stale = { ...proposal, citations: [{ ...proposal.citations[0]!, endedAt: '2026-11-17' }, proposal.citations[1]!] };
    await render(stale);
    const [first, second] = [...page.querySelectorAll('app-evidence-item')];
    expect(first!.classList).toContain('ended');
    expect(first!.querySelector('.ending')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('No longer true since 17 Nov 2026.');
    expect(second!.classList).not.toContain('ended');
  });

  it('a retry refused because memory moved is handed back with its reason, not shown as an error', async () => {
    await render({ ...proposal, status: 'failed', failure: 'The CRM did not answer in time.' });
    const returned: string[] = [];
    fixture.componentInstance.returned.subscribe((reason) => returned.push(reason));
    await click('Try again');
    http.expectOne('/api/proposals/p1/execute').flush({ status: 'pending', error: 'Memory changed since this proposal was approved.' }, { status: 409, statusText: 'Conflict' });
    await fixture.whenStable();
    expect(returned).toEqual(['Memory changed since this proposal was approved.']);
    expect(decisions).toEqual([]);
  });

  it('Enter does nothing when no confirmation is open', async () => {
    await render();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    http.expectNone('/api/proposals/p1/decision');
  });
});
