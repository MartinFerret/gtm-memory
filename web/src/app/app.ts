import { HttpClient } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { catchError, map, of } from 'rxjs';

type Health =
  | { state: 'loading' }
  | { state: 'up'; environment: 'demo' | 'real'; simulatedCrm: boolean }
  | { state: 'down' };

@Component({
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly health = toSignal(
    inject(HttpClient)
      .get<{ environment: 'demo' | 'real'; crm?: 'hubspot' | 'simulated' }>('/api/health')
      .pipe(
        map((h): Health => ({ state: 'up', environment: h.environment, simulatedCrm: h.crm === 'simulated' })),
        catchError(() => of<Health>({ state: 'down' })),
      ),
    { initialValue: { state: 'loading' } as Health },
  );
}
