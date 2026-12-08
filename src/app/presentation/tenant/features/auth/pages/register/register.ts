import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { OnboardUseCase } from '@/domain/tenant/auth/use-cases/onboard.use-case';
import { GetPlansUseCase } from '@/domain/shared/plan/use-cases/get-plans.use-case';
import { PlanType } from '@/domain/tenant/auth/auth.model';
import { Plan, isFreePlan } from '@/domain/shared/plan/plan.model';
import { ModalComponent } from '@/presentation/shared/components/modal/modal';
import { AuthText, authText } from '@/presentation/tenant/features/auth/i18n/auth-i18n';
import { sessionRoute } from '@/presentation/tenant/features/auth/session-route';

const EXPIRY_REGEX = /^(\d{2})\/(\d{2})$/;

function futureExpiryValidator(control: AbstractControl): ValidationErrors | null {
  const value = control.value;
  if (!value || typeof value !== 'string') return null;

  const match = EXPIRY_REGEX.exec(value);
  if (!match) return { expiryInvalid: true };

  const month = Number.parseInt(match[1], 10);
  const year = Number.parseInt(match[2], 10) + 2000;
  if (month < 1 || month > 12) return { expiryInvalid: true };

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  if (year < currentYear || (year === currentYear && month < currentMonth)) {
    return { expiryPast: true };
  }
  return null;
}

export type RegisterStep = 'hotel' | 'plan' | 'billing';

/** Bar heights of the plan scene, cheapest to most complete. */
const PLAN_BAR_HEIGHTS = [60, 100, 150, 200];

/**
 * Onboarding: someone signed in with their Lymon account but without a tenant yet sets up their
 * hotel here. Email and password were already asked on the Lymon sign-up page.
 */
@Component({
  selector: 'app-register',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, ModalComponent],
  templateUrl: './register.html',
  styleUrls: ['../../styles/auth-shell.css', './register.css'],
})
export class RegisterComponent {
  private readonly fb = inject(FormBuilder);
  private readonly onboardUseCase = inject(OnboardUseCase);
  private readonly getPlansUseCase = inject(GetPlansUseCase);
  private readonly router = inject(Router);

  readonly t = authText('register');

  readonly form = this.fb.group({
    hotel: this.fb.group({
      tenantName: ['', Validators.required],
      terms: [false, Validators.requiredTrue],
    }),
    plan: this.fb.group({
      planType: ['TRIAL' as PlanType, Validators.required],
    }),
    billing: this.fb.group({
      cardNumber: ['', [Validators.required, Validators.pattern(/^\d{16}$/)]],
      expiry: ['', [Validators.required, futureExpiryValidator]],
      cvv: ['', [Validators.required, Validators.pattern(/^\d{3,4}$/)]],
    }),
  });

  readonly stepIndex = signal(0);
  readonly isLoading = signal(false);
  readonly isTermsOpen = signal(false);

  readonly availablePlans = signal<Plan[]>([]);
  readonly plansLoading = signal(false);
  readonly plansError = signal(false);

  private readonly errorKey = signal<keyof AuthText['register']['errors'] | null>(null);
  /** The backend's own 400 message, shown as is when it sends one. */
  private readonly serverMessage = signal<string | null>(null);
  readonly errorMessage = computed(() => {
    const key = this.errorKey();
    return this.serverMessage() ?? (key ? this.t().errors[key] : null);
  });

  // Form values as signals, for the step list and the scenes
  private readonly tenantName = toSignal(this.hotelForm.controls.tenantName.valueChanges, { initialValue: '' });
  private readonly planType = toSignal(this.planForm.controls.planType.valueChanges, {
    initialValue: 'TRIAL' as PlanType,
  });
  private readonly cardNumber = toSignal(this.billingForm.controls.cardNumber.valueChanges, { initialValue: '' });
  private readonly expiry = toSignal(this.billingForm.controls.expiry.valueChanges, { initialValue: '' });

  readonly selectedPlan = computed<Plan | null>(
    () => this.availablePlans().find((p) => p.type === this.planType()) ?? null,
  );
  readonly isTrialSelected = computed(() => {
    const plan = this.selectedPlan();
    return plan ? isFreePlan(plan) : this.planType() === 'TRIAL';
  });

  /** The card step only exists for paid plans. */
  readonly steps = computed<RegisterStep[]>(() => {
    const base: RegisterStep[] = ['hotel', 'plan'];
    return this.isTrialSelected() ? base : [...base, 'billing'];
  });
  readonly step = computed(() => this.steps()[Math.min(this.stepIndex(), this.steps().length - 1)]);
  readonly isLastStep = computed(() => this.stepIndex() >= this.steps().length - 1);

