import { Component, Input } from '@angular/core';
import { EtapeProgressionCours } from './progression-cours';

@Component({
  selector: 'app-progression-cours',
  standalone: true,
  template: `
    <section
      class="shrink-0 rounded-[12px] border border-[#e2eae4] bg-white px-[12px] py-[10px]"
      aria-label="Progression de la création des consignes"
    >
      <div class="flex items-center justify-between gap-[12px]">
        <div class="flex min-w-0 items-center gap-[10px]">
          @if (etapeActive; as etape) {
            @for (etapeAffichee of [etape]; track etapeAffichee.label) {
              <div
                class="progression-etape-entree inline-flex shrink-0 items-center gap-[7px] rounded-full border border-[#cfe3d4] bg-[#eff7f1] px-[10px] py-[5px] text-[#2e6d4d]"
                aria-current="step"
                role="status"
              >
                <span
                  class="flex h-[20px] w-[20px] items-center justify-center rounded-full bg-[#2e6d4d] text-caption font-extrabold tabular-nums text-white"
                  aria-hidden="true"
                >
                  {{ numeroEtapeActive }}
                </span>
                <span class="text-caption font-bold">Étape {{ numeroEtapeActive }}</span>
              </div>
            }
          } @else {
            <span class="shrink-0 text-caption font-semibold text-[#35694b]">Terminé</span>
          }
          @if (prochaineEtape) {
            <p class="m-0 min-w-0 truncate text-caption text-[#68756e]">
              <span class="font-semibold text-[#44524c]">Ensuite</span>
              <span class="px-[3px] text-[#a0aaa3]">·</span>
              Étape {{ numeroEtapeSuivante }} — {{ prochaineEtape.label }}
            </p>
          }
        </div>
        <p class="m-0 shrink-0 text-caption font-semibold tabular-nums text-[#64736a]">
          {{ nombreEtapesTerminees }}/{{ etapes.length }} · {{ progressionPourcentage }}%
        </p>
      </div>

      <div
        class="mt-[8px] h-[4px] overflow-hidden rounded-full bg-[#edf1ee]"
        role="progressbar"
        aria-label="Avancement de la création des consignes"
        aria-valuemin="0"
        aria-valuemax="100"
        [attr.aria-valuenow]="progressionPourcentage"
      >
        <div
          class="h-full rounded-full bg-[#43805a] transition-[width] duration-500 ease-out"
          [style.width.%]="progressionPourcentage"
        ></div>
      </div>
    </section>
  `,
  styles: [
    `
      @keyframes progression-etape-entree {
        from {
          opacity: 0;
          transform: translateX(7px);
        }

        to {
          opacity: 1;
          transform: translateX(0);
        }
      }

      .progression-etape-entree {
        animation: progression-etape-entree 220ms ease-out both;
      }

      @media (prefers-reduced-motion: reduce) {
        .progression-etape-entree {
          animation: none;
        }
      }
    `,
  ],
})
export class ProgressionCoursComponent {
  @Input({ required: true }) etapes: EtapeProgressionCours[] = [];

  get etapeActive(): EtapeProgressionCours | undefined {
    return this.etapes.find((etape) => etape.active);
  }

  get numeroEtapeActive(): number {
    const index = this.etapes.findIndex((etape) => etape.active);
    return index === -1 ? this.etapes.length : index + 1;
  }

  get prochaineEtape(): EtapeProgressionCours | undefined {
    return this.etapes[this.numeroEtapeActive];
  }

  get numeroEtapeSuivante(): number {
    return this.numeroEtapeActive + 1;
  }

  get nombreEtapesTerminees(): number {
    return this.etapes.filter((etape) => etape.complete).length;
  }

  get progressionPourcentage(): number {
    return this.etapes.length
      ? Math.round((this.nombreEtapesTerminees / this.etapes.length) * 100)
      : 0;
  }
}
