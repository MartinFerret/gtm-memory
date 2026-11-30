import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EvalsPage } from './evals-page';
import { EvalsSnapshot, readSnapshot } from './evals-snapshot';

const results = (failing: string[]) =>
  ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'J1', 'J2', 'J3', 'J4', 'J5', 'J6'].map((id) => ({
    id, needsModel: id.startsWith('J'), passed: !failing.includes(id), failures: failing.includes(id) ? ['a conflict was raised where sources agree'] : [],
  }));

/** The figures of the build of 30 November 2026. */
const snapshot: EvalsSnapshot = {
  version: 1,
  generatedAt: '2026-11-30T17:59:36.340Z',
  commit: '4e53a40381862219906d8855338ae9e385199694',
  repositoryUrl: 'https://example.test/gtm-memory',
  extraction: {
    model: 'openai/gpt-oss-20b', promptVersion: 'extract-facts/2', cases: 10, rejectedByProofCheck: 0,
    thresholds: { weightedPrecision: 0.85, weightedRecall: 0.83, setOn: '2026-11-28', setFrom: 'extraction-record-20261128T181659Z', setAfterSeeingTheScore: true },
    replay: {
      runId: 'extraction-replay-20261130T175935Z', ranAt: '2026-11-30T17:59:35Z', file: 'server/evals/extraction/recordings/',
      weightedPrecision: 79 / 92, weightedRecall: 79 / 95, points: { found: 79, wrong: 13, missed: 16 },
      precisionAfterOneMoreWrong: 79 / 93, recallAfterOneMoreMissed: 78 / 95,
      byType: [
        { type: 'decision_maker', weight: 3, found: 4, wrong: 1, missed: 1, precision: 0.8, recall: 0.8 },
        { type: 'next_step', weight: 3, found: 8, wrong: 1, missed: 0, precision: 8 / 9, recall: 1 },
        { type: 'status', weight: 2, found: 1, wrong: 1, missed: 4, precision: 0.5, recall: 0.2 },
      ],
    },
    live: {
      runId: 'extraction-record-20261128T181659Z', ranAt: '2026-11-28T18:16:59Z', file: 'server/evals/results/extraction-record-20261128T181659Z.json',
      weightedPrecision: 76 / 92, weightedRecall: 0.8, points: { found: 76, wrong: 16, missed: 19 }, underPrecisionThreshold: true, underRecallThreshold: true,
    },
    gap: { facts: [{ type: 'next_step', weight: 3, foundInReplay: 8, foundLive: 7 }], cause: 'After the live run, our date code was fixed. The model\'s answers are the same.', postmortem: 'docs/postmortems/2026-11-28-first-live-extraction-run.md' },
  },
  memory: {
    cases: 14, gatedCases: 8,
    replay: {
      runId: 'memory-all-replay-20261130T175936Z', ranAt: '2026-11-30T17:59:36Z',
      variants: [
        { name: 'explicit update step', shipped: true, passed: 13, cases: 14, results: results(['J5']) },
        { name: 'add-only, resolved at read time', shipped: false, passed: 9, cases: 14, results: results(['D4', 'D7', 'J1', 'J3', 'J4']) },
      ],
    },
    live: { runId: 'memory-all-record-20261128T181802Z', ranAt: '2026-11-28T18:18:02Z', file: 'server/evals/results/memory-all-record-20261128T181802Z.json', variants: [{ name: 'explicit update step', passed: 13, cases: 14 }, { name: 'add-only, resolved at read time', passed: 9, cases: 14 }] },
  },
  knownErrors: [
    { id: 'k01', area: 'extraction', status: 'open', title: 'A budget ceiling is read a second time as a status', quote: 'Pas plus de 1500 euros', detail: 'Returned a second time as a status.', issue: '.scratch/loop-v1/issues/09-budget-read-as-status.md' },
    { id: 'K1', area: 'memory', status: 'open', title: 'A later next step does not replace the one before it', quote: 'Envoyez-moi le devis vendredi', detail: 'Two current next steps.', issue: 'https://example.test/gtm-memory/issues/12' },
  ],
  actions: null,
};
const copy = (): EvalsSnapshot => JSON.parse(JSON.stringify(snapshot));

