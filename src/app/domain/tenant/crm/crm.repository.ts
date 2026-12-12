import { Observable } from 'rxjs';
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

export abstract class CrmRepository {
  abstract getGuests(params?: GetCrmGuestsParams): Observable<GetCrmGuestsResponse>;
  abstract getGuestBookings(guestId: string): Observable<GetCrmGuestBookingsResponse>;
  abstract getGuestNotes(guestId: string): Observable<GetCrmGuestNotesResponse>;
  abstract getGuestEmails(guestId: string): Observable<GetCrmGuestEmailsResponse>;
  abstract createGuestNote(guestId: string, data: CreateCrmGuestNoteRequest): Observable<void>;
  abstract updateGuestNote(guestId: string, noteId: string, data: UpdateCrmGuestNoteRequest): Observable<void>;
  abstract deleteGuestNote(guestId: string, noteId: string): Observable<void>;
  abstract pinGuestNote(guestId: string, noteId: string): Observable<void>;
  abstract sendGuestMessage(guestId: string, data: SendCrmGuestMessageRequest): Observable<void>;
  abstract updateGuestTags(guestId: string, data: UpdateCrmGuestTagsRequest): Observable<void>;
  abstract getGuestRatings(guestId: string, params?: GetCrmGuestRatingsParams): Observable<GetCrmGuestRatingsResponse>;
  abstract getGuestStats(guestId: string): Observable<GetCrmGuestStatsResponse>;
  /** The tenant's categories, or only the guest's when guestId is given. */
  abstract getGuestCategories(guestId?: string): Observable<GuestCategory[]>;
  /** Creates the category, or edits it when an id is given. */
  abstract saveGuestCategory(data: SaveGuestCategoryRequest, id?: string): Observable<GuestCategory>;
  abstract deleteGuestCategory(id: string): Observable<void>;
  /** Replaces the guest's categories; returns the ones now assigned. */
  abstract setGuestCategories(guestId: string, categoryIds: string[]): Observable<GuestCategory[]>;
}
