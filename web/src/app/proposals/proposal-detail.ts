import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, Injector, afterNextRender, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { EvidenceItem } from './evidence-item';
import { ServerStatus } from '../server-status';
import { actionSummary, actionTitle, displayName, fieldLabels, missingRecord } from './labels';
import { DecisionResult, Proposal, ProposalsApi } from './proposals-api';

type Mode = 'idle' | 'editing' | 'rejecting' | 'confirming';

/** One proposal, laid out for a decision: what would change in the CRM, why, and the three answers. */
@Component({
  selector: 'app-proposal-detail',
  imports: [EvidenceItem],
  templateUrl: './proposal-detail.html',
  styleUrl: './proposal-detail.css',
  host: { '(document:keydown.enter)': 'onEnter($event)', '(document:keydown.escape)': 'onEscape($event)' },
})
export class ProposalDetail {
  private readonly api = inject(ProposalsApi);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly server = inject(ServerStatus);

  readonly proposal = input.required<Proposal>();
  /** Where this proposal stands in the queue, for example "2 of 4". */
  readonly position = input<string>();
  /** Emitted once the server has recorded the decision. */
  readonly decided = output<DecisionResult>();
  /** Emitted when the server sent the proposal back to pending instead of retrying it, with its reason. */
  readonly returned = output<string>();

  // Anything typed or opened belongs to one proposal: moving to another starts clean.
  private readonly id = computed(() => this.proposal().id);
  protected readonly mode = linkedSignal<string, Mode>({ source: this.id, computation: () => 'idle' });
  protected readonly error = linkedSignal<string, string | null>({ source: this.id, computation: () => null });
  protected readonly reason = linkedSignal<string, string>({ source: this.id, computation: () => '' });
  protected readonly edits = linkedSignal<string, Record<string, string>>({ source: this.id, computation: () => ({}) });
  protected readonly sending = signal(false);

  protected readonly name = computed(() => displayName(this.proposal().accountName, this.proposal().synthetic));
  protected readonly title = computed(() => `${actionTitle(this.proposal().actionType)} ${this.name()}`);
  protected readonly nothingYet = computed(() => missingRecord(this.proposal().actionType));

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
        empty: after[key] === null || after[key] === undefined || after[key] === '',
        editable: key in editable,
      }));
  });

  protected readonly canReject = computed(() => this.reason().trim().length > 0);
  /** The three answers are open: nothing is being typed or sent, and the last write did not fail. */
  readonly canDecide = computed(() => this.mode() === 'idle' && !this.sending() && this.proposal().status !== 'failed');

  /** The values that would be written, with what the operator typed over them. Undefined when nothing was changed. */
  private readonly editedPayload = computed(() => {
    const edits = this.edits();
    const original = this.proposal().payload;
    const changed = Object.keys(edits).filter((k) => edits[k] !== this.raw(original[k]));
    return changed.length ? { ...original, ...Object.fromEntries(changed.map((k) => [k, this.parse(edits[k]!, original[k])])) } : undefined;
  });

  /** What a confirmation repeats before a write to the real CRM: the action, the record, how many fields. */
  protected readonly summary = computed(() => {
    const written = { ...this.proposal().preview.after, ...(this.editedPayload() ?? {}) };
    const fields = Object.values(written).filter((v) => v !== null && v !== undefined && v !== '').length;
    return `${actionSummary(this.proposal().actionType)} "${this.name()}", ${fields} ${fields === 1 ? 'field' : 'fields'} in HubSpot`;
  });

  /**
   * Approves. On the real CRM the server asks for a second step: this opens a short confirmation
   * instead of writing, from the keyboard and from the button alike.
   */
  approve(): void {
    if (this.sending() || this.mode() === 'rejecting' || this.mode() === 'confirming' || this.proposal().status === 'failed') return;
    if (this.server.confirmWrites()) {
      this.mode.set('confirming');
      this.focus('.confirm .primary');
      return;
    }
    this.write();
  }

  protected confirm(): void {
    if (this.mode() === 'confirming' && !this.sending()) this.write();
  }

  protected onEnter(event: Event): void {
    if (this.mode() !== 'confirming') return;
    // Also stops the focused button from firing its own click: one Enter is one write.
    event.preventDefault();
    this.confirm();
  }

  protected onEscape(event: Event): void {
    if (this.mode() !== 'confirming') return;
    event.preventDefault();
    this.mode.set('idle');
  }

  private write(): void {
    this.send(this.api.approve(this.proposal().id, this.editedPayload()));
  }

  startEdit(): void {
    if (!this.canDecide()) return;
    this.mode.set('editing');
    this.focus('.record.next input');
  }

  startReject(): void {
    if (!this.canDecide()) return;
    this.mode.set('rejecting');
    this.focus('textarea');
  }

  protected cancel(): void {
    this.mode.set('idle');
    this.edits.set({});
  }

  protected backFromConfirmation(): void {
    this.mode.set('idle');
  }

  protected show(value: unknown): string {
    return value === null || value === undefined || value === '' ? 'empty' : String(value);
  }

  protected edit(key: string, value: string): void {
    this.edits.update((e) => ({ ...e, [key]: value }));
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

  private focus(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }

  private send(request: ReturnType<ProposalsApi['approve']>): void {
    // A second click can arrive before the button is redrawn as disabled: one decision, one request.
    if (this.sending()) return;
    this.sending.set(true);
    this.error.set(null);
    request.subscribe({
      next: (result) => {
        this.sending.set(false);
        this.decided.emit(result);
      },
      error: (e: HttpErrorResponse) => {
        this.sending.set(false);
        if (e.status === 409 && e.error?.status === 'pending') {
          this.returned.emit(e.error.error);
          return;
        }
        this.error.set(e.error?.error ?? 'The server did not answer. Nothing was sent to the CRM. Try again.');
      },
    });
  }
}
