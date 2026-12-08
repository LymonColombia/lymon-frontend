import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, map, of, throwError } from 'rxjs';
import { AuthRepository } from '@/domain/tenant/auth/auth.repository';
import { OnboardRequest, SessionState } from '@/domain/tenant/auth/auth.model';
import { AuthMapper, MeDto, SessionErrorDto } from '@/infrastructure/tenant/auth/auth.mapper';
import { environment } from '@env';

const BASE_URL = `${environment.apiUrl}${environment.auth.endpoint}`;

@Injectable({ providedIn: 'root' })
export class AuthRepositoryImpl extends AuthRepository {
  private readonly http = inject(HttpClient);

  loadSession(): Observable<SessionState> {
    return this.http.get<MeDto>(`${BASE_URL}/me`).pipe(
      map((res) => AuthMapper.toReadySession(res)),
      catchError((err: unknown) => {
        const blocked =
          err instanceof HttpErrorResponse && err.status === 403
            ? AuthMapper.toBlockedSession(err.error as SessionErrorDto)
            : null;
        return blocked ? of(blocked) : throwError(() => err);
      }),
    );
  }

  onboard(data: OnboardRequest): Observable<void> {
    return this.http.post<unknown>(`${environment.apiUrl}/onboarding`, data).pipe(map(() => undefined));
  }
}
