import { DatePipe } from '@angular/common';
import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Heading } from '../heading';
import { EvidenceItem } from '../proposals/evidence-item';
import { displayName, factKind, sourceLabel } from '../proposals/labels';
import { Citation } from '../proposals/proposals-api';
import { AccountFact, AccountSource, AccountsApi } from './accounts-api';

/** How many facts a source shows before the rest folds away. Facts that matter to a decision are never folded. */
const VISIBLE_PER_SOURCE = 4;
/** The kinds worth reading at a glance, in reading order. */
const HEADLINES = ['budget', 'next_step', 'decision_maker', 'status', 'has_website', 'sector'];

interface Line {
  fact: AccountFact;
  citation: Citation;
}

/** One account's memory as a case file: a timeline of sources, and what holds today read off it. */
@Component({
  selector: 'app-account-page',
  imports: [EvidenceItem, RouterLink, DatePipe],
  templateUrl: './account-page.html',
  styleUrl: './account-page.css',
})
export class AccountPage {
  private readonly api = inject(AccountsApi);
  private readonly heading = inject(Heading);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** From the route. */
  readonly id = input.required<string>();

  protected readonly account = rxResource({ params: () => this.id(), stream: ({ params }) => this.api.get(params) });
  /** Sources whose folded facts were asked for. */
  private readonly unfolded = signal<ReadonlySet<string>>(new Set());

  /** The account, once the server has answered. A resource in error has no value to read. */
  protected readonly loaded = computed(() => (this.account.hasValue() ? this.account.value() : null));

  protected readonly name = computed(() => {
    const a = this.loaded();
    return a ? displayName(a.name, a.synthetic) : '';
  });

  protected readonly shown = computed(() => {
    const a = this.loaded();
    return a && !a.hidden ? a : null;
  });

  /** Each source with the facts it shows and the number it keeps folded. */
  protected readonly timeline = computed(() =>
    (this.shown()?.sources ?? []).map((source) => {
      const lines = source.facts.map((fact) => ({ fact, citation: asCitation(fact, source) }));
      // Never folded: what a waiting proposal cites, what stopped being true, and what replaced it.
      const pinned = (l: Line) => l.fact.citedInPending > 0 || l.fact.endedAt !== null || l.fact.replaces.length > 0;
      const room = Math.max(0, VISIBLE_PER_SOURCE - lines.filter(pinned).length);
      const optional = lines.filter((l) => !pinned(l));
      const open = this.unfolded().has(source.id);
      const visible = new Set([...lines.filter(pinned), ...optional.slice(0, open ? optional.length : room)]);
      return { source, label: sourceTitle(source.kind), lines: lines.filter((l) => visible.has(l)), folded: lines.length - visible.size };
    }),
  );

  protected readonly counts = computed(() => {
    const facts = (this.shown()?.sources ?? []).flatMap((s) => s.facts);
    return { facts: facts.length, sources: this.shown()?.sources.length ?? 0, ended: facts.filter((f) => f.endedAt !== null).length };
  });

  /** What memory holds as true today, for the kinds worth a glance. Two values of one kind are both shown. */
  protected readonly today = computed(() =>
    (this.shown()?.sources ?? [])
      .flatMap((s) => s.facts)
      .filter((f) => f.endedAt === null && HEADLINES.includes(key(f)))
      .sort((a, b) => HEADLINES.indexOf(key(a)) - HEADLINES.indexOf(key(b)) || b.validFrom.localeCompare(a.validFrom))
      .map((f) => ({ id: f.id, kind: factKind(f), ...headline(f), since: f.validFrom })),
  );

  constructor() {
    // The header names the record once it is known, and forgets it when the page is left.
    effect(() => this.heading.record.set(this.name() || null));
    inject(DestroyRef).onDestroy(() => this.heading.record.set(null));
  }

  protected unfold(sourceId: string): void {
    this.unfolded.update((set) => new Set([...set, sourceId]));
  }

  /** Brings a fact into view and moves focus to it, unfolding its source if it was hidden. */
  protected jump(factId: string): void {
    const source = this.shown()?.sources.find((s) => s.facts.some((f) => f.id === factId));
    if (source) this.unfold(source.id);
    afterNextRender(
      () => {
        const target = this.host.nativeElement.querySelector<HTMLElement>(`#fact-${factId}`);
        target?.scrollIntoView?.({ block: 'center' });
        target?.focus();
      },
      { injector: this.injector },
    );
  }
}

const key = (f: AccountFact) => (f.type === 'icp_attribute' ? f.attribute : f.type);

const sourceTitle = (kind: string) => (kind === 'lead_record' ? 'Google Maps record' : sourceLabel(kind));

function asCitation(fact: AccountFact, source: AccountSource): Citation {
  return {
    role: 'supports', type: fact.type, attribute: fact.attribute, statement: fact.statement, authority: fact.authority, quote: fact.quote,
    speaker: fact.speaker, sourceKind: source.kind, sourceDate: source.date, confidence: fact.confidence, value: fact.value,
    context: fact.context, endedAt: fact.endedAt,
  };
}

/** The value in a few words, from the fact's typed value when it has one. Nothing is made up when it has not. */
function headline(f: AccountFact): { value: string; detail: string | null; due: string | null } {
  const v = f.value;
  if (f.type === 'budget' && typeof v['amount'] === 'number') {
    return { value: `${v['amount']}${typeof v['currency'] === 'string' ? ` ${v['currency']}` : ''}`, detail: null, due: null };
  }
  if (f.type === 'next_step' && typeof v['dueDate'] === 'string') return { value: f.statement, detail: null, due: v['dueDate'] };
  if (f.type === 'decision_maker' && typeof v['name'] === 'string') return { value: v['name'], detail: null, due: null };
  if (f.type === 'status' && typeof v['stage'] === 'string') return { value: v['stage'].replaceAll('_', ' '), detail: f.statement, due: null };
  return { value: f.statement, detail: null, due: null };
}
