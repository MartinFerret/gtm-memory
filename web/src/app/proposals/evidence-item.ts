import { DatePipe } from '@angular/common';
import { Component, computed, input, signal } from '@angular/core';
import { AuthorityRank } from '../ui/authority-rank';
import { factKind, percent, sourceLabel } from './labels';
import { Citation } from './proposals-api';

let nextId = 0;

/** One cited fact: what kind it is, the exact words when someone said it, where it comes from and how much that source weighs. */
@Component({
  selector: 'app-evidence-item',
  imports: [AuthorityRank, DatePipe],
  templateUrl: './evidence-item.html',
  styleUrl: './evidence-item.css',
})
export class EvidenceItem {
  readonly citation = input.required<Citation>();

  protected readonly open = signal(false);
  protected readonly panelId = `evidence-context-${nextId++}`;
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
