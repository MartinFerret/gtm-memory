import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NOW } from '../proposals/labels';
import { AccountSummary } from './accounts-api';
import { AccountsPage } from './accounts-page';

const treated = (id: string, name: string, over: Partial<AccountSummary> = {}): AccountSummary => ({
  id, name: `${name} (synthétique)`, synthetic: true, arm: 'treatment', factCount: 3, lastSource: { kind: 'lead_record', date: '2026-11-28' },
  pendingProposals: 0, lastActivity: '2026-11-29T10:00:00.000Z', ...over,
});
const holdout = (id: string, name: string): AccountSummary => ({
  id, name: `${name} (synthétique)`, synthetic: true, arm: 'holdout', factCount: null, lastSource: null, pendingProposals: null, lastActivity: '2026-11-28T10:00:00.000Z',
});
// As the server sends them: latest activity first.
const accounts = [
  treated('a', 'Boulangerie Durand', { factCount: 13, pendingProposals: 2, lastActivity: '2026-11-30T09:00:00.000Z' }),
  treated('b', 'Boulangerie du Marché', { pendingProposals: 1 }),
  holdout('c', 'Le Fournil de la Gare'),
  treated('d', 'Plomberie Lefèvre'),
];

describe('AccountsPage', () => {
  let fixture: ComponentFixture<AccountsPage>;
  let http: HttpTestingController;
  let page: HTMLElement;

  async function render(answer: AccountSummary[] | 'error' | 'never' = accounts) {
    await TestBed.configureTestingModule({
      imports: [AccountsPage],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), { provide: NOW, useValue: () => new Date('2026-11-30T10:00:00.000Z') }],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AccountsPage);
    page = fixture.nativeElement;
    await fixture.whenStable();
    if (answer === 'never') return;
    const request = http.expectOne('/api/accounts');
    if (answer === 'error') request.error(new ProgressEvent('error'));
    else request.flush(answer);
    await fixture.whenStable();
  }
  const rows = () => [...page.querySelectorAll('tbody tr')];
  const names = () => rows().map((r) => r.querySelector('a')?.textContent);
  async function search(text: string) {
    const input = page.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }
  async function pick(label: string) {
    const radio = [...page.querySelectorAll<HTMLLabelElement>('.arms label')].find((l) => l.textContent?.trim() === label)!.querySelector('input')!;
    radio.checked = true;
    radio.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }

  it('lists the accounts in the order the server gives: latest activity first, and says so', async () => {
    await render();
    expect(names()).toEqual(['Boulangerie Durand', 'Boulangerie du Marché', 'Le Fournil de la Gare', 'Plomberie Lefèvre']);
    expect([...page.querySelectorAll('thead th')].map((h) => h.textContent?.trim())).toEqual(['Account', 'Arm', 'Facts', 'Last source', 'Pending proposals', 'Last activity']);
    expect(page.querySelector('th[aria-sort]')?.textContent).toContain('Last activity');
  });

  it('a treated account shows its facts, last source, pending proposals and last activity; the name links to its page', async () => {
    await render();
    const cells = [...rows()[0]!.querySelectorAll('td')].map((c) => c.textContent?.replace(/\s+/g, ' ').trim());
    expect(cells).toEqual(['Treated', '13', 'Google Maps, 28 Nov 2026', '2', '1 h ago']);
    expect(rows()[0]!.querySelector('a')?.getAttribute('href')).toBe('/accounts/a');
    expect(rows()[0]!.querySelector('.badge.synthetic')?.textContent).toBe('synthetic');
  });

  it('a holdout account shows its arm and that its memory is hidden, and no number', async () => {
    await render();
    const cells = [...rows()[2]!.querySelectorAll('td')].map((c) => c.textContent?.trim());
    expect(cells).toEqual(['Holdout', 'Memory hidden', '2 days ago']);
  });

  it('searches by name, ignoring case and accents', async () => {
    await render();
    await search('marche');
    expect(names()).toEqual(['Boulangerie du Marché']);
    expect(page.querySelector('.tally')?.textContent).toBe('1 of 4 accounts');
    await search('BOULANGERIE');
    expect(names()).toEqual(['Boulangerie Durand', 'Boulangerie du Marché']);
  });

  it('filters by arm, alone or together with the search', async () => {
    await render();
    await pick('Holdout');
    expect(names()).toEqual(['Le Fournil de la Gare']);
    await pick('Treated');
    expect(names()).toEqual(['Boulangerie Durand', 'Boulangerie du Marché', 'Plomberie Lefèvre']);
    await search('plomb');
    expect(names()).toEqual(['Plomberie Lefèvre']);
  });

  it('says when nothing matches and offers the way back', async () => {
    await render();
    await search('zzz');
    expect(page.querySelector('table')).toBeNull();
    expect(page.querySelector('h2')?.textContent).toBe('No account matches');
    [...page.querySelectorAll('button')].find((b) => b.textContent?.includes('Show all accounts'))!.click();
    await fixture.whenStable();
    expect(rows()).toHaveLength(4);
  });

  it('says so when there is no account at all', async () => {
    await render([]);
    expect(page.querySelector('h2')?.textContent).toBe('No account yet');
  });

  it('shows placeholders while loading', async () => {
    await render('never');
    expect(page.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Loading accounts');
    http.expectOne('/api/accounts');
  });

  it('a failed load explains itself and offers to try again', async () => {
    await render('error');
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('could not be loaded');
    [...page.querySelectorAll('button')].find((b) => b.textContent?.includes('Try again'))!.click();
    http.expectOne('/api/accounts').flush(accounts);
    await fixture.whenStable();
    expect(rows()).toHaveLength(4);
  });
});
