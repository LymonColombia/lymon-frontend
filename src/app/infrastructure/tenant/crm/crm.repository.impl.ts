import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, forkJoin, map, of, switchMap } from 'rxjs';
import {
  CreateCrmGuestNoteRequest,
  GetCrmGuestBookingsResponse,
  GetCrmGuestEmailsResponse,
  GetCrmGuestNotesResponse,
  GetCrmGuestRatingsParams,
  GetCrmGuestRatingsResponse,
  GetCrmGuestsParams,
  GetCrmGuestsResponse,
  GetCrmGuestStatsResponse,
  GuestCategory,
  SaveGuestCategoryRequest,
  SendCrmGuestMessageRequest,
  UpdateCrmGuestNoteRequest,
  UpdateCrmGuestTagsRequest,
} from '@/domain/tenant/crm/crm-guest.model';
import { CrmRepository } from '@/domain/tenant/crm/crm.repository';
import { CrmMapper } from '@/infrastructure/tenant/crm/crm.mapper';
import { CrmGuestBookingDto, CrmGuestDto, CrmGuestEmailDto, CrmGuestNoteDto, CrmGuestRatingsResponseDto, CrmGuestStatsDto, PaginatedResponseDto } from '@/infrastructure/tenant/crm/crm.dto';
import { environment } from '@env';

const BASE_URL = `${environment.apiUrl}${environment.crm.endpoint}`;
/** Items per request when reading a whole collection; the API has no upper bound on `limit`. */
const ALL_PAGES_LIMIT = 100;

type QueryParams = Record<string, string | number>;

@Injectable({ providedIn: 'root' })
export class CrmRepositoryImpl extends CrmRepository {
  private readonly http = inject(HttpClient);

  getGuests(params?: GetCrmGuestsParams): Observable<GetCrmGuestsResponse> {
    return this.getAllPages<CrmGuestDto>(`${BASE_URL}${environment.crm.guestsEndpoint}`, {
      ...(params?.sortBy && { sortBy: params.sortBy }),
      ...(params?.sortDirection && { sortDirection: params.sortDirection }),
      ...(params?.propertyId && { propertyId: params.propertyId }),
    }).pipe(map((items) => ({ data: CrmMapper.toGuests(items) })));
  }

  getGuestBookings(guestId: string): Observable<GetCrmGuestBookingsResponse> {
    return this.getAllPages<CrmGuestBookingDto>(`${BASE_URL}${environment.crm.guestsEndpoint}/${guestId}/bookings`).pipe(
      map((items) => ({ data: CrmMapper.toGuestBookings(items) })),
    );
  }

  getGuestNotes(guestId: string): Observable<GetCrmGuestNotesResponse> {
    return this.getAllPages<CrmGuestNoteDto>(`${BASE_URL}${environment.crm.guestsEndpoint}/${guestId}/notes`).pipe(
      map((items) => ({ data: CrmMapper.toGuestNotes(items) })),
    );
  }

  createGuestNote(guestId: string, data: CreateCrmGuestNoteRequest): Observable<void> {
    return this.http.post<void>(
      `${BASE_URL}${environment.crm.guestsEndpoint}/${guestId}/notes`,
      data,
    );
  }

  updateGuestNote(guestId: string, noteId: string, data: UpdateCrmGuestNoteRequest): Observable<void> {
    return this.http.patch<void>(
      `${BASE_URL}${environment.crm.guestsEndpoint}/${guestId}/notes/${noteId}`,
      data,
    );
  }

  deleteGuestNote(guestId: string, noteId: string): Observable<void> {
    return this.http.delete<void>(
      `${BASE_URL}${environment.crm.guestsEndpoint}/${guestId}/notes/${noteId}`,
    );
  }

  pinGuestNote(guestId: string, noteId: string): Observable<void> {
    return this.http.patch<void>(
      `${BASE_URL}${environment.crm.guestsEndpoint}/${guestId}/notes/${noteId}/pin`,
      {},
    );
  }

