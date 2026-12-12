import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import { Subscription } from 'rxjs';

import {
  ImageRejection,
  MediaCategory,
  MediaItem,
  UploadProgress,
  imageRejection,
} from '@/domain/tenant/storage/storage.model';
import { ALLOWED_IMAGE_TYPES, MAX_GALLERY_ITEMS, MAX_IMAGE_BYTES } from '@/domain/tenant/storage/storage.constants';
import { UploadFileWithProgressUseCase } from '@/domain/tenant/storage/use-cases/upload-file-with-progress.use-case';
import { UiButtonComponent } from '@/presentation/shared/ui/ui-button/ui-button';
import { UiDialogComponent } from '@/presentation/shared/ui/ui-dialog/ui-dialog';
import { UiIconComponent } from '@/presentation/shared/ui/ui-icon/ui-icon';
import { UiIconButtonComponent } from '@/presentation/shared/ui/ui-icon-button/ui-icon-button';
import { FileDropDirective } from '@/presentation/tenant/directives/file-drop/file-drop';
import { plural } from '@/presentation/tenant/utils/format';

/** At most this many files travel at once; the rest wait their turn, in gallery order. */
const PARALLEL_UPLOADS = 3;
const PERCENT = 100;
const BYTES_PER_KB = 1024;
const BYTES_PER_MB = BYTES_PER_KB * BYTES_PER_KB;
const REORDER_MS = 240;
// Same curve as --ease-out; the Web Animations API cannot read CSS variables.
const REORDER_EASING = 'cubic-bezier(0.23, 1, 0.32, 1)';

export type TileStatus = 'queued' | 'uploading' | 'done' | 'error';

export interface GalleryTile {
  id: number;
  name: string;
  /** What the tile shows: a local preview for new files, the public URL for stored ones. */
  url: string;
  /** Set for files picked here; null for photos that came stored. */
  file: File | null;
  /** Set once the photo is stored. */
  item: MediaItem | null;
  status: TileStatus;
  /** 0 → 1 while uploading. */
  progress: number;
  /** Finished uploading in this session: plays the check once. */
  fresh: boolean;
}

interface StagedFile {
  id: number;
  file: File;
  /** Null for a refused file: nothing worth previewing. */
  previewUrl: string | null;
}

type StagedProblem = ImageRejection | 'room';

export interface MediaGalleryState {
  /** Stored photos in display order: what to send as `mediaKeys`. */
  items: MediaItem[];
  /** Something is still queued, uploading or failed: saving now would drop it. */
  busy: boolean;
}

let nextId = 0;

const storedTile = (item: MediaItem): GalleryTile => ({
  id: nextId++,
  name: item.key.split('/').pop() ?? item.key,
  url: item.url,
  file: null,
  item,
  status: 'done',
  progress: 1,
  fresh: false,
});

const sameState = (a: MediaGalleryState, b: MediaGalleryState): boolean =>
  a.busy === b.busy &&
  a.items.length === b.items.length &&
  a.items.every((item, i) => item.key === b.items[i].key);

export function formatBytes(bytes: number): string {
  return bytes < BYTES_PER_MB
    ? `${Math.max(1, Math.round(bytes / BYTES_PER_KB))} KB`
    : `${(bytes / BYTES_PER_MB).toFixed(1).replace(/\.0$/, '').replace('.', ',')} MB`;
}

/**
 * Photo gallery that uploads as it goes. Files are picked or dropped into a
 * dialog that validates them, then upload in gallery order, a few at a time,
 * each with its own progress, cancel and retry. Tiles reorder by dragging or
 * with the arrow keys on their number.
 */
