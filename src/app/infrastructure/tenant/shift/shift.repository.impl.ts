import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ShiftRepository } from '@/domain/tenant/shift/shift.repository';
import { CreateShiftDto, ShiftResponse, UpdateShiftDto } from '@/domain/tenant/shift/shift.model';
import { environment } from '@env';

@Injectable({ providedIn: 'root' })
export class ShiftRepositoryImpl extends ShiftRepository {
  private readonly http = inject(HttpClient);

  createShift(data: CreateShiftDto): Observable<ShiftResponse> {
    return this.http.post<ShiftResponse>(
      `${environment.apiUrl}${environment.shifts.endpoint}`,
      data,

    );
  }

  getShifts(propertyId?: string, startDate?: string, endDate?: string): Observable<ShiftResponse[]> {
    let params = new HttpParams();
    if (propertyId) {
      params = params.set('propertyId', propertyId);
    }
    // The API filters by `dateFrom` / `dateTo`; it rejects any other query key.
    if (startDate) {
      params = params.set('dateFrom', startDate);
    }
    if (endDate) {
      params = params.set('dateTo', endDate);
    }

    return this.http
      .get<{ data: { items: ShiftResponse[] } }>(
        `${environment.apiUrl}${environment.shifts.endpoint}`,
        { params }
      )
      .pipe(map((res) => res.data.items));
  }
  updateShift(id: string, data: UpdateShiftDto): Observable<ShiftResponse> {
    return this.http.patch<ShiftResponse>(
      `${environment.apiUrl}${environment.shifts.endpoint}/${id}`,
      data
    );
  }

  assignStaff(id: string, staffMemberIds: string[]): Observable<ShiftResponse> {
    return this.http.patch<ShiftResponse>(
      `${environment.apiUrl}${environment.shifts.endpoint}/${id}/assign-staff`,
      { staffMemberIds }
    );
  }

  unassignStaff(id: string, staffMemberIds: string[]): Observable<ShiftResponse> {
    return this.http.patch<ShiftResponse>(
      `${environment.apiUrl}${environment.shifts.endpoint}/${id}/unassign-staff`,
      { staffMemberIds }
    );
  }

  deleteShift(id: string): Observable<void> {
    return this.http.delete<void>(
      `${environment.apiUrl}${environment.shifts.endpoint}/${id}`
    );
  }
}

