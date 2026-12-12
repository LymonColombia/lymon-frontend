import { Directive, output, signal } from '@angular/core';

/**
 * Turns its host into a drop target for files from the desktop. Drags that carry
 * no files (text, or a tile being reordered) pass through untouched. While files
 * hover, the host carries `file-drop--over`.
 */
@Directive({
  selector: '[appFileDrop]',
  exportAs: 'appFileDrop',
  host: {
    '[class.file-drop--over]': 'over()',
    '(dragenter)': 'onEnter($event)',
    '(dragover)': 'onOver($event)',
    '(dragleave)': 'onLeave($event)',
    '(drop)': 'onDrop($event)',
  },
})
export class FileDropDirective {
  readonly filesDropped = output<File[]>();
  readonly over = signal(false);

  // dragenter/dragleave fire for every child crossed; the depth keeps `over` steady.
  private depth = 0;

  protected onEnter(event: DragEvent): void {
    if (!carriesFiles(event)) return;
    this.depth++;
    this.over.set(true);
  }

  protected onOver(event: DragEvent): void {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  }

  protected onLeave(event: DragEvent): void {
    if (!carriesFiles(event)) return;
    this.depth = Math.max(0, this.depth - 1);
    if (this.depth === 0) this.over.set(false);
  }

  protected onDrop(event: DragEvent): void {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    this.depth = 0;
    this.over.set(false);
    this.filesDropped.emit(Array.from(event.dataTransfer?.files ?? []));
  }
}

function carriesFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}
