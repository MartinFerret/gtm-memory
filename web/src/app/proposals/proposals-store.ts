import { Service, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { Proposal, ProposalsApi } from './proposals-api';

/** The proposals that need the operator: failed writes first, then the ones waiting. Shared by the queue and the navigation count. */
@Service()
export class ProposalsStore {
  private readonly api = inject(ProposalsApi);
  private requested = false;

  readonly proposals = signal<Proposal[]>([]);
  readonly state = signal<'loading' | 'ready' | 'error'>('loading');

  ensureLoaded(): void {
    if (!this.requested) this.reload();
  }

  reload(): void {
    this.requested = true;
    forkJoin([this.api.list('failed'), this.api.list('pending')]).subscribe({
      next: ([failed, pending]) => {
        this.proposals.set([...failed, ...pending]);
        this.state.set('ready');
      },
      error: () => this.state.set('error'),
    });
  }
}
