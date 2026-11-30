import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { Heading } from './heading';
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
        const title = leaf.data['heading'] as string | undefined;
        return title ? { title, parent: (leaf.data['parent'] as string | undefined) ?? null } : null;
      }),
    ),
    { initialValue: null },
  );
  /** The record the page shows, named by the page itself once it has loaded. */
  protected readonly record = inject(Heading).record;

  protected readonly waiting = computed(() => this.proposals.proposals().length);

  constructor() {
    this.proposals.ensureLoaded();
  }
}
