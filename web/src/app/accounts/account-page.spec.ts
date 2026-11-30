import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Heading } from '../heading';
import { AccountPage } from './account-page';
import { AccountDetail, AccountFact } from './accounts-api';

const fact = (id: string, over: Partial<AccountFact>): AccountFact => ({
  id, type: 'icp_attribute', attribute: 'sector', statement: 'Boulangerie', value: { text: 'Boulangerie' }, quote: null, speaker: null,
  authority: 'model_extraction', confidence: 1, context: null, validFrom: '2026-11-03', endedAt: null, replacedBy: null, replaces: [], citedInPending: 0, ...over,
});
const said = (id: string, type: string, quote: string, over: Partial<AccountFact> = {}) =>
  fact(id, { type, attribute: type, statement: quote, quote, speaker: 'Mme Durand', context: `${quote}. Et voilà.`, value: { text: quote }, ...over });

const oldBudget = said('b1', 'budget', 'Pas plus de 1500 euros', {
  value: { amount: 1500, currency: 'EUR' }, endedAt: '2026-11-17',
  replacedBy: { factId: 'b2', statement: '2000 euros', quote: '2000 euros', sourceKind: 'call_transcript', sourceDate: '2026-11-17' },
});
const newBudget = said('b2', 'budget', '2000 euros', {
  validFrom: '2026-11-17', value: { amount: 2000, currency: 'EUR' }, citedInPending: 1,
  replaces: [{ factId: 'b1', statement: 'Pas plus de 1500 euros', quote: 'Pas plus de 1500 euros', sourceKind: 'call_transcript', sourceDate: '2026-11-03' }],
});
const extras = ['company_size', 'online_presence', 'current_tools', 'location', 'has_website'].map((attribute, i) =>
  said(`x${i}`, 'icp_attribute', `détail ${i}`, { attribute }),
);

const durand: AccountDetail = {
  id: 'a1', name: 'Boulangerie Durand (synthétique)', synthetic: true, arm: 'treatment', hidden: false, pendingProposals: 2,
  sources: [
    { id: 's3', kind: 'lead_record', date: '2026-11-28', facts: [fact('m1', { authority: 'third_party_data', validFrom: '2026-11-28', citedInPending: 2 })] },
    { id: 's2', kind: 'call_transcript', date: '2026-11-17', facts: [newBudget, said('n2', 'next_step', 'Envoyez-moi le devis vendredi', { validFrom: '2026-11-17', value: { dueDate: '2026-11-20', dueText: 'vendredi' } })] },
    {
      id: 's1', kind: 'call_transcript', date: '2026-11-03',
      facts: [oldBudget, said('d1', 'decision_maker', "c'est mon mari, Gérard, qui décide", { value: { name: 'Gérard' } }), said('n1', 'next_step', 'Je vous rappelle mardi prochain', { value: { dueDate: '2026-11-10' } }), ...extras],
    },
  ],
};