describe('EvalsPage', () => {
  let fixture: ComponentFixture<EvalsPage>;
  let http: HttpTestingController;
  let page: HTMLElement;

  async function render(answer: { body: string } | { status: number } | 'never' = { body: JSON.stringify(snapshot) }) {
    await TestBed.configureTestingModule({ imports: [EvalsPage], providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(EvalsPage);
    page = fixture.nativeElement;
    await fixture.whenStable();
    if (answer === 'never') return;
    const request = http.expectOne('/evals-snapshot.json');
    if ('body' in answer) request.flush(answer.body);
    else request.flush('not found', { status: answer.status, statusText: 'Error' });
    await fixture.whenStable();
  }
  const text = (selector: string) => page.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
  const all = (selector: string) => [...page.querySelectorAll(selector)].map((e) => e.textContent?.replace(/\s+/g, ' ').trim());
  const gate = (n: number) => page.querySelectorAll('.gate')[n]!;

  it('reads one static file and nothing else: no call to the server API', async () => {
    await render();
    http.verify();
    expect(text('.built')).toBe('Built on 30 Nov 2026, 17:59 UTC from commit 4e53a40');
  });

  it('shows each gated score as it is, with its threshold, its margin and its weighted points', async () => {
    await render();
    expect(gate(0).querySelector('.value')?.textContent).toBe('0.8587');
    expect([...gate(0).querySelectorAll('dd')].map((d) => d.textContent)).toEqual(['0.85', '+0.0087', '79 of 92']);
    expect(gate(1).querySelector('.value')?.textContent).toBe('0.8316');
    expect([...gate(1).querySelectorAll('dd')].map((d) => d.textContent)).toEqual(['0.83', '+0.0016', '79 of 95']);
  });

  it('says that both margins are one fact wide: one more wrong fact, one more missed fact', async () => {
    await render();
    expect(gate(0).querySelector('.means')?.textContent).toBe('One more wrong fact of any type brings it to 0.8495 at best, under the threshold.');
    expect(gate(1).querySelector('.means')?.textContent).toBe('One more missed fact of any type brings it to 0.8211 at best, under the threshold.');
    expect(all('.gate .label .badge')).toEqual(['Passes, one fact from failing', 'Passes, one fact from failing']);
    expect(page.textContent).toContain('Thresholds are never lowered to make CI pass.');
  });

  it('a score under its threshold is said to fail, with a negative margin', async () => {
    const s = copy();
    s.extraction.replay.weightedRecall = 78 / 95;
    await render({ body: JSON.stringify(s) });
    expect(gate(1).classList).toContain('fails');
    expect(gate(1).querySelector('.badge')?.textContent).toBe('Under the threshold');
    expect(gate(1).querySelector('.margin')?.textContent).toBe('−0.0089');
  });

  it('puts the replay next to the run recorded live, each with its date and its file, and says the live run is under both thresholds', async () => {
    await render();
    const rows = [...page.querySelectorAll('.runs tbody tr')];
    const cells = (row: Element) => [...row.querySelectorAll('td')].map((c) => c.textContent?.trim());
    expect(cells(rows[0]!)).toEqual(['0.8587', '0.8316', 'This is the run CI gates.']);
    expect(rows[0]!.querySelector('time')?.textContent).toBe('30 Nov 2026, 17:59 UTC');
    expect(rows[0]!.querySelector('.file')?.textContent).toBe('server/evals/extraction/recordings/');
    expect(cells(rows[1]!)).toEqual(['0.8261', '0.8000', 'Under both thresholds.']);
    expect(rows[1]!.querySelector('time')?.textContent).toBe('28 Nov 2026, 18:16 UTC');
    expect(rows[1]!.querySelector('.runline')?.textContent).toContain('run extraction-record-20261128T181659Z');
    expect(rows[1]!.querySelector('.file')?.textContent).toBe('server/evals/results/extraction-record-20261128T181659Z.json');
  });

  it('"How to read these numbers" comes before the figures and says the four things a reader must know', async () => {
    await render();
    const lines = all('.reading li');
    expect(text('.reading h2')).toBe('How to read these numbers');
    expect(lines).toEqual([
      'The thresholds (0.85 and 0.83) were set on 28 Nov 2026, after the first replay, not before: they were read just under the score they gate.',
      'The run recorded live on 28 Nov 2026 is under both thresholds: 0.8261 precision and 0.8000 recall.',
      'The gap between the live run and its replay comes from one next step (weight 3). After the live run, our date code was fixed. The model\'s answers are the same.',
      'Both margins are one fact wide: one more wrong fact puts precision under 0.85, one more missed fact puts recall under 0.83.',
      'CI only imposes the 8 memory cases that involve no model. The 6 others are reported, not gated.',
    ]);
    const reading = page.querySelector('.reading')!;
    expect(reading.compareDocumentPosition(page.querySelector('.gates')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a gap with no written cause says so instead of inventing one', async () => {
    const s = copy();
    s.extraction.gap!.cause = null;
    await render({ body: JSON.stringify(s) });
    expect(all('.reading li')[2]).toBe('The gap between the live run and its replay comes from one next step (weight 3). Its cause has not been written down yet.');
  });

  it('lists every type of fact with its weight and counts, and a missing ratio is never a zero', async () => {
    const s = copy();
    s.extraction.replay.byType[2]!.precision = null;
    await render({ body: JSON.stringify(s) });
    const rows = [...page.querySelectorAll('section[aria-labelledby="ex"] table:not(.runs) tbody tr')].map((r) => [...r.children].map((c) => c.textContent?.replace(/\s+/g, ' ').trim()));
    expect(rows).toEqual([
      ['Decision maker', '3', '4', '1', '1', '0.8000', '0.8000'],
      ['Next step', '3', '8', '1', '0', '0.8889', '1.0000'],
      ['Status lowest recall', '2', '1', '1', '4', 'none', '0.2000'],
    ]);
  });

  it('memory: both designs, one square per case, the failing case named, and what CI imposes', async () => {
    await render();
    expect(all('.variant .total')).toEqual(['13 of 14', '9 of 14']);
    expect(all('.variant .summary')).toEqual(['8 of 8 without a model, 5 of 6 needing judgement', '6 of 8 without a model, 3 of 6 needing judgement']);
    const first = page.querySelector('.variant')!;
    expect(first.querySelectorAll('.pips i').length).toBe(14);
    expect(first.querySelectorAll('.pips i.fail').length).toBe(1);
    expect(text('.variant .failure')).toBe('J5 fails: a conflict was raised where sources agree.');
    expect(page.textContent).toContain('the 8 cases that involve no model must all pass for the design that ships');
  });

  it('known errors show the words, their state, and a link to their ticket at the built commit or to their issue', async () => {
    await render();
    expect(all('.errors h3')).toEqual(['A budget ceiling is read a second time as a status', 'A later next step does not replace the one before it']);
    expect(all('.errors mark')).toEqual(['Pas plus de 1500 euros', 'Envoyez-moi le devis vendredi']);
    expect(all('.errors .badges .badge')).toEqual(['Extraction', 'Open, not fixed', 'Memory', 'Open, not fixed']);
    const links = [...page.querySelectorAll<HTMLAnchorElement>('.errors .meta a')].map((a) => [a.textContent, a.getAttribute('href')]);
    expect(links).toEqual([
      ['Ticket 09', 'https://example.test/gtm-memory/blob/4e53a40381862219906d8855338ae9e385199694/.scratch/loop-v1/issues/09-budget-read-as-status.md'],
      ['Issue #12', 'https://example.test/gtm-memory/issues/12'],
    ]);
  });

  it('without a known commit, a ticket is named by its path and is not a broken link', async () => {
    const s = copy();
    s.commit = null;
    await render({ body: JSON.stringify(s) });
    expect(text('.built')).toBe('Built on 30 Nov 2026, 17:59 UTC from an unknown commit');
    expect(page.querySelectorAll('.errors .meta a').length).toBe(1);
    expect(page.querySelector('.errors .meta')?.textContent).toContain('.scratch/loop-v1/issues/09-budget-read-as-status.md');
  });

  it('says that no action eval has been run', async () => {
    await render();
    expect(text('section[aria-labelledby="act"] .badge')).toBe('No run yet');
  });

  describe('when the snapshot is absent or malformed', () => {
    const noFigure = () => {
      expect(page.querySelector('.gate')).toBeNull();
      expect(page.querySelector('table')).toBeNull();
      expect(page.querySelector('.value')).toBeNull();
      expect(page.textContent).not.toMatch(/0\.0000|\b0 of\b/);
    };

    it('a missing file is an error that says what to run, with no figure at all', async () => {
      await render({ status: 404 });
      expect(text('[role="alert"] h2')).toBe('The eval figures are not available');
      expect(page.querySelector('[role="alert"]')?.textContent).toContain('The file is missing from this build.');
      expect(page.querySelector('[role="alert"]')?.textContent).toContain('pnpm evals:snapshot');
      noFigure();
    });

    it('the page served in place of a missing file is not taken for figures', async () => {
      await render({ body: '<!doctype html><html><body><app-root></app-root></body></html>' });
      expect(page.querySelector('[role="alert"]')?.textContent).toContain('The file is missing from this build.');
      noFigure();
    });

    it.each([
      ['an empty object', {}, 'its version is undefined, this screen reads version 1'],
      ['another version', { ...snapshot, version: 2 }, 'its version is 2, this screen reads version 1'],
      ['no extraction scores', { ...snapshot, extraction: { ...snapshot.extraction, replay: {} } }, 'the replayed extraction scores are missing'],
      ['a score that is not a number', { ...snapshot, extraction: { ...snapshot.extraction, replay: { ...snapshot.extraction.replay, weightedRecall: null } } }, 'the replayed extraction scores are missing'],
      ['no thresholds', { ...snapshot, extraction: { ...snapshot.extraction, thresholds: {} } }, 'the extraction thresholds are missing'],
      ['no memory results', { ...snapshot, memory: { ...snapshot.memory, replay: { variants: [] } } }, 'the memory results are missing'],
      ['no known errors list', { ...snapshot, knownErrors: undefined }, 'the known errors are missing'],
    ])('%s is an error that says what is wrong, never zeros', async (_name, body, problem) => {
      await render({ body: JSON.stringify(body) });
      expect(page.querySelector('[role="alert"]')?.textContent).toContain(`The file cannot be read: ${problem}.`);
      noFigure();
    });

    it('Try again reads the file again', async () => {
      await render({ status: 404 });
      page.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
      http.expectOne('/evals-snapshot.json').flush(JSON.stringify(snapshot));
      await fixture.whenStable();
      expect(page.querySelector('[role="alert"]')).toBeNull();
      expect(gate(0).querySelector('.value')?.textContent).toBe('0.8587');
    });
  });

  it('shows placeholders while loading and tells assistive technology', async () => {
    await render('never');
    expect(page.querySelector('[aria-busy="true"] [role="status"]')?.textContent).toContain('Loading the eval figures');
  });

  it('the reader accepts the snapshot the build writes', () => {
    expect('snapshot' in readSnapshot(copy())).toBe(true);
    expect(readSnapshot('nope')).toEqual({ problem: 'it is not a JSON object' });
  });
});
