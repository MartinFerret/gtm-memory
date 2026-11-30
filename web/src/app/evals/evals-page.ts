import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EvalsSnapshot, KnownError, MemoryVariant, readSnapshot } from './evals-snapshot';

type State = { kind: 'loading' } | { kind: 'error'; reason: string } | { kind: 'ready'; snapshot: EvalsSnapshot };

const typeLabels: Record<string, string> = {
  decision_maker: 'Decision maker',
  next_step: 'Next step',
  budget: 'Budget',
  status: 'Status',
  objection: 'Objection',
  buying_reason: 'Buying reason',
  icp_attribute: 'Company attribute',
};

/** Four decimals, as in docs/metrics.md: 0.8316. */
export const figure = (value: number | null) => (value === null ? 'none' : value.toFixed(4));
const day = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));

/**
 * How well extraction and memory do on the synthetic cases, read from one static file made at
 * build time. Every figure is shown as it came out, next to its threshold and its margin.
 */
@Component({
  selector: 'app-evals-page',
  imports: [DatePipe, RouterLink],
  templateUrl: './evals-page.html',
  styleUrl: './evals-page.css',
})
export class EvalsPage {
  private readonly http = inject(HttpClient);
  protected readonly state = signal<State>({ kind: 'loading' });
  protected readonly figure = figure;
  protected readonly typeLabel = (type: string) => typeLabels[type] ?? type;

  private readonly snapshot = computed(() => {
    const s = this.state();
    return s.kind === 'ready' ? s.snapshot : null;
  });

  /** The two gated figures, each with its threshold, its margin and what one more error does to it. */
  protected readonly gates = computed(() => {
    const e = this.snapshot()?.extraction;
    if (!e) return [];
    const { replay, thresholds } = e;
    const axis = this.axis();
    const gate = (label: string, value: number, threshold: number, after: number, of: number, error: string) => ({
      label, value, threshold, margin: value - threshold, after,
      points: `${replay.points.found} of ${of}`,
      state: value < threshold ? ('fails' as const) : after < threshold ? ('tight' as const) : ('passes' as const),
      means: `One more ${error} fact of any type brings it to ${figure(after)} at best, ${after < threshold ? 'under' : 'still over'} the threshold.`,
      at: axis.at(value), thresholdAt: axis.at(threshold),
    });
    return [
      gate('Weighted precision', replay.weightedPrecision, thresholds.weightedPrecision, replay.precisionAfterOneMoreWrong, replay.points.found + replay.points.wrong, 'wrong'),
      gate('Weighted recall', replay.weightedRecall, thresholds.weightedRecall, replay.recallAfterOneMoreMissed, replay.points.found + replay.points.missed, 'missed'),
    ];
  });

  /** One axis for both figures, wide enough for every score and threshold shown, on steps of 0.05. */
  protected readonly axis = computed(() => {
    const e = this.snapshot()!.extraction;
    const values = [e.replay.weightedPrecision, e.replay.weightedRecall, e.thresholds.weightedPrecision, e.thresholds.weightedRecall];
    const min = Math.max(0, Math.floor((Math.min(...values) - 0.05) * 20) / 20);
    const max = Math.min(1, Math.ceil((Math.max(...values) + 0.05) * 20) / 20);
    return { min, max, at: (v: number) => `${(((v - min) / (max - min)) * 100).toFixed(2)}%` };
  });

