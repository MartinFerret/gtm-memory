import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';

describe('App shell', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  async function render(health: { status: string; environment: string } | 'down') {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const request = http.expectOne('/api/health');
    if (health === 'down') request.error(new ProgressEvent('error'));
    else request.flush(health);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('says that demo data is synthetic', async () => {
    const page = await render({ status: 'ok', environment: 'demo' });
    expect(page.textContent).toContain('Demo environment');
    expect(page.textContent).toContain('synthetic');
  });

  it('marks the real environment clearly', async () => {
    const page = await render({ status: 'ok', environment: 'real' });
    expect(page.textContent).toContain('Real environment');
    expect(page.textContent).not.toContain('synthetic');
  });

  it('says how to recover when the server is unreachable', async () => {
    const page = await render('down');
    expect(page.textContent).toContain('Server unreachable');
  });
});
