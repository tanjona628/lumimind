import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';

import {
  ApiService,
  PublishedSurveySummary,
  SurveyGroupDraft,
  SurveyQuestionnaireResponse,
} from '../../services/api/api.services';
import { SondageBuilderComponent } from '../manager/sondage/sondage-builder.component';

@Component({
  selector: 'app-survey-participant',
  standalone: true,
  imports: [CommonModule, SondageBuilderComponent],
  template: `
    @if (erreur) {
      <p class="mb-[14px] rounded-[10px] border border-red-200 bg-red-50 px-[12px] py-[10px] text-caption text-red-700" role="alert">
        {{ erreur }}
      </p>
    }
    @if (message) {
      <p class="mb-[14px] rounded-[10px] border border-[#c8e6d0] bg-[#eff9f1] px-[12px] py-[10px] text-caption text-[#267342]" role="status">
        {{ message }}
      </p>
    }

    @if (questionnaire; as opened) {
      <div class="mb-[18px] flex flex-wrap items-center justify-between gap-[12px]">
        <div>
          <p class="m-0 text-caption font-bold uppercase tracking-[0.12em] text-[#2e6d4d]">Questionnaire</p>
          <h2 class="m-0 mt-[4px] text-h3 font-bold text-[#1e1e1e]">{{ opened.survey.settings.title }}</h2>
        </div>
        <button
          type="button"
          class="rounded-[9px] border border-[#dfe9e1] bg-white px-[12px] py-[9px] text-caption font-bold text-[#2e6d4d]"
          (click)="fermerQuestionnaire()"
        >Retour aux sondages</button>
      </div>

      @if (submissionSent || (opened.completed && !canRespond)) {
        <section class="rounded-[18px] border border-[#c8e6d0] bg-white p-[28px] text-center">
          <h3 class="m-0 text-body font-bold text-[#245c3e]">
            {{ submissionSent ? 'Votre réponse a été enregistrée.' : 'Vous avez déjà répondu à ce sondage.' }}
          </h3>
          <p class="mb-0 mt-[8px] text-caption text-[#607269]">Merci pour votre participation.</p>
        </section>
      } @else {
        @if (opened.survey.settings.description) {
          <p class="mb-[14px] whitespace-pre-line text-body-sm leading-6 text-[#53615c]">
            {{ opened.survey.settings.description }}
          </p>
        }
        <app-sondage-builder
          [settings]="opened.survey.settings"
          [groupes]="groupes"
          [onglet]="'apercu'"
          [modeRepondant]="true"
          [reponsesInitiales]="opened.answers ?? {}"
          [chargement]="envoiEnCours"
          (reponseSoumise)="soumettreReponses($event)"
        />
      }
    } @else {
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
                  class="rounded-[9px] bg-[#2e6d4d] px-[12px] py-[8px] text-caption font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
                  [disabled]="chargementQuestionnaireId === survey.id"
                  (click)="ouvrirQuestionnaire(survey)"
                >
                  {{ chargementQuestionnaireId === survey.id ? 'Chargement…' : survey.canRespond ? 'Répondre' : 'Consulter' }}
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
    }
  `,
})
export class SurveyParticipantComponent implements OnInit {
  sondages: PublishedSurveySummary[] = [];
  questionnaire: SurveyQuestionnaireResponse | null = null;
  groupes: SurveyGroupDraft[] = [];
  chargement = true;
  chargementQuestionnaireId: string | null = null;
  envoiEnCours = false;
  erreur = '';
  message = '';
  submissionSent = false;

  constructor(
    private readonly api: ApiService,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  get canRespond(): boolean {
    if (!this.questionnaire) return false;
    const item = this.sondages.find((survey) => survey.id === this.questionnaire?.survey.id);
    return item?.canRespond ?? !this.questionnaire.completed;
  }

  ngOnInit(): void {
    this.chargerSondages();
  }

  ouvrirQuestionnaire(survey: PublishedSurveySummary): void {
    this.erreur = '';
    this.message = '';
    this.submissionSent = false;
    this.chargementQuestionnaireId = survey.id;
    this.api.getSurveyQuestionnaire(survey.id).subscribe({
      next: (questionnaire) => {
        this.questionnaire = questionnaire;
        this.groupes = questionnaire.survey.groups ?? [];
        this.chargementQuestionnaireId = null;
        this.changeDetector.markForCheck();
      },
      error: (error) => {
        this.erreur = error.error?.detail ?? 'Impossible de charger ce questionnaire.';
        this.chargementQuestionnaireId = null;
        this.changeDetector.markForCheck();
      },
    });
  }

  fermerQuestionnaire(): void {
    this.questionnaire = null;
    this.groupes = [];
    this.erreur = '';
    this.message = '';
    this.submissionSent = false;
    this.chargerSondages();
  }

  soumettreReponses(answers: Record<string, unknown>): void {
    if (!this.questionnaire || this.envoiEnCours) return;
    this.erreur = '';
    this.message = '';
    this.envoiEnCours = true;
    this.api.submitSurveyResponse(this.questionnaire.survey.id, answers).subscribe({
      next: () => {
        this.envoiEnCours = false;
        this.submissionSent = true;
        this.chargerSondages();
        this.changeDetector.markForCheck();
      },
      error: (error) => {
        this.envoiEnCours = false;
        this.erreur = error.error?.detail ?? 'Impossible d’enregistrer votre réponse.';
        this.changeDetector.markForCheck();
      },
    });
  }

  private chargerSondages(): void {
    this.chargement = true;
    this.api.getPublishedSurveys().subscribe({
      next: (surveys) => {
        this.sondages = surveys;
        this.chargement = false;
        this.changeDetector.markForCheck();
      },
      error: (error) => {
        this.chargement = false;
        this.erreur = error.error?.detail ?? 'Impossible de charger les sondages.';
        this.changeDetector.markForCheck();
      },
    });
  }
}
