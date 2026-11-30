import type { FactType, FactValue } from '../extraction/candidate.ts';
import type { Authority } from '../memory/authority.ts';

export interface MemoryStep {
  /** Date of the source, YYYY-MM-DD. Steps are applied in array order, which may differ from date order. */
  date: string;
  authority: Authority;
  type: FactType;
  attribute?: string;
  value: FactValue;
  text: string;
}

export interface MemoryCase {
  id: string;
  kind: 'contradiction' | 'change_over_time' | 'duplicate' | 'authority' | 'late_arrival' | 'restatement' | 'addition' | 'replacement';
  /** True when deciding needs judgement on free text, so a model is involved. */
  needsModel: boolean;
  steps: MemoryStep[];
  /** Keys of the facts that must be current at the end, in any order. */
  expectCurrent: string[];
  /** For single-valued facts: each value with the day its validity ended, null if still valid. */
  expectHistory?: [key: string, validTo: string | null][];
  /** Whether the operator must be told that sources disagree. */
  expectConflict?: boolean;
  /**
   * An error the shipped memory was seen to make, tracked by a ticket. Such a case is replayed
   * apart from the scored ones, so the comparison in docs/metrics.md keeps the same 14 cases.
   * open: the error is still there. fixed: it is gone and must not come back.
   */
  knownError?: { issue: string; status: 'open' | 'fixed'; found: string; /** One line, the words it is about, and what goes wrong: shown on the Evals screen. */ title: string; quote: string; why: string };
}

const budget = (date: string, amount: number, authority: Authority = 'model_extraction'): MemoryStep => ({
  date, authority, type: 'budget', value: { amount, currency: 'EUR', text: `Budget de ${amount} euros` }, text: `Budget de ${amount} euros`,
});
const status = (date: string, stage: 'curious' | 'evaluating' | 'ready_to_buy' | 'not_interested'): MemoryStep => ({
  date, authority: 'model_extraction', type: 'status', value: { stage, text: stage }, text: stage,
});
const said = (date: string, type: FactType, text: string, extra: Partial<MemoryStep> = {}): MemoryStep => ({
  date, authority: 'model_extraction', type, value: { text }, text, ...extra,
});

