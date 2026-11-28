import { HttpClient } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterOutlet } from '@angular/router';
import { catchError, map, of } from 'rxjs';

type Health = { state: 'loading' } | { state: 'up'; environment: 'demo' | 'real' } | { state: 'down' };

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly health = toSignal(
    inject(HttpClient)
      .get<{ environment: 'demo' | 'real' }>('/api/health')
      .pipe(
        map((h): Health => ({ state: 'up', environment: h.environment })),
        catchError(() => of<Health>({ state: 'down' })),
      ),
    { initialValue: { state: 'loading' } as Health },
  );
}
