import { Component, ElementRef, EventEmitter, Input, Output, ViewChild } from '@angular/core';

@Component({
  selector: 'app-date-picker',
  standalone: true,
  template: `
    <div class="date-picker">
      <input
        #dateInput
        type="date"
        lang="fr"
        [value]="value"
        [attr.min]="min || null"
        [attr.max]="max || null"
        [attr.name]="name || null"
        [attr.aria-label]="ariaLabel || null"
        [required]="required"
        [disabled]="disabled"
        (input)="onInput($event)"
      />
      <button
        type="button"
        [disabled]="disabled"
        [attr.aria-label]="ariaLabel ? 'Ouvrir le calendrier : ' + ariaLabel : 'Ouvrir le calendrier'"
        (click)="openPicker()"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" stroke-linejoin="round">
          <rect x="3.5" y="5" width="17" height="16" rx="2" />
          <path d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17" />
        </svg>
      </button>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }

      .date-picker {
        position: relative;
        width: 100%;
      }

      input {
        box-sizing: border-box;
        width: 100%;
        min-width: 0;
        min-height: 40px;
        border: 1px solid #d4dfd6;
        border-radius: 9px;
        background: #fff;
        padding: 8px 48px 8px 10px;
        color: #1e1e1e;
        font: inherit;
        font-weight: 400;
      }

      input:focus {
        border-color: #5d8f6d;
        outline: 2px solid rgb(93 143 109 / 20%);
        outline-offset: 0;
      }

      input:disabled {
        background: #f3f5f3;
        cursor: not-allowed;
      }

      input::-webkit-calendar-picker-indicator {
        display: none;
      }

      button {
        position: absolute;
        top: 1px;
        right: 1px;
        display: grid;
        width: 40px;
        height: calc(100% - 2px);
        place-items: center;
        border: 0;
        border-left: 1px solid #d4dfd6;
        border-radius: 0 8px 8px 0;
        background: #f5faf6;
        color: #2e6d4d;
        cursor: pointer;
      }

      button:hover:not(:disabled) {
        background: #e8f3eb;
      }

      button:focus-visible {
        outline: 2px solid #2e6d4d;
        outline-offset: -3px;
      }

      button:disabled {
        cursor: not-allowed;
        opacity: 0.55;
      }

      svg {
        width: 18px;
        height: 18px;
      }
    `,
  ],
})
export class DatePickerComponent {
  @Input() value: string | undefined = '';
  @Input() min = '';
  @Input() max = '';
  @Input() name = '';
  @Input() ariaLabel = '';
  @Input() required = false;
  @Input() disabled = false;
  @Output() valueChange = new EventEmitter<string>();
  @ViewChild('dateInput') private dateInput?: ElementRef<HTMLInputElement>;

  onInput(event: Event): void {
    this.value = (event.target as HTMLInputElement).value;
    this.valueChange.emit(this.value);
  }

  openPicker(): void {
    const input = this.dateInput?.nativeElement;
    if (!input || this.disabled) return;
    if (typeof input.showPicker === 'function') {
      input.showPicker();
      return;
    }
    input.focus();
    input.click();
  }
}
