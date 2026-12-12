import { ChangeDetectionStrategy, Component } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { bootstrapClipboardCheck, bootstrapFileEarmarkArrowUp, bootstrapPersonVcard, bootstrapUpload } from '@ng-icons/bootstrap-icons';

import { ButtonComponent } from '@/presentation/shared/components/button/button';

const DOCUMENTS = [
  { id: 'identity', label: 'Documento de identidad', icon: 'bootstrapPersonVcard' },
  { id: 'registration', label: 'Tarjeta de registro', icon: 'bootstrapClipboardCheck' },
] as const;

/**
 * Documentos: what the guest's file will hold. The API cannot store documents yet,
 * so every control is drawn disabled and says so.
 */
@Component({
  selector: 'app-documents-tab',
  standalone: true,
  imports: [NgIcon, ButtonComponent],
  providers: [provideIcons({ bootstrapClipboardCheck, bootstrapFileEarmarkArrowUp, bootstrapPersonVcard, bootstrapUpload })],
  templateUrl: './documents-tab.html',
  styleUrls: ['../../../../styles/crm-ui.css', './documents-tab.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentsTabComponent {
  readonly documents = DOCUMENTS;
}
