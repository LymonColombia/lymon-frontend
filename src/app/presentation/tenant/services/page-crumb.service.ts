import { Injectable, signal } from '@angular/core';

export interface CrumbStep {
  readonly label: string;
  /** Set on every step but the last, which is the page itself. */
  readonly route?: string;
}

/**
 * Lets a page deeper than the sidebar (a property's rooms) write the shell header's trail.
 * The page sets it once it knows its names and clears it when destroyed; with nothing set the
 * header falls back to the sidebar entry for the URL.
 */
@Injectable({ providedIn: 'root' })
export class PageCrumbService {
  private readonly _trail = signal<readonly CrumbStep[] | null>(null);
  readonly trail = this._trail.asReadonly();

  set(trail: readonly CrumbStep[]): void {
    this._trail.set(trail);
  }

  clear(): void {
    this._trail.set(null);
  }
}