describe('AccountPage', () => {
  let fixture: ComponentFixture<AccountPage>;
  let http: HttpTestingController;
  let page: HTMLElement;

  async function render(answer: AccountDetail | 'missing' | 'never' = durand) {
    await TestBed.configureTestingModule({ imports: [AccountPage], providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AccountPage);
    fixture.componentRef.setInput('id', 'a1');
    page = fixture.nativeElement;
    // A resource keeps the app unstable until it has its answer: trigger it, answer, then wait.
    TestBed.tick();
    if (answer === 'never') return;
    const request = http.expectOne('/api/accounts/a1');
    if (answer === 'missing') request.flush({ error: 'No such account.' }, { status: 404, statusText: 'Not Found' });
    else request.flush(answer);
    await fixture.whenStable();
  }
  /** The text as read, one space between the pieces: block elements carry no whitespace between them in the DOM. */
  const text = (el: Element | null | undefined) => {
    if (!el) return undefined;
    const pieces: string[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) pieces.push(walker.currentNode.textContent ?? '');
    return pieces.join(' ').replace(/\s+/g, ' ').replace(/ ([.,])/g, '$1').trim();
  };
  const line = (id: string) => page.querySelector(`#fact-${id}`);

  it('names the account with its markers as badges, and counts what the record holds', async () => {
    await render();
    expect(text(page.querySelector('h2'))).toBe('Boulangerie Durand synthetic Treated account');
    expect(text(page.querySelector('.sub'))).toBe('11 facts from 3 sources. 1 is no longer true and stays on the record.');
    expect(TestBed.inject(Heading).record()).toBe('Boulangerie Durand');
  });

  it('lays the memory out as a timeline of sources, newest first, each with its date', async () => {
    await render();
    expect([...page.querySelectorAll('.event > header')].map(text)).toEqual(['Google Maps record 28 Nov 2026', 'Call 17 Nov 2026', 'Call 3 Nov 2026']);
  });

  it('a fact that is no longer true stays on the timeline, struck, with the day it ended and what replaced it', async () => {
    await render();
    const ended = line('b1')!.querySelector('app-evidence-item')!;
    expect(ended.classList).toContain('ended');
    expect(ended.querySelector('mark')?.textContent).toBe('Pas plus de 1500 euros');
    expect(text(ended.querySelector('.ending'))).toBe('No longer true since 17 Nov 2026. Replaced by « 2000 euros », call of 17 Nov 2026.');
    // A fact that still holds is not struck.
    expect(line('d1')!.querySelector('app-evidence-item')!.classList).not.toContain('ended');
    expect(line('d1')!.querySelector('.ending')).toBeNull();
  });

  it('the fact that replaced it says what it replaces, and each link brings the other into view', async () => {
    await render();
    expect(text(line('b2')!.querySelector('.note'))).toBe('Replaces « Pas plus de 1500 euros » of 3 Nov 2026');
    line('b1')!.querySelector<HTMLAnchorElement>('.ending a')!.click();
    await fixture.whenStable();
    expect(document.activeElement?.id || page.querySelector(':focus')?.id).toBe('fact-b2');
  });

  it('says which facts a waiting proposal cites', async () => {
    await render();
    expect(text(line('m1')!.querySelector('.cited'))).toBe('Cited in 2 proposals waiting');
    expect(text(line('b2')!.querySelector('.cited'))).toBe('Cited in 1 proposal waiting');
    expect(line('d1')!.querySelector('.cited')).toBeNull();
  });

  it('folds the facts beyond four per source behind a button, never the ended, replacing or cited ones', async () => {
    await render();
    const oldCall = page.querySelectorAll('.event')[2]!;
    expect(oldCall.querySelectorAll('.facts > li')).toHaveLength(4);
    expect(line('b1')).toBeTruthy();
    const more = oldCall.querySelector<HTMLButtonElement>('.more')!;
    expect(text(more)).toBe('Show 4 more facts');
    more.click();
    await fixture.whenStable();
    expect(oldCall.querySelectorAll('.facts > li')).toHaveLength(8);
    expect(oldCall.querySelector('.more')).toBeNull();
    // A source with few facts has nothing to fold.
    expect(page.querySelectorAll('.event')[1]!.querySelector('.more')).toBeNull();
  });

  it('a quoted fact opens on the words around it; the source is the heading, not a chip on every line', async () => {
    await render();
    const chip = line('d1')!.querySelector<HTMLButtonElement>('.chip')!;
    expect(text(chip)).toBe('In context');
    chip.click();
    await fixture.whenStable();
    expect(text(line('d1')!.querySelector('.context .segment'))).toContain('Et voilà');
    expect(line('m1')!.querySelector('.chip')).toBeNull();
  });

  it('sums up what holds today from typed values, and shows two values of one kind when memory holds two', async () => {
    await render();
    const today = [...page.querySelectorAll('.now dl > div')].map(text);
    expect(today).toEqual([
      'Budget 2000 EUR since 17 Nov 2026',
      'Next step Envoyez-moi le devis vendredi due Fri 20 Nov 2026 since 17 Nov 2026',
      'Next step Je vous rappelle mardi prochain due Tue 10 Nov 2026 since 3 Nov 2026',
      'Decision maker Gérard since 3 Nov 2026',
      'Website détail 4 since 3 Nov 2026',
      'Sector Boulangerie since 28 Nov 2026',
    ]);
    expect(text(page.querySelector('.now'))).not.toContain('1500');
  });

  it('links to the proposals waiting about this account', async () => {
    await render();
    const waiting = page.querySelectorAll('.now .panel')[1]!;
    expect(text(waiting)).toBe('Waiting for you 2 proposals about this account wait for your decision.');
    expect(waiting.querySelector('a')?.getAttribute('href')).toBe('/');
  });

  it('a holdout account shows the reason its memory is hidden, and nothing else', async () => {
    await render({ id: 'a1', name: 'Le Fournil de la Gare (synthétique)', synthetic: true, arm: 'holdout', hidden: true });
    expect(text(page.querySelector('h2'))).toBe('Le Fournil de la Gare synthetic Holdout account');
    expect(text(page.querySelector('.withheld'))).toBe("Memory hidden: this account is in the holdout group, used to measure the system's effect.");
    expect(page.querySelector('.timeline')).toBeNull();
    expect(page.querySelector('.now')).toBeNull();
    expect(page.querySelector('app-evidence-item')).toBeNull();
  });

  it('a treated account with no fact yet says so', async () => {
    await render({ ...durand, pendingProposals: 0, sources: [] } as AccountDetail);
    expect(text(page.querySelector('.state h3'))).toBe('Nothing is known about this account yet');
    expect(text(page.querySelectorAll('.now .panel')[1])).toContain('No proposal about this account is waiting.');
  });

  it('shows placeholders while loading', async () => {
    await render('never');
    expect(page.querySelector('[aria-busy="true"]')).toBeTruthy();
    http.expectOne('/api/accounts/a1');
  });

  it('an account that cannot be loaded says so and offers the way back', async () => {
    await render('missing');
    expect(text(page.querySelector('[role="alert"] h2'))).toBe('This account could not be loaded');
    expect(page.querySelector('[role="alert"] a')?.getAttribute('href')).toBe('/accounts');
  });
});
