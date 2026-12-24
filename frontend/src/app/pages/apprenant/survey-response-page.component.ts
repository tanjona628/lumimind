import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize, take, timeout } from 'rxjs';

import {
  ApiService,
  SurveyGroupDraft,
  SurveyQuestionnaireResponse,
} from '../../services/api/api.services';
import { SondageBuilderComponent } from '../manager/sondage/sondage-builder.component';

@Component({
  selector: 'app-survey-response-page',
  standalone: true,
  imports: [CommonModule, SondageBuilderComponent],
  styles: [
    `
      :host {
        --survey-accent: #1f5c45;
        display: block;
      }

      .survey-response-page {
        min-height: 100vh;
        background: #fafaf8;
      }

      .survey-page-shell {
        display: flex;
        flex-direction: column;
        width: 100%;
        min-height: 100vh;
      }

      .survey-page-header {
        position: fixed;
        z-index: 20;
        inset: 0 auto auto 0;
        display: flex;
        width: 264px;
        height: 138px;
        flex-direction: column;
        align-items: flex-start;
        justify-content: space-between;
        padding: 27px 26px 28px;
        border-right: 1px solid #e7e9e5;
        background: #fff;
      }

      .survey-page-content {
        width: calc(100% - 264px);
        min-height: 100vh;
        margin-left: 264px;
        padding: 60px 32px;
      }

      .welcome-content-centered {
        display: flex;
        flex-direction: column;
        justify-content: center;
      }

      .survey-page-content > section,
      .survey-builder-host {
        width: 100%;
        max-width: 668px;
        margin-right: auto;
        margin-left: auto;
      }

      .survey-intro-sidebar {
        position: fixed;
        z-index: 30;
        top: 138px;
        bottom: 0;
        left: 0;
        width: 264px;
        overflow-y: auto;
        padding: 16px 18px;
        border-right: 1px solid #e7e9e5;
        background: #fff;
      }

      .survey-intro-sidebar-heading {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
        padding: 0 8px 16px;
        border-bottom: 1px solid #e7e9e5;
      }

      .survey-intro-sidebar-heading strong {
        color: #17211c;
        font-size: 15px;
      }

      .survey-intro-sidebar-heading span {
        color: #5b6660;
        font-size: 12px;
      }

      .survey-intro-group {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 12px 0;
      }

      .survey-intro-group > strong {
        min-height: 40px;
        padding: 10px 8px;
        color: #1f5c45;
        font-size: 13px;
      }

      .survey-intro-question {
        display: flex;
        min-height: 44px;
        align-items: center;
        gap: 10px;
        padding: 8px;
        border-radius: 9px;
        color: #5b6660;
        font-size: 12px;
        line-height: 1.45;
      }

      .survey-intro-question span:first-child {
        display: inline-flex;
        width: 24px;
        height: 24px;
        flex: 0 0 24px;
        align-items: center;
        justify-content: center;
        border: 1px solid #e7e9e5;
        border-radius: 50%;
        background: #fff;
        color: #5b6660;
        font-size: 11px;
        font-weight: 700;
      }

      .survey-intro-question.active {
        background: #edf4ef;
        color: #17211c;
        font-weight: 600;
      }

      .survey-intro-question.active span:first-child {
        border-color: #1f5c45;
        background: #1f5c45;
        color: #fff;
      }

      @media (max-width: 720px) {
        .survey-page-header {
          position: static;
          width: auto;
          height: auto;
          flex-direction: row;
          align-items: center;
          gap: 12px;
          padding: 16px 18px;
          border-right: 0;
          border-bottom: 1px solid #e7e9e5;
        }

        .survey-page-content {
          width: 100%;
          min-height: 0;
          margin-left: 0;
          padding: 28px 18px;
        }

        .welcome-content-centered {
          justify-content: flex-start;
        }

        .survey-intro-sidebar {
          position: static;
          order: 3;
          width: 100%;
          max-height: 320px;
          margin: 28px auto 0;
          padding: 16px 0 0;
          border-top: 1px solid #e7e9e5;
          border-right: 0;
          background: transparent;
        }
      }
    `,
  ],
  template: `
    <main class="survey-response-page">
      <div class="survey-page-shell">
        <header class="survey-page-header">
          <span class="text-caption text-[#5b6660]"><strong class="text-[#17211c]">Lumimind</strong> · Espace apprenant</span>
          <button
            type="button"
            class="rounded-[10px] px-[2px] py-[8px] text-body-sm font-semibold text-[#1f5c45] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1f5c45]"
            (click)="retourAuxSondages()"
          >
            ← Retour aux sondages
          </button>
        </header>

        @if (questionnaire && !sondageCommence && !reponseEnvoyee) {
          <aside class="survey-intro-sidebar" aria-label="Structure du sondage">
            <div class="survey-intro-sidebar-heading">
              <strong>Structure</strong>
              <span>{{ nombreQuestions }} questions</span>
            </div>
            @for (group of groupes; track group.id; let groupIndex = $index) {
              <section class="survey-intro-group">
                <strong>{{ group.titre || 'Section' }}</strong>
                @for (question of group.questions; track question.id; let questionIndex = $index) {
                  <div
                    class="survey-intro-question"
                    [class.active]="groupIndex === 0 && questionIndex === 0"
                  >
                    <span>{{ numeroQuestion(question.id) }}</span>
                    <span>{{ question.title || 'Question sans titre' }}</span>
                  </div>
                }
              </section>
            }
          </aside>
        }

        <div
          class="survey-page-content"
          [class.welcome-content-centered]="questionnaire && !sondageCommence && !reponseEnvoyee"
        >
        @if (chargement) {
          <section class="rounded-[14px] border border-[#e7e9e5] bg-white p-[24px] text-body-sm text-[#5b6660]" role="status">
            Chargement du questionnaire…
          </section>
        } @else if (erreur) {
          <section class="rounded-[14px] border border-red-200 bg-white p-[24px]" role="alert">
            <h1 class="m-0 text-h3 font-bold text-[#17211c]">Ce sondage n’est pas accessible</h1>
            <p class="mb-[16px] mt-[8px] text-body-sm text-[#5b6660]">{{ erreur }}</p>
            <button
              type="button"
              class="rounded-full bg-[#1f5c45] px-[18px] py-[12px] text-caption font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1f5c45]"
              (click)="retourAuxSondages()"
            >Retour aux sondages</button>
          </section>
        } @else if (questionnaire; as opened) {
          @if (erreurEnvoi) {
            <p class="mb-[14px] rounded-[10px] border border-red-200 bg-red-50 px-[12px] py-[10px] text-caption text-red-700" role="alert">
              {{ erreurEnvoi }}
            </p>
          }

          @if (reponseEnvoyee || (opened.completed && !peutRepondre)) {
            <section class="mx-auto max-w-[760px] rounded-[14px] border border-[#e7e9e5] bg-white p-[28px] text-center">
              <p class="mb-[10px] text-caption font-bold uppercase tracking-[0.12em] text-[#1f5c45]">
                {{ opened.survey.settings.category || 'Sondage' }}
              </p>
              <h1 class="m-0 text-h2 font-bold text-[#17211c]">
                {{ opened.survey.settings.title }}
              </h1>
              <h2 class="mb-0 mt-[22px] text-body font-semibold text-[#1f5c45]">
                {{ reponseEnvoyee ? 'Votre réponse a été enregistrée.' : 'Vous avez déjà répondu à ce sondage.' }}
              </h2>
              <div
                class="mx-auto mb-[20px] mt-[12px] max-w-[620px] text-left text-body-sm leading-7 text-[#5b6660]"
                [innerHTML]="opened.survey.settings.completionMessage || 'Merci pour votre participation.'"
              ></div>
              @if (reponseEnvoyee) {
                <p class="mb-[20px] text-caption font-semibold text-[#1f5c45]" role="status">Envoyé</p>
              }
              <button
                type="button"
                class="rounded-full bg-[#1f5c45] px-[22px] py-[13px] text-caption font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1f5c45]"
                (click)="retourAuxSondages()"
              >Terminer</button>
            </section>
          } @else if (!sondageCommence) {
            <section class="mx-auto max-w-[760px] rounded-[14px] border border-[#e7e9e5] bg-white p-[24px] sm:p-[34px]">
              <p class="m-0 text-caption font-bold uppercase tracking-[0.12em] text-[#1f5c45]">
                {{ opened.survey.settings.category || 'Sondage' }}
              </p>
              <h1 class="mb-0 mt-[8px] text-h2 font-bold leading-tight text-[#17211c]">
                {{ opened.survey.settings.title }}
              </h1>
              @if (opened.survey.settings.description) {
                <p class="mb-[20px] mt-[10px] text-body-sm leading-6 text-[#5b6660]">
                  {{ opened.survey.settings.description }}
                </p>
              }
              <div
                class="border-t border-[#e7e9e5] pt-[18px] text-body-sm leading-7 text-[#5b6660]"
                [innerHTML]="opened.survey.settings.welcomeMessage || 'Bienvenue dans ce sondage.'"
              ></div>
              <button
                type="button"
                class="mt-[24px] min-h-[48px] rounded-full bg-[#1f5c45] px-[24px] text-body-sm font-bold text-white transition disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1f5c45]"
                (click)="commencerSondage()"
              >Commencer</button>
            </section>
          } @else {
            <div class="survey-builder-host">
              <app-sondage-builder
                [settings]="opened.survey.settings"
                [groupes]="groupes"
                [onglet]="'apercu'"
                [modeRepondant]="true"
                [reponsesInitiales]="opened.answers ?? {}"
                [chargement]="envoiEnCours"
                (reponseSoumise)="soumettreReponses($event)"
              />
            </div>
          }
        }
        </div>
      </div>
    </main>
  `,
})
export class SurveyResponsePageComponent implements OnInit {
  questionnaire: SurveyQuestionnaireResponse | null = null;
  groupes: SurveyGroupDraft[] = [];
  chargement = true;
  envoiEnCours = false;
  erreur = '';
  erreurEnvoi = '';
  reponseEnvoyee = false;
  sondageCommence = false;
  dateLancementSondage: string | null = null;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly api: ApiService,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  get peutRepondre(): boolean {
    if (!this.questionnaire) return false;
    return (
      !this.questionnaire.completed ||
      this.questionnaire.survey.settings.oneResponsePerParticipant === false
    );
  }

