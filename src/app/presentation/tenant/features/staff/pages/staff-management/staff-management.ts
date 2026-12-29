import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, of } from 'rxjs';

import { Role, StaffMember } from '@/domain/tenant/staff/staff.model';
import { EMPLOYEE_MESSAGES } from '@/domain/tenant/staff/employee-messages.constants';
import { DeleteStaffUseCase } from '@/domain/tenant/staff/use-cases/delete-staff.use-case';
import { GetRolesUseCase } from '@/domain/tenant/staff/use-cases/get-roles.use-case';
import { GetStaffUseCase } from '@/domain/tenant/staff/use-cases/get-staff.use-case';
import { LymonAccountService } from '@/infrastructure/tenant/services/lymon-account.service';
import { TokenService } from '@/infrastructure/tenant/services/token.service';
import { UserSessionService } from '@/infrastructure/tenant/services/user-session.service';
import { UiAvatarComponent } from '@/presentation/shared/ui/ui-avatar/ui-avatar';
import { UiButtonComponent } from '@/presentation/shared/ui/ui-button/ui-button';
import { UiDialogComponent } from '@/presentation/shared/ui/ui-dialog/ui-dialog';
import { UiIconComponent } from '@/presentation/shared/ui/ui-icon/ui-icon';
import { ToastComponent } from '@/presentation/tenant/components/toast/toast';
import { PropertyScopeService } from '@/presentation/tenant/services/property-scope.service';
import { ToastService } from '@/presentation/tenant/services/toast.service';
import { MemberDrawerComponent } from '@/presentation/tenant/features/staff/components/member-drawer/member-drawer';
import {
  TeamRow,
  memberId,
  peopleLabel,
  toTeamRow,
  worksInProperty,
} from './staff-management.utils';

