import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { forkJoin } from 'rxjs';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { bootstrapCheck2, bootstrapPencil, bootstrapTrash, bootstrapX } from '@ng-icons/bootstrap-icons';
import { ButtonComponent } from '@/presentation/shared/components/button/button';
import { GuestCategory } from '@/domain/tenant/crm/crm-guest.model';
import { GetGuestCategoriesUseCase } from '@/domain/tenant/crm/use-cases/get-guest-categories.use-case';
import { SaveGuestCategoryUseCase } from '@/domain/tenant/crm/use-cases/save-guest-category.use-case';
import { DeleteGuestCategoryUseCase } from '@/domain/tenant/crm/use-cases/delete-guest-category.use-case';
import { SetCrmGuestCategoriesUseCase } from '@/domain/tenant/crm/use-cases/set-crm-guest-categories.use-case';

const byName = (a: GuestCategory, b: GuestCategory) => a.name.localeCompare(b.name, 'es');

/**
 * The guest's categories (VIP, Corporativo…) and the tenant's list to pick from, create, edit or delete.
 * New reservations of the guest get the biggest discount among their categories.
 */
@Component({
  selector: 'app-guest-categories',
  imports: [NgIcon, ButtonComponent],
  providers: [provideIcons({ bootstrapCheck2, bootstrapPencil, bootstrapTrash, bootstrapX })],
  templateUrl: './guest-categories.html',
  styleUrls: ['../../../../styles/crm-ui.css', '../profile-header/profile-header.css', './guest-categories.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GuestCategoriesComponent {
  readonly guestId = input.required<string>();

  private readonly destroyRef = inject(DestroyRef);
  private readonly getCategories = inject(GetGuestCategoriesUseCase);
  private readonly saveCategory = inject(SaveGuestCategoryUseCase);
  private readonly deleteCategory = inject(DeleteGuestCategoryUseCase);
  private readonly setGuestCategories = inject(SetCrmGuestCategoriesUseCase);

  /** Every category of the tenant. */
  readonly all = signal<GuestCategory[]>([]);
  readonly assignedIds = signal<string[]>([]);
  readonly assigned = computed(() => this.all().filter((c) => this.assignedIds().includes(c.id)));
  readonly bestDiscount = computed(() => Math.max(0, ...this.assigned().map((c) => c.discountPercent)));

  readonly isEditing = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly name = signal('');
  readonly percent = signal('');
  readonly error = signal<string | null>(null);
  readonly isSaving = signal(false);

  constructor() {
    effect(() => {
      const id = this.guestId();
      untracked(() => this.load(id));
    });
  }

  isAssigned(id: string): boolean {
    return this.assignedIds().includes(id);
  }

  toggleEditing(): void {
    this.isEditing.update((v) => !v);
    this.resetForm();
  }

  /** Assigns or removes at once and puts the old list back if the API refuses. */
  toggle(category: GuestCategory): void {
    const before = this.assignedIds();
    const after = before.includes(category.id) ? before.filter((id) => id !== category.id) : [...before, category.id];
    this.assignedIds.set(after);
    this.setGuestCategories
      .execute(this.guestId(), after)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: () => {
          this.assignedIds.set(before);
          this.error.set('No se pudo actualizar la categoría del cliente.');
        },
      });
  }

  edit(category: GuestCategory): void {
    this.editingId.set(category.id);
    this.name.set(category.name);
    this.percent.set(String(category.discountPercent));
    this.error.set(null);
  }

  resetForm(): void {
    this.editingId.set(null);
    this.name.set('');
    this.percent.set('');
    this.error.set(null);
  }

  submit(event: Event): void {
    event.preventDefault();
    const name = this.name().trim();
    const discountPercent = Number(this.percent());
    if (!name || !Number.isInteger(discountPercent) || discountPercent < 1 || discountPercent > 100) {
      this.error.set('Escribe un nombre y un descuento entero entre 1 y 100.');
      return;
    }

    const editingId = this.editingId();
    this.isSaving.set(true);
    this.error.set(null);
    this.saveCategory
      .execute({ name, discountPercent }, editingId ?? undefined)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.isSaving.set(false);
          this.all.update((list) => [...list.filter((c) => c.id !== saved.id), saved].sort(byName));
          this.resetForm();
          // created from this guest's page, so it is meant for them
          if (!editingId) this.toggle(saved);
        },
        error: (err: HttpErrorResponse) => {
          this.isSaving.set(false);
          this.error.set(
            err.status === 409 ? 'Ya existe una categoría con ese nombre.' : 'No se pudo guardar la categoría.',
          );
        },
      });
  }

  remove(category: GuestCategory): void {
    const ok = confirm(
      `¿Eliminar la categoría "${category.name}"? Se quitará de todos los clientes. ` +
        'Las reservas ya hechas conservan su descuento.',
    );
    if (!ok) return;
    this.deleteCategory
      .execute(category.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.all.update((list) => list.filter((c) => c.id !== category.id));
          this.assignedIds.update((ids) => ids.filter((id) => id !== category.id));
          if (this.editingId() === category.id) this.resetForm();
        },
        error: () => this.error.set('No se pudo eliminar la categoría.'),
      });
  }

  private load(guestId: string): void {
    forkJoin([this.getCategories.execute(), this.getCategories.execute(guestId)])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ([all, own]) => {
          this.all.set([...all].sort(byName));
          this.assignedIds.set(own.map((c) => c.id));
        },
        error: () => this.error.set('No se pudieron cargar las categorías.'),
      });
  }
}
