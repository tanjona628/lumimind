import { Component, EventEmitter, Input, Output } from '@angular/core';

@Component({
  selector: 'app-creation-progress',
  standalone: true,
  template: `
    <nav
      [attr.aria-label]="'Avancement de la création ' + intituleParcours"
      class="progress-nav"
      [class.is-compact]="compact"
    >
      <ol class="progress-list" [style.gridTemplateColumns]="'repeat(' + etapesAffichees.length + ', minmax(0, 1fr))'">
        @for (etape of etapesAffichees; track etape; let index = $index) {
          <li
            class="progress-step"
            [class.is-complete]="index + 1 < etapeActive"
            [class.is-current]="index + 1 === etapeActive"
            [class.is-interactive]="etapesNavigables.includes(index + 1)"
            [attr.aria-current]="index + 1 === etapeActive ? 'step' : null"
          >
            @if (etapesNavigables.includes(index + 1)) {
              <button
                type="button"
                class="progress-link"
                [attr.aria-label]="'Aller à l’étape ' + (index + 1) + ' : ' + etape"
                (click)="etapeSelectionnee.emit(index + 1)"
              >
                <span class="progress-number">{{ index + 1 }}</span>
                <span class="progress-label">{{ etape }}</span>
              </button>
            } @else {
              <span class="progress-number">{{ index + 1 }}</span>
              <span class="progress-label">{{ etape }}</span>
            }
          </li>
        }
      </ol>
    </nav>
  `,
  styles: `
    :host { display: block; }
    .progress-list {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .progress-step {
    position: relative;
      display: flex;
      min-width: 0;
    flex-direction: column;
    align-items: center;
    gap: 4px;
      color: #68756e;
      font-size: var(--font-size-caption);
      line-height: 1.25;
    text-align: center;
    }
    .progress-step::after {
    position: absolute;
    top: 10px;
    right: calc(-50% + 11px);
    left: calc(50% + 11px);
    height: 2px;
    background: #dfe9e1;
    content: '';
    }
    .progress-step.is-complete::after { background: #2e6d4d; }
    .progress-step:last-child::after { display: none; }
    .is-compact .progress-step { flex-direction: column; }
    .progress-step .progress-label { display: block; }
    .progress-link {
    display: inline-flex;
    min-width: 0;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    border: 0;
    padding: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: center;
    cursor: pointer;
    }
    .progress-link:hover .progress-label,
    .progress-link:focus-visible .progress-label { text-decoration: underline; }
    .progress-link:focus-visible {
      border-radius: 4px;
      outline: 2px solid #2e6d4d;
      outline-offset: 3px;
    }
    .progress-link:disabled { cursor: default; }
    .is-compact .progress-list { gap: 0; }
    .is-compact .progress-step { gap: 4px; font-size: var(--font-size-caption); white-space: nowrap; }
    .is-compact .progress-number { width: 20px; height: 20px; flex-basis: 20px; }
    .is-compact .progress-link { gap: 4px; }
    .progress-number {
      position: relative;
      z-index: 1;
      display: inline-flex;
      width: 22px;
      height: 22px;
      flex: 0 0 22px;
      align-items: center;
      justify-content: center;
      border: 1px solid #dfe9e1;
      border-radius: 50%;
      background: #fff;
      font-size: var(--font-size-caption);
      font-weight: 700;
    }
    .is-complete, .is-current { color: #2e6d4d; font-weight: 700; }
    .is-complete .progress-number, .is-current .progress-number {
      border-color: #2e6d4d;
      background: #2e6d4d;
      color: #fff;
    }
    @media (max-width: 520px) {
      .progress-list { gap: 4px; }
      .progress-step { flex-direction: column; align-items: flex-start; gap: 4px; font-size: var(--font-size-caption); }
    }
    @media (max-width: 760px) {
      .is-compact .progress-label { display: none; }
      .is-compact .progress-step.is-current .progress-label { display: inline; }
    }
  `,
})
export class CreationProgressComponent {
  @Input() etapeActive = 1;
  @Input() compact = false;
  @Input() intituleParcours = 'de la consigne';
  @Input() etapesPersonnalisees: string[] | null = null;
  @Input() etapesNavigables: number[] = [];

  @Output() etapeSelectionnee = new EventEmitter<number>();

  private readonly etapesCours = [
    'Processus',
    'Description de la consigne',
    'Création de la consigne',
  ];

  get etapesAffichees(): string[] {
    return this.etapesPersonnalisees ?? this.etapesCours;
  }
}
