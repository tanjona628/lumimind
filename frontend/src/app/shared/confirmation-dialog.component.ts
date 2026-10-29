import { Component, EventEmitter, Input, Output } from '@angular/core';

@Component({
  selector: 'app-confirmation-dialog',
  standalone: true,
  template: `
    <div
      class="fixed inset-0 z-[120] flex items-center justify-center bg-[#1E1E1E]/50 px-[16px] py-[24px]"
      (click)="annuler.emit()"
    >
      <section
        class="w-full max-w-[440px] rounded-[16px] border border-[#e6ece7] bg-white p-[24px] shadow-[0_24px_80px_rgba(0,0,0,0.25)]"
        role="dialog"
        aria-modal="true"
        [attr.aria-labelledby]="titreId"
        [attr.aria-describedby]="messageId"
        (click)="$event.stopPropagation()"
      >
        <h2 [id]="titreId" class="m-0 text-[1.1rem] font-bold text-[#1E1E1E]">
          {{ titre }}
        </h2>
        <p [id]="messageId" class="mt-[12px] text-[0.82rem] leading-6 text-[#4d5a54]">
          {{ message }}
        </p>
        <div class="mt-[22px] flex justify-end gap-[10px]">
          <button
            type="button"
            class="rounded-[10px] border border-[#dfe5df] bg-white px-[16px] py-[10px] text-[0.78rem] font-semibold text-[#36433c] transition hover:bg-[#f7faf8]"
            (click)="annuler.emit()"
          >
            {{ texteAnnuler }}
          </button>
          <button
            type="button"
            class="rounded-[10px] border border-[#2e6d4d] bg-[#2e6d4d] px-[16px] py-[10px] text-[0.78rem] font-semibold text-white transition hover:bg-[#24583e]"
            (click)="confirmer.emit()"
          >
            {{ texteConfirmer }}
          </button>
        </div>
      </section>
    </div>
  `,
})
export class ConfirmationDialogComponent {
  private static prochainId = 0;
  readonly titreId = `confirmation-dialog-title-${ConfirmationDialogComponent.prochainId}`;
  readonly messageId = `confirmation-dialog-message-${ConfirmationDialogComponent.prochainId++}`;

  @Input() titre = 'Confirmer l’action';
  @Input() message = '';
  @Input() texteConfirmer = 'Confirmer';
  @Input() texteAnnuler = 'Annuler';
  @Output() confirmer = new EventEmitter<void>();
  @Output() annuler = new EventEmitter<void>();
}
