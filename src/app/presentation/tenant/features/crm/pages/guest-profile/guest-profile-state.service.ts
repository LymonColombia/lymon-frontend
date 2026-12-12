import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, catchError, forkJoin, map, of, tap } from 'rxjs';

import {
  CreateCrmGuestNoteRequest,
  CrmGuest,
  CrmGuestBooking,
  CrmGuestEmail,
  CrmGuestNote,
  CrmGuestRating,
  CrmGuestStats,
  SendCrmGuestMessageRequest,
  UpdateCrmGuestNoteRequest,
} from '@/domain/tenant/crm/crm-guest.model';
import { CreateCrmGuestNoteUseCase } from '@/domain/tenant/crm/use-cases/create-crm-guest-note.use-case';
import { DeleteCrmGuestNoteUseCase } from '@/domain/tenant/crm/use-cases/delete-crm-guest-note.use-case';
import { GetCrmGuestBookingsUseCase } from '@/domain/tenant/crm/use-cases/get-crm-guest-bookings.use-case';
import { GetCrmGuestEmailsUseCase } from '@/domain/tenant/crm/use-cases/get-crm-guest-emails.use-case';
import { GetCrmGuestNotesUseCase } from '@/domain/tenant/crm/use-cases/get-crm-guest-notes.use-case';
import { GetCrmGuestRatingsUseCase } from '@/domain/tenant/crm/use-cases/get-crm-guest-ratings.use-case';
import { GetCrmGuestStatsUseCase } from '@/domain/tenant/crm/use-cases/get-crm-guest-stats.use-case';
import { GetCrmGuestsUseCase } from '@/domain/tenant/crm/use-cases/get-crm-guests.use-case';
import { PinCrmGuestNoteUseCase } from '@/domain/tenant/crm/use-cases/pin-crm-guest-note.use-case';
import { SendCrmGuestMessageUseCase } from '@/domain/tenant/crm/use-cases/send-crm-guest-message.use-case';
import { UpdateCrmGuestNoteUseCase } from '@/domain/tenant/crm/use-cases/update-crm-guest-note.use-case';
import { UpdateCrmGuestTagsUseCase } from '@/domain/tenant/crm/use-cases/update-crm-guest-tags.use-case';
import { GetPropertiesUseCase } from '@/domain/shared/property/use-cases/get-properties.use-case';
import { GetUnitsUseCase } from '@/domain/shared/property/use-cases/get-units.use-case';
import { GetStaffUseCase } from '@/domain/tenant/staff/use-cases/get-staff.use-case';
import { UserSessionService } from '@/infrastructure/tenant/services/user-session.service';
import { staysOf, stayStatus } from '@/presentation/tenant/features/crm/guest-stays';
import { activityOf } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-activity';

const RATINGS_PAGE_SIZE = 20;

interface RatingsPage {
  page: number;
  totalPages: number;
}

/** Catalogue entries sometimes come with _id/title instead of id/name; accept both, as before. */
interface CatalogueEntry {
  id?: string;
  _id?: string;
  name?: string;
  title?: string;
}

const toNameMap = (entries: readonly CatalogueEntry[]): Record<string, string> =>
  Object.fromEntries(
    entries
      .map((e) => [e.id || e._id || '', e.name || e.title || ''] as const)
      .filter(([id, name]) => id && name),
  );

const byNewest = <T extends { createdAt: string }>(items: readonly T[]): T[] =>
  [...items].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

/**
 * Everything the guest profile shows, loaded once per guest and shared by its tabs.
 * Provided by the profile page, so it lives and dies with it.
 */
