import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
} from '@angular/core';
import { EvaluationService } from '../../admin/services/evaluation.service';
import {
  Quiz,
  QuizAttemptQuestionResult,
  QuizQuestion,
} from '../../../services/api/api.services';
import { AssessmentOptionImageComponent } from '../shared/assessment-option-image.component';
import { DatePickerComponent } from '../../../shared/date-picker.component';

const LIBELLES_TYPES_QUESTION: Record<string, string> = {
  SINGLE_CHOICE: 'Choix unique',
  MULTIPLE_CHOICE: 'Choix multiples',
  VISUAL_IDENTIFICATION: 'Identification visuelle',
  FORM: 'Formulaire',
  TRUE_FALSE: 'Vrai ou faux',
  FILL_IN_THE_BLANK: 'Texte à trous',
  SHORT_TEXT: 'Réponse courte',
  LONG_TEXT: 'Réponse longue',
  NUMERIC: 'Réponse numérique',
  RATING: 'Évaluation',
  NPS: 'Échelle de recommandation',
  DATE: 'Date',
  DROPDOWN: 'Liste déroulante',
  RANKING: 'Classement',
  MATRIX: 'Matrice',
  QCM: 'QCM',
  VRAI_FAUX: 'Vrai ou faux',
  REPONSE_COURTE: 'Réponse courte',
};

export interface QuizAttemptSubmission {
  answers: Record<string, string | string[] | Record<string, string>>;
  skippedQuestionIds: string[];
}

