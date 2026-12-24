import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, Input, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { finalize, take, timeout } from 'rxjs';

import { ApiService, PublishedSurveySummary } from '../../services/api/api.services';

interface SurveyCategoryGroup {
  category: string;
  surveys: PublishedSurveySummary[];
  isOpen: boolean;
}

@Component({
  selector: 'app-survey-participant',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (erreur) {
      <p class="mb-[14px] rounded-[10px] border border-red-200 bg-red-50 px-[12px] py-[10px] text-caption text-red-700" role="alert">
        {{ erreur }}
      </p>
    }

    <div class="mb-[12px] flex justify-end">
      <button
        type="button"
        class="rounded-[9px] border border-[#dfe9e1] bg-white px-[12px] py-[8px] text-caption font-semibold text-[#2e6d4d] disabled:opacity-50"
        [disabled]="chargement"
        (click)="actualiserSondages()"
      >Actualiser</button>
    </div>

    @if (chargement) {
      <p class="rounded-[14px] bg-white p-[18px] text-body-sm text-[#607269]">Chargement des sondages…</p>
    } @else if (sondages.length) {
      <div class="space-y-[20px]">
        @for (groupe of groupesSondages; track groupe.category; let index = $index) {
          <article class="overflow-hidden rounded-[22px] border border-[#e6ece7] bg-white shadow-[0_14px_28px_-22px_rgba(30,30,30,0.28)]">
            <button
              type="button"
              class="flex w-full items-center justify-between gap-[12px] border-b border-[#e6ece7] bg-transparent p-[18px] text-left transition-colors hover:bg-[#f8faf8]"
              [attr.aria-expanded]="groupe.isOpen"
              [attr.aria-controls]="'sondages-table-' + index"
              (click)="toggleCategorie(groupe.category)"
            >
              <span class="flex items-center gap-[12px]">
                <span class="flex h-[10px] w-[10px] items-center justify-center rounded-full bg-[#7bb88c] text-caption font-black text-white transition-transform" [class.rotate-180]="!groupe.isOpen">▼</span>
                <span>
                  <span class="block text-body font-bold text-[#1E1E1E]">{{ groupe.category }}</span>
                  <span class="mt-[2px] block text-caption text-[#53615c]">
                    {{ groupe.surveys.length }} sondage{{ groupe.surveys.length === 1 ? '' : 's' }}
                  </span>
                </span>
              </span>
              <span class="flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-[10px] bg-[#f0f3f0] text-body-sm font-bold text-[#1E1E1E]/60 transition-transform" [class.rotate-180]="!groupe.isOpen">▼</span>
            </button>

            <div class="overflow-hidden transition-all duration-300" [class.hidden]="!groupe.isOpen" [id]="'sondages-table-' + index">
              <div class="overflow-x-auto">
                <table class="w-full min-w-[680px] border-collapse">
                  <thead>
                    <tr class="border-b border-[#e6ece7] bg-[#f8faf8]">
                      <th scope="col" class="p-[14px] text-left text-caption font-bold uppercase tracking-[0.1em] text-[#1E1E1E]/55">Sondage</th>
                      <th scope="col" class="p-[14px] text-left text-caption font-bold uppercase tracking-[0.1em] text-[#1E1E1E]/55">Statut</th>
                      <th scope="col" class="p-[14px] text-left text-caption font-bold uppercase tracking-[0.1em] text-[#1E1E1E]/55">Confidentialité</th>
                      <th scope="col" class="p-[14px] text-right text-caption font-bold uppercase tracking-[0.1em] text-[#1E1E1E]/55">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (survey of groupe.surveys; track survey.id) {
                      <tr class="border-b border-[#edf1ef] transition-colors hover:bg-[#fafcfb]">
                        <td class="p-[14px]">
                          <div class="text-body-sm font-semibold text-[#1E1E1E]">{{ survey.title }}</div>
                          @if (survey.description) {
                            <div class="mt-[4px] line-clamp-1 text-caption text-[#1E1E1E]/65">{{ survey.description }}</div>
                          }
                        </td>
                        <td class="p-[14px]">
                          <span
                            class="inline-flex items-center rounded-full px-[10px] py-[4px] text-caption font-bold"
                            [ngClass]="survey.completed ? 'bg-[#f0f3f0] text-[#53615c]' : 'bg-[#edf8ef] text-[#276342]'"
                          >{{ survey.completed ? 'Répondu' : 'Disponible' }}</span>
                        </td>
                        <td class="p-[14px] text-body-sm text-[#1E1E1E]/70">
                          {{ survey.responseMode === 'ANONYMOUS' ? 'Réponse anonyme' : 'Réponse identifiée' }}
                        </td>
                        <td class="p-[14px] text-right">
                          <button
                            type="button"
                            class="rounded-[10px] border border-[#a7dcb5] bg-white px-[10px] py-[6px] text-caption font-bold text-[#2e6d4d] transition hover:bg-[#f1faf3]"
                            [attr.aria-label]="(survey.canRespond ? 'Répondre au sondage ' : 'Consulter le sondage ') + survey.title"
                            (click)="ouvrirQuestionnaire(survey)"
                          >{{ survey.canRespond ? 'Répondre' : 'Consulter' }}</button>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
          </article>
        }
      </div>
    } @else {
      <section class="rounded-[18px] border border-dashed border-[#cddbd0] bg-white px-[20px] py-[44px] text-center">
        <h2 class="m-0 text-body font-bold text-[#1e1e1e]">Aucun sondage disponible</h2>
        <p class="mb-0 mt-[8px] text-caption text-[#64736a]">Les questionnaires qui vous sont attribués apparaîtront ici.</p>
      </section>
    }
  `,
})
export class SurveyParticipantComponent implements OnInit {
  @Input() managerMode = false;

  sondages: PublishedSurveySummary[] = [];
  private readonly categoriesOuvertes = new Set<string>();
  chargement = true;
  erreur = '';

  get groupesSondages(): SurveyCategoryGroup[] {
    const groupes = new Map<string, PublishedSurveySummary[]>();
    for (const survey of this.sondages) {
      const category = survey.category?.trim() || 'Sans catégorie';
      const surveys = groupes.get(category) ?? [];
      surveys.push(survey);
      groupes.set(category, surveys);
    }

    return [...groupes.entries()]
      .map(([category, surveys]) => ({
        category,
        surveys: [...surveys].sort((a, b) => a.title.localeCompare(b.title, 'fr')),
        isOpen: this.categoriesOuvertes.has(category),
      }))
      .sort((a, b) => a.category.localeCompare(b.category, 'fr'));
  }

  constructor(
    private readonly api: ApiService,
    private readonly changeDetector: ChangeDetectorRef,
    private readonly router: Router,
  ) {}

  ngOnInit(): void {
    this.chargerSondages();
  }

  actualiserSondages(): void {
    this.erreur = '';
    this.chargerSondages();
  }

  toggleCategorie(category: string): void {
    if (this.categoriesOuvertes.has(category)) {
      this.categoriesOuvertes.delete(category);
    } else {
      this.categoriesOuvertes.add(category);
    }
  }

  ouvrirQuestionnaire(survey: PublishedSurveySummary): void {
    if (this.managerMode) {
      void this.router.navigate(['/apprenant/sondages', survey.id], {
        state: { returnUrl: this.router.url, menuActif: 'Mes Sondages' },
      });
      return;
    }
    void this.router.navigate(['/apprenant/sondages', survey.id]);
  }

  private chargerSondages(): void {
    this.chargement = true;
    this.api
      .getPublishedSurveys()
      .pipe(
        take(1),
        timeout({ first: 20_000 }),
        finalize(() => {
          this.chargement = false;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
        next: (surveys) => {
          this.sondages = surveys;
          this.changeDetector.markForCheck();
        },
        error: (error) => {
          this.erreur =
            (error.name === 'TimeoutError' &&
              'Le chargement des sondages a expiré. Vérifiez votre connexion puis réessayez.') ||
            error.error?.detail ||
            'Impossible de charger les sondages.';
          this.changeDetector.markForCheck();
        },
      });
  }
}