  /** What a reader must know before trusting the figures. Each line is derived from the file. */
  protected readonly reading = computed(() => {
    const s = this.snapshot();
    if (!s) return [];
    const { thresholds, replay, live, gap } = s.extraction;
    const lines: string[] = [];
    if (thresholds.setAfterSeeingTheScore) {
      lines.push(`The thresholds (${thresholds.weightedPrecision} and ${thresholds.weightedRecall}) were set on ${day(thresholds.setOn)}, after the first replay, not before: they were read just under the score they gate.`);
    }
    if (live && (live.underPrecisionThreshold || live.underRecallThreshold)) {
      const which = live.underPrecisionThreshold && live.underRecallThreshold ? 'both thresholds' : live.underPrecisionThreshold ? 'the precision threshold' : 'the recall threshold';
      lines.push(`The run recorded live on ${day(live.ranAt)} is under ${which}: ${figure(live.weightedPrecision)} precision and ${figure(live.weightedRecall)} recall.`);
    }
    if (live && gap) {
      const facts = gap.facts.map((f) => {
        const n = Math.abs(f.foundInReplay - f.foundLive);
        return `${n === 1 ? 'one' : n} ${this.typeLabel(f.type).toLowerCase()}${n === 1 ? '' : 's'} (weight ${f.weight})`;
      });
      lines.push(`The gap between the live run and its replay comes from ${facts.join(' and ')}. ${gap.cause ?? 'Its cause has not been written down yet.'}`);
    }
    const tight = replay.precisionAfterOneMoreWrong < thresholds.weightedPrecision && replay.recallAfterOneMoreMissed < thresholds.weightedRecall;
    if (tight) {
      lines.push(`Both margins are one fact wide: one more wrong fact puts precision under ${thresholds.weightedPrecision}, one more missed fact puts recall under ${thresholds.weightedRecall}.`);
    }
    lines.push(`CI only imposes the ${s.memory.gatedCases} memory cases that involve no model. The ${s.memory.cases - s.memory.gatedCases} others are reported, not gated.`);
    return lines;
  });

  /** The type of fact with the lowest recall: the first place to look. */
  protected readonly weakest = computed(() => {
    const rows = (this.snapshot()?.extraction.replay.byType ?? []).filter((t) => t.recall !== null);
    return rows.length > 1 ? rows.reduce((low, t) => (t.recall! < low.recall! ? t : low)).type : null;
  });

  /** The cases of a design: those CI imposes first, then those that need a model's judgement. */
  protected groups(variant: MemoryVariant) {
    const gated = variant.results.filter((r) => !r.needsModel);
    const judged = variant.results.filter((r) => r.needsModel);
    const passed = (rs: typeof gated) => rs.filter((r) => r.passed).length;
    return { gated, judged, summary: `${passed(gated)} of ${gated.length} without a model, ${passed(judged)} of ${judged.length} needing judgement` };
  }
  protected failures(variant: MemoryVariant) {
    return variant.results.filter((r) => !r.passed);
  }

  /** A known error points to its issue, or to its ticket file at the commit the figures were built from. */
  protected issue(error: KnownError): { label: string; href: string | null } {
    const s = this.snapshot()!;
    if (/^https?:\/\//.test(error.issue)) return { label: `Issue #${error.issue.split('/').at(-1)}`, href: error.issue };
    const number = /(\d+)-[^/]*$/.exec(error.issue)?.[1];
    const href = s.repositoryUrl && s.commit ? `${s.repositoryUrl}/blob/${s.commit}/${error.issue}` : null;
    return { label: number ? `Ticket ${number}` : error.issue, href };
  }

  protected link(path: string): string | null {
    const s = this.snapshot()!;
    return s.repositoryUrl && s.commit ? `${s.repositoryUrl}/blob/${s.commit}/${path}` : null;
  }

  constructor() {
    this.load();
  }

  protected load(): void {
    this.state.set({ kind: 'loading' });
    // Read as text: when the file is absent the server answers with the page itself, which is not JSON.
    this.http.get('/evals-snapshot.json', { responseType: 'text' }).subscribe({
      next: (body) => {
        let raw: unknown;
        try {
          raw = JSON.parse(body);
        } catch {
          this.state.set({ kind: 'error', reason: 'The file is missing from this build.' });
          return;
        }
        const read = readSnapshot(raw);
        this.state.set('snapshot' in read ? { kind: 'ready', snapshot: read.snapshot } : { kind: 'error', reason: `The file cannot be read: ${read.problem}.` });
      },
      error: (e: HttpErrorResponse) =>
        this.state.set({ kind: 'error', reason: e.status === 404 ? 'The file is missing from this build.' : 'The file could not be loaded. Check that the server is running.' }),
    });
  }
}