/** Equipo › Personas: everyone who works in the account, filtered by the header's property. */
@Component({
  selector: 'app-staff-management',
  imports: [
    MemberDrawerComponent,
    UiAvatarComponent,
    UiButtonComponent,
    UiDialogComponent,
    UiIconComponent,
    ToastComponent,
  ],
  templateUrl: './staff-management.html',
  styleUrl: './staff-management.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StaffManagementComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly getStaff = inject(GetStaffUseCase);
  private readonly getRoles = inject(GetRolesUseCase);
  private readonly deleteStaff = inject(DeleteStaffUseCase);
  private readonly toast = inject(ToastService);
  private readonly session = inject(UserSessionService);
  private readonly lymonAccount = inject(LymonAccountService);
  protected readonly scope = inject(PropertyScopeService);

  protected readonly messages = EMPLOYEE_MESSAGES;

  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly deleting = signal(false);

  private readonly staff = signal<StaffMember[]>([]);
  private readonly roles = signal<Role[]>([]);

  protected readonly detailsOpen = signal(false);
  protected readonly deleteOpen = signal(false);
  protected readonly formOpen = signal(false);
  /** Whose role the side form changes; null while it adds someone. */
  protected readonly editing = signal<StaffMember | null>(null);
  protected readonly selected = signal<TeamRow | null>(null);

  private readonly currentUserId = computed(() => this.session.currentUser()?.userId ?? null);
  private readonly isOwner = computed(() => this.session.currentUser()?.role !== 'STAFF');
  protected readonly canManage = computed(
    () => this.session.currentUser()?.canManageTeam ?? this.isOwner(),
  );

  /** Linked hotels: people are invited and removed in Miembros, in the Lymon account. */
  protected readonly withLymon = inject(TokenService).getProvider() === 'lymon';
  protected readonly membersUrl = signal<string | null>(null);
  protected readonly removal = this.withLymon
    ? {
        title: EMPLOYEE_MESSAGES.linked.removeTitle,
        message: EMPLOYEE_MESSAGES.linked.removeMessage,
        warning: EMPLOYEE_MESSAGES.linked.removeWarning,
        confirm: EMPLOYEE_MESSAGES.linked.removeConfirm,
        loading: EMPLOYEE_MESSAGES.linked.removeLoading,
      }
    : {
        title: EMPLOYEE_MESSAGES.confirmation.deleteTitle,
        message: EMPLOYEE_MESSAGES.confirmation.deleteMessage,
        warning: EMPLOYEE_MESSAGES.confirmation.deleteWarning,
        confirm: EMPLOYEE_MESSAGES.confirmation.deleteConfirm,
        loading: EMPLOYEE_MESSAGES.confirmation.deleteLoading,
      };

  private readonly propertyNames = computed(
    () => new Map(this.scope.properties().map((p) => [p.id, p.name])),
  );

  /** Everyone, or only those who work in the property chosen in the header. */
  protected readonly rows = computed<TeamRow[]>(() => {
    const roles = this.roles();
    const names = this.propertyNames();
    const property = this.scope.selected();
    return this.staff()
      .map((m) => ({ m, row: toTeamRow(m, roles, names) }))
      // Whoever waits for a role has no property yet, so no filter may hide them.
      .filter(({ m, row }) => !property || row.access === 'none' || worksInProperty(m, property.id))
      .map(({ row }) => row);
  });

  protected readonly summary = computed(() => {
    const waiting = this.rows().filter((row) => row.access === 'none').length;
    return [
      peopleLabel(this.rows().length),
      this.scope.selected()?.name,
      waiting ? `${waiting} sin rol` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  });

  ngOnInit(): void {
    this.scope.load();
    this.refresh();
    if (this.withLymon) {
      this.lymonAccount
        .profile()
        .pipe(takeUntilDestroyed(this.destroyRef))
        // On error the page explains where to invite people, without the button.
        .subscribe({ next: ({ membersUrl }) => this.membersUrl.set(membersUrl), error: () => undefined });
    }
  }

  protected openAdd(): void {
    this.editing.set(null);
    this.formOpen.set(true);
  }

  protected openMembers(url: string): void {
    this.lymonAccount.openAccount(url);
  }

  protected canChangeRole(row: TeamRow): boolean {
    return this.canManage() && row.canEdit && row.access !== 'owner' && !this.isMe(row);
  }

  protected openRole(row: TeamRow): void {
    this.editing.set(this.staff().find((m) => m.id === row.id) ?? null);
    this.formOpen.set(this.editing() !== null);
  }

  protected isMe(row: TeamRow): boolean {
    return !!this.currentUserId() && row.id === this.currentUserId();
  }

  /** The account holder can't be removed, and nobody removes themselves. */
  protected canDelete(row: TeamRow): boolean {
    return this.isOwner() && row.access !== 'owner' && !this.isMe(row);
  }

  protected formatDate(iso: string): string {
    if (!iso) return 'Sin fecha';
    return new Date(iso).toLocaleDateString('es-CO', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  protected openDetails(row: TeamRow): void {
    this.selected.set(row);
    this.detailsOpen.set(true);
  }

  protected askDelete(row: TeamRow): void {
    this.selected.set(row);
    this.deleteOpen.set(true);
  }

  protected copy(text: string): void {
    navigator.clipboard
      ?.writeText(text)
      .then(() => this.toast.success(EMPLOYEE_MESSAGES.copy))
      .catch(() => undefined);
  }

  protected confirmDelete(): void {
    const row = this.selected();
    if (!row || this.deleting()) return;

    this.deleting.set(true);
    this.deleteStaff
      .execute(row.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deleting.set(false);
          this.deleteOpen.set(false);
          this.toast.success(EMPLOYEE_MESSAGES.success[this.withLymon ? 'remove' : 'delete']);
          this.refresh();
        },
        error: () => {
          this.deleting.set(false);
          this.toast.error(EMPLOYEE_MESSAGES.error.deleteEmployee);
        },
      });
  }

  protected refresh(): void {
    this.loading.set(true);
    forkJoin({
      staff: this.getStaff.execute(),
      roles: this.getRoles.execute().pipe(catchError(() => of<Role[]>([]))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ staff, roles }) => {
          this.roles.set(roles ?? []);
          this.staff.set((staff ?? []).map((m) => ({ ...m, id: memberId(m) })).filter((m) => !!m.id));
          this.error.set(null);
          this.loading.set(false);
        },
        error: () => {
          this.error.set(EMPLOYEE_MESSAGES.error.loadEmployees);
          this.loading.set(false);
        },
      });
  }
}
