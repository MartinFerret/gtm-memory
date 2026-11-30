import { InjectionToken } from '@angular/core';

/** The current time, as a dependency, so that ages are testable. */
export const NOW = new InjectionToken<() => Date>('now', { providedIn: 'root', factory: () => () => new Date() });

const actionTitles: Record<string, string> = {
  create_company: 'Create the company',
  create_deal: 'Create the deal',
};
const actionSummaries: Record<string, string> = {
  create_company: 'Create company',
  create_deal: 'Create deal',
};
const actionBadges: Record<string, string> = {
  create_company: 'New company',
  create_deal: 'New deal',
};
const missing: Record<string, string> = {
  create_company: 'This company does not exist in the CRM yet.',
  create_deal: 'This deal does not exist in the CRM yet.',
};
export const fieldLabels: Record<string, string> = {
  name: 'Name',
  domain: 'Website domain',
  phone: 'Phone',
  city: 'City',
  amount: 'Amount',
  stage: 'Stage',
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
const sources: Record<string, string> = {
  call_transcript: 'Call',
  call_recap: 'Call recap',
  lead_record: 'Google Maps',
  email: 'Email',
  document: 'Document',
  crm_snapshot: 'CRM',
  human_note: 'Your note',
  outcome_observation: 'Measured outcome',
};

export const actionTitle = (actionType: string) => actionTitles[actionType] ?? actionType;
export const actionSummary = (actionType: string) => actionSummaries[actionType] ?? actionType;
export const actionBadge = (actionType: string) => actionBadges[actionType] ?? actionType;
export const missingRecord = (actionType: string) => missing[actionType] ?? 'This record does not exist in the CRM yet.';
export const sourceLabel = (sourceKind: string) => sources[sourceKind] ?? sourceKind;

/** What kind of fact this is, so two facts with similar words are told apart. */
export function factKind(fact: { type: string; attribute: string; role?: string }): string {
  if (fact.type === 'approach_outcome') return fact.role === 'evidence_against' ? 'Past outcome, against' : 'Past outcome, for';
  return kinds[fact.type === 'icp_attribute' ? fact.attribute : fact.type] ?? fact.type;
}

/** The name without its "(synthétique)" suffix: on screen the marker is a badge next to the name. */
export function displayName(name: string, synthetic: boolean): string {
  return synthetic ? name.replace(/\s*\((synthétique|synthetic)\)\s*$/i, '') : name;
}

export const percent = (confidence: number) => `${Math.round(confidence * 100)}%`;

/** How long ago, in words short enough for a list. */
export function age(iso: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}
