import { HttpClient } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { catchError, filter, map, of } from 'rxjs';
import { ProposalsStore } from './proposals/proposals-store';
import { ThemeStore } from './theme';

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
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly proposals = inject(ProposalsStore);
  protected readonly themes = inject(ThemeStore);

  protected readonly health = toSignal(
    inject(HttpClient)
      .get<{ environment: 'demo' | 'real'; crm?: 'hubspot' | 'simulated' }>('/api/health')
      .pipe(
        map((h): Health => ({ state: 'up', environment: h.environment, simulatedCrm: h.crm === 'simulated' })),
        catchError(() => of<Health>({ state: 'down' })),
      ),
    { initialValue: { state: 'loading' } as Health },
  );

  /** The page's heading, when the page leaves it to the shell. */
  protected readonly heading = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => {
        let leaf = this.route.snapshot;
        while (leaf.firstChild) leaf = leaf.firstChild;
        return (leaf.data['heading'] as string | undefined) ?? null;
      }),
    ),
    { initialValue: null },
  );

  protected readonly waiting = computed(() => this.proposals.proposals().length);

  constructor() {
    this.proposals.ensureLoaded();
  }
}
