import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of } from 'rxjs';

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

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; minimumPerArm: number; rows: ResultRow[] };

@Component({
  selector: 'app-results-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './results-page.html',
  styleUrl: './results-page.css',
})
export class ResultsPage {
  protected readonly state = toSignal(
    inject(HttpClient)
      .get<{ minimumPerArm: number; rows: ResultRow[] }>('/api/results')
      .pipe(
        map((r): State => ({ kind: 'ready', ...r })),
        catchError(() => of<State>({ kind: 'error' })),
      ),
    { initialValue: { kind: 'loading' } as State },
  );

  protected arms(row: ResultRow) {
    return [
      { label: 'With the system', counts: row.treatment },
      { label: 'Holdout', counts: row.holdout },
    ];
  }
}
