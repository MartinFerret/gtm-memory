import { DOCUMENT, Service, inject, signal } from '@angular/core';

export type Theme = 'light' | 'dark';
const KEY = 'gtm-memory.theme';

/** Light or dark. Follows the system until the operator picks one; the choice is remembered on this device. */
@Service()
export class ThemeStore {
  private readonly document = inject(DOCUMENT);
  private readonly view = this.document.defaultView;

  readonly theme = signal<Theme>(this.initial());

  constructor() {
    const stored = this.stored();
    if (stored) this.document.documentElement.dataset['theme'] = stored;
  }

  toggle(): void {
    const next: Theme = this.theme() === 'dark' ? 'light' : 'dark';
    this.theme.set(next);
    this.document.documentElement.dataset['theme'] = next;
    try {
      this.view?.localStorage.setItem(KEY, next);
    } catch {
      // Private browsing: the choice lasts for this visit only.
    }
  }

  private stored(): Theme | null {
    try {
      const value = this.view?.localStorage.getItem(KEY);
      return value === 'light' || value === 'dark' ? value : null;
    } catch {
      return null;
    }
  }

  private initial(): Theme {
    return this.stored() ?? (this.view?.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  }
}
