import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UploadProgress } from '@/domain/tenant/storage/storage.model';
import { MAX_IMAGE_BYTES } from '@/domain/tenant/storage/storage.constants';
import { UploadFileWithProgressUseCase } from '@/domain/tenant/storage/use-cases/upload-file-with-progress.use-case';
import { MediaGalleryInputComponent, MediaGalleryState, formatBytes } from './media-gallery-input';

const image = (name: string, size = 10, type = 'image/jpeg'): File => new File([new Uint8Array(size)], name, { type });

describe('MediaGalleryInputComponent', () => {
  /** One controllable stream per started upload, by file name. */
  let uploads: Map<string, Subject<UploadProgress>>;
  let states: MediaGalleryState[];

  const finish = (name: string): void => {
    const upload = uploads.get(name)!;
    upload.next({ fraction: 1, uploaded: { key: `t/properties/${name}`, fileUrl: `https://cdn/${name}`, fileName: name, contentType: 'image/jpeg' } });
    upload.complete();
  };

  async function setup() {
    uploads = new Map();
    states = [];
    TestBed.configureTestingModule({
      imports: [MediaGalleryInputComponent],
      providers: [
        {
          provide: UploadFileWithProgressUseCase,
          useValue: {
            execute: vi.fn((file: File) => {
              const subject = new Subject<UploadProgress>();
              uploads.set(file.name, subject);
              return subject;
            }),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(MediaGalleryInputComponent);
    fixture.componentRef.setInput('category', 'properties');
    fixture.componentRef.setInput('initialItems', [{ key: 't/properties/old.jpg', url: 'https://cdn/old.jpg' }]);
    fixture.componentInstance.stateChange.subscribe((s) => states.push(s));
    fixture.detectChanges();
    return { fixture, gallery: fixture.componentInstance };
  }

  function add(gallery: MediaGalleryInputComponent, ...files: File[]): void {
    gallery.onZoneDrop(files);
    gallery.uploadStaged();
  }

  beforeEach(() => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }));
  });

  afterEach(() => vi.unstubAllGlobals());

  it('starts from the stored photos and reports them', async () => {
    const { gallery } = await setup();

    expect(gallery.tiles().map((t) => t.status)).toEqual(['done']);
    expect(states.at(-1)).toEqual({ items: [{ key: 't/properties/old.jpg', url: 'https://cdn/old.jpg' }], busy: false });
  });

  it('refuses wrong types, oversize files and files past the limit, keeping the rest', async () => {
    const { fixture, gallery } = await setup();
    fixture.componentRef.setInput('max', 3);

    gallery.onZoneDrop([
      image('doc.pdf', 10, 'application/pdf'),
      image('big.jpg', MAX_IMAGE_BYTES + 1),
      image('a.jpg'),
      image('b.jpg'),
      image('c.jpg'),
    ]);

    expect(gallery.stagedView().map((s) => s.problem)).toEqual(['type', 'size', null, null, 'room']);
    expect(gallery.acceptedCount()).toBe(2);
  });

  it('uploads in gallery order, three at a time, and stays busy until all are stored', async () => {
    const { fixture, gallery } = await setup();
    add(gallery, image('1.jpg'), image('2.jpg'), image('3.jpg'), image('4.jpg'));
    fixture.detectChanges();

    expect([...uploads.keys()]).toEqual(['1.jpg', '2.jpg', '3.jpg']);
    expect(gallery.tiles().map((t) => t.status)).toEqual(['done', 'uploading', 'uploading', 'uploading', 'queued']);
    expect(states.at(-1)?.busy).toBe(true);

    finish('2.jpg');
    expect([...uploads.keys()]).toContain('4.jpg');

    finish('1.jpg');
    finish('3.jpg');
    finish('4.jpg');
    fixture.detectChanges();

    expect(states.at(-1)).toEqual({
      items: ['old.jpg', '1.jpg', '2.jpg', '3.jpg', '4.jpg'].map((n) => ({ key: `t/properties/${n}`, url: `https://cdn/${n}` })),
      busy: false,
    });
  });

  it('tracks each file’s own progress', async () => {
    const { gallery } = await setup();
    add(gallery, image('1.jpg'), image('2.jpg'));

    uploads.get('1.jpg')!.next({ fraction: 0.5, uploaded: null });

    const [, first, second] = gallery.tiles();
    expect(gallery.percentOf(first)).toBe(50);
    expect(gallery.percentOf(second)).toBe(0);
  });

  it('cancels one upload without touching the others, and frees its slot', async () => {
    const { gallery } = await setup();
    add(gallery, image('1.jpg'), image('2.jpg'), image('3.jpg'), image('4.jpg'));
    const cancelled = gallery.tiles()[1];

    gallery.discard(cancelled.id);

    expect(uploads.get('1.jpg')!.observed).toBe(false);
    expect(uploads.get('2.jpg')!.observed).toBe(true);
    expect(uploads.has('4.jpg')).toBe(true);
    expect(gallery.tiles().map((t) => t.name)).toEqual(['old.jpg', '2.jpg', '3.jpg', '4.jpg']);
  });

  it('marks a failed upload, blocks saving, and retries just that file', async () => {
    const { fixture, gallery } = await setup();
    add(gallery, image('1.jpg'));
    uploads.get('1.jpg')!.error(new Error('network'));
    fixture.detectChanges();

    const failed = gallery.tiles()[1];
    expect(failed.status).toBe('error');
    expect(gallery.failedCount()).toBe(1);
    expect(states.at(-1)?.busy).toBe(true);

    gallery.retry(failed.id);
    expect(gallery.tiles()[1].status).toBe('uploading');
    finish('1.jpg');
    fixture.detectChanges();

    expect(states.at(-1)?.busy).toBe(false);
  });

  it('reorders with the arrow keys and reports the new order', async () => {
    const { fixture, gallery } = await setup();
    add(gallery, image('1.jpg'));
    finish('1.jpg');
    const moved = gallery.tiles()[1];

    gallery.onOrderKey(new KeyboardEvent('keydown', { key: 'Home' }), moved.id, 1);
    fixture.detectChanges();

    expect(gallery.tiles().map((t) => t.name)).toEqual(['1.jpg', 'old.jpg']);
    expect(states.at(-1)?.items.map((i) => i.key)).toEqual(['t/properties/1.jpg', 't/properties/old.jpg']);
    expect(gallery.announcement()).toBe('Foto movida a la posición 1 de 2.');
  });

  it('drops travelling uploads when a different record is bound', async () => {
    const { fixture, gallery } = await setup();
    add(gallery, image('1.jpg'));

    fixture.componentRef.setInput('initialItems', []);
    fixture.detectChanges();

    expect(uploads.get('1.jpg')!.observed).toBe(false);
    expect(gallery.tiles()).toEqual([]);
  });

  it('formats sizes the way the copy reads them', () => {
    expect(formatBytes(2_900)).toBe('3 KB');
    expect(formatBytes(3_250_000)).toBe('3,1 MB');
  });
});