  getGuestEmails(guestId: string): Observable<GetCrmGuestEmailsResponse> {
    return this.getAllPages<CrmGuestEmailDto>(`${BASE_URL}/guests/${guestId}/emails`).pipe(
      map((items) => ({ data: CrmMapper.toGuestEmails(items) })),
    );
  }

  sendGuestMessage(guestId: string, data: SendCrmGuestMessageRequest): Observable<void> {
    return this.http.post<void>(
      `${BASE_URL}${environment.crm.guestsEndpoint}/${guestId}/messages`,
      data,
    );
  }

  updateGuestTags(guestId: string, data: UpdateCrmGuestTagsRequest): Observable<void> {
    return this.http.patch<void>(
      `${BASE_URL}${environment.crm.guestsEndpoint}/${guestId}/tags`,
      data,
    );
  }

  getGuestCategories(guestId?: string): Observable<GuestCategory[]> {
    const url = guestId
      ? `${BASE_URL}${environment.crm.guestsEndpoint}/${guestId}/categories`
      : `${BASE_URL}/guest-categories`;
    return this.http.get<{ data: GuestCategory[] }>(url).pipe(map((res) => res.data));
  }

  saveGuestCategory(data: SaveGuestCategoryRequest, id?: string): Observable<GuestCategory> {
    const request = id
      ? this.http.patch<{ data: GuestCategory }>(`${BASE_URL}/guest-categories/${id}`, data)
      : this.http.post<{ data: GuestCategory }>(`${BASE_URL}/guest-categories`, data);
    return request.pipe(map((res) => res.data));
  }

  deleteGuestCategory(id: string): Observable<void> {
    return this.http.delete<void>(`${BASE_URL}/guest-categories/${id}`);
  }

  setGuestCategories(guestId: string, categoryIds: string[]): Observable<GuestCategory[]> {
    return this.http
      .put<{ data: GuestCategory[] }>(`${BASE_URL}${environment.crm.guestsEndpoint}/${guestId}/categories`, { categoryIds })
      .pipe(map((res) => res.data));
  }

  getGuestStats(guestId: string): Observable<GetCrmGuestStatsResponse> {
    return this.http
      .get<{ data: CrmGuestStatsDto }>(`${BASE_URL}${environment.crm.guestsEndpoint}/${guestId}/stats`)
      .pipe(map((res) => ({ data: CrmMapper.toGuestStats(res.data) })));
  }

  getGuestRatings(guestId: string, params?: GetCrmGuestRatingsParams): Observable<GetCrmGuestRatingsResponse> {
    return this.http
      .get<{ data: CrmGuestRatingsResponseDto }>(`${BASE_URL}${environment.crm.guestsEndpoint}/${guestId}/ratings`, {
        params: {
          ...(params?.page && { page: params.page }),
          ...(params?.limit && { limit: params.limit }),
        },
      })
      .pipe(map((res) => ({ data: CrmMapper.toGuestRatings(res.data) })));
  }

  /**
   * Reads every page of a paginated CRM collection: the first page says how many there are,
   * the rest are fetched together. The views filter and sort in the browser, so they need all of it.
   */
  private getAllPages<T>(url: string, params: QueryParams = {}): Observable<T[]> {
    const page = (n: number) =>
      this.http
        .get<{ data: PaginatedResponseDto<T> }>(url, { params: { ...params, page: n, limit: ALL_PAGES_LIMIT } })
        .pipe(map((res) => res.data));

    return page(1).pipe(
      switchMap((first) => {
        const totalPages = first.pagination?.totalPages ?? 1;
        if (totalPages <= 1) return of(first.items);
        const rest = Array.from({ length: totalPages - 1 }, (_, i) => page(i + 2));
        return forkJoin(rest).pipe(map((pages) => [first.items, ...pages.map((p) => p.items)].flat()));
      }),
    );
  }
}