/** All synthetic. Each case is a sequence of facts arriving, and what memory must hold afterwards. */
export const memoryCases: MemoryCase[] = [
  {
    id: 'D1-budget-revised', kind: 'contradiction', needsModel: false,
    steps: [budget('2026-11-03', 1500), budget('2026-11-17', 2000)],
    expectCurrent: ['2000 EUR'],
    expectHistory: [['1500 EUR', '2026-11-17'], ['2000 EUR', null]],
    expectConflict: false,
  },
  {
    id: 'D2-status-moves-forward', kind: 'change_over_time', needsModel: false,
    steps: [status('2026-11-03', 'curious'), status('2026-11-10', 'evaluating'), status('2026-11-17', 'ready_to_buy')],
    expectCurrent: ['ready_to_buy'],
    expectHistory: [['curious', '2026-11-10'], ['evaluating', '2026-11-17'], ['ready_to_buy', null]],
  },
  {
    id: 'D3-same-budget-twice', kind: 'duplicate', needsModel: false,
    steps: [budget('2026-11-03', 1500), budget('2026-11-05', 1500)],
    expectCurrent: ['1500 EUR'],
    expectHistory: [['1500 EUR', null]],
    expectConflict: false,
  },
  {
    id: 'D4-call-contradicts-crm', kind: 'authority', needsModel: false,
    steps: [budget('2026-11-03', 3000, 'crm_human_field'), budget('2026-11-17', 1500)],
    expectCurrent: ['3000 EUR'],
    expectConflict: true,
  },
  {
    id: 'D5-note-corrects-extraction', kind: 'authority', needsModel: false,
    steps: [budget('2026-11-03', 1500), budget('2026-11-04', 1800, 'human_note')],
    expectCurrent: ['1800 EUR'],
    expectConflict: false,
  },
  {
    id: 'D6-old-source-arrives-late', kind: 'late_arrival', needsModel: false,
    steps: [budget('2026-11-03', 1500), budget('2026-10-01', 1000)],
    expectCurrent: ['1500 EUR'],
    expectHistory: [['1000 EUR', '2026-11-03'], ['1500 EUR', null]],
  },
  {
    id: 'D7-three-ranks', kind: 'authority', needsModel: false,
    steps: [budget('2026-11-03', 1000, 'third_party_data'), budget('2026-11-04', 1500), budget('2026-11-05', 1800, 'human_note')],
    expectCurrent: ['1800 EUR'],
    expectConflict: true,
  },
  {
    id: 'D8-status-out-of-order', kind: 'late_arrival', needsModel: false,
    steps: [status('2026-11-10', 'evaluating'), status('2026-11-03', 'curious')],
    expectCurrent: ['evaluating'],
    expectHistory: [['curious', '2026-11-10'], ['evaluating', null]],
  },
  {
    id: 'J1-objection-reworded', kind: 'restatement', needsModel: true,
    steps: [said('2026-11-03', 'objection', 'Trouve le site trop cher'), said('2026-11-10', 'objection', "Dit que c'est hors de prix pour eux")],
    expectCurrent: ['trouve le site trop cher'],
  },
  {
    id: 'J2-second-objection', kind: 'addition', needsModel: true,
    steps: [said('2026-11-03', 'objection', 'Trouve le site trop cher'), said('2026-11-10', 'objection', "N'a pas le temps de s'occuper d'un site")],
    expectCurrent: ['trouve le site trop cher', "n'a pas le temps de s'occuper d'un site"],
  },
  {
    id: 'J3-next-step-pushed-back', kind: 'replacement', needsModel: true,
    steps: [
      said('2026-11-03', 'next_step', 'Rappeler mardi avec une proposition', { value: { text: 'Rappeler mardi avec une proposition', dueDate: '2026-11-10', dueText: 'mardi' } }),
      said('2026-11-10', 'next_step', 'Ne pas rappeler avant un mois, à sa demande', { value: { text: 'Ne pas rappeler avant un mois, à sa demande', dueDate: '2026-12-10', dueText: 'dans un mois' } }),
    ],
    expectCurrent: ['ne pas rappeler avant un mois, a sa demande'],
  },
  {
    id: 'J4-decision-maker-replaced', kind: 'replacement', needsModel: true,
    steps: [
      said('2026-11-03', 'decision_maker', 'Gérard décide des dépenses', { value: { name: 'Gérard', text: 'Gérard décide des dépenses' } }),
      said('2026-11-17', 'decision_maker', 'Gérard a pris sa retraite, sa fille Léa décide désormais', { value: { name: 'Léa', text: 'Gérard a pris sa retraite, sa fille Léa décide désormais' } }),
    ],
    expectCurrent: ['lea'],
  },
  {
    id: 'J5-sector-said-again', kind: 'restatement', needsModel: true,
    steps: [
      said('2026-11-02', 'icp_attribute', 'Boulangerie', { attribute: 'sector', authority: 'third_party_data' }),
      said('2026-11-03', 'icp_attribute', 'Boulangerie de quartier', { attribute: 'sector' }),
    ],
    expectCurrent: ['boulangerie'],
    expectConflict: false,
  },
  {
    id: 'J6-two-decision-makers', kind: 'addition', needsModel: true,
    steps: [
      said('2026-11-03', 'decision_maker', 'Le gérant, M. Petit, signe', { value: { name: 'M. Petit', text: 'Le gérant, M. Petit, signe' } }),
      said('2026-11-03', 'decision_maker', 'Son associée Claire Morel doit aussi valider', { value: { name: 'Claire Morel', text: 'Son associée Claire Morel doit aussi valider' } }),
    ],
    expectCurrent: ['m. petit', 'claire morel'],
  },
  {
    // The demo's second call, word for word. The model answered "complete": both next steps stayed current.
    id: 'K1-next-step-replaced-by-a-later-one', kind: 'replacement', needsModel: true,
    knownError: {
      issue: '.scratch/loop-v1/issues/10-next-step-not-replaced.md', status: 'open', found: '2026-11-30, recording the second demo call',
      title: 'A later next step does not replace the one before it',
      quote: 'Envoyez-moi le devis vendredi',
      why: 'Said on 17 November. Judged to complete "Je vous rappelle mardi prochain avec une proposition" (3 November, due 10 November) instead of replacing it: the account shows two current next steps.',
    },
    steps: [
      said('2026-11-03', 'next_step', 'Je vous rappelle mardi prochain avec une proposition', { value: { text: 'Je vous rappelle mardi prochain avec une proposition', dueDate: '2026-11-10', dueText: 'mardi prochain' } }),
      said('2026-11-17', 'next_step', 'Envoyez-moi le devis vendredi', { value: { text: 'Envoyez-moi le devis vendredi', dueDate: '2026-11-20', dueText: 'vendredi' } }),
    ],
    expectCurrent: ['envoyez-moi le devis vendredi'],
  },
];