@Injectable()
export class GuestProfileStateService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly getGuests = inject(GetCrmGuestsUseCase);
  private readonly getBookings = inject(GetCrmGuestBookingsUseCase);
  private readonly getNotes = inject(GetCrmGuestNotesUseCase);
  private readonly getEmails = inject(GetCrmGuestEmailsUseCase);
  private readonly getRatings = inject(GetCrmGuestRatingsUseCase);
  private readonly getStats = inject(GetCrmGuestStatsUseCase);
  private readonly getProperties = inject(GetPropertiesUseCase);
  private readonly getUnits = inject(GetUnitsUseCase);
  private readonly createNoteUseCase = inject(CreateCrmGuestNoteUseCase);
  private readonly updateNoteUseCase = inject(UpdateCrmGuestNoteUseCase);
  private readonly deleteNoteUseCase = inject(DeleteCrmGuestNoteUseCase);
  private readonly pinNoteUseCase = inject(PinCrmGuestNoteUseCase);
  private readonly sendMessageUseCase = inject(SendCrmGuestMessageUseCase);
  private readonly updateTagsUseCase = inject(UpdateCrmGuestTagsUseCase);
  private readonly getStaff = inject(GetStaffUseCase);
  private readonly session = inject(UserSessionService);

  /** Staff names by user id, to say who wrote each note. */
  private readonly staffNames = signal<Record<string, string>>({});

  readonly guest = signal<CrmGuest | null>(null);
  readonly isGuestLoading = signal(true);
  readonly guestError = signal<string | null>(null);
  readonly notFound = signal(false);

  readonly bookings = signal<CrmGuestBooking[]>([]);
  readonly isBookingsLoading = signal(true);
  readonly bookingsError = signal<string | null>(null);

  readonly notes = signal<CrmGuestNote[]>([]);
  readonly isNotesLoading = signal(true);

  readonly emails = signal<CrmGuestEmail[]>([]);
  readonly isEmailsLoading = signal(true);
  readonly emailsError = signal<string | null>(null);

  readonly ratings = signal<CrmGuestRating[]>([]);
  readonly ratingsAverage = signal<number | null>(null);
  readonly isRatingsLoading = signal(true);
  readonly isLoadingMoreRatings = signal(false);
  readonly ratingsError = signal<string | null>(null);
  private readonly ratingsPage = signal<RatingsPage | null>(null);

  readonly stats = signal<CrmGuestStats | null>(null);
  readonly isStatsLoading = signal(true);
  readonly statsError = signal<string | null>(null);

  readonly guestId = computed(() => this.guest()?.id?.trim() ?? '');
  readonly tags = computed(() => this.guest()?.tags?.filter((t) => t.trim()) ?? []);
  readonly stays = computed(() => staysOf(this.bookings()));
  readonly status = computed(() => stayStatus(this.bookings()));
  /** Notes, emails, reviews and booking milestones on one timeline, newest first. */
  readonly activity = computed(() => activityOf(this.bookings(), this.notes(), this.emails(), this.ratings()));
  /** The timeline is still filling in while any of its sources loads. */
  readonly isActivityLoading = computed(
    () => this.isBookingsLoading() || this.isNotesLoading() || this.isEmailsLoading() || this.isRatingsLoading(),
  );
  readonly hasMoreRatings = computed(() => {
    const page = this.ratingsPage();
    return page !== null && page.page < page.totalPages;
  });

  /**
   * Loads the guest and everything about them. The list hands over the guest it already has,
   * which saves fetching every guest again; a direct visit still looks it up.
   */
  load(guestId: string, known: CrmGuest | null = null): void {
    this.isGuestLoading.set(true);
    this.guestError.set(null);
    this.notFound.set(false);
    this.loadStaffNames();

    if (known?.id === guestId) {
      this.isGuestLoading.set(false);
      this.guest.set(known);
      this.loadEverything(guestId);
      return;
    }

    // shortcut: the API has no single-guest endpoint, so the profile finds its guest in the full list.
    this.getGuests
      .execute()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (guests) => {
          const found = guests.find((g) => g.id === guestId) ?? null;
          this.isGuestLoading.set(false);
          if (!found) {
            this.notFound.set(true);
            return;
          }
          this.guest.set(found);
          this.loadEverything(guestId);
        },
        error: (error: HttpErrorResponse) => {
          this.isGuestLoading.set(false);
          this.guestError.set(this.guestErrorText(error.status));
        },
      });
  }

  /** Who wrote a note: "ti" for the signed-in user, a staff name, or null when it cannot be told. */
  authorOf(note: CrmGuestNote): string | null {
    if (!note.createdById) return null;
    if (note.createdById === this.session.currentUser()?.userId) return 'ti';
    return this.staffNames()[note.createdById] ?? null;
  }

  /** Adds or removes a tag at once and puts the old ones back if the API refuses. */
  toggleTag(tag: string): void {
    const id = this.guestId();
    if (!id) return;
    const before = this.tags();
    const after = before.includes(tag) ? before.filter((t) => t !== tag) : [...before, tag];
    this.setTags(after);
    this.updateTagsUseCase.execute(id, after).subscribe({ error: () => this.setTags(before) });
  }

  createNote(payload: CreateCrmGuestNoteRequest): Observable<void> {
    return this.createNoteUseCase.execute(this.guestId(), payload).pipe(tap(() => this.loadNotes(this.guestId())));
  }

  updateNote(noteId: string, payload: UpdateCrmGuestNoteRequest): Observable<void> {
    return this.updateNoteUseCase
      .execute(this.guestId(), noteId, payload)
      .pipe(tap(() => this.loadNotes(this.guestId())));
  }

  deleteNote(noteId: string): Observable<void> {
    return this.deleteNoteUseCase.execute(this.guestId(), noteId).pipe(tap(() => this.loadNotes(this.guestId())));
  }

  /** Pins or unpins at once and reverts if the API refuses. */
  togglePin(note: CrmGuestNote): void {
    const id = this.guestId();
    if (!id || !note.id) return;
    const before = note.status;
    const after = before === 'pinned' ? 'not_pinned' : 'pinned';
    this.setNoteStatus(note.id, after);
    this.pinNoteUseCase.execute(id, note.id).subscribe({ error: () => this.setNoteStatus(note.id, before) });
  }

  sendMessage(payload: SendCrmGuestMessageRequest): Observable<void> {
    return this.sendMessageUseCase.execute(this.guestId(), payload).pipe(tap(() => this.loadEmails(this.guestId())));
  }

  loadMoreRatings(): void {
    const page = this.ratingsPage();
    if (!page || !this.guestId()) return;
    this.loadRatings(this.guestId(), page.page + 1);
  }

  private loadEverything(guestId: string): void {
    this.loadBookings(guestId);
    this.loadNotes(guestId);
    this.loadEmails(guestId);
    this.loadRatings(guestId, 1);
    this.loadStats(guestId);
  }

  private loadStaffNames(): void {
    this.getStaff
      .execute()
      .pipe(
        map((staff) =>
          Object.fromEntries(
            staff.map((m) => [m.id, m.fullName || m.name || ''] as const).filter(([, name]) => name),
          ),
        ),
        // without names the notes simply do not say who wrote them
        catchError(() => of<Record<string, string>>({})),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((names) => this.staffNames.set(names));
  }

  private setTags(tags: string[]): void {
    this.guest.update((g) => (g ? { ...g, tags } : g));
  }

  private setNoteStatus(noteId: string, status: CrmGuestNote['status']): void {
    this.notes.update((notes) => notes.map((n) => (n.id === noteId ? { ...n, status } : n)));
  }

  private loadBookings(guestId: string): void {
    this.isBookingsLoading.set(true);
    this.bookingsError.set(null);
    this.getBookings
      .execute(guestId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (bookings) => this.withPlaceNames(bookings),
        error: (error: HttpErrorResponse) => {
          this.bookings.set([]);
          this.isBookingsLoading.set(false);
          this.bookingsError.set(
            error.status === 404
              ? 'No se encontraron reservas para este huésped.'
              : 'No se pudo cargar el historial de reservas. Inténtalo de nuevo.',
          );
        },
      });
  }

  /** Some bookings arrive without property or unit names; fill them from the property catalogue. */
  private withPlaceNames(bookings: CrmGuestBooking[]): void {
    const needProps = bookings.some((b) => b.propertyId && !b.propertyName);
    const unitPropIds = [...new Set(bookings.filter((b) => b.unitId && !b.unitName).map((b) => b.propertyId))];

    const propNames$ = needProps
      ? this.getProperties.execute().pipe(
          map((props) => toNameMap(props)),
          catchError(() => of<Record<string, string>>({})),
        )
      : of<Record<string, string>>({});
    const unitNames$ = unitPropIds.length
      ? forkJoin(unitPropIds.map((pid) => this.getUnits.execute(pid).pipe(catchError(() => of([]))))).pipe(
          map((lists) => toNameMap(lists.flat())),
        )
      : of<Record<string, string>>({});

    forkJoin({ props: propNames$, units: unitNames$ })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ props, units }) => {
        this.bookings.set(
          bookings.map((b) => ({
            ...b,
            propertyName: b.propertyName || props[b.propertyId] || '',
            unitName: b.unitName || units[b.unitId] || '',
          })),
        );
        this.isBookingsLoading.set(false);
      });
  }

  private loadNotes(guestId: string): void {
    this.isNotesLoading.set(true);
    this.getNotes
      .execute(guestId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (notes) => {
          this.notes.set(byNewest(notes));
          this.isNotesLoading.set(false);
        },
        error: () => {
          this.notes.set([]);
          this.isNotesLoading.set(false);
        },
      });
  }

  private loadEmails(guestId: string): void {
    this.isEmailsLoading.set(true);
    this.emailsError.set(null);
    this.getEmails
      .execute(guestId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (emails) => {
          this.emails.set(byNewest(emails));
          this.isEmailsLoading.set(false);
        },
        error: () => {
          this.emails.set([]);
          this.isEmailsLoading.set(false);
          this.emailsError.set('No se pudo cargar el historial de correos.');
        },
      });
  }

  private loadRatings(guestId: string, page: number): void {
    const first = page === 1;
    (first ? this.isRatingsLoading : this.isLoadingMoreRatings).set(true);
    if (first) this.ratingsError.set(null);

    this.getRatings
      .execute(guestId, { page, limit: RATINGS_PAGE_SIZE })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.ratings.update((current) => (first ? result.items : [...current, ...result.items]));
          this.ratingsAverage.set(result.averageRating);
          this.ratingsPage.set({ page: result.pagination.page, totalPages: result.pagination.totalPages });
          (first ? this.isRatingsLoading : this.isLoadingMoreRatings).set(false);
        },
        error: () => {
          (first ? this.isRatingsLoading : this.isLoadingMoreRatings).set(false);
          this.ratingsError.set('No se pudieron cargar las reseñas. Inténtalo de nuevo.');
        },
      });
  }

  private loadStats(guestId: string): void {
    this.isStatsLoading.set(true);
    this.statsError.set(null);
    this.getStats
      .execute(guestId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (stats) => {
          this.stats.set(stats);
          this.isStatsLoading.set(false);
        },
        error: () => {
          this.isStatsLoading.set(false);
          this.statsError.set('No se pudieron cargar las estadísticas. Inténtalo de nuevo.');
        },
      });
  }

  private guestErrorText(status: number): string {
    if (status === 401) return 'Tu sesión expiró. Inicia sesión nuevamente.';
    if (status === 403) return 'No tienes permisos para ver este huésped.';
    return 'No se pudo cargar el perfil del huésped. Inténtalo de nuevo.';
  }
}
