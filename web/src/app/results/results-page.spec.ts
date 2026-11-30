import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ResultsPage } from './results-page';

const counts = (accounts: number, replied: number) => ({ accounts, replied, meetings: 0, dealsAdvanced: 0, simulated: accounts });

describe('ResultsPage', () => {
  async function render(body: object) {
    await TestBed.configureTestingModule({ imports: [ResultsPage], providers: [provideHttpClient(), provideHttpClientTesting()] }).compileComponents();
    const fixture = TestBed.createComponent(ResultsPage);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController).expectOne('/api/results').flush(body);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows both arms as counts, with the reading of the sample above them', async () => {
    const page = await render({
      minimumPerArm: 30,
      canSimulate: false,
      rows: [{
        approach: { id: 'a1', segment: 'Boulangerie sans site', angle: 'Avis Google non exploités', channel: 'email' },
        windowDays: 7, treatment: counts(2, 1), holdout: counts(1, 0), enoughSample: false,
        reading: 'Sample too small to conclude: 2 treated and 1 holdout accounts measured, 30 needed in each arm. These outcomes are simulated.',
      }],
    });
    expect(page.querySelector('.reading')?.textContent).toContain('Sample too small to conclude');
    expect(page.querySelector('.reading')?.textContent).toContain('simulated');
    const rows = [...page.querySelectorAll('tbody tr')].map((r) => [...r.children].map((c) => c.textContent?.trim()));
    expect(rows).toEqual([
      ['With the system', '2', '1', '0', '0'],
      ['Holdout', '1', '0', '0', '0'],
    ]);
  });

  it('never shows a rate, a percentage or opens', async () => {
    const page = await render({
      minimumPerArm: 30,
      canSimulate: false,
      rows: [{ approach: { id: 'a1', segment: 's', angle: 'a', channel: 'email' }, windowDays: 7, treatment: counts(2, 1), holdout: counts(1, 0), enoughSample: false, reading: 'Sample too small to conclude.' }],
    });
    expect(page.textContent).not.toMatch(/%|rate|open/i);
  });

  it('offers the simulation only when the server says this is the demo', async () => {
    expect((await render({ minimumPerArm: 30, canSimulate: true, rows: [] })).querySelector('.demo button')).not.toBeNull();
    TestBed.resetTestingModule();
    expect((await render({ minimumPerArm: 30, canSimulate: false, rows: [] })).querySelector('.demo')).toBeNull();
  });

  it('leaves the page title to the shell and names each approach in a heading of its own', async () => {
    const page = await render({
      minimumPerArm: 30, canSimulate: false,
      rows: [{ approach: { id: 'a1', segment: 'Boulangerie sans site', angle: 'Horaires des fêtes', channel: 'phone' }, windowDays: 7, treatment: counts(2, 1), holdout: counts(1, 0), enoughSample: false, reading: 'Sample too small to conclude.' }],
    });
    expect(page.querySelector('h1')).toBeNull();
    expect(page.querySelector('section h2')?.textContent).toBe('Boulangerie sans site, Horaires des fêtes, by phone');
    expect(page.querySelector('section .window')?.textContent).toBe('after 7 days');
  });

  it('a failed load explains itself and offers to try again', async () => {
    await TestBed.configureTestingModule({ imports: [ResultsPage], providers: [provideHttpClient(), provideHttpClientTesting()] }).compileComponents();
    const fixture = TestBed.createComponent(ResultsPage);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('/api/results').error(new ProgressEvent('error'));
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('The results could not be loaded');
    page.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    http.expectOne('/api/results').flush({ minimumPerArm: 30, canSimulate: false, rows: [] });
    await fixture.whenStable();
    expect(page.textContent).toContain('No outcome has been measured yet');
  });

  it('says what to expect when nothing has been measured', async () => {
    const page = await render({ minimumPerArm: 30, canSimulate: false, rows: [] });
    expect(page.textContent).toContain('No outcome has been measured yet');
    expect(page.textContent).toContain('30 measured accounts');
  });
});