@Component({
  selector: 'app-quiz-preview',
  standalone: true,
  imports: [CommonModule, AssessmentOptionImageComponent, DatePickerComponent],
  providers: [EvaluationService],
  template: `
    @if (quiz) {
    <section class="flex min-h-[65vh] flex-col overflow-hidden rounded-[18px] border border-[#dfe5de] bg-[#f1f3f1]"
      [class.h-full]="formulaireActif"
      [class.rounded-none]="formulaireActif"
      aria-label="Simulation apprenant du QCM">
      <header class="flex flex-wrap items-center justify-between gap-[12px] border-b border-[#dfe5de] bg-white px-[18px] py-[12px]">
        <div>
          <p class="m-0 text-caption font-bold uppercase tracking-[0.12em] text-[#526057]">Simulation apprenant · Aperçu</p>
          <h1 class="mt-[4px] text-body font-bold text-[#1e1e1e]">{{ quiz.titre }}</h1>
        </div>
        <div class="flex items-center gap-[8px]">
          @if (modeApprenant && !tentativeSoumise && sessionDemarreeLe && sessionDureeMinutes) {
          <span class="rounded-[8px] bg-[#fff4df] px-[10px] py-[7px] text-caption font-bold text-[#805512]"
            role="timer" aria-live="off">
            Temps restant : {{ tempsRestant }}
          </span>
          }
          <button type="button" class="rounded-[8px] border border-[#dfe9e1] px-[11px] py-[8px] text-caption font-bold"
            (click)="fermer.emit()">{{ texteRetour }}</button>
        </div>
      </header>

      @if (erreurSoumission) {
      <p class="mx-[16px] mt-[12px] rounded-[9px] border border-red-200 bg-red-50 px-[12px] py-[10px] text-caption text-red-700" role="alert">
        {{ erreurSoumission }}
      </p>
      }

      @if (modeApprenant && tentativeSoumise) {
      <section class="m-[16px] rounded-[12px] border border-[#d8ded9] bg-[#f1f3f1] p-[16px] text-[#606860]" role="status">
        <div class="mb-[12px] flex flex-wrap items-center justify-between gap-[10px]">
          <h2 class="m-0 text-body font-bold text-[#1e1e1e]">Réponses soumises</h2>
          @if (noteObtenue !== null) {
          <p class="m-0 rounded-full bg-[#e6f4e9] px-[12px] py-[6px] text-body-sm font-bold text-[#267342]"
            aria-label="Note obtenue">
            {{ noteObtenue | number:'1.0-2' }} / {{ (quiz?.settings?.maxScore ?? 20) | number:'1.0-2' }}
          </p>
          }
        </div>
        <div class="space-y-[8px]">
          @for (question of questionsEvaluation; track idQuestion(question); let index = $index) {
          @let result = resultatSoumise(question);
          <article class="rounded-[8px] border border-[#dcecdf] bg-white px-[12px] py-[9px]">
            <p class="m-0 text-caption font-semibold text-[#33463a]">{{ index + 1 }}. {{ titreQuestion(question) }}</p>
            @if (typeQuestion(question) === 'FORM' && result?.champs_formulaire?.length) {
            <div class="mt-[8px] space-y-[7px]">
              @for (field of result.champs_formulaire; track field.id) {
              <article class="rounded-[7px] border border-[#e5ebe6] bg-[#fbfdfb] px-[9px] py-[8px]">
                <div class="flex flex-wrap items-center justify-between gap-[6px]">
                  <span class="text-caption font-semibold text-[#33463a]">{{ field.label }}</span>
                  <span class="text-[11px] font-bold"
                    [class.text-[#267342]]="field.reussie"
                    [class.text-[#a7352e]]="!field.reussie">
                    {{ field.reussie ? 'Correcte' : 'Incorrecte' }}
                    · {{ field.points_obtenus | number:'1.0-2' }} / {{ field.points_possibles | number:'1.0-2' }} pt
                  </span>
                </div>
                <div class="mt-[6px] grid grid-cols-1 gap-[6px] sm:grid-cols-2">
                  <div class="min-w-0">
                    <p class="m-0 text-[11px] font-semibold text-[#68746b]">Votre réponse</p>
                    <p class="m-0 mt-[2px] break-words whitespace-pre-wrap text-caption text-[#53615c]">
                      {{ field.reponse || 'Aucune réponse' }}
                    </p>
                  </div>
                  <div class="min-w-0">
                    <p class="m-0 text-[11px] font-semibold text-[#267342]">Bonne réponse</p>
                    <p class="m-0 mt-[2px] break-words whitespace-pre-wrap text-caption text-[#53615c]">
                      {{ field.reponse_correcte || 'Non renseignée' }}
                    </p>
                  </div>
                </div>
              </article>
              }
            </div>
            } @else {
            <p class="mb-0 mt-[4px] whitespace-pre-wrap text-caption text-[#53615c]">
              {{ reponseSoumise(question) }}
            </p>
            }
            @if (result) {
            <p class="mb-0 mt-[7px] text-caption font-bold"
              [class.text-[#267342]]="result.reussie"
              [class.text-[#a7352e]]="!result.reussie">
              {{ result.reussie ? 'Bonne réponse' : result.points_obtenus ? 'Réponse partiellement correcte' : 'Réponse incorrecte' }}
            </p>
            @if (result.points_obtenus !== undefined && result.points_possibles !== undefined) {
            <p class="mb-0 mt-[3px] text-caption text-[#53615c]">
              Points : {{ result.points_obtenus | number:'1.0-2' }} / {{ result.points_possibles | number:'1.0-2' }}
            </p>
            }
            @if (result.feedback && !(typeQuestion(question) === 'FORM' && result.champs_formulaire?.length)) {
            <p class="mb-0 mt-[3px] whitespace-pre-wrap text-caption text-[#53615c]">{{ result.feedback }}</p>
            }
            }
          </article>
          }
        </div>
        <p class="mb-0 mt-[12px] text-right text-caption font-semibold text-[#607269]">
          Merci d’avoir répondu à ce QCM !
        </p>
      </section>
      } @else {
      <div class="grid min-h-0 flex-1 grid-cols-1"
        [ngClass]="formulaireActif
          ? 'lg:grid-cols-[minmax(0,7.3fr)_minmax(280px,2.7fr)]'
          : 'lg:grid-cols-[minmax(210px,280px)_minmax(0,1fr)]'"
        [style.grid-template-columns]="formulaireActif ? 'minmax(0, 1fr)' : null">
        <aside [hidden]="formulaireActif" class="border-b border-[#dfe5de] bg-[#fbfcfa] p-[14px] lg:border-b-0 lg:border-r"
          aria-label="Questions du QCM">
          <div class="mb-[10px] flex items-baseline justify-between gap-[8px] px-[6px] text-caption font-bold text-[#526057]">
            <span>Questions</span>
            <span>{{ questionsEvaluation.length }} au total</span>
          </div>
          @for (question of questionsEvaluation; track idQuestion(question); let index = $index) {
          <button type="button"
            class="mb-[4px] flex w-full items-baseline gap-[9px] border-l-2 border-transparent px-[9px] py-[9px] text-left text-caption leading-[1.4] text-[#58635a] hover:bg-[#f1f7f2]"
            [class.border-[#358357]]="positionQuestionActive === index"
            [class.bg-[#eaf5ec]]="positionQuestionActive === index"
            [class.font-bold]="positionQuestionActive === index"
            [attr.aria-current]="positionQuestionActive === index ? 'step' : null"
            (click)="selectionnerQuestion(question, index)">
            <span class="shrink-0 font-mono text-caption text-[#7b887e]">{{ (index + 1).toString().padStart(2, '0') }}</span>
            <span class="min-w-0">{{ titreQuestion(question) }}</span>
          </button>
          } @empty {
          <p class="px-[6px] text-caption text-[#68746b]">Aucune question à prévisualiser.</p>
          }
        </aside>

        <main class="min-w-0 overflow-auto p-[clamp(16px,2.5vw,36px)]">
          @if (questionActive; as question) {
          @let questionType = typeQuestion(question);
          @let title = titreQuestion(question);
          @let titleParts = title.split('____');
          @let description = question.description ?? '';
          @let descriptionParts = description.split('____');
          <div class="mb-[12px] flex items-center justify-between gap-[10px] text-caption font-bold text-[#526057]">
            <span>{{ libelleTypeQuestion(questionType) }}</span>
            <span>Question {{ positionQuestionActive + 1 }} / {{ questionsEvaluation.length }}</span>
          </div>
          <div class="mb-[14px] h-[3px] bg-[#dfe5de]" role="progressbar"
            [attr.aria-valuenow]="((positionQuestionActive + 1) / questionsEvaluation.length) * 100"
            aria-valuemin="0" aria-valuemax="100">
            <span class="block h-full bg-[#358357]"
              [style.width.%]="((positionQuestionActive + 1) / questionsEvaluation.length) * 100"></span>
          </div>

          <article class="min-h-[440px] border border-[#e0e5df] bg-white p-[clamp(20px,4vw,42px)]">
            <div class="flex items-center justify-between gap-[10px] text-caption font-bold uppercase tracking-[0.08em] text-[#607269]">
              <span>Question {{ positionQuestionActive + 1 }}</span>
              @if (!modeApprenant) {
              <span>{{ question.points }} point(s)</span>
              }
            </div>
            <h2 class="mt-[14px] text-h3 font-medium leading-[1.5] text-[#1e1e1e]">
              @if (questionType === 'FILL_IN_THE_BLANK' && titleParts.length > 1) {
              {{ titleParts[0] }}<input class="mx-[5px] w-[150px] border-0 border-b-2 border-[#69a77c] bg-[#f3f8f3] px-[6px] py-[2px] text-center"
                type="text" [value]="reponseTexte(question)" (input)="repondre(question, $any($event.target).value)"
                placeholder="Votre réponse" [attr.aria-label]="'Réponse à la question ' + (positionQuestionActive + 1)" />
              {{ titleParts.slice(1).join('____') }}
              } @else {
              {{ title }}
              }
            </h2>
            @if (modeApprenant && questionType === 'MULTIPLE_CHOICE') {
            <p class="mt-[8px] text-caption font-semibold text-[#2e6d4d]">Plusieurs choix sont possibles.</p>
            }
            @if (description) {
            <p class="mt-[8px] text-body-sm leading-[1.6] text-[#53615c]">
              @if (questionType === 'FILL_IN_THE_BLANK' && titleParts.length === 1 && descriptionParts.length > 1) {
              {{ descriptionParts[0] }}<input class="mx-[5px] w-[150px] border-0 border-b-2 border-[#69a77c] bg-[#f3f8f3] px-[6px] py-[2px] text-center"
                type="text" [value]="reponseTexte(question)" (input)="repondre(question, $any($event.target).value)"
                placeholder="Votre réponse" />
              {{ descriptionParts.slice(1).join('____') }}
              } @else {
              {{ description }}
              }
            </p>
            }

            @if (!modeApprenant && resultatQuiz; as resultat) {
            @let resultatQuestion = resultat.questions[positionQuestionActive];
            @if (resultatQuestion) {
            <div class="mt-[16px] rounded-[9px] border px-[12px] py-[10px]"
              [class.border-[#a7dcb5]]="resultatQuestion.estCorrect"
              [class.bg-[#eff9f1]]="resultatQuestion.estCorrect"
              [class.border-red-200]="!resultatQuestion.estCorrect"
              [class.bg-red-50]="!resultatQuestion.estCorrect">
              <strong class="text-caption">{{ resultatQuestion.estCorrect ? 'Bonne réponse' : 'Réponse incorrecte' }}</strong>
              <p class="m-0 mt-[4px] text-caption">{{ resultatQuestion.feedback }}</p>
            </div>
            }
            }

            @if (questionType === 'FORM') {
            <div class="mt-[20px] grid grid-cols-1 gap-[18px]"
              [ngClass]="formulaireActif
                ? 'lg:grid-cols-[minmax(0,7.3fr)_minmax(280px,2.7fr)]'
                : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'">
              <div class="flex min-h-[220px] min-w-0 items-center justify-center overflow-hidden rounded-[12px] border border-[#e0e5df] bg-[#f7faf8] p-[12px]"
                [style.min-height]="formulaireActif ? 'calc(100dvh - 280px)' : null">
                @if (question.imageUrl) {
                <app-assessment-option-image class="flex h-full w-full items-center justify-center"
                  [remplirConteneur]="formulaireActif"
                  [imageUrl]="question.imageUrl" [alt]="'Image de référence : ' + title" />
                } @else {
                <p class="text-caption text-[#68746b]">Aucune image de référence n’a été ajoutée.</p>
                }
              </div>
              <div class="flex min-w-0 flex-col gap-[18px]"
                [style.min-height]="formulaireActif ? 'calc(100dvh - 280px)' : null">
                @if (modeApprenant) {
                <p class="m-0 rounded-[8px] border border-[#dfe9e1] bg-[#f7faf8] px-[12px] py-[11px] text-body-sm leading-[1.5] text-[#53615c]">
                  Veillez à respecter les majuscules et minuscules dans vos réponses (ex. « Facture » et « facture » sont différentes).
                </p>
                }
                @for (field of question.formFields ?? []; track field.id) {
                <label class="block text-body-sm font-semibold text-[#33463a]">
                  {{ field.label }}
                  @if (field.type === 'TEXTAREA') {
                  <textarea [rows]="formulaireActif ? 4 : 3"
                    [value]="reponseChampFormulaire(question, field.id)"
                    (input)="repondreChampFormulaire(question, field.id, $any($event.target).value)"
                    [disabled]="tentativeSoumise" [required]="question.required"
                    [style.min-height]="formulaireActif ? '140px' : null"
                    class="mt-[7px] w-full rounded-[8px] border border-[#dfe5de] bg-white px-[14px] py-[12px] text-body-sm font-normal disabled:bg-[#f1f3f1]"
                    placeholder="Votre réponse"></textarea>
                  } @else {
                  @if (field.type === 'DATE') {
                  <app-date-picker
                    class="mt-[7px]"
                    [value]="reponseChampFormulaire(question, field.id)"
                    (valueChange)="repondreChampFormulaire(question, field.id, $event)"
                    [disabled]="tentativeSoumise"
                    [required]="question.required ?? false"
                    ariaLabel="Votre réponse"
                  />
                  } @else {
                  <input [type]="field.type === 'NUMBER' ? 'number' : 'text'"
                    [value]="reponseChampFormulaire(question, field.id)"
                    (input)="repondreChampFormulaire(question, field.id, $any($event.target).value)"
                    [disabled]="tentativeSoumise" [required]="question.required"
                    [style.min-height]="formulaireActif ? '52px' : null"
                    class="mt-[7px] w-full rounded-[8px] border border-[#dfe5de] bg-white px-[14px] py-[12px] text-body-sm font-normal disabled:bg-[#f1f3f1]"
                    placeholder="Votre réponse" />
                  }
                  }
                </label>
                }
              </div>
            </div>
            } @else if (questionType === 'MATRIX' && question.matrixRows?.length && question.matrixColumns?.length) {
            <div class="mt-[20px] overflow-x-auto">
              <table class="w-full border-collapse text-left text-caption">
                <thead><tr><th class="p-[8px]">Énoncé</th>
                  @for (column of question.matrixColumns; track column.id) {
                  <th class="p-[8px]">{{ column.label }}</th>
                  }
                </tr></thead>
                <tbody>
                  @for (row of question.matrixRows; track row.id) {
                  <tr><th class="p-[8px]">{{ row.label }}</th>
                    @for (column of question.matrixColumns; track column.id) {
                    <td class="p-[8px]"><input type="radio" [name]="idQuestion(question) + '-' + row.id"
                      [checked]="celluleMatriceSelectionnee(question, row.id, column.id)"
                      (change)="selectionnerCelluleMatrice(question, row.id, column.id)"
                      [attr.aria-label]="row.label + ' : ' + column.label" /></td>
                    }
                  </tr>
                  }
                </tbody>
              </table>
            </div>
            } @else if (['RATING', 'NPS'].includes(questionType)) {
            <div class="mt-[20px] flex items-center gap-[12px]">
              <input class="flex-1 accent-[#358357]" type="range" [min]="question.minimum ?? 0"
                [max]="question.maximum ?? (questionType === 'NPS' ? 10 : 5)"
                [value]="reponseEchelle(question)" (input)="repondre(question, $any($event.target).value)"
                [attr.aria-label]="'Réponse : ' + title" />
              <output>{{ reponseEchelle(question) }}</output>
            </div>
            } @else if (questionType === 'FILL_IN_THE_BLANK') {
            @if (titleParts.length === 1 && descriptionParts.length === 1) {
            <input class="mt-[20px] w-full rounded-[4px] border border-[#dfe5de] px-[12px] py-[10px]"
              type="text" [value]="reponseTexte(question)" (input)="repondre(question, $any($event.target).value)"
              placeholder="Saisissez le mot manquant" />
            }
            } @else if (['SHORT_TEXT', 'LONG_TEXT'].includes(questionType)) {
            @if (questionType === 'LONG_TEXT') {
            <textarea class="mt-[20px] w-full rounded-[4px] border border-[#dfe5de] px-[12px] py-[10px]"
              rows="5" [value]="reponseTexte(question)" (input)="repondre(question, $any($event.target).value)"
              placeholder="Saisissez votre réponse"></textarea>
            } @else {
            <input class="mt-[20px] w-full rounded-[4px] border border-[#dfe5de] px-[12px] py-[10px]"
              type="text" [value]="reponseTexte(question)" (input)="repondre(question, $any($event.target).value)"
              placeholder="Saisissez votre réponse" />
            }
            } @else if (questionType === 'DATE') {
            <app-date-picker
              class="mt-[20px]"
              [value]="reponseTexte(question)"
              (valueChange)="repondre(question, $event)"
              [disabled]="tentativeSoumise"
              ariaLabel="Votre réponse"
            />
            } @else if (questionType === 'NUMERIC') {
            <input class="mt-[20px] w-full rounded-[4px] border border-[#dfe5de] px-[12px] py-[10px]"
              type="number" [value]="reponseTexte(question)"
              (input)="repondre(question, $any($event.target).value)" />
            } @else if (questionType === 'RANKING') {
            <ol class="mt-[20px] grid gap-[8px]">
              @for (optionId of reponseClassement(question); track optionId; let optionIndex = $index) {
              <li class="flex items-center justify-between gap-[10px] border border-[#dfe5de] px-[12px] py-[8px]">
                <span>{{ optionsQuestion(question).find((option) => option.id === optionId)?.label }}</span>
                <span class="flex gap-[5px]">
                  <button type="button" class="border px-[8px] py-[4px] disabled:opacity-40"
                    [disabled]="optionIndex === 0" (click)="deplacerOptionClassement(question, optionIndex, -1)"
                    aria-label="Monter">↑</button>
                  <button type="button" class="border px-[8px] py-[4px] disabled:opacity-40"
                    [disabled]="optionIndex === reponseClassement(question).length - 1"
                    (click)="deplacerOptionClassement(question, optionIndex, 1)" aria-label="Descendre">↓</button>
                </span>
              </li>
              }
            </ol>
            } @else if (questionType === 'DROPDOWN') {
            <select class="mt-[20px] w-full rounded-[4px] border border-[#dfe5de] bg-white px-[12px] py-[10px]"
              [value]="reponseTexte(question)" (change)="repondre(question, $any($event.target).value)">
              <option value="">Choisissez une réponse</option>
              @for (option of optionsQuestion(question); track option.id) {
              <option [value]="option.id">{{ option.label }}</option>
              }
            </select>
            } @else {
            <div class="mt-[20px] grid gap-[8px] sm:grid-cols-2" role="group"
              [attr.aria-label]="'Réponses à ' + title">
              @for (option of optionsQuestion(question); track option.id) {
              <label class="flex min-h-[48px] cursor-pointer items-center gap-[10px] border px-[12px] py-[9px]"
                [class.border-[#69a77c]]="optionSelectionnee(question, option.id)"
                [class.bg-[#eef7ef]]="optionSelectionnee(question, option.id)"
                [class.border-[#dfe5de]]="!optionSelectionnee(question, option.id)">
                <input [type]="questionType === 'MULTIPLE_CHOICE' ? 'checkbox' : 'radio'"
                  [name]="idQuestion(question)" [checked]="optionSelectionnee(question, option.id)"
                  (change)="selectionnerOption(question, option.id)" />
                @if (questionType === 'VISUAL_IDENTIFICATION') {
                <app-assessment-option-image [imageUrl]="option.imageUrl"
                  [alt]="'Image proposée ' + (optionsQuestion(question).indexOf(option) + 1)" />
                } @else {
                <span>{{ option.label }}</span>
                }
              </label>
              } @empty {
              <p class="text-caption text-[#68746b]">Aucun choix n'est configuré pour cette question.</p>
              }
            </div>
            }

            @if (modeApprenant) {
            <div class="mt-[18px] flex justify-end">
              <button type="button" class="rounded-[8px] border border-[#dfe9e1] bg-white px-[12px] py-[8px] text-caption font-semibold text-[#245c3e] disabled:cursor-wait disabled:opacity-50"
                [disabled]="soumissionEnCours || sessionEnCours || tentativeSoumise"
                (click)="passerQuestion()">Je passe cette question</button>
            </div>
            }

            <footer class="mt-[24px] flex justify-between gap-[10px] border-t border-[#e5e9e5] pt-[14px]">
              <button type="button" class="border border-[#dfe5de] px-[10px] py-[8px] text-caption disabled:opacity-40"
                [disabled]="positionQuestionActive <= 0" (click)="naviguerQuestion(-1)">← Question précédente</button>
              <button type="button" class="border border-[#dfe5de] px-[10px] py-[8px] text-caption disabled:opacity-40"
                [disabled]="positionQuestionActive >= questionsEvaluation.length - 1"
                (click)="naviguerQuestion(1)">Question suivante →</button>
            </footer>
            @if (modeApprenant) {
            <div class="mt-[12px] flex justify-end border-t border-[#e5e9e5] pt-[12px]">
              <button type="button" class="rounded-[8px] bg-[#245c3e] px-[14px] py-[9px] text-caption font-bold text-white disabled:cursor-wait disabled:opacity-60"
                [disabled]="!peutSoumettre"
                (click)="soumettre.emit(exporterSoumission())">
                {{
                  sessionEnCours
                    ? 'Démarrage…'
                    : soumissionEnCours
                      ? 'Enregistrement…'
                      : 'Soumettre le QCM'
                }}
              </button>
            </div>
            }
          </article>
          } @else {
          <article class="border border-[#e0e5df] bg-white p-[24px]">
            <h2 class="text-body font-bold">{{ quiz.titre }}</h2>
            <p class="text-caption text-[#68746b]">Aucune question à prévisualiser.</p>
          </article>
          }
        </main>
      </div>
      }
    </section>
    }
  `,
})
export class QuizPreviewComponent implements OnChanges, OnDestroy {
  @Input() quiz: Quiz | null = null;
  @Input() modeApprenant = false;
  @Input() sessionEnCours = false;
  @Input() sessionDemarreeLe: string | null = null;
  @Input() sessionDureeMinutes: number | null = null;
  @Input() texteRetour = 'Retour à la banque de QCM';
  @Input() soumissionEnCours = false;
  @Input() erreurSoumission = '';
  @Input() tentativeSoumise = false;
  @Input() noteObtenue: number | null = null;
  @Input() reponsesSoumises: Record<string, unknown> = {};
  @Input() resultatsSoumis: QuizAttemptQuestionResult[] = [];
  @Output() fermer = new EventEmitter<void>();
  @Output() soumettre = new EventEmitter<QuizAttemptSubmission>();
  @Output() formulaireActifChange = new EventEmitter<boolean>();
  tempsRestantSecondes = 0;
  private readonly questionsPassees = new Set<string>();
  private compteARebours: ReturnType<typeof setInterval> | null = null;
  private expirationEmise = false;

