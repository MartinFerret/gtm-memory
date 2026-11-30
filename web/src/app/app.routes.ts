import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./proposals/approvals-page').then((m) => m.ApprovalsPage), title: 'Approvals · gtm-memory', data: { heading: 'Approvals' } },
  { path: 'accounts', loadComponent: () => import('./accounts/accounts-page').then((m) => m.AccountsPage), title: 'Accounts · gtm-memory', data: { heading: 'Accounts' } },
  {
    path: 'accounts/:id',
    loadComponent: () => import('./accounts/account-page').then((m) => m.AccountPage),
    title: 'Account · gtm-memory',
    data: { heading: 'Accounts', parent: '/accounts' },
  },
  { path: 'evals', loadComponent: () => import('./evals/evals-page').then((m) => m.EvalsPage), title: 'Evals · gtm-memory', data: { heading: 'Evals' } },
  { path: 'results', loadComponent: () => import('./results/results-page').then((m) => m.ResultsPage), title: 'Results · gtm-memory', data: { heading: 'Results' } },
];
