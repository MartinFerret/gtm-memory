import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { ProposalCard } from './proposal-card';
import { DecisionResult, Proposal, ProposalsApi } from './proposals-api';

@Component({
  selector: 'app-approvals-page',
  imports: [ProposalCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="page-title">Waiting for your decision</h1>
    <p class="lede">Nothing below has been written anywhere. Each action reaches the CRM only when you approve it.</p>

    @if (last(); as message) {
      <p class="notice" role="status">{{ message }}</p>
    }

    @switch (state()) {
      @case ('loading') {
        <p>Loading…</p>
      }
      @case ('error') {
        <p role="alert">The proposals could not be loaded. Check that the server is running, then reload.</p>
      }
      @case ('ready') {
        @for (proposal of proposals(); track proposal.id) {
          <app-proposal-card [proposal]="proposal" (decided)="onDecided(proposal, $event)" />
        } @empty {
          <p class="empty">Nothing is waiting. New proposals appear here after a lead is qualified or a call is processed.</p>
        }
      }
    }
  `,
  styles: `
    .page-title {
      margin: 0;
      font-size: 1.75rem;
      line-height: 1.2;
    }
    .lede {
      margin: 0.5rem 0 2rem;
      color: var(--muted);
      max-width: 60ch;
    }
    .notice {
      margin: 0 0 1.5rem;
      padding: 0.625rem 0.875rem;
      border-left: 3px solid var(--approve);
      background: var(--approve-wash);
    }
    .empty {
      padding: 2rem 0;
      border-top: 2px solid var(--ink);
    }
  `,
})
export class ApprovalsPage {
  private readonly api = inject(ProposalsApi);

  protected readonly proposals = signal<Proposal[]>([]);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly last = signal<string | null>(null);

  constructor() {
    this.load();
  }

  protected onDecided(proposal: Proposal, result: DecisionResult): void {
    const what = `${proposal.accountName}:`;
    this.last.set(
      result.status === 'verified'
        ? `${what} written to the CRM and checked by reading it back.`
        : result.status === 'rejected'
          ? `${what} rejected. Nothing was written.`
          : `${what} approved, but the CRM does not hold it yet. ${result.reason ?? ''}`,
    );
    this.load();
  }

  private load(): void {
    forkJoin([this.api.list('failed'), this.api.list('pending')]).subscribe({
      next: ([failed, pending]) => {
        this.proposals.set([...failed, ...pending]);
        this.state.set('ready');
      },
      error: () => this.state.set('error'),
    });
  }
}
