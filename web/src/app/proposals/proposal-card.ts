import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { DecisionResult, Proposal, ProposalsApi } from './proposals-api';

const actionTitles: Record<string, string> = {
  create_company: 'Create the company',
  create_deal: 'Create the deal',
};
const fieldLabels: Record<string, string> = {
  name: 'Name',
  domain: 'Website domain',
  phone: 'Phone',
  city: 'City',
  amount: 'Amount',
  stage: 'Stage',
};
const origins: Record<string, string> = {
  model_extraction: 'Read from the conversation',
  third_party_data: 'Google Maps record',
  human_note: 'Your note',
  crm_human_field: 'CRM field',
  measured_outcome: 'Measured outcome',
};

const kinds: Record<string, string> = {
  budget: 'Budget',
  next_step: 'Next step',
  status: 'Status',
  decision_maker: 'Decision maker',
  objection: 'Objection',
  buying_reason: 'Reason to buy',
  sector: 'Sector',
  has_website: 'Website',
  location: 'Location',
  company_size: 'Size',
  online_presence: 'Online presence',
  current_tools: 'Current tools',
};

type Mode = 'idle' | 'editing' | 'rejecting';

@Component({
  selector: 'app-proposal-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './proposal-card.html',
  styleUrl: './proposal-card.css',
})
export class ProposalCard {
  private readonly api = inject(ProposalsApi);

  readonly proposal = input.required<Proposal>();
  /** Emitted once the server has recorded the decision. */
  readonly decided = output<DecisionResult>();

  protected readonly mode = signal<Mode>('idle');
  protected readonly sending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly reason = signal('');
  protected readonly edits = signal<Record<string, string>>({});

  protected readonly title = computed(() => `${actionTitles[this.proposal().actionType] ?? this.proposal().actionType} ${this.proposal().accountName}`);

  /** One row per field the action would set: what the CRM holds now, and after approval. */
  protected readonly rows = computed(() => {
    const { before, after } = this.proposal().preview;
    const editable = this.proposal().payload;
    // Fields in the order a person reads a record, not the order the database returns them.
    const order = Object.keys(fieldLabels);
    const rank = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
    return Object.keys(after)
      .sort((a, b) => rank(a) - rank(b))
      .map((key) => ({
      key,
      label: fieldLabels[key] ?? key,
      before: before ? this.show(before[key]) : null,
      after: this.show(after[key]),
      editable: key in editable,
    }));
  });

  protected readonly canReject = computed(() => this.reason().trim().length > 0);

  /** What kind of fact a citation is, so two facts with similar words are told apart. */
  protected kind(c: { type: string; attribute: string; role: string }): string {
    if (c.type === 'approach_outcome') return c.role === 'evidence_for' ? 'Past outcome, for' : 'Past outcome, against';
    return kinds[c.type === 'icp_attribute' ? c.attribute : c.type] ?? c.type;
  }

  protected origin(authority: string): string {
    return origins[authority] ?? authority;
  }

  protected show(value: unknown): string {
    return value === null || value === undefined || value === '' ? 'empty' : String(value);
  }

  protected edit(key: string, value: string): void {
    this.edits.update((e) => ({ ...e, [key]: value }));
  }

  protected approve(): void {
    const edits = this.edits();
    const original = this.proposal().payload;
    const changed = Object.keys(edits).filter((k) => edits[k] !== this.raw(original[k]));
    const edited = changed.length
      ? { ...original, ...Object.fromEntries(changed.map((k) => [k, this.parse(edits[k]!, original[k])])) }
      : undefined;
    this.send(this.api.approve(this.proposal().id, edited));
  }

  protected reject(): void {
    if (this.canReject()) this.send(this.api.reject(this.proposal().id, this.reason().trim()));
  }

  protected retry(): void {
    this.send(this.api.retry(this.proposal().id));
  }

  protected raw(value: unknown): string {
    return value === null || value === undefined ? '' : String(value);
  }

  /** Keeps the type of the original value: an amount stays a number, an emptied field becomes null. */
  private parse(text: string, original: unknown): unknown {
    const trimmed = text.trim();
    if (trimmed === '') return null;
    if (typeof original === 'number') return Number(trimmed.replace(',', '.'));
    return trimmed;
  }

  private send(request: ReturnType<ProposalsApi['approve']>): void {
    this.sending.set(true);
    this.error.set(null);
    request.subscribe({
      next: (result) => {
        this.sending.set(false);
        this.decided.emit(result);
      },
      error: (e: HttpErrorResponse) => {
        this.sending.set(false);
        this.error.set(e.error?.error ?? 'The server did not answer. Nothing was sent to the CRM. Try again.');
      },
    });
  }
}
