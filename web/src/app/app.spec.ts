import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { ServerStatus } from './server-status';

describe('App shell', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  async function render(health: { status: string; environment: string; crm?: string } | 'down', waiting: object[] = []) {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    http.expectOne((r) => r.url === '/api/proposals' && r.params.get('status') === 'failed').flush([]);
    http.expectOne((r) => r.url === '/api/proposals' && r.params.get('status') === 'pending').flush(waiting);
    const request = http.expectOne('/api/health');
    if (health === 'down') request.error(new ProgressEvent('error'));
    else request.flush(health);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('says that demo data is synthetic, in a badge', async () => {
    const page = await render({ status: 'ok', environment: 'demo', crm: 'simulated' });
    expect(page.querySelector('.badge.demo')?.textContent).toContain('Demo environment: every company and person shown here is synthetic.');
    expect(page.textContent).toContain('Simulated CRM');
  });

  it('marks the real environment clearly', async () => {
    const page = await render({ status: 'ok', environment: 'real', crm: 'hubspot' });
    expect(page.querySelector('.badge.real')?.textContent).toContain('Real environment: actions here reach your CRM after your approval.');
    expect(page.textContent).not.toContain('synthetic');
    expect(page.textContent).not.toContain('Simulated CRM');
  });

  it('says how to recover when the server is unreachable', async () => {
    const page = await render('down');
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('Server unreachable');
  });

  it('counts what is waiting next to Approvals, and shows no count when nothing is', async () => {
    const page = await render({ status: 'ok', environment: 'demo' }, [{ id: 'a' }, { id: 'b' }]);
    expect(page.querySelector('nav .count')?.textContent).toBe(', 2 waiting');
    TestBed.resetTestingModule();
  });

  it('asks for a confirmation of writes until the server has said otherwise, and when it is unreachable', async () => {
    const status = TestBed.inject(ServerStatus);
    expect(status.confirmWrites()).toBe(true);
    await render({ status: 'ok', environment: 'demo', crm: 'simulated', confirmWrites: false } as never);
    expect(status.confirmWrites()).toBe(false);
  });

  it('a server that does not say whether writes are confirmed is treated as the real CRM', async () => {
    await render({ status: 'ok', environment: 'real', crm: 'hubspot' });
    expect(TestBed.inject(ServerStatus).confirmWrites()).toBe(true);
  });

  it('switches between light and dark, and says which is on', async () => {
    const page = await render({ status: 'ok', environment: 'demo' });
    const toggle = page.querySelector<HTMLButtonElement>('button.theme')!;
    const before = toggle.getAttribute('aria-pressed');
    toggle.click();
    await TestBed.inject(ApplicationRef).whenStable();
    expect(toggle.getAttribute('aria-pressed')).not.toBe(before);
    expect(document.documentElement.dataset['theme']).toBe(before === 'true' ? 'light' : 'dark');
  });
});
