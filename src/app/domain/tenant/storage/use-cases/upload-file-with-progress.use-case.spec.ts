import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, Subject, throwError, toArray } from 'rxjs';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { UploadFileWithProgressUseCase } from './upload-file-with-progress.use-case';
import { StorageRepository } from '@/domain/tenant/storage/storage.repository';

describe('UploadFileWithProgressUseCase', () => {
  const PRESIGNED = { presignedUrl: 'https://r2.example.com/put', fileUrl: 'https://cdn.example.com/p/a.jpg', key: 't/properties/a.jpg' };
  const file = new File(['x'], 'a.jpg', { type: 'image/jpeg' });
  let repo: { getPresignedUrl: ReturnType<typeof vi.fn>; uploadToPresignedUrl: ReturnType<typeof vi.fn> };
  let useCase: UploadFileWithProgressUseCase;

  beforeEach(() => {
    repo = {
      getPresignedUrl: vi.fn().mockReturnValue(of(PRESIGNED)),
      uploadToPresignedUrl: vi.fn().mockReturnValue(of(0.4, 1)),
    };
    TestBed.configureTestingModule({ providers: [{ provide: StorageRepository, useValue: repo }] });
    useCase = TestBed.inject(UploadFileWithProgressUseCase);
  });

  it('asks for a presigned URL in the given category', async () => {
    await firstValueFrom(useCase.execute(file, 'properties').pipe(toArray()));

    expect(repo.getPresignedUrl).toHaveBeenCalledWith({
      fileName: 'a.jpg',
      contentType: 'image/jpeg',
      fileSize: file.size,
      category: 'properties',
    });
  });

  it('reports every fraction, then the stored file once', async () => {
    const steps = await firstValueFrom(useCase.execute(file, 'properties').pipe(toArray()));

    expect(steps).toEqual([
      { fraction: 0.4, uploaded: null },
      { fraction: 1, uploaded: null },
      {
        fraction: 1,
        uploaded: { fileUrl: PRESIGNED.fileUrl, key: PRESIGNED.key, fileName: 'a.jpg', contentType: 'image/jpeg' },
      },
    ]);
  });

  it('propagates a failed upload without reporting a stored file', async () => {
    repo.uploadToPresignedUrl.mockReturnValue(throwError(() => new Error('boom')));

    await expect(firstValueFrom(useCase.execute(file, 'properties').pipe(toArray()))).rejects.toThrow('boom');
  });

  it('cancels the upload when unsubscribed', () => {
    const upload = new Subject<number>();
    repo.uploadToPresignedUrl.mockReturnValue(upload);

    useCase.execute(file, 'properties').subscribe().unsubscribe();

    expect(upload.observed).toBe(false);
  });
});
