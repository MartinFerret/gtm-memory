import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./proposals/approvals-page').then((m) => m.ApprovalsPage), title: 'Approvals · gtm-memory', data: { heading: 'Approvals' } },
  { path: 'results', loadComponent: () => import('./results/results-page').then((m) => m.ResultsPage), title: 'Results · gtm-memory' },
];
