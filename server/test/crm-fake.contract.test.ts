import { fakeCrm } from '../src/ports/crm.ts';
import { crmContract } from './helpers/crm-contract.ts';

crmContract('in-memory fake', () => fakeCrm());
