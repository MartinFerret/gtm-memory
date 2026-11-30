import { Service, signal } from '@angular/core';

/** The name of the record a page shows, for the header: "Accounts / Boulangerie Durand". */
@Service()
export class Heading {
  readonly record = signal<string | null>(null);
}
