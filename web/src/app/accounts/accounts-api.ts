import { HttpClient } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { Observable } from 'rxjs';

export interface AccountSummary {
  id: string;
  name: string;
  synthetic: boolean;
  arm: 'treatment' | 'holdout';
  /** Null for a holdout account: the server does not send anything about its memory. */
  factCount: number | null;
  lastSource: { kind: string; date: string } | null;
  pendingProposals: number | null;
  lastActivity: string;
}

export interface FactRef {
  factId: string;
  statement: string;
  quote: string | null;
  sourceKind: string;
  sourceDate: string;
}

export interface AccountFact {
  id: string;
  type: string;
  attribute: string;
  statement: string;
  value: Record<string, unknown>;
  quote: string | null;
  speaker: string | null;
  authority: string;
  confidence: number;
  context: string | null;
  validFrom: string;
  endedAt: string | null;
  replacedBy: FactRef | null;
  replaces: FactRef[];
  citedInPending: number;
}

export interface AccountSource {
  id: string;
  kind: string;
  date: string;
  facts: AccountFact[];
}

export type AccountDetail =
  | { id: string; name: string; synthetic: boolean; arm: 'holdout'; hidden: true }
  | { id: string; name: string; synthetic: boolean; arm: 'treatment'; hidden: false; pendingProposals: number; sources: AccountSource[] };

@Service()
export class AccountsApi {
  private readonly http = inject(HttpClient);

  list(): Observable<AccountSummary[]> {
    return this.http.get<AccountSummary[]>('/api/accounts');
  }

  get(id: string): Observable<AccountDetail> {
    return this.http.get<AccountDetail>(`/api/accounts/${id}`);
  }
}
