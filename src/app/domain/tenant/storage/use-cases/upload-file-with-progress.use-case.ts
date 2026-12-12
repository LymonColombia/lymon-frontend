import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { endWith, map, switchMap } from 'rxjs/operators';
import { StorageRepository } from '@/domain/tenant/storage/storage.repository';
import { MediaCategory, UploadProgress } from '@/domain/tenant/storage/storage.model';

/** Same upload as UploadFileUseCase, reporting each step; unsubscribing cancels it. */
@Injectable({ providedIn: 'root' })
export class UploadFileWithProgressUseCase {
  private readonly storageRepository = inject(StorageRepository);

  execute(file: File, category: MediaCategory): Observable<UploadProgress> {
    return this.storageRepository
      .getPresignedUrl({ fileName: file.name, contentType: file.type, fileSize: file.size, category })
      .pipe(
        switchMap(({ presignedUrl, fileUrl, key }) =>
          this.storageRepository.uploadToPresignedUrl(presignedUrl, file).pipe(
            map((fraction): UploadProgress => ({ fraction, uploaded: null })),
            endWith<UploadProgress>({
              fraction: 1,
              uploaded: { fileUrl, key, fileName: file.name, contentType: file.type },
            }),
          ),
        ),
      );
  }
}
