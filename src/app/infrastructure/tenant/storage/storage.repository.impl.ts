import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { StorageRepository } from '@/domain/tenant/storage/storage.repository';
import { GetPresignedUrlRequest, GetPresignedUrlResponse } from '@/domain/tenant/storage/storage.model';
import { GetPresignedUrlResponseDto } from '@/infrastructure/tenant/storage/storage.dto';
import { environment } from '@env';

const HTTP_OK_MIN = 200;
const HTTP_OK_MAX = 300;

@Injectable({ providedIn: 'root' })
export class StorageRepositoryImpl extends StorageRepository {
  private readonly http = inject(HttpClient);

  getPresignedUrl(data: GetPresignedUrlRequest): Observable<GetPresignedUrlResponse> {
    return this.http
      .post<GetPresignedUrlResponseDto>(`${environment.apiUrl}${environment.storage.endpoint}`, data)
      .pipe(map((res) => res.data));
  }

  // XHR rather than HttpClient: it reports upload progress and skips the auth interceptor,
  // whose Authorization header the presigned URL would reject.
  uploadToPresignedUrl(presignedUrl: string, file: File): Observable<number> {
    return new Observable<number>((subscriber) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', presignedUrl);
      xhr.setRequestHeader('Content-Type', file.type);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) subscriber.next(event.loaded / event.total);
      };
      xhr.onload = () => {
        if (xhr.status >= HTTP_OK_MIN && xhr.status < HTTP_OK_MAX) {
          subscriber.next(1);
          subscriber.complete();
        } else {
          subscriber.error(new Error(`Upload failed (${xhr.status}): ${xhr.responseText}`));
        }
      };
      xhr.onerror = () => subscriber.error(new Error('Upload failed: network error'));
      xhr.send(file);
      return () => {
        if (xhr.readyState !== XMLHttpRequest.DONE) xhr.abort();
      };
    });
  }
}
