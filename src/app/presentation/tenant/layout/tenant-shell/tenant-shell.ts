import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';

import { SidebarComponent } from '@/presentation/tenant/layout/sidebar/sidebar';
import { TenantTopbarComponent } from '@/presentation/tenant/layout/tenant-topbar/tenant-topbar';
import { TutorialOverlayComponent } from '@/presentation/tenant/layout/tutorial-overlay/tutorial-overlay';
import { ThemeService } from '@/presentation/tenant/services/theme.service';
import { TutorialService } from '@/presentation/tenant/services/tutorial.service';

/** Below this width the rail is a drawer; matches the 900px breakpoint in the shell and rail styles. */
const MOBILE_QUERY = '(max-width: 900px)';

@Component({
  selector: 'app-tenant-shell',
  standalone: true,
  imports: [RouterOutlet, SidebarComponent, TenantTopbarComponent, TutorialOverlayComponent],
  templateUrl: './tenant-shell.html',
  styleUrl: './tenant-shell.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    // the LyHost tokens (shared/ui/ui-tokens.css) hang off this class
    class: 'ly-theme',
    '[attr.data-theme]': 'theme()',
    '[class.ly-theme--switching]': 'themeService.switching()',
    '(document:keydown.escape)': 'menuOpen.set(false)',
  },
})
export class TenantShellComponent {
  readonly tutorialService = inject(TutorialService);
  readonly themeService = inject(ThemeService);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly main = viewChild<ElementRef<HTMLElement>>('main');

  readonly theme = this.themeService.theme;
  readonly menuOpen = signal(false);

  constructor() {
    // The content scrolls inside <main>, not the window, so route changes reset it here.
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        const main = this.main()?.nativeElement;
        if (main) main.scrollTop = 0;
      });

    // A drawer left open on a phone must not stay open when the window grows past the breakpoint.
    const mobile = globalThis.matchMedia?.(MOBILE_QUERY);
    if (mobile) {
      const onChange = (e: MediaQueryListEvent): void => {
        if (!e.matches) this.menuOpen.set(false);
      };
      mobile.addEventListener('change', onChange);
      this.destroyRef.onDestroy(() => mobile.removeEventListener('change', onChange));
    }

    afterNextRender(() => this.watchMain());
  }

  /** Feeds main's scrollbar width (--main-sbw) and scroll offset (--sy, for the background) to the shell. */
  private watchMain(): void {
    const main = this.main()?.nativeElement;
    if (!main) return;
    const host = this.host.nativeElement;

    // The topbar sits outside main's scroll, so it needs main's scrollbar width to line up with the views.
    const syncScrollbar = (): void =>
      host.style.setProperty('--main-sbw', `${main.offsetWidth - main.clientWidth}px`);
    const resize = new ResizeObserver(syncScrollbar);
    resize.observe(main);
    syncScrollbar();

    // one write per frame at most; the background reads it in CSS
    let frame = 0;
    const onScroll = (): void => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        host.style.setProperty('--sy', String(main.scrollTop));
      });
    };
    main.addEventListener('scroll', onScroll, { passive: true });

    this.destroyRef.onDestroy(() => {
      resize.disconnect();
      main.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    });
  }
}