  get nombreQuestions(): number {
    return this.groupes.reduce((count, group) => count + group.questions.length, 0);
  }

  numeroQuestion(questionId: string): number {
    let numero = 0;
    for (const group of this.groupes) {
      for (const question of group.questions) {
        numero += 1;
        if (question.id === questionId) return numero;
      }
    }
    return 0;
  }

  ngOnInit(): void {
    const surveyId = this.route.snapshot.paramMap.get('surveyId');
    if (!surveyId) {
      this.chargement = false;
      this.erreur = 'Identifiant de sondage manquant.';
      return;
    }

    this.api
      .getSurveyQuestionnaire(surveyId)
      .pipe(
        take(1),
        timeout({ first: 20_000 }),
        finalize(() => {
          this.chargement = false;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
        next: (questionnaire) => {
          this.questionnaire = questionnaire;
          this.groupes = questionnaire.survey.groups?.length
            ? questionnaire.survey.groups
            : [
                {
                  id: `survey-${questionnaire.survey.id}`,
                  titre: 'Questionnaire',
                  description: '',
                  ordre: 0,
                  questions: questionnaire.survey.questions,
                },
              ];
          this.changeDetector.markForCheck();
        },
        error: (error) => {
          this.erreur =
            (error.name === 'TimeoutError' &&
              'Le chargement du questionnaire a expiré. Vérifiez votre connexion puis réessayez.') ||
            error.error?.detail ||
            'Impossible de charger ce questionnaire. Vérifiez vos accès puis réessayez.';
          this.changeDetector.markForCheck();
        },
      });
  }

  retourAuxSondages(): void {
    const navigationState = window.history.state as {
      returnUrl?: unknown;
      menuActif?: unknown;
    };
    const returnUrl =
      typeof navigationState.returnUrl === 'string' ? navigationState.returnUrl : '/apprenant';
    const menuActif =
      typeof navigationState.menuActif === 'string' ? navigationState.menuActif : 'Sondages';
    void this.router.navigate([returnUrl], { state: { menuActif } });
  }

  commencerSondage(): void {
    this.sondageCommence = true;
    this.dateLancementSondage = new Date().toISOString();
  }

  soumettreReponses(answers: Record<string, unknown>): void {
    if (!this.questionnaire || this.envoiEnCours) return;
    this.erreurEnvoi = '';
    this.envoiEnCours = true;
    this.api
      .submitSurveyResponse(
        this.questionnaire.survey.id,
        answers,
        this.dateLancementSondage ?? undefined,
      )
      .pipe(
        take(1),
        finalize(() => {
          this.envoiEnCours = false;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
        next: () => {
          this.reponseEnvoyee = true;
          this.changeDetector.markForCheck();
        },
        error: (error) => {
          this.erreurEnvoi =
            error.error?.detail ?? 'Impossible d’enregistrer votre réponse.';
          this.changeDetector.markForCheck();
        },
      });
  }
}
