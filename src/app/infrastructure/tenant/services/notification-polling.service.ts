import { Injectable, computed, inject, signal } from '@angular/core';
import {
  catchError,
  EMPTY,
  forkJoin,
  interval,
  map,
  Observable,
  of,
  startWith,
  Subscription,
  switchMap,
  tap,
} from 'rxjs';
import { Notification } from '@/domain/tenant/notification/notification.model';
import { Reservation } from '@/domain/shared/reservation/reservation.model';
import { IncidentReport } from '@/domain/tenant/incident-report/incident-report.model';
import { GetReservationsUseCase } from '@/domain/shared/reservation/use-cases/get-reservations.use-case';
import { GetIncidentReportsUseCase } from '@/domain/tenant/incident-report/use-cases/get-incident-reports.use-case';
import { GetTenantGuestsUseCase } from '@/domain/tenant/tenant-guest/use-cases/get-tenant-guests.use-case';
import { GetUnitUseCase } from '@/domain/shared/property/use-cases/get-unit.use-case';
import { UserSessionService } from './user-session.service';

const POLL_INTERVAL_MS = 15_000;

/** Guest and room names for the reservations being announced, by id. */
interface Names {
  guests: Record<string, string>;
  units: Record<string, string>;
}

@Injectable({ providedIn: 'root' })
export class NotificationPollingService {
  private readonly getReservationsUseCase = inject(GetReservationsUseCase);
  private readonly getIncidentReportsUseCase = inject(GetIncidentReportsUseCase);
  private readonly userSessionService = inject(UserSessionService);
  private readonly getTenantGuestsUseCase = inject(GetTenantGuestsUseCase);
  private readonly getUnitUseCase = inject(GetUnitUseCase);

  private readonly _notifications = signal<Notification[]>([]);
  readonly notifications = this._notifications.asReadonly();
  readonly unreadCount = computed(() => this._notifications().filter((n) => !n.read).length);

  private pollingSubscription?: Subscription;
  private readonly seenReservationIds = new Set<string>();
  private readonly seenIncidentIds = new Set<string>();

  startPolling(): void {
    if (this.pollingSubscription) return;

    this.pollingSubscription = interval(POLL_INTERVAL_MS)
      .pipe(
        startWith(0),
        switchMap(() => this.runPoll()),
        catchError((err) => {
          console.error('Notification polling failed', err);
          return EMPTY;
        }),
      )
      .subscribe();
  }

  stopPolling(): void {
    this.pollingSubscription?.unsubscribe();
    this.pollingSubscription = undefined;
  }

  markAllRead(): void {
    this._notifications.update((list) => list.map((n) => (n.read ? n : { ...n, read: true })));
  }

  private runPoll(): Observable<void> {
    const tenantId = this.userSessionService.tenantId;
    if (!tenantId) {
      return of(undefined);
    }

    return forkJoin({
      reservations: this.fetchPendingReservations(tenantId),
      incidents: this.fetchIncidentReports(tenantId),
    }).pipe(
      switchMap(({ reservations, incidents }) => {
        const fresh = reservations.filter((r) => !this.seenReservationIds.has(r.id));
        return this.namesFor(fresh).pipe(
          tap((names) => this.processNewItems(fresh, incidents, names)),
        );
      }),
      map(() => undefined),
    );
  }

  /**
   * The API lists reservations with ids only, so names are looked up just for the new ones:
   * one guest list call and one call per room. A failed lookup leaves that name out.
   */
  private namesFor(reservations: Reservation[]): Observable<Names> {
    if (reservations.length === 0) return of({ guests: {}, units: {} });

    const unitIds = [...new Set(reservations.map((r) => r.unitId).filter(Boolean))];
    const units$ = unitIds.length
      ? forkJoin(
          unitIds.map((id) =>
            this.getUnitUseCase.execute(id).pipe(
              map((unit) => unit?.name ?? ''),
              catchError(() => of('')),
            ),
          ),
        )
      : of<string[]>([]);
    const guests$ = this.getTenantGuestsUseCase.execute().pipe(catchError(() => of([])));

    return forkJoin({ guests: guests$, units: units$ }).pipe(
      map(({ guests, units }) => ({
        guests: Object.fromEntries(guests.map((g) => [g.id, g.fullName || g.name || ''])),
        units: Object.fromEntries(unitIds.map((id, i) => [id, units[i]])),
      })),
    );
  }

  private fetchPendingReservations(tenantId: string): Observable<Reservation[]> {
    return this.getReservationsUseCase
      .execute({ tenantId, status: 'pending', page: 1, limit: 1000 })
      .pipe(
        map((paginated) => paginated.reservations),
        catchError((err) => {
          console.error('Error polling pending reservations', err);
          return of([]);
        }),
      );
  }

  private fetchIncidentReports(tenantId: string): Observable<IncidentReport[]> {
    return this.getIncidentReportsUseCase.execute(tenantId).pipe(
      catchError((err) => {
        console.error('Error polling incident reports', err);
        return of([]);
      }),
    );
  }

  private processNewItems(reservations: Reservation[], incidents: IncidentReport[], names: Names): void {
    const newNotifications: Notification[] = [];

    for (const reservation of reservations) {
      if (!this.seenReservationIds.has(reservation.id)) {
        this.seenReservationIds.add(reservation.id);
        newNotifications.push(this.buildReservationNotification(reservation, names));
      }
    }

    for (const incident of incidents) {
      if (!this.seenIncidentIds.has(incident.id)) {
        this.seenIncidentIds.add(incident.id);
        newNotifications.push(this.buildIncidentNotification(incident));
      }
    }

    if (newNotifications.length === 0) return;

    newNotifications.sort((a, b) => b.detectedAt.getTime() - a.detectedAt.getTime());
    this._notifications.update((list) => {
      const merged = [...newNotifications, ...list];
      merged.sort((a, b) => b.detectedAt.getTime() - a.detectedAt.getTime());
      return merged;
    });
  }

  private buildReservationNotification(reservation: Reservation, names: Names): Notification {
    const guest = reservation.guestName?.trim() || names.guests[reservation.guestId]?.trim();
    const room = reservation.room?.trim() || names.units[reservation.unitId]?.trim();
    const checkIn = reservation.checkIn
      ? new Date(reservation.checkIn).toLocaleDateString('es-CO', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          timeZone: 'UTC',
        })
      : 'Fecha por definir';

    return {
      id: `reservation-${reservation.id}`,
      type: 'reservation',
      // Never an id: a name that could not be found is left out. Room names already say
      // what they are ("Habitación doble 201", "Suite 5"), so no "Habitación" prefix.
      message: [guest ? 'Nueva reserva de ' + guest : 'Nueva reserva', room].filter(Boolean).join(' — ') + ', ' + checkIn,
      detectedAt: new Date(),
      read: false,
    };
  }

  private buildIncidentNotification(incident: IncidentReport): Notification {
    const description = this.truncate(incident.description, 80);
    return {
      id: `incident-${incident.id}`,
      type: 'labor',
      message: `${incident.title} — ${description}`,
      detectedAt: new Date(),
      read: false,
    };
  }

  private truncate(value: string, maxLength: number): string {
    const trimmed = value?.trim() ?? '';
    return trimmed.length > maxLength ? `${trimmed.slice(0, maxLength)}…` : trimmed;
  }
}
