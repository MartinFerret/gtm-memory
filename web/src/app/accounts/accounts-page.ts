import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NOW, age, displayName, sourceLabel } from '../proposals/labels';
import { AccountSummary, AccountsApi } from './accounts-api';

type ArmFilter = 'all' | 'treatment' | 'holdout';

/** Every account the system knows, latest activity first, with a search by name and a filter by arm. */
@Component({
  selector: 'app-accounts-page',
  imports: [RouterLink, DatePipe],
  templateUrl: './accounts-page.html',
  styleUrl: './accounts-page.css',
})
export class AccountsPage {
  private readonly api = inject(AccountsApi);
  private readonly now = inject(NOW);

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly accounts = signal<AccountSummary[]>([]);
  protected readonly search = signal('');
  protected readonly arm = signal<ArmFilter>('all');
  protected readonly arms: { value: ArmFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'treatment', label: 'Treated' },
    { value: 'holdout', label: 'Holdout' },
  ];
  protected readonly skeletons = [1, 2, 3, 4, 5];

  /** The server sorts by latest activity. Filtering keeps that order. */
  protected readonly shown = computed(() => {
    const words = fold(this.search());
    const arm = this.arm();
    return this.accounts().filter((a) => (arm === 'all' || a.arm === arm) && fold(a.name).includes(words));
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.state.set('loading');
    this.api.list().subscribe({
      next: (accounts) => {
        this.accounts.set(accounts);
        this.state.set('ready');
      },
      error: () => this.state.set('error'),
    });
  }

  protected reset(): void {
    this.search.set('');
    this.arm.set('all');
  }

  protected name = (a: AccountSummary) => displayName(a.name, a.synthetic);
  protected source = sourceLabel;
  protected ago = (a: AccountSummary) => age(a.lastActivity, this.now());
}

/** Search ignores case and accents: "marche" finds "Marché". */
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
