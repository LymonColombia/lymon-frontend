import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { firstValueFrom } from 'rxjs';

import { StorageRepositoryImpl } from './storage.repository.impl';
import { environment } from '@env';
import { GetPresignedUrlRequest, GetPresignedUrlResponse } from '@/domain/tenant/storage/storage.model';
import { GetPresignedUrlResponseDto } from '@/infrastructure/tenant/storage/storage.dto';

const PRESIGNED_URL_ENDPOINT = `${environment.apiUrl}${environment.storage.endpoint}`;

describe('StorageRepositoryImpl', () => {
  let repository: StorageRepositoryImpl;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [StorageRepositoryImpl, provideHttpClient(), provideHttpClientTesting()],
    });

    repository = TestBed.inject(StorageRepositoryImpl);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  describe('getPresignedUrl()', () => {
    const request: GetPresignedUrlRequest = {
      fileName: 'photo.jpg',
      contentType: 'image/jpeg',
      fileSize: 1024,
      category: 'experiences',
    };

    const mockDto: GetPresignedUrlResponseDto = {
      message: 'Presigned URL generated',
      data: {
        presignedUrl: 'https://r2.example.com/presigned?token=abc123',
        fileUrl: 'https://cdn.example.com/uploads/photo.jpg',
        key: 'uploads/photo.jpg',
      },
    };

    it('should POST to the storage endpoint with the request body', () => {
      repository.getPresignedUrl(request).subscribe();

      const req = httpMock.expectOne(PRESIGNED_URL_ENDPOINT);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(request);
      req.flush(mockDto);
    });

    it('should map the response DTO data field to a GetPresignedUrlResponse', () => {
      const expected: GetPresignedUrlResponse = {
        presignedUrl: mockDto.data.presignedUrl,
        fileUrl: mockDto.data.fileUrl,
        key: mockDto.data.key,
      };

      repository.getPresignedUrl(request).subscribe((response) => {
        expect(response).toEqual(expected);
      });

      const req = httpMock.expectOne(PRESIGNED_URL_ENDPOINT);
      req.flush(mockDto);
    });

    it('should not expose the message wrapper field from the DTO', () => {
      repository.getPresignedUrl(request).subscribe((response) => {
        expect((response as unknown as Record<string, unknown>)['message']).toBeUndefined();
      });

      const req = httpMock.expectOne(PRESIGNED_URL_ENDPOINT);
      req.flush(mockDto);
    });

    it('should propagate HTTP errors from the server', () => {
      return new Promise<void>((resolve) => {
        repository.getPresignedUrl(request).subscribe({
          error: (err) => {
            expect(err.status).toBe(500);
            resolve();
          },
        });

        const req = httpMock.expectOne(PRESIGNED_URL_ENDPOINT);
        req.flush({ message: 'Internal Server Error' }, { status: 500, statusText: 'Server Error' });
      });
    });

    it('should propagate 401 Unauthorized errors from the server', () => {
      return new Promise<void>((resolve) => {
        repository.getPresignedUrl(request).subscribe({
          error: (err) => {
            expect(err.status).toBe(401);
            resolve();
          },
        });

        const req = httpMock.expectOne(PRESIGNED_URL_ENDPOINT);
        req.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
      });
    });
  });

  describe('uploadToPresignedUrl()', () => {
    const PRESIGNED_URL = 'https://r2.example.com/bucket/uploads/photo.jpg?X-Amz-Signature=abc';

    /** Stands in for XMLHttpRequest; the test drives its progress and outcome. */
    class FakeXhr {
      static last: FakeXhr;
      static readonly DONE = 4;
      readyState = 1;
      status = 0;
      responseText = '';
      method = '';
      url = '';
      body: unknown = null;
      headers: Record<string, string> = {};
      aborted = false;
      upload: { onprogress: ((e: Partial<ProgressEvent>) => void) | null } = { onprogress: null };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;

      constructor() {
        FakeXhr.last = this;
      }

      open(method: string, url: string): void {
        this.method = method;
        this.url = url;
      }

      setRequestHeader(name: string, value: string): void {
        this.headers[name] = value;
      }

      send(body: unknown): void {
        this.body = body;
      }

      abort(): void {
        this.aborted = true;
      }

      progress(loaded: number, total: number): void {
        this.upload.onprogress?.({ lengthComputable: true, loaded, total });
      }

      finish(status: number, responseText = ''): void {
        this.readyState = FakeXhr.DONE;
        this.status = status;
        this.responseText = responseText;
        this.onload?.();
      }
    }

    const makeFile = (name = 'photo.jpg', type = 'image/jpeg'): File =>
      new File(['file-content'], name, { type });

    beforeEach(() => {
      vi.stubGlobal('XMLHttpRequest', FakeXhr);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('should PUT the file to the presigned URL with its MIME type', () => {
      const file = makeFile('document.pdf', 'application/pdf');
      repository.uploadToPresignedUrl(PRESIGNED_URL, file).subscribe();

      expect(FakeXhr.last.method).toBe('PUT');
      expect(FakeXhr.last.url).toBe(PRESIGNED_URL);
      expect(FakeXhr.last.body).toBe(file);
      expect(FakeXhr.last.headers).toEqual({ 'Content-Type': 'application/pdf' });
    });

    it('should NOT send an Authorization header, nor go through HttpClient', () => {
      // Presigned URLs reject the app token; XHR bypasses the auth interceptor.
      repository.uploadToPresignedUrl(PRESIGNED_URL, makeFile()).subscribe();

      expect(FakeXhr.last.headers).not.toHaveProperty('Authorization');
      expect(httpMock.match(PRESIGNED_URL)).toHaveLength(0);
    });

    it('should emit the uploaded fraction and complete with 1 on success', () => {
      const seen: number[] = [];
      let completed = false;
      repository.uploadToPresignedUrl(PRESIGNED_URL, makeFile()).subscribe({
        next: (fraction) => seen.push(fraction),
        complete: () => (completed = true),
      });

      FakeXhr.last.progress(25, 100);
      FakeXhr.last.progress(75, 100);
      FakeXhr.last.finish(200);

      expect(seen).toEqual([0.25, 0.75, 1]);
      expect(completed).toBe(true);
    });

    it('should propagate upload errors with the status and body', async () => {
      const result = firstValueFrom(repository.uploadToPresignedUrl(PRESIGNED_URL, makeFile()));
      FakeXhr.last.finish(403, 'Forbidden');

      await expect(result).rejects.toThrow('Upload failed (403): Forbidden');
    });

    it('should abort the request when unsubscribed mid-upload', () => {
      const sub = repository.uploadToPresignedUrl(PRESIGNED_URL, makeFile()).subscribe();
      FakeXhr.last.progress(10, 100);
      sub.unsubscribe();

      expect(FakeXhr.last.aborted).toBe(true);
    });

    it('should not abort a request that already finished', () => {
      const sub = repository.uploadToPresignedUrl(PRESIGNED_URL, makeFile()).subscribe();
      FakeXhr.last.finish(200);
      sub.unsubscribe();

      expect(FakeXhr.last.aborted).toBe(false);
    });
  });
});
