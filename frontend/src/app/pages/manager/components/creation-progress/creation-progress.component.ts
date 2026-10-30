import { Component, Input } from '@angular/core';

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
            [attr.aria-current]="index + 1 === etapeActive ? 'step' : null"
          >
            <span class="progress-number">{{ index + 1 }}</span>
            <span class="progress-label">{{ etape }}</span>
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
      gap: 8px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .progress-step {
      display: flex;
      min-width: 0;
      align-items: center;
      gap: 7px;
      color: #68756e;
      font-size: 0.66rem;
      line-height: 1.25;
    }
    .is-compact .progress-list { gap: 6px; }
    .is-compact .progress-step { gap: 5px; font-size: 0.62rem; white-space: nowrap; }
    .is-compact .progress-number { width: 20px; height: 20px; flex-basis: 20px; }
    .progress-number {
      display: inline-flex;
      width: 22px;
      height: 22px;
      flex: 0 0 22px;
      align-items: center;
      justify-content: center;
      border: 1px solid #dfe9e1;
      border-radius: 50%;
      background: #fff;
      font-size: 0.62rem;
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
      .progress-step { flex-direction: column; align-items: flex-start; gap: 4px; font-size: 0.58rem; }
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
  @Input() intituleParcours = 'du cours';
  @Input() etapesPersonnalisees: string[] | null = null;

  private readonly etapesCours = [
    'Processus',
    'Description du cours',
    'Assignation utilisateur',
    'Création du cours',
  ];

  get etapesAffichees(): string[] {
    return this.etapesPersonnalisees ?? this.etapesCours;
  }
}
