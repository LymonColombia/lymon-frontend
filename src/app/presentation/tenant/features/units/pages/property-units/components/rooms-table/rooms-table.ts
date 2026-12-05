import { ChangeDetectionStrategy, Component, ElementRef, computed, input, output, viewChild } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { bootstrapDoorOpen, bootstrapSearch, bootstrapThreeDots, bootstrapXLg } from '@ng-icons/bootstrap-icons';
import { UiButtonComponent } from '@/presentation/shared/ui/ui-button/ui-button';
import { UiMenuComponent } from '@/presentation/shared/ui/ui-menu/ui-menu';
import { UiMenuItemComponent } from '@/presentation/shared/ui/ui-menu/ui-menu-item';
import { money, plural } from '@/presentation/tenant/utils/format';
import { tonightLabel } from '@/presentation/tenant/utils/occupancy';
import { CHANNEL_LABELS, RoomRow } from '../../property-units.utils';

/** Room types of a property in one scannable table: price, capacity, tonight and channels. */
@Component({
  selector: 'app-rooms-table',
  imports: [NgIcon, UiButtonComponent, UiMenuComponent, UiMenuItemComponent],
  providers: [provideIcons({ bootstrapDoorOpen, bootstrapSearch, bootstrapThreeDots, bootstrapXLg })],
  templateUrl: './rooms-table.html',
  styleUrl: './rooms-table.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomsTableComponent {
  readonly rows = input.required<RoomRow[]>();
  /** Room types before the search, to tell "none yet" from "none match". */
  readonly total = input(0);
  readonly loading = input(false);
  /** Beds and channels arrive after the list. */
  readonly detailsReady = input(true);
  readonly query = input('');
  /** Off in the all-properties view, where a new room has no property to go to. */
  readonly canAdd = input(true);

  readonly queryChange = output<string>();
  readonly add = output<void>();
  readonly edit = output<string>();
  readonly remove = output<string>();

  protected readonly channelLabels = CHANNEL_LABELS;
  protected readonly skeletonRows = [0, 1, 2, 3];
  protected readonly money = money;
  protected readonly tonight = tonightLabel;

  protected readonly count = computed(() => {
    const shown = this.rows().length;
    const total = this.total();
    return shown === total ? plural(total, 'tipo', 'tipos') : `${shown} de ${plural(total, 'tipo', 'tipos')}`;
  });

  protected guests(n: number): string {
    return plural(n, 'huésped', 'huéspedes');
  }

  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  protected clear(): void {
    this.queryChange.emit('');
    this.searchInput()?.nativeElement.focus();
  }
}
