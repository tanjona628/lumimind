import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { finalize, take } from 'rxjs';

import { ApiService, PublishedSurveySummary } from '../../services/api/api.services';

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
      <div class="grid gap-[14px] md:grid-cols-2">
        @for (survey of sondages; track survey.id) {
          <article class="rounded-[16px] border border-[#dfe9e1] bg-white p-[18px] shadow-[0_12px_24px_-20px_rgba(30,30,30,0.2)]">
            <p class="m-0 text-caption font-bold uppercase tracking-[0.08em] text-[#2e6d4d]">
              {{ survey.category || 'Sondage' }}
            </p>
            <h2 class="mb-0 mt-[6px] text-body font-bold text-[#1e1e1e]">{{ survey.title }}</h2>
            @if (survey.description) {
              <p class="mb-0 mt-[8px] line-clamp-3 text-caption leading-5 text-[#607269]">
                {{ survey.description }}
              </p>
            }
            <div class="mt-[14px] flex items-center justify-between gap-[10px]">
              <span class="text-caption text-[#718078]">
                {{ survey.responseMode === 'ANONYMOUS' ? 'Réponse anonyme' : 'Réponse identifiée' }}
              </span>
              <button
                type="button"
                class="rounded-[9px] bg-[#2e6d4d] px-[12px] py-[8px] text-caption font-bold text-white"
                (click)="ouvrirQuestionnaire(survey)"
              >
                {{ survey.canRespond ? 'Répondre' : 'Consulter' }}
              </button>
            </div>
            @if (survey.completed) {
              <p class="mb-0 mt-[8px] text-caption font-semibold text-[#54715d]">Réponse déjà envoyée</p>
            }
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
  sondages: PublishedSurveySummary[] = [];
  chargement = true;
  erreur = '';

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

  ouvrirQuestionnaire(survey: PublishedSurveySummary): void {
    void this.router.navigate(['/apprenant/sondages', survey.id]);
  }

  private chargerSondages(): void {
    this.chargement = true;
    this.api
      .getPublishedSurveys()
      .pipe(
        take(1),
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
          this.erreur = error.error?.detail ?? 'Impossible de charger les sondages.';
          this.changeDetector.markForCheck();
        },
      });
  }
}