  constructor(
    readonly evaluation: EvaluationService,
    private readonly changeDetectorRef: ChangeDetectorRef,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['quiz'] || changes['modeApprenant']) {
      this.questionsPassees.clear();
      if (this.quiz) {
        this.evaluation.charger(
          this.modeApprenant ? this.melangerQuestions(this.quiz.questions) : this.quiz.questions,
        );
      } else {
        this.evaluation.reinitialiser();
      }
    }
    if (
      changes['quiz'] ||
      changes['sessionDemarreeLe'] ||
      changes['sessionDureeMinutes'] ||
      changes['modeApprenant']
    ) {
      this.demarrerCompteARebours();
    }
    if (changes['tentativeSoumise'] && this.tentativeSoumise) {
      this.arreterCompteARebours();
    }
    if (changes['quiz'] || changes['modeApprenant'] || changes['tentativeSoumise']) {
      this.emettreFormulaireActif();
    }
  }

  ngOnDestroy(): void {
    this.arreterCompteARebours();
  }

  get tempsRestant(): string {
    const minutes = Math.floor(this.tempsRestantSecondes / 60);
    const secondes = this.tempsRestantSecondes % 60;
    return `${minutes.toString().padStart(2, '0')}:${secondes.toString().padStart(2, '0')}`;
  }

  private demarrerCompteARebours(): void {
    this.arreterCompteARebours();
    this.expirationEmise = false;
    if (!this.modeApprenant || !this.sessionDureeMinutes || !this.sessionDemarreeLe) return;

    const deadline =
      new Date(this.sessionDemarreeLe).getTime() + this.sessionDureeMinutes * 60_000;
    const actualiser = () => {
      this.tempsRestantSecondes = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      this.changeDetectorRef.markForCheck();
      if (this.tempsRestantSecondes === 0 && !this.expirationEmise) {
        this.expirationEmise = true;
        this.arreterCompteARebours();
        this.soumettre.emit(this.exporterSoumission());
      }
    };

    actualiser();
    if (!this.expirationEmise) this.compteARebours = setInterval(actualiser, 1000);
  }

  private arreterCompteARebours(): void {
    if (this.compteARebours !== null) {
      clearInterval(this.compteARebours);
      this.compteARebours = null;
    }
  }

  private melangerQuestions(questions: QuizQuestion[]): QuizQuestion[] {
    const melange = [...questions];
    for (let index = melange.length - 1; index > 0; index -= 1) {
      const autreIndex = Math.floor(Math.random() * (index + 1));
      [melange[index], melange[autreIndex]] = [melange[autreIndex], melange[index]];
    }
    return melange;
  }

  get questionsEvaluation(): QuizQuestion[] {
    return this.evaluation.questionsEvaluation;
  }

  get questionActive(): QuizQuestion | null {
    return this.evaluation.questionActive;
  }

  get positionQuestionActive(): number {
    return this.evaluation.positionQuestionActive;
  }

  get formulaireActif(): boolean {
    return (
      this.modeApprenant &&
      !this.tentativeSoumise &&
      this.questionActive !== null &&
      this.typeQuestion(this.questionActive) === 'FORM'
    );
  }

  get peutSoumettre(): boolean {
    return (
      !this.tentativeSoumise &&
      !this.soumissionEnCours &&
      !this.sessionEnCours &&
      this.questionsEvaluation.length > 0 &&
      this.positionQuestionActive === this.questionsEvaluation.length - 1
    );
  }

  get resultatQuiz() {
    return this.evaluation.resultat;
  }

  resultatSoumise(question: QuizQuestion): QuizAttemptQuestionResult | undefined {
    const id = this.idQuestion(question);
    return this.resultatsSoumis.find((result) => result.id === id);
  }

  exporterSoumission(): QuizAttemptSubmission {
    return {
      answers: this.evaluation.exporterReponses(),
      skippedQuestionIds: [...this.questionsPassees],
    };
  }

  passerQuestion(): void {
    if (!this.modeApprenant || this.tentativeSoumise || this.soumissionEnCours) return;
    const question = this.questionActive;
    if (!question) return;

    this.evaluation.effacerReponse(question);
    this.questionsPassees.add(this.idQuestion(question));
    if (this.positionQuestionActive < this.questionsEvaluation.length - 1) {
      this.naviguerQuestion(1);
    }
  }

  reponseSoumise(question: QuizQuestion): string {
    const answer = this.reponsesSoumises[this.idQuestion(question)];
    if (Array.isArray(answer)) {
      return answer.map((value) => this.libelleOption(question, value)).join(', ') || 'Aucune réponse';
    }
    if (answer && typeof answer === 'object') {
      if (this.typeQuestion(question) === 'FORM') {
        const fields = question.formFields ?? [];
        return Object.entries(answer)
          .map(([fieldId, value]) => {
            const label = fields.find((field) => field.id === fieldId)?.label ?? fieldId;
            return `${label} : ${String(value)}`;
          })
          .join('; ') || 'Aucune réponse';
      }
      const entries = Object.entries(answer);
      return entries
        .map(([rowId, columnId]) => {
          const row = question.matrixRows?.find((item) => item.id === rowId)?.label ?? rowId;
          const column =
            question.matrixColumns?.find((item) => item.id === columnId)?.label ?? columnId;
          return `${row} : ${column}`;
        })
        .join('; ') || 'Aucune réponse';
    }
    if (typeof answer === 'string') {
      return this.libelleOption(question, answer);
    }
    return 'Aucune réponse';
  }

  private libelleOption(question: QuizQuestion, optionId: string): string {
    const options = this.optionsQuestion(question);
    const index = options.findIndex((option) => option.id === optionId);
    const option = options[index];
    if (option?.label) return option.label;
    if (this.typeQuestion(question) === 'VISUAL_IDENTIFICATION' && index >= 0) {
      return `Image ${index + 1}`;
    }
    return optionId;
  }

  typeQuestion = (question: QuizQuestion) => this.evaluation.typeQuestion(question);
  libelleTypeQuestion = (type: string) => LIBELLES_TYPES_QUESTION[type] ?? 'Question';
  titreQuestion = (question: QuizQuestion) => this.evaluation.titreQuestion(question);
  idQuestion = (question: QuizQuestion) => this.evaluation.idQuestion(question);
  optionsQuestion = (question: QuizQuestion) => this.evaluation.optionsQuestion(question);
  selectionnerQuestion = (question: QuizQuestion, index: number) => {
    this.evaluation.selectionnerQuestion(question, index);
    this.emettreFormulaireActif();
  };
  naviguerQuestion = (decalage: number) => {
    this.evaluation.naviguerQuestion(decalage);
    this.emettreFormulaireActif();
  };

  private emettreFormulaireActif(): void {
    this.formulaireActifChange.emit(this.formulaireActif);
  }
  selectionnerOption = (question: QuizQuestion, id: string) => {
    if (this.tentativeSoumise) return;
    this.questionsPassees.delete(this.idQuestion(question));
    this.evaluation.selectionnerOption(question, id);
  };
  optionSelectionnee = (question: QuizQuestion, id: string) =>
    this.evaluation.optionSelectionnee(question, id);
  reponseTexte = (question: QuizQuestion) => this.evaluation.reponseTexte(question);
  reponseChampFormulaire = (question: QuizQuestion, fieldId: string) =>
    this.evaluation.reponseChampFormulaire(question, fieldId);
  repondreChampFormulaire = (question: QuizQuestion, fieldId: string, value: string) => {
    if (this.tentativeSoumise) return;
    this.questionsPassees.delete(this.idQuestion(question));
    this.evaluation.repondreChampFormulaire(question, fieldId, value);
  };
  repondre = (question: QuizQuestion, value: string) => {
    if (this.tentativeSoumise) return;
    this.questionsPassees.delete(this.idQuestion(question));
    this.evaluation.repondre(question, value);
  };
  reponseClassement = (question: QuizQuestion) => this.evaluation.reponseClassement(question);
  deplacerOptionClassement = (question: QuizQuestion, index: number, decalage: number) => {
    if (this.tentativeSoumise) return;
    this.questionsPassees.delete(this.idQuestion(question));
    this.evaluation.deplacerOptionClassement(question, index, decalage);
  };
  selectionnerCelluleMatrice = (question: QuizQuestion, ligneId: string, colonneId: string) => {
    if (this.tentativeSoumise) return;
    this.questionsPassees.delete(this.idQuestion(question));
    this.evaluation.selectionnerCelluleMatrice(question, ligneId, colonneId);
  };
  celluleMatriceSelectionnee = (question: QuizQuestion, ligneId: string, colonneId: string) =>
    this.evaluation.celluleMatriceSelectionnee(question, ligneId, colonneId);
  reponseEchelle = (question: QuizQuestion) => this.evaluation.reponseEchelle(question);
  corrigerQuiz = () => this.evaluation.corriger();
}
