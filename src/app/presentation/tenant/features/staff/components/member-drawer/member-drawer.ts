import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { catchError, of } from 'rxjs';

import { Role, StaffMember } from '@/domain/tenant/staff/staff.model';
import {
  EMPLOYEE_MESSAGES,
  getBackendErrorMessage,
} from '@/domain/tenant/staff/employee-messages.constants';
import { AddStaffUseCase } from '@/domain/tenant/staff/use-cases/add-staff.use-case';
import { GetRolesUseCase } from '@/domain/tenant/staff/use-cases/get-roles.use-case';
import { SetStaffRoleUseCase } from '@/domain/tenant/staff/use-cases/set-staff-role.use-case';
import { UiButtonComponent } from '@/presentation/shared/ui/ui-button/ui-button';
import { UiDrawerComponent } from '@/presentation/shared/ui/ui-drawer/ui-drawer';
import { UiSwitchComponent } from '@/presentation/shared/ui/ui-switch/ui-switch';
import { UiTextFieldComponent } from '@/presentation/shared/ui/ui-text-field/ui-text-field';
import { PropertyScopeService } from '@/presentation/tenant/services/property-scope.service';
import { UserSessionService } from '@/infrastructure/tenant/services/user-session.service';
import { ToastService } from '@/presentation/tenant/services/toast.service';
import { memberName } from '@/presentation/tenant/features/staff/pages/staff-management/staff-management.utils';
import {
  EMPTY_FORM,
  MemberErrors,
  MemberForm,
  STEPS,
  buildAssignment,
  buildInvitePayload,
  formOf,
  isAdminRole,
  roleLabel,
  titleCase,
  validateStep,
} from './member-drawer.utils';

/**
 * Side form to add a person to the team: data, properties, role, then a summary. For someone
 * already in it (`person`) it starts at the properties and changes their role.
 */
