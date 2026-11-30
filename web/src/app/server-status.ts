import { HttpClient } from '@angular/common/http';
import { Service, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of } from 'rxjs';

export type Health =
  | { state: 'loading' }
  | { state: 'up'; environment: 'demo' | 'real'; simulatedCrm: boolean; confirmWrites: boolean }
  | { state: 'down' };

/** What the server says about itself: its environment, its CRM, and whether a write must be confirmed twice. */
@Service()
export class ServerStatus {
  readonly health = toSignal(
    inject(HttpClient)
      .get<{ environment: 'demo' | 'real'; crm?: 'hubspot' | 'simulated'; confirmWrites?: boolean }>('/api/health')
      .pipe(
        // A server that does not say is treated as the real CRM: asking once too often is the safe mistake.
        map((h): Health => ({ state: 'up', environment: h.environment, simulatedCrm: h.crm === 'simulated', confirmWrites: h.confirmWrites ?? true })),
        catchError(() => of<Health>({ state: 'down' })),
      ),
    { initialValue: { state: 'loading' } as Health },
  );

  /** The server decides. Until it has answered, a write is confirmed. */
  readonly confirmWrites = computed(() => {
    const h = this.health();
    return h.state === 'up' ? h.confirmWrites : true;
  });
}
