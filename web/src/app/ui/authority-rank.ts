import { Component, computed, input } from '@angular/core';

const ranks: Record<string, { rank: number; label: string }> = {
  model_extraction: { rank: 1, label: 'read by the model' },
  third_party_data: { rank: 2, label: 'third-party data' },
  human_note: { rank: 3, label: 'your note' },
  crm_human_field: { rank: 4, label: 'typed in the CRM by a person' },
};

/** Where a fact's source stands among the four authority ranks. When two facts disagree, the higher rank wins. */
@Component({
  selector: 'app-authority-rank',
  template: `
    @if (known(); as k) {
      <span class="ladder" aria-hidden="true">
        @for (step of [1, 2, 3, 4]; track step) {
          <i [class.on]="step <= k.rank"></i>
        }
      </span>
      <span>Rank {{ k.rank }} of 4, {{ k.label }}</span>
    } @else {
      <span>{{ authority() === 'measured_outcome' ? 'Measured outcome' : authority() }}</span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      color: var(--ink-2);
      font-size: 0.8125rem;
    }
    .ladder {
      display: inline-flex;
      align-items: flex-end;
      gap: 2px;
      height: 0.875rem;
    }
    i {
      width: 4px;
      border-radius: 1px;
      background: var(--line-strong);
      opacity: 0.45;
    }
    i:nth-child(1) { height: 35%; }
    i:nth-child(2) { height: 57%; }
    i:nth-child(3) { height: 79%; }
    i:nth-child(4) { height: 100%; }
    i.on {
      background: var(--ink);
      opacity: 1;
    }
  `,
})
export class AuthorityRank {
  readonly authority = input.required<string>();
  protected readonly known = computed(() => ranks[this.authority()]);
}
