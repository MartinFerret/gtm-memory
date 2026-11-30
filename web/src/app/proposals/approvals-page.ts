import { Component, ElementRef, computed, inject, linkedSignal, signal, viewChild } from '@angular/core';
import { NOW, actionBadge, age, displayName, percent } from './labels';
import { ProposalDetail } from './proposal-detail';
import { DecisionResult, Proposal } from './proposals-api';
import { ProposalsStore } from './proposals-store';

/** The inbox: a queue of proposals on the left, the selected one laid out for a decision on the right. */
@Component({
  selector: 'app-approvals-page',
  imports: [ProposalDetail],
  templateUrl: './approvals-page.html',
  styleUrl: './approvals-page.css',
  host: { '(document:keydown)': 'onKey($event)' },
})
export class ApprovalsPage {
  protected readonly store = inject(ProposalsStore);
  private readonly now = inject(NOW);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly detail = viewChild(ProposalDetail);

  protected readonly proposals = this.store.proposals;
  protected readonly last = signal<string | null>(null);
  protected readonly skeletons = [1, 2, 3];

  /** Stays on the same proposal across reloads. Once it is decided, the one that took its place is selected. */
  protected readonly selectedId = linkedSignal<Proposal[], string | null>({
    source: this.proposals,
    computation: (list, previous) => {
      if (list.some((p) => p.id === previous?.value)) return previous!.value;
      const index = previous ? previous.source.findIndex((p) => p.id === previous.value) : 0;
      return list[Math.min(Math.max(index, 0), list.length - 1)]?.id ?? null;
    },
  });
  protected readonly selected = computed(() => this.proposals().find((p) => p.id === this.selectedId()) ?? null);
  protected readonly position = computed(() => {
    const index = this.proposals().findIndex((p) => p.id === this.selectedId());
    return index === -1 ? '' : `${index + 1} of ${this.proposals().length}`;
  });

  constructor() {
    this.store.ensureLoaded();
  }

  protected name = (p: Proposal) => displayName(p.accountName, p.synthetic);
  protected badge = (p: Proposal) => actionBadge(p.actionType);
  protected age = (p: Proposal) => age(p.createdAt, this.now());
  protected percent = percent;

  protected onDecided(proposal: Proposal, result: DecisionResult): void {
    const what = `${this.name(proposal)}:`;
    this.last.set(
      result.status === 'verified'
        ? `${what} written to the CRM and checked by reading it back.`
        : result.status === 'rejected'
          ? `${what} rejected. Nothing was written.`
          : `${what} approved, but the CRM does not hold it yet. ${result.reason ?? ''}`,
    );
    this.store.reload();
  }

  protected onReturned(proposal: Proposal, reason: string): void {
    this.last.set(`${this.name(proposal)}: ${reason}`);
    this.store.reload();
  }

  /** J and K move through the queue; A, E and R answer the selected proposal. Never while typing. */
  protected onKey(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest?.('input, textarea, select, [contenteditable]')) return;

    const key = event.key.toLowerCase();
    if (key === 'j' || key === 'k') {
      this.move(key === 'j' ? 1 : -1);
    } else if (key === 'a' || key === 'e' || key === 'r') {
      const detail = this.detail();
      if (!detail?.canDecide()) return;
      if (key === 'a') detail.approve();
      else if (key === 'e') detail.startEdit();
      else detail.startReject();
    } else {
      return;
    }
    event.preventDefault();
  }

  private move(step: number): void {
    const list = this.proposals();
    const index = list.findIndex((p) => p.id === this.selectedId());
    const next = list[index + step];
    if (!next) return;
    this.selectedId.set(next.id);
    this.host.nativeElement.querySelector(`[data-proposal="${next.id}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }
}
