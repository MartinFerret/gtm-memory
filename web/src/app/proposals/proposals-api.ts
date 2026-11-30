import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export interface Citation {
  role: string;
  type: string;
  attribute: string;
  statement: string;
  authority: string;
  quote: string | null;
  speaker: string | null;
  sourceKind: string;
  sourceDate: string;
  /** 0 to 1. Always 1 for facts that were not read by a model. */
  confidence: number;
  /** The typed value of the fact, for example a resolved due date. */
  value: Record<string, unknown>;
  /** The whole segment the quote was cut from. */
  context: string | null;
  /** The day this fact stopped being true, when memory moved after it was cited. */
  endedAt?: string | null;
}

export interface Proposal {
  id: string;
  accountName: string;
  /** The account is invented for the demo or the evals. */
  synthetic: boolean;
  actionType: string;
  status: string;
  payload: Record<string, unknown>;
  preview: { before: Record<string, unknown> | null; after: Record<string, unknown> };
  approach: { segment: string; angle: string; channel: string } | null;
  createdAt: string;
  failure: string | null;
  citations: Citation[];
  /** The lowest confidence among the cited facts. Null when nothing is cited. */
  lowestConfidence: number | null;
}

export interface DecisionResult {
  status: 'verified' | 'failed' | 'rejected';
  reason?: string;
}

@Injectable({ providedIn: 'root' })
export class ProposalsApi {
  private readonly http = inject(HttpClient);

  list(status: 'pending' | 'failed'): Observable<Proposal[]> {
    return this.http.get<Proposal[]>('/api/proposals', { params: { status } });
  }

  approve(id: string, editedPayload?: Record<string, unknown>): Observable<DecisionResult> {
    return this.http.post<DecisionResult>(`/api/proposals/${id}/decision`, { decision: 'approve', ...(editedPayload ? { editedPayload } : {}) });
  }

  reject(id: string, reason: string): Observable<DecisionResult> {
    return this.http.post<DecisionResult>(`/api/proposals/${id}/decision`, { decision: 'reject', reason });
  }

  retry(id: string): Observable<DecisionResult> {
    return this.http.post<DecisionResult>(`/api/proposals/${id}/execute`, {});
  }
}
