import { DatePipe } from '@angular/common';
import { Component, computed, input, output, signal } from '@angular/core';
import { AuthorityRank } from '../ui/authority-rank';
import { factKind, percent, sourceLabel } from './labels';
import { Citation } from './proposals-api';

/** Another fact of the same account, as a link shows it. */
export interface FactLink {
  factId: string;
  statement: string;
  quote: string | null;
  sourceKind: string;
  sourceDate: string;
}

let nextId = 0;

/** One cited fact: what kind it is, the exact words when someone said it, where it comes from and how much that source weighs. */
@Component({
  selector: 'app-evidence-item',
  imports: [AuthorityRank, DatePipe],
  templateUrl: './evidence-item.html',
  styleUrl: './evidence-item.css',
  host: { '[class.ended]': 'ended()' },
})
export class EvidenceItem {
  readonly citation = input.required<Citation>();
  /** On a timeline the source is the heading above: the fact only offers to show its words in context. */
  readonly sourceChip = input(true);
  /** The fact that ended this one, when it is known. */
  readonly replacedBy = input<FactLink | null>(null);
  /** The facts this one ended. */
  readonly replaces = input<FactLink[]>([]);
  /** Proposals waiting for the operator that cite this fact. */
  readonly citedInPending = input(0);
  /** Asked to bring another fact into view. */
  readonly jump = output<string>();

  protected readonly open = signal(false);
  protected readonly panelId = `evidence-context-${nextId++}`;
  protected readonly ended = computed(() => this.citation().endedAt ?? null);
  protected readonly sourceOf = sourceLabel;
  /** How another fact is named in a link: its exact words when it has some. */
  protected readonly words = (fact: FactLink) => (fact.quote ? `«\u00a0${fact.quote}\u00a0»` : fact.statement);
  protected readonly kind = computed(() => factKind(this.citation()));
  protected readonly source = computed(() => sourceLabel(this.citation().sourceKind));

  /** A date the conversation only named in words ("mardi prochain"), resolved against the day it was said. */
  protected readonly due = computed(() => {
    const { dueDate, dueText } = this.citation().value;
    return typeof dueDate === 'string' ? { date: dueDate, said: typeof dueText === 'string' ? dueText : null } : null;
  });

  protected readonly confidence = computed(() => (this.citation().confidence < 1 ? percent(this.citation().confidence) : null));

  /** The segment around the quote, split so the quoted words can be highlighted in place. */
  protected readonly inContext = computed(() => {
    const { context, quote } = this.citation();
    if (!context || !quote) return null;
    const at = context.toLowerCase().indexOf(quote.toLowerCase());
    if (at === -1) return { before: context, quote: '', after: '' };
    return { before: context.slice(0, at), quote: context.slice(at, at + quote.length), after: context.slice(at + quote.length) };
  });
}
