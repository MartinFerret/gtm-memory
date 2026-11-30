import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { ProposalsStore } from './proposals/proposals-store';
import { ServerStatus } from './server-status';
import { ThemeStore } from './theme';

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

  protected readonly health = inject(ServerStatus).health;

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
