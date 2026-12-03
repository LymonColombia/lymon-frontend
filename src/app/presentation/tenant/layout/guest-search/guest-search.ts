import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { bootstrapSearch, bootstrapXLg } from '@ng-icons/bootstrap-icons';

/** The typed text fades out for this long before the search clears. */
const SEARCH_CLEAR_MS = 160;
const GUESTS_ROUTE = '/admin/crm/guests';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** Header search for guests: Enter opens the guest list filtered by name, email or phone. */
@Component({
  selector: 'app-guest-search',
  imports: [NgIconComponent],
  viewProviders: [provideIcons({ bootstrapSearch, bootstrapXLg })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './guest-search.html',
  styleUrl: './guest-search.css',
})
export class GuestSearchComponent {
  private readonly router = inject(Router);

  protected readonly searchTerm = signal('');
  protected readonly isClearing = signal(false);
  private clearTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.clearTimer));
  }

  protected submit(): void {
    const q = this.searchTerm().trim();
    if (!q) return;
    // the list's own search takes the text over, so this box empties instead of echoing it
    this.searchTerm.set('');
    void this.router.navigate([GUESTS_ROUTE], { queryParams: { q } });
  }

  protected clear(input: HTMLInputElement): void {
    input.focus();
    if (globalThis.matchMedia?.(REDUCED_MOTION_QUERY).matches) {
      this.searchTerm.set('');
      return;
    }
    this.isClearing.set(true);
    clearTimeout(this.clearTimer);
    this.clearTimer = setTimeout(() => {
      this.searchTerm.set('');
      this.isClearing.set(false);
    }, SEARCH_CLEAR_MS);
  }
}
