import { Observable } from 'rxjs';
import { GetPresignedUrlRequest, GetPresignedUrlResponse } from '@/domain/tenant/storage/storage.model';

export abstract class StorageRepository {
  abstract getPresignedUrl(data: GetPresignedUrlRequest): Observable<GetPresignedUrlResponse>;
  /** Emits the uploaded fraction (0 → 1) and completes once stored; unsubscribing aborts the upload. */
  abstract uploadToPresignedUrl(presignedUrl: string, file: File): Observable<number>;
}