@Component({
  selector: 'app-media-gallery-input',
  imports: [UiButtonComponent, UiDialogComponent, UiIconComponent, UiIconButtonComponent, FileDropDirective],
  templateUrl: './media-gallery-input.html',
  styleUrl: './media-gallery-input.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MediaGalleryInputComponent {
  private readonly uploadUseCase = inject(UploadFileWithProgressUseCase);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly category = input.required<MediaCategory>();
  readonly initialItems = input<MediaItem[]>([]);
  readonly max = input(MAX_GALLERY_ITEMS);
  readonly label = input('Fotos');

  readonly stateChange = output<MediaGalleryState>();

  /** Resets to the stored photos whenever a different record is bound. */
  readonly tiles = linkedSignal<GalleryTile[]>(() => this.initialItems().map(storedTile));
  readonly staged = signal<StagedFile[]>([]);
  readonly pickerOpen = signal(false);
  readonly draggingId = signal<number | null>(null);
  /** Brief pulse on the drop zone after files land on it. */
  readonly justDropped = signal(false);
  /** Read by screen readers after a move, a cancel or a batch start. */
  readonly announcement = signal('');

  protected readonly accept = [...ALLOWED_IMAGE_TYPES].join(',');
  protected readonly inputId = `gallery-files-${nextId++}`;
  protected readonly maxSize = formatBytes(MAX_IMAGE_BYTES);
  protected readonly percent = PERCENT;

  private readonly uploads = new Map<number, Subscription>();
  private readonly objectUrls = new Set<string>();

  readonly room = computed(() => Math.max(0, this.max() - this.tiles().length));

  /** Each staged file with the reason it cannot go, if any; files past the free room are refused in order. */
  readonly stagedView = computed(() => {
    let room = this.room();
    return this.staged().map((staged) => {
      const problem: StagedProblem | null = imageRejection(staged.file) ?? (room > 0 ? null : 'room');
      if (!problem) room--;
      return { ...staged, problem };
    });
  });

  readonly acceptedCount = computed(() => this.stagedView().filter((s) => !s.problem).length);

  readonly uploadingCount = computed(
    () => this.tiles().filter((t) => t.status === 'queued' || t.status === 'uploading').length,
  );
  readonly failedCount = computed(() => this.tiles().filter((t) => t.status === 'error').length);
  readonly storedCount = computed(() => this.tiles().filter((t) => t.status === 'done').length);

  readonly state = computed<MediaGalleryState>(
    () => ({
      items: this.tiles().flatMap((t) => (t.item && t.status === 'done' ? [t.item] : [])),
      busy: this.tiles().some((t) => t.status !== 'done'),
    }),
    { equal: sameState },
  );

  constructor() {
    effect(() => this.stateChange.emit(this.state()));
    // A new record drops whatever was still travelling for the previous one.
    effect(() => {
      this.initialItems();
      untracked(() => this.cancelEverything());
    });
    inject(DestroyRef).onDestroy(() => this.cancelEverything());
  }

  // ── Picking ────────────────────────────────────────────────────────────

  openPicker(): void {
    this.pickerOpen.set(true);
  }

  closePicker(): void {
    for (const staged of this.staged()) this.release(staged.previewUrl);
    this.staged.set([]);
    this.pickerOpen.set(false);
  }

  onFilesPicked(event: Event): void {
    const field = event.target as HTMLInputElement;
    this.stage(Array.from(field.files ?? []));
    field.value = '';
  }

  /** Files dropped on the dialog's zone. */
  onZoneDrop(files: File[]): void {
    this.stage(files);
    this.justDropped.set(true);
  }

  /** Files dropped anywhere on the gallery: open the dialog with them staged. */
  onGalleryDrop(files: File[]): void {
    this.stage(files);
    this.pickerOpen.set(true);
  }

  unstage(id: number): void {
    const target = this.staged().find((s) => s.id === id);
    this.release(target?.previewUrl ?? null);
    this.staged.update((list) => list.filter((s) => s.id !== id));
  }

  /** Moves the accepted files into the gallery, queued in order, and starts them. */
  uploadStaged(): void {
    const view = this.stagedView();
    const accepted = view.filter((s) => !s.problem);
    for (const refused of view.filter((s) => s.problem)) this.release(refused.previewUrl);

    this.tiles.update((tiles) => [
      ...tiles,
      ...accepted.map(
        (s): GalleryTile => ({
          id: s.id,
          name: s.file.name,
          url: s.previewUrl ?? '',
          file: s.file,
          item: null,
          status: 'queued',
          progress: 0,
          fresh: false,
        }),
      ),
    ]);
    this.staged.set([]);
    this.pickerOpen.set(false);
    this.announcement.set(`${plural(accepted.length, 'foto', 'fotos')} en cola para subir.`);
    this.pump();
  }

  // ── Uploading ──────────────────────────────────────────────────────────

  retry(id: number): void {
    this.patch(id, { status: 'queued', progress: 0 });
    this.pump();
  }

  /** Cancels a queued or travelling file, or removes a stored or failed one. */
  discard(id: number): void {
    const tile = this.tiles().find((t) => t.id === id);
    if (!tile) return;
    this.uploads.get(id)?.unsubscribe();
    this.uploads.delete(id);
    if (tile.file) this.release(tile.url);
    this.tiles.update((tiles) => tiles.filter((t) => t.id !== id));
    this.announcement.set(tile.status === 'done' ? `${tile.name} quitada.` : `Subida de ${tile.name} cancelada.`);
    this.pump();
  }

  /** Starts queued files, first in gallery order first, until the parallel slots are full. */
  private pump(): void {
    let active = this.tiles().filter((t) => t.status === 'uploading').length;
    for (const tile of this.tiles()) {
      if (active >= PARALLEL_UPLOADS) return;
      if (tile.status === 'queued' && tile.file) {
        this.start(tile.id, tile.file);
        active++;
      }
    }
  }

  private start(id: number, file: File): void {
    this.patch(id, { status: 'uploading', progress: 0 });
    const subscription = this.uploadUseCase.execute(file, this.category()).subscribe({
      next: (step) => this.onStep(id, step),
      error: () => {
        this.uploads.delete(id);
        this.patch(id, { status: 'error' });
        this.pump();
      },
      complete: () => {
        this.uploads.delete(id);
        this.pump();
      },
    });
    if (!subscription.closed) this.uploads.set(id, subscription);
  }

  private onStep(id: number, step: UploadProgress): void {
    if (step.uploaded) {
      const { key, fileUrl } = step.uploaded;
      this.patch(id, { status: 'done', progress: 1, fresh: true, item: { key, url: fileUrl } });
    } else {
      this.patch(id, { progress: step.fraction });
    }
  }

  /** The check has played; moving the tile must not replay it. */
  settle(id: number): void {
    this.patch(id, { fresh: false });
  }

  // ── Ordering ───────────────────────────────────────────────────────────

  onTileDragStart(event: DragEvent, id: number): void {
    if (!event.dataTransfer) return;
    event.dataTransfer.effectAllowed = 'move';
    // Firefox starts no drag without data.
    event.dataTransfer.setData('text/plain', String(id));
    this.draggingId.set(id);
  }

  /** Entering another tile while dragging one takes its place. */
  onTileDragEnter(targetId: number): void {
    const dragging = this.draggingId();
    if (dragging === null || dragging === targetId) return;
    this.moveTile(dragging, this.tiles().findIndex((t) => t.id === targetId));
  }

  onTileDragOver(event: DragEvent): void {
    if (this.draggingId() === null) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  }

  onTileDragEnd(): void {
    const id = this.draggingId();
    this.draggingId.set(null);
    if (id !== null) this.announcePosition(id);
  }

  onOrderKey(event: KeyboardEvent, id: number, index: number): void {
    const last = this.tiles().length - 1;
    const targets: Record<string, number> = {
      ArrowLeft: index - 1,
      ArrowUp: index - 1,
      ArrowRight: index + 1,
      ArrowDown: index + 1,
      Home: 0,
      End: last,
    };
    const to = targets[event.key];
    if (to === undefined) return;
    event.preventDefault();
    if (this.moveTile(id, Math.min(last, Math.max(0, to)))) {
      this.announcePosition(id);
      afterNextRender(() => this.orderButton(id)?.focus(), { injector: this.injector });
    }
  }

  /** Moves a tile and slides every displaced tile from its old spot (FLIP). */
  private moveTile(id: number, to: number): boolean {
    const tiles = this.tiles();
    const from = tiles.findIndex((t) => t.id === id);
    if (from < 0 || to < 0 || from === to) return false;
    const before = this.tileRects();
    const next = [...tiles];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    this.tiles.set(next);
    afterNextRender(() => this.slideFrom(before), { injector: this.injector });
    return true;
  }

  private tileElements(): HTMLElement[] {
    return Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[data-tile]'));
  }

  private tileRects(): Map<string, DOMRect> {
    return new Map(this.tileElements().map((el) => [el.dataset['tile'] ?? '', el.getBoundingClientRect()]));
  }

  private slideFrom(before: Map<string, DOMRect>): void {
    if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    for (const el of this.tileElements()) {
      const old = before.get(el.dataset['tile'] ?? '');
      if (!old || typeof el.animate !== 'function') continue;
      const now = el.getBoundingClientRect();
      const dx = old.left - now.left;
      const dy = old.top - now.top;
      if (dx || dy) {
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
          duration: REORDER_MS,
          easing: REORDER_EASING,
        });
      }
    }
  }

  private orderButton(id: number): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>(`[data-tile="${id}"] .tile-order`);
  }

  private announcePosition(id: number): void {
    const tiles = this.tiles();
    const position = tiles.findIndex((t) => t.id === id) + 1;
    this.announcement.set(`Foto movida a la posición ${position} de ${tiles.length}.`);
  }

  // ── Copy ───────────────────────────────────────────────────────────────

  problemText(problem: StagedProblem, file: File): string {
    switch (problem) {
      case 'type':
        return 'Formato no admitido';
      case 'size':
        return `Pesa ${formatBytes(file.size)}, el máximo es ${this.maxSize}`;
      case 'room':
        return `No cabe, el máximo es ${this.max()} fotos`;
    }
  }

  tileLabel(tile: GalleryTile, index: number): string {
    return `Foto ${index + 1} de ${this.tiles().length}, ${tile.name}. Usa las flechas para moverla.`;
  }

  discardLabel(tile: GalleryTile): string {
    const verbs: Record<TileStatus, string> = {
      done: 'Quitar ',
      error: 'Descartar ',
      queued: 'Cancelar subida de ',
      uploading: 'Cancelar subida de ',
    };
    return verbs[tile.status] + tile.name;
  }

  uploadLabel(count: number): string {
    if (!count) return 'Subir';
    return count === 1 ? 'Subir 1 foto' : `Subir ${count} fotos`;
  }

  percentOf(tile: GalleryTile): number {
    return Math.round(tile.progress * PERCENT);
  }

  protected readonly formatBytes = formatBytes;

  // ── Bookkeeping ────────────────────────────────────────────────────────

  private stage(files: File[]): void {
    if (!files.length) return;
    const staged = files.map((file): StagedFile => {
      const previewUrl = imageRejection(file) ? null : URL.createObjectURL(file);
      if (previewUrl) this.objectUrls.add(previewUrl);
      return { id: nextId++, file, previewUrl };
    });
    this.staged.update((list) => [...list, ...staged]);
  }

  private patch(id: number, change: Partial<GalleryTile>): void {
    this.tiles.update((tiles) => tiles.map((t) => (t.id === id ? { ...t, ...change } : t)));
  }

  private release(url: string | null): void {
    if (!url || !this.objectUrls.has(url)) return;
    URL.revokeObjectURL(url);
    this.objectUrls.delete(url);
  }

  private cancelEverything(): void {
    for (const subscription of this.uploads.values()) subscription.unsubscribe();
    this.uploads.clear();
    for (const url of this.objectUrls) URL.revokeObjectURL(url);
    this.objectUrls.clear();
    this.staged.set([]);
    this.pickerOpen.set(false);
  }
}