@Component({
  selector: 'app-member-drawer',
  imports: [UiButtonComponent, UiDrawerComponent, UiSwitchComponent, UiTextFieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './member-drawer.html',
  styleUrl: './member-drawer.css',
})
export class MemberDrawerComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly addStaff = inject(AddStaffUseCase);
  private readonly setRole = inject(SetStaffRoleUseCase);
  private readonly getRoles = inject(GetRolesUseCase);
  private readonly toast = inject(ToastService);
  protected readonly scope = inject(PropertyScopeService);
  private readonly session = inject(UserSessionService);
  /** Whoever works in some properties can't give a role for all of them, and admins have all. */
  protected readonly wholeHotel = computed(() => this.session.currentUser()?.wholeHotel ?? true);

  readonly open = model(false);
  readonly person = input<StaffMember | null>(null);
  /** Fires after the person was saved, so the list can reload. */
  readonly saved = output<void>();

  protected readonly steps = STEPS;
  protected readonly messages = EMPLOYEE_MESSAGES;
  protected readonly step = signal(0);
  protected readonly form = signal<MemberForm>({ ...EMPTY_FORM });
  protected readonly tried = signal<ReadonlySet<number>>(new Set());
  protected readonly saving = signal(false);
  /** The server said that e-mail already belongs to the team. */
  protected readonly emailTaken = signal(false);

  protected readonly roles = signal<Role[]>([]);
  protected readonly rolesLoading = signal(false);
  protected readonly rolesFailed = signal(false);
  private rolesRequested = false;

  protected readonly firstStep = computed(() => (this.person() ? 1 : 0));
  protected readonly lastStep = computed(() => this.step() === STEPS.length - 1);
  private readonly position = computed(() => this.step() - this.firstStep() + 1);
  private readonly total = computed(() => STEPS.length - this.firstStep());
  protected readonly progress = computed(() => this.position() / this.total());
  protected readonly subtitle = computed(
    () => `Paso ${this.position()} de ${this.total()} · ${STEPS[this.step()]}`,
  );
  protected readonly heading = computed(() => {
    const person = this.person();
    return person ? `Rol de ${memberName(person)}` : 'Agregar persona';
  });
  protected readonly saveLabel = computed(() => {
    if (this.person()) return this.saving() ? 'Guardando…' : 'Guardar';
    return this.saving() ? 'Agregando…' : 'Agregar al equipo';
  });

  protected readonly role = computed(() => this.roles().find((r) => r.id === this.form().roleId));
  protected readonly adminRole = computed(() => isAdminRole(this.role()));
  protected readonly everywhere = computed(() => this.form().all || this.adminRole());

  protected readonly properties = computed(() =>
    this.scope.properties().map((p) => ({
      id: p.id,
      name: p.name,
      meta: `${titleCase(p.propertyType)} · ${p.city}`,
    })),
  );

  /** Errors only show for a step the person already tried to leave. */
  protected readonly errors = computed<MemberErrors>(() => {
    const f = this.form();
    const shown: MemberErrors = {};
    for (const s of this.tried()) Object.assign(shown, validateStep(s, f, this.adminRole()));
    if (this.emailTaken() && !shown.email) shown.email = EMPLOYEE_MESSAGES.error.conflict;
    return shown;
  });

  protected readonly summary = computed(() => {
    const f = this.form();
    const first = f.fullName.trim().split(/\s+/)[0] || 'Esta persona';
    const where = this.everywhere()
      ? 'todas las propiedades'
      : this.properties()
          .filter((p) => f.propertyIds.includes(p.id))
          .map((p) => p.name)
          .join(', ');
    const role = this.role();
    return `${first} entrará a LyHost como ${role ? roleLabel(role) : 'miembro'} en ${where || 'ninguna propiedad'}.`;
  });

  protected readonly rows = computed(() => {
    const f = this.form();
    const role = this.role();
    return [
      { k: 'Nombre', v: f.fullName.trim() },
      { k: 'Documento', v: f.document.trim() },
      { k: 'Correo', v: f.email.trim() },
      { k: 'Rol', v: role ? roleLabel(role) : '—' },
    ].filter((row) => row.v);
  });

  protected readonly roleNote = computed(() => {
    const n = this.role()?.permissions?.length ?? 0;
    return `${n} ${n === 1 ? 'permiso incluido' : 'permisos incluidos'} en este rol.`;
  });

  protected readonly roleOptions = computed(() =>
    this.roles()
      .filter((r) => this.wholeHotel() || !isAdminRole(r))
      .map((r) => ({ id: r.id, label: roleLabel(r) })),
  );

  constructor() {
    // A fresh form every time the panel opens.
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        const person = this.person();
        this.step.set(this.firstStep());
        this.form.set(person ? formOf(person) : { ...EMPTY_FORM });
        this.tried.set(new Set());
        this.saving.set(false);
        this.emailTaken.set(false);
        this.scope.load();
        this.loadRoles();
      });
    });
  }

  protected set<K extends keyof MemberForm>(key: K, value: MemberForm[K]): void {
    this.form.update((f) => ({ ...f, [key]: value }));
    if (key === 'email') this.emailTaken.set(false);
  }

  protected toggleProperty(id: string): void {
    this.form.update((f) => ({
      ...f,
      propertyIds: f.propertyIds.includes(id)
        ? f.propertyIds.filter((p) => p !== id)
        : [...f.propertyIds, id],
    }));
  }

  protected isChecked(id: string): boolean {
    return this.everywhere() || this.form().propertyIds.includes(id);
  }

  protected back(): void {
    if (this.step() > this.firstStep()) this.step.update((s) => s - 1);
  }

  protected next(): void {
    const step = this.step();
    this.tried.update((t) => new Set(t).add(step));
    if (Object.keys(validateStep(step, this.form(), this.adminRole())).length > 0) return;

    if (this.lastStep()) this.submit();
    else this.step.update((s) => s + 1);
  }

  /** Enter moves on from a text field, as in the design; buttons and checkboxes keep their own Enter. */
  protected onEnter(event: Event): void {
    const el = event.target as HTMLElement;
    if (el.tagName !== 'INPUT' || (el as HTMLInputElement).type === 'checkbox') return;
    event.preventDefault();
    this.next();
  }

  private submit(): void {
    if (this.saving()) return;
    this.saving.set(true);

    const person = this.person();
    const request = person
      ? this.setRole.execute(person.id, buildAssignment(this.form(), this.adminRole()))
      : this.addStaff.execute(buildInvitePayload(this.form(), this.adminRole()));
    request
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.open.set(false);
          this.toast.success(EMPLOYEE_MESSAGES.success[person ? 'role' : 'create']);
          this.saved.emit();
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          if (err.status === 409 && !person) {
            this.emailTaken.set(true);
            this.step.set(0);
          } else if (err.status === 401) {
            this.toast.error(EMPLOYEE_MESSAGES.error.unauthorized);
          } else if (err.status === 400) {
            this.toast.error(
              getBackendErrorMessage(err.error?.message) ?? EMPLOYEE_MESSAGES.error.invalidData,
            );
          } else {
            this.toast.error(EMPLOYEE_MESSAGES.error.unexpected);
          }
        },
      });
  }

  protected loadRoles(): void {
    if (this.rolesRequested && !this.rolesFailed()) return;
    this.rolesRequested = true;
    this.rolesLoading.set(true);
    this.rolesFailed.set(false);
    this.getRoles
      .execute()
      .pipe(
        catchError(() => {
          this.rolesFailed.set(true);
          return of<Role[]>([]);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((roles) => {
        this.roles.set(roles ?? []);
        this.rolesLoading.set(false);
      });
  }
}
