import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

interface ArmCounts {
  accounts: number;
  replied: number;
  meetings: number;
  dealsAdvanced: number;
  simulated: number;
}

interface ResultRow {
  approach: { id: string; segment: string; angle: string; channel: string };
  windowDays: number;
  treatment: ArmCounts;
  holdout: ArmCounts;
  enoughSample: boolean;
  reading: string;
}

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; minimumPerArm: number; canSimulate: boolean; rows: ResultRow[] };

@Component({
  selector: 'app-results-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './results-page.html',
  styleUrl: './results-page.css',
})
export class ResultsPage {
  private readonly http = inject(HttpClient);
  protected readonly state = signal<State>({ kind: 'loading' });
  protected readonly simulating = signal(false);

  constructor() {
    this.load();
  }

  protected arms(row: ResultRow) {
    return [
      { label: 'With the system', counts: row.treatment },
      { label: 'Holdout', counts: row.holdout },
    ];
  }

  /** Demo only: the server refuses this anywhere else. */
  protected simulateWeek(): void {
    this.simulating.set(true);
    this.http.post('/api/demo/simulate-week', {}).subscribe({
      next: () => {
        this.simulating.set(false);
        this.load();
      },
      error: () => this.simulating.set(false),
    });
  }

  protected load(): void {
    this.state.set({ kind: 'loading' });
    this.http.get<{ minimumPerArm: number; canSimulate: boolean; rows: ResultRow[] }>('/api/results').subscribe({
      next: (r) => this.state.set({ kind: 'ready', ...r }),
      error: () => this.state.set({ kind: 'error' }),
    });
  }
}
