import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { CrmGuestMessageTemplateId } from '@/domain/tenant/crm/crm-guest.model';
import { ButtonComponent } from '@/presentation/shared/components/button/button';
import { GuestProfileStateService } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-profile-state.service';

const TEMPLATES: { id: CrmGuestMessageTemplateId; label: string }[] = [
  { id: 'guest-message', label: 'Mensaje general' },
  { id: 'GUEST_WELCOME', label: 'Bienvenida' },
];

/** Emails the guest from above the activity timeline; the sent email then joins the timeline. */
@Component({
  selector: 'app-email-composer',
  standalone: true,
  imports: [ButtonComponent],
  templateUrl: './email-composer.html',
  styleUrls: ['../../../../styles/crm-ui.css', './email-composer.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmailComposerComponent {
  readonly state = inject(GuestProfileStateService);
  private readonly destroyRef = inject(DestroyRef);
  readonly sent = output<void>();
  readonly dismiss = output<void>();
  private readonly subjectInput = viewChild<ElementRef<HTMLInputElement>>('subjectInput');

  readonly templates = TEMPLATES;
  readonly subject = signal('');
  readonly body = signal('');
  readonly templateId = signal<CrmGuestMessageTemplateId>('guest-message');
  readonly isSending = signal(false);
  readonly error = signal<string | null>(null);

  readonly canSend = computed(() => !!this.subject().trim() && !!this.body().trim() && !!this.state.guest()?.email);

  constructor() {
    afterNextRender(() => {
      this.subjectInput()?.nativeElement.focus();
    });
  }

  onSubject(value: string): void {
    this.subject.set(value);
    this.error.set(null);
  }

  onBody(value: string): void {
    this.body.set(value);
    this.error.set(null);
  }

  send(): void {
    const subject = this.subject().trim();
    const body = this.body().trim();
    if (!subject || !body) {
      this.error.set(subject ? 'Escribe el mensaje antes de enviarlo.' : 'El asunto del correo es obligatorio.');
      return;
    }
    this.isSending.set(true);
    this.error.set(null);
    this.state
      .sendMessage({ subject, body, templateId: this.templateId(), attachments: [] })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
      next: () => {
        this.isSending.set(false);
        this.sent.emit();
        this.subject.set('');
        this.body.set('');
        this.templateId.set('guest-message');
      },
      error: () => {
        this.isSending.set(false);
        this.error.set('No se pudo enviar el correo. Inténtalo de nuevo.');
      },
    });
  }
}
