import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError, Subject } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RegisterComponent } from './register';
import { OnboardUseCase } from '@/domain/tenant/auth/use-cases/onboard.use-case';
import { GetPlansUseCase } from '@/domain/shared/plan/use-cases/get-plans.use-case';
import { PLANS } from '@/domain/shared/plan/plan.model';
import { SessionState } from '@/domain/tenant/auth/auth.model';
import es from '@/presentation/tenant/features/auth/i18n/es.json';
import en from '@/presentation/tenant/features/auth/i18n/en.json';

const mockOnboard = { execute: vi.fn() };
const mockGetPlans = { execute: vi.fn() };

const HOTEL = 'Hotel Aurora';
const VALID_CARD = '4111111111111111';
const VALID_EXPIRY = '12/99'; // far in the future
const PAST_EXPIRY = '01/20';
const VALID_CVV = '123';
const PAID_DELAY_MS = 1500;
const READY: SessionState = {
  kind: 'ready',
  user: { userId: 'u1', email: 'owner@aurora.com', tenantId: 't1', role: 'ADMIN' },
};

async function setup(lang: 'es' | 'en' = 'es') {
  await TestBed.configureTestingModule({
    imports: [
      RegisterComponent,
      TranslocoTestingModule.forRoot({
        langs: { 'auth/es': es, 'auth/en': en },
        translocoConfig: { availableLangs: ['es', 'en'], defaultLang: lang },
        preloadLangs: true,
      }),
    ],
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      { provide: OnboardUseCase, useValue: mockOnboard },
      { provide: GetPlansUseCase, useValue: mockGetPlans },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(RegisterComponent);
  const component = fixture.componentInstance;
  fixture.detectChanges();
  const router = TestBed.inject(Router);
  const navigateSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  return { fixture, component, router, navigateSpy };
}

type Component = RegisterComponent;

function fillHotel(c: Component) {
  c.hotelForm.patchValue({ tenantName: HOTEL, terms: true });
}
/** Fills and advances through the hotel step, landing on the plan step. */
function goToPlanStep(c: Component) {
  fillHotel(c);
  c.next();
}
function fillBilling(c: Component) {
  c.billingForm.patchValue({ cardNumber: VALID_CARD, expiry: VALID_EXPIRY, cvv: VALID_CVV });
}
function inputEvent(value: string): Event {
  return { target: { value } } as unknown as Event;
}

beforeEach(() => {
  vi.clearAllMocks();
  TestBed.resetTestingModule();
  mockGetPlans.execute.mockReturnValue(of(PLANS));
  mockOnboard.execute.mockReturnValue(of(READY));
});

afterEach(() => {
  vi.useRealTimers();
});

// ─── Steps ───────────────────────────────────────────────────────────────────
describe('RegisterComponent – steps', () => {
  it('should start on the hotel step', async () => {
    const { component } = await setup();
    expect(component.step()).toBe('hotel');
    expect(component.stepIndex()).toBe(0);
  });

  it('should not advance and should mark the step touched when the hotel name is empty', async () => {
    const { component } = await setup();
    component.hotelForm.patchValue({ terms: true });
    component.next();
    expect(component.step()).toBe('hotel');
    expect(component.hotelForm.controls.tenantName.touched).toBe(true);
  });

  it('should not advance from the hotel step when the terms are not accepted', async () => {
    const { component } = await setup();
    component.hotelForm.patchValue({ tenantName: HOTEL, terms: false });
    component.next();
    expect(component.step()).toBe('hotel');
    expect(component.hotelForm.controls.terms.touched).toBe(true);
  });

  it('should advance from hotel to plan when the hotel step is valid', async () => {
    const { component } = await setup();
    goToPlanStep(component);
    expect(component.step()).toBe('plan');
  });

  it('should load plans once when entering the plan step and not again when coming back', async () => {
    const { component } = await setup();
    goToPlanStep(component);
    expect(mockGetPlans.execute).toHaveBeenCalledTimes(1);
    expect(component.availablePlans()).toEqual(PLANS);

    component.back();
    component.next();
    expect(component.step()).toBe('plan');
    expect(mockGetPlans.execute).toHaveBeenCalledTimes(1);
  });

  it('should set plansError when loading plans fails and retry on loadPlans()', async () => {
    mockGetPlans.execute.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
    const { component } = await setup();
    goToPlanStep(component);
    expect(component.plansError()).toBe(true);
    expect(component.plansLoading()).toBe(false);
    expect(component.availablePlans()).toEqual([]);

    component.loadPlans();
    expect(mockGetPlans.execute).toHaveBeenCalledTimes(2);
    expect(component.plansError()).toBe(false);
    expect(component.availablePlans()).toEqual(PLANS);
  });

  it('should not request plans again while a load is in flight', async () => {
    const pending = new Subject<typeof PLANS>();
    mockGetPlans.execute.mockReturnValue(pending.asObservable());
    const { component } = await setup();
    goToPlanStep(component);
    expect(component.plansLoading()).toBe(true);
    component.loadPlans();
    expect(mockGetPlans.execute).toHaveBeenCalledTimes(1);
  });

  it('should not advance from the plan step while the selected plan is not loaded', async () => {
    mockGetPlans.execute.mockReturnValue(new Subject().asObservable());
    const { component } = await setup();
    goToPlanStep(component);
    component.next();
    expect(mockOnboard.execute).not.toHaveBeenCalled();
    expect(component.isLoading()).toBe(false);
  });
});

// ─── steps() list ────────────────────────────────────────────────────────────
describe('RegisterComponent – steps list', () => {
  it('should have 2 steps for the default TRIAL plan (email and password are on the Lymon sign-up)', async () => {
    const { component } = await setup();
    expect(component.steps()).toEqual(['hotel', 'plan']);
  });

  it('should have 3 steps ending with billing for a paid plan', async () => {
    const { component } = await setup();
    component.selectPlan('PLUS');
    expect(component.steps()).toEqual(['hotel', 'plan', 'billing']);
  });

  it('should remove billing when switching back to TRIAL', async () => {
    const { component } = await setup();
    component.selectPlan('PLUS');
    component.selectPlan('TRIAL');
    expect(component.steps()).toEqual(['hotel', 'plan']);
  });
});

// ─── back() and goTo() ───────────────────────────────────────────────────────
describe('RegisterComponent – back and goTo', () => {
  it('should keep entered values when going back', async () => {
    const { component } = await setup();
    goToPlanStep(component);
    component.back();
    expect(component.step()).toBe('hotel');
    expect(component.hotelForm.controls.tenantName.value).toBe(HOTEL);
  });

  it('should not go below the first step', async () => {
    const { component } = await setup();
    component.back();
    expect(component.stepIndex()).toBe(0);
  });

  it('should jump to an earlier step with goTo and keep the values', async () => {
    const { component } = await setup();
    goToPlanStep(component);
    component.goTo(0);
    expect(component.step()).toBe('hotel');
    expect(component.hotelForm.controls.tenantName.value).toBe(HOTEL);
  });

  it('should ignore goTo to the current or a later step', async () => {
    const { component } = await setup();
    goToPlanStep(component);
    component.goTo(1);
    expect(component.stepIndex()).toBe(1);
    component.goTo(2);
    expect(component.stepIndex()).toBe(1);
  });
});

// ─── Trial ───────────────────────────────────────────────────────────────────
describe('RegisterComponent – trial onboarding', () => {
  it('should create the tenant immediately with TRIAL and no card data on the plan step', async () => {
    const { component } = await setup();
    goToPlanStep(component);
    component.next();
    expect(mockOnboard.execute).toHaveBeenCalledTimes(1);
    expect(mockOnboard.execute).toHaveBeenCalledWith({ tenantName: HOTEL, planType: 'TRIAL' });
  });

  it('should have isLoading true while the request is pending', async () => {
    mockOnboard.execute.mockReturnValue(new Subject().asObservable());
    const { component } = await setup();
    goToPlanStep(component);
    component.next();
    expect(component.isLoading()).toBe(true);
  });

  it('should ignore next() while loading', async () => {
    mockOnboard.execute.mockReturnValue(new Subject().asObservable());
    const { component } = await setup();
    goToPlanStep(component);
    component.next();
    component.next();
    expect(mockOnboard.execute).toHaveBeenCalledTimes(1);
  });
});

// ─── Paid plan ───────────────────────────────────────────────────────────────
describe('RegisterComponent – paid onboarding', () => {
  async function toBillingStep() {
    const ctx = await setup();
    goToPlanStep(ctx.component);
    ctx.component.selectPlan('PLUS');
    ctx.component.next();
    return ctx;
  }

  it('should move to the billing step after choosing a paid plan', async () => {
    const { component } = await toBillingStep();
    expect(component.step()).toBe('billing');
    expect(component.isLastStep()).toBe(true);
  });

  it('should block when the card number is invalid', async () => {
    vi.useFakeTimers();
    const { component } = await toBillingStep();
    component.billingForm.patchValue({ cardNumber: '1234', expiry: VALID_EXPIRY, cvv: VALID_CVV });
    component.next();
    vi.advanceTimersByTime(PAID_DELAY_MS);
    expect(component.isLoading()).toBe(false);
    expect(component.billingForm.controls.cardNumber.touched).toBe(true);
    expect(mockOnboard.execute).not.toHaveBeenCalled();
  });

  it('should block when the expiry is invalid', async () => {
    vi.useFakeTimers();
    const { component } = await toBillingStep();
    component.billingForm.patchValue({ cardNumber: VALID_CARD, expiry: '13/99', cvv: VALID_CVV });
    component.next();
    vi.advanceTimersByTime(PAID_DELAY_MS);
    expect(component.billingForm.controls.expiry.hasError('expiryInvalid')).toBe(true);
    expect(mockOnboard.execute).not.toHaveBeenCalled();
  });

  it('should block when the cvv is invalid', async () => {
    vi.useFakeTimers();
    const { component } = await toBillingStep();
    component.billingForm.patchValue({ cardNumber: VALID_CARD, expiry: VALID_EXPIRY, cvv: '12' });
    component.next();
    vi.advanceTimersByTime(PAID_DELAY_MS);
    expect(component.billingForm.controls.cvv.invalid).toBe(true);
    expect(mockOnboard.execute).not.toHaveBeenCalled();
  });

  it('should strip non-digits from the card number input', async () => {
    const { component } = await setup();
    component.onCardNumberInput(inputEvent('4111-1111 abcd 1111 1111 99'));
    expect(component.billingForm.controls.cardNumber.value).toBe(VALID_CARD);
  });

  it('should format the expiry input as MM/YY', async () => {
    const { component } = await setup();
    component.onExpiryInput(inputEvent('0830'));
    expect(component.billingForm.controls.expiry.value).toBe('08/30');
  });

  it('should keep a short expiry input without the slash', async () => {
    const { component } = await setup();
    component.onExpiryInput(inputEvent('0a8'));
    expect(component.billingForm.controls.expiry.value).toBe('08');
  });

  it('should strip non-digits from the cvv input', async () => {
    const { component } = await setup();
    component.onCvvInput(inputEvent('1a2b3'));
    expect(component.billingForm.controls.cvv.value).toBe(VALID_CVV);
  });

  it('should flag a past expiry as expiryPast', async () => {
    const { component } = await setup();
    component.onExpiryInput(inputEvent(PAST_EXPIRY.replace('/', '')));
    expect(component.billingForm.controls.expiry.hasError('expiryPast')).toBe(true);
  });

  it('should wait 1500 ms before creating the tenant with PLUS and no card data', async () => {
    vi.useFakeTimers();
    const { component } = await toBillingStep();
    fillBilling(component);
    component.next();

    expect(component.isLoading()).toBe(true);
    vi.advanceTimersByTime(PAID_DELAY_MS - 1);
    expect(mockOnboard.execute).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(mockOnboard.execute).toHaveBeenCalledTimes(1);
    expect(mockOnboard.execute).toHaveBeenCalledWith({ tenantName: HOTEL, planType: 'PLUS' });
  });
});

// ─── After onboarding ────────────────────────────────────────────────────────
describe('RegisterComponent – after onboarding', () => {
  it('should go to the dashboard once the session is ready', async () => {
    const { component, navigateSpy } = await setup();
    goToPlanStep(component);
    component.next();
    expect(navigateSpy).toHaveBeenCalledWith('/admin/dashboard');
    expect(component.isLoading()).toBe(false);
  });

  it('should go to the tenant picker when the person now belongs to several tenants', async () => {
    mockOnboard.execute.mockReturnValue(of({ kind: 'chooseTenant', tenants: [] } satisfies SessionState));
    const { component, navigateSpy } = await setup();
    goToPlanStep(component);
    component.next();
    expect(navigateSpy).toHaveBeenCalledWith('/select-tenant');
  });
});

// ─── Errors ──────────────────────────────────────────────────────────────────
describe('RegisterComponent – onboarding errors', () => {
  async function submitWith(error: HttpErrorResponse, lang: 'es' | 'en' = 'es') {
    mockOnboard.execute.mockReturnValue(throwError(() => error));
    const ctx = await setup(lang);
    goToPlanStep(ctx.component);
    ctx.component.next();
    return ctx;
  }

  it.each([
    ['409', new HttpErrorResponse({ status: 409 }), 'Tu cuenta Lymon ya tiene un hotel en LyHost. Inicia sesión para entrar.'],
    [
      '400 with a backend message',
      new HttpErrorResponse({ status: 400, error: { message: 'El nombre del hotel ya existe' } }),
      'El nombre del hotel ya existe',
    ],
    ['400 without a backend message', new HttpErrorResponse({ status: 400 }), 'Datos inválidos. Verifica los campos.'],
    ['other statuses', new HttpErrorResponse({ status: 500 }), 'Ocurrió un error inesperado. Inténtalo de nuevo.'],
  ])('should show the right message on %s', async (_case, error, expected) => {
    const { component, navigateSpy } = await submitWith(error);
    expect(component.errorMessage()).toBe(expected);
    expect(component.isLoading()).toBe(false);
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('should clear a previous error when submitting again', async () => {
    mockOnboard.execute.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
    const { component } = await setup();
    goToPlanStep(component);
    component.next();
    expect(component.errorMessage()).not.toBeNull();
    component.next();
    expect(component.errorMessage()).toBeNull();
  });

  it('should translate the 409 message to English', async () => {
    const { component } = await submitWith(new HttpErrorResponse({ status: 409 }), 'en');
    expect(component.errorMessage()).toBe('Your Lymon account already has a hotel on LyHost. Sign in to enter.');
  });
});

// ─── Scene helpers ───────────────────────────────────────────────────────────
describe('RegisterComponent – scene helpers', () => {
  it('should fall back to "Tu hotel" when the hotel name is empty', async () => {
    const { component } = await setup();
    expect(component.signText()).toBe('Tu hotel');
  });

  it('should show the hotel name in the sign', async () => {
    const { component } = await setup();
    fillHotel(component);
    expect(component.signText()).toBe(HOTEL);
  });

  it('should truncate long hotel names with an ellipsis', async () => {
    const { component } = await setup();
    component.hotelForm.patchValue({ tenantName: 'A'.repeat(40) });
    expect(component.signText()).toBe('A'.repeat(21) + '…');
  });

  it('should show the last 4 digits of the card number', async () => {
    const { component } = await setup();
    component.onCardNumberInput(inputEvent(VALID_CARD.slice(0, 12) + '9876'));
    expect(component.cardShown()).toBe('•••• •••• •••• 9876');
  });

  it('should mask the card until 4 digits are available', async () => {
    const { component } = await setup();
    expect(component.cardShown()).toBe('•••• •••• •••• ••••');
    component.onCardNumberInput(inputEvent('41'));
    expect(component.cardShown()).toBe('•••• •••• •••• ••••');
  });
});
