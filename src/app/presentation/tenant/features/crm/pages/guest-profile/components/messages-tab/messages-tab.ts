import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

import { CrmGuestEmail, CrmGuestMessageTemplateId } from '@/domain/tenant/crm/crm-guest.model';
import { ButtonComponent } from '@/presentation/shared/components/button/button';
import { StayStatusTone, formatDateTime } from '@/presentation/tenant/features/crm/guest-stays';
import { GuestProfileStateService } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-profile-state.service';

const HISTORY_LIMIT = 5;
const SKELETON_EMAILS = [0, 1, 2];

const TEMPLATES: { id: CrmGuestMessageTemplateId; label: string }[] = [
  { id: 'guest-message', label: 'Mensaje general' },
  { id: 'GUEST_WELCOME', label: 'Bienvenida' },
];

const EMAIL_STATUS: Record<string, { label: string; tone: StayStatusTone | 'bad' }> = {
  sent: { label: 'Enviado', tone: 'ok' },
  failed: { label: 'Fallido', tone: 'bad' },
};
const EMAIL_PENDING = { label: 'Pendiente', tone: 'wait' as const };

/** Mensajes: email the guest and see what was sent. The API keeps only the subject and status of each email. */
@Component({
  selector: 'app-messages-tab',
  standalone: true,
  imports: [ButtonComponent],
  templateUrl: './messages-tab.html',
  styleUrls: ['../../../../styles/crm-ui.css', './messages-tab.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessagesTabComponent {
  readonly state = inject(GuestProfileStateService);
  /** Focus the subject when the tab opens from "Correo". */
  readonly autofocus = input(false);
  private readonly subjectInput = viewChild<ElementRef<HTMLInputElement>>('subjectInput');

  readonly templates = TEMPLATES;
  readonly skeletonEmails = SKELETON_EMAILS;
  readonly subject = signal('');
  readonly body = signal('');
  readonly templateId = signal<CrmGuestMessageTemplateId>('guest-message');
  readonly isSending = signal(false);
  readonly error = signal<string | null>(null);
  readonly sent = signal(false);
  readonly isExpanded = signal(false);

  readonly canSend = computed(() => !!this.subject().trim() && !!this.body().trim() && !!this.state.guest()?.email);
  readonly shownEmails = computed(() =>
    this.isExpanded() ? this.state.emails() : this.state.emails().slice(0, HISTORY_LIMIT),
  );
  readonly hiddenCount = computed(() => Math.max(0, this.state.emails().length - HISTORY_LIMIT));

  constructor() {
    afterNextRender(() => {
      if (this.autofocus()) this.subjectInput()?.nativeElement.focus();
    });
  }

  onSubject(value: string): void {
    this.subject.set(value);
    this.resetFeedback();
  }

  onBody(value: string): void {
    this.body.set(value);
    this.resetFeedback();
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
    this.state.sendMessage({ subject, body, templateId: this.templateId(), attachments: [] }).subscribe({
      next: () => {
        this.isSending.set(false);
        this.sent.set(true);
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

  emailStatus(email: CrmGuestEmail) {
    return EMAIL_STATUS[email.status] ?? EMAIL_PENDING;
  }

  emailDate(email: CrmGuestEmail): string {
    return formatDateTime(email.createdAt);
  }

  private resetFeedback(): void {
    this.error.set(null);
    this.sent.set(false);
  }
}
