import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { SidebarComponent } from '@/presentation/tenant/layout/sidebar/sidebar';

@Component({
  selector: 'app-tenant-shell',
  standalone: true,
  imports: [RouterOutlet, SidebarComponent],
  templateUrl: './tenant-shell.html',
  styleUrl: './tenant-shell.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TenantShellComponent {}