  // Scene text
  readonly signText = computed(() => this.short(this.tenantName() ?? '', 22) || this.t().scene.yourHotel);
  readonly planBars = computed(() =>
    this.availablePlans()
      .slice(0, PLAN_BAR_HEIGHTS.length)
      .map((plan, n) => {
        const h = PLAN_BAR_HEIGHTS[n];
        const x = 120 + n * 74;
        return {
          type: plan.type,
          on: plan.type === this.planType(),
          x,
          y: 342 - h,
          h,
          cx: x + 28,
          ty: 342 - h - 10,
          name: plan.name.replace('LyHost ', ''),
          price: plan.price,
          delay: `${n * 0.08}s`,
        };
      }),
  );
  readonly cardShown = computed(() => {
    const last4 = (this.cardNumber() ?? '').slice(-4);
    return '•••• •••• •••• ' + (last4.length === 4 ? last4 : '••••');
  });
  readonly cardDisplay = computed(() => (this.cardNumber() ?? '').replace(/(\d{4})(?=\d)/g, '$1 '));
  readonly expShown = computed(() =>
    this.expiry() ? `${this.t().scene.expires} ${this.expiry()}` : this.t().expiryPlaceholder,
  );

  get hotelForm() {
    return this.form.controls.hotel;
  }
  get planForm() {
    return this.form.controls.plan;
  }
  get billingForm() {
    return this.form.controls.billing;
  }

  /** Validate the current step, then go to the next one, or create the tenant on the last. */
  next(): void {
    if (this.isLoading()) return;
    const groups = {
      hotel: this.hotelForm,
      plan: this.planForm,
      billing: this.billingForm,
    };
    const group = groups[this.step()];
    if (group.invalid) {
      group.markAllAsTouched();
      return;
    }
    if (this.step() === 'plan' && !this.selectedPlan()) return;

    if (this.isLastStep()) {
      this.submit();
      return;
    }
    this.stepIndex.update((i) => i + 1);
    if (this.step() === 'plan') this.loadPlans();
  }

  back(): void {
    this.stepIndex.update((i) => Math.max(0, i - 1));
  }

  /** Jump back to a finished step from the step dots. */
  goTo(index: number): void {
    if (index < this.stepIndex()) this.stepIndex.set(index);
  }

  loadPlans(): void {
    if (this.plansLoading() || this.availablePlans().length) return;
    this.plansLoading.set(true);
    this.plansError.set(false);

    this.getPlansUseCase.execute().subscribe({
      next: (plans) => {
        this.availablePlans.set(plans);
        this.plansLoading.set(false);
      },
      error: () => {
        this.plansLoading.set(false);
        this.plansError.set(true);
      },
    });
  }

  selectPlan(planType: PlanType): void {
    this.planForm.controls.planType.setValue(planType);
  }

  onCardNumberInput(event: Event): void {
    const raw = (event.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 16);
    this.billingForm.controls.cardNumber.setValue(raw);
  }

  onExpiryInput(event: Event): void {
    const digits = (event.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 4);
    this.billingForm.controls.expiry.setValue(digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits);
  }

  onCvvInput(event: Event): void {
    this.billingForm.controls.cvv.setValue((event.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 4));
  }

  private submit(): void {
    this.isLoading.set(true);
    this.errorKey.set(null);
    this.serverMessage.set(null);
    // ponytail: no payment provider yet, so a paid plan only waits 1.5 s like the previous page did
    if (this.isTrialSelected()) {
      this.onboard();
    } else {
      globalThis.setTimeout(() => this.onboard(), 1500);
    }
  }

  private onboard(): void {
    const tenantName = this.hotelForm.controls.tenantName.value!;
    const planType = this.planForm.controls.planType.value!;

    this.onboardUseCase.execute({ tenantName, planType }).subscribe({
      next: (state) => {
        this.isLoading.set(false);
        void this.router.navigateByUrl(sessionRoute(state));
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading.set(false);
        if (err.status === 409) {
          this.errorKey.set('emailTaken');
        } else if (err.status === 400) {
          this.errorKey.set('invalidData');
          this.serverMessage.set(err.error?.message ?? null);
        } else {
          this.errorKey.set('unexpected');
        }
      },
    });
  }

  private short(text: string, max: number): string {
    const value = text.trim();
    return value.length > max ? value.slice(0, max - 1) + '…' : value;
  }
}
