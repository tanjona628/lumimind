import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  Output,
  QueryList,
  ViewChildren,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../../services/api/api.services';

import {
  AssessmentFormField,
  AssessmentFormFieldType,
  AssessmentQuestionDraft,
  AssessmentQuestionType,
  Course,
  CourseModule,
  QuizEditorSettings,
} from '../../../../services/api/api.services';
import { AssessmentQuestionEditorService } from '../../shared/assessment-question-editor.service';
import { AssessmentEditorAction } from '../../shared/assessment-editor-action';
import { AssessmentOptionImageComponent } from '../../shared/assessment-option-image.component';
import { QuizAudienceSelectorComponent } from './quiz-audience-selector.component';
import {
  pointsAttribuesQuestion as calculerPointsAttribuesQuestion,
  totalPointsAttribues as calculerTotalPointsAttribues,
} from '../domain/quiz-scoring';

export type QuizEditorAction =
  | AssessmentEditorAction
  | { type: 'select-questions' }
  | { type: 'toggle-correct-answer'; question: AssessmentQuestionDraft; optionId: string };

@Component({
  selector: 'app-quiz-editor',
  standalone: true,
  imports: [CommonModule, FormsModule, AssessmentOptionImageComponent, QuizAudienceSelectorComponent],
  templateUrl: './quiz-editor.component.html',
})
export class QuizEditorComponent {
  @Input() quizIdEnCours: string | null = null;
  @Input() quizSettings!: QuizEditorSettings;
  @Input() questions: AssessmentQuestionDraft[] = [];
  @Input() typesQuestion: Array<{ value: AssessmentQuestionType; label: string }> = [];
  @Input() cours: Course[] = [];
  @Input() coursModules: CourseModule[] = [];
  @Input() coursContextuelId: string | null = null;
  @Input() coursContextuelTitre: string | null = null;
  @Input() banqueQuestionsParModule = true;
  @Input() modeBanqueQuestions = false;
  @Input() erreur = '';
  @Input() erreurBareme = '';
  @Input() baremeValide = false;
  @Input() sauvegardeEnCours = false;
  @Input() ongletEditeur: 'questions' | 'parametres' = 'questions';
  @Output() action = new EventEmitter<QuizEditorAction>();
  @Output() ongletEditeurChange = new EventEmitter<'questions' | 'parametres'>();
  @Output() scoreConfigurationChange = new EventEmitter<void>();
  @Output() noteSeuilAccepteChange = new EventEmitter<void>();
  @Output() scoreQuestionChange = new EventEmitter<{
    question: AssessmentQuestionDraft;
    points: number;
  }>();

  constructor(
    private readonly questionEditor: AssessmentQuestionEditorService,
    private readonly api: ApiService,
    private readonly changeDetectorRef: ChangeDetectorRef,
  ) {}

  @ViewChildren('questionEnonce')
  questionEnonces!: QueryList<ElementRef<Pick<HTMLTextAreaElement, 'focus'>>>;

  formulaireQuestionOuvert = false;
  formulaireQuestionId: string | null = null;
  champFormulaireEnEditionId: string | null = null;
  readonly champsFormulaireReplis = new Set<string>();
  readonly typesChampFormulaire: Array<{ value: AssessmentFormFieldType; label: string }> = [
    { value: 'TEXT', label: 'Texte court' },
    { value: 'TEXTAREA', label: 'Texte long' },
    { value: 'NUMBER', label: 'Nombre' },
    { value: 'DATE', label: 'Date' },
  ];
  readonly televersementsImagesEnCours = new Set<string>();
  readonly erreursTeleversementImage: Record<string, string> = {};

  get titreFormulaire(): string {
    if (this.modeBanqueQuestions) {
      return this.quizIdEnCours ? 'Modifier les questions' : 'Nouvelle question';
    }
    return this.quizIdEnCours ? 'Modifier le brouillon' : 'Nouveau QCM';
  }

  nouvelleQuestion(moduleId: string): void {
    this.quizSettings.moduleId = moduleId;
    this.formulaireQuestionOuvert = true;
    this.demander({ type: 'add-question', questionType: 'SINGLE_CHOICE' });
  }

  nouvelleQuestionCourante(): void {
    this.nouvelleQuestion(this.quizSettings.moduleId ?? '');
  }

  fermerFormulaireQuestion(): void {
    this.formulaireQuestionOuvert = false;
  }

  focusDernierEnonce(): void {
    this.questionEnonces?.last?.nativeElement.focus();
  }

  typeQuestionDisponible(type: AssessmentQuestionType): boolean {
    return this.typesQuestion.some((questionType) => questionType.value === type);
  }

  colonneCorrecte(question: AssessmentQuestionDraft, rowId: string): string {
    return question.correctMatrix?.[rowId] ?? '';
  }

  pointsAttribuesQuestion(question: AssessmentQuestionDraft): number {
    return calculerPointsAttribuesQuestion(
      question,
      this.quizSettings.questionPoints,
      true,
    );
  }

  retourIncorrectAvecBonneReponse(question: AssessmentQuestionDraft): string {
    return this.questionEditor.retourIncorrectAvecBonneReponse(question);
  }

  get formulaireQuestionEnEdition(): AssessmentQuestionDraft | null {
    return this.questions.find((question) => question.id === this.formulaireQuestionId) ?? null;
  }

  ajouterTypeQuestion(type: AssessmentQuestionType): void {
    const nombreQuestionsAvant = this.questions.length;
    this.demander({ type: 'add-question', questionType: type });
    if (type === 'FORM' && this.questions.length > nombreQuestionsAvant) {
      this.ouvrirFormulaire(this.questions[this.questions.length - 1]);
    }
  }

  changerTypeQuestion(question: AssessmentQuestionDraft): void {
    this.demander({ type: 'change-question-type', question });
    if (question.type === 'FORM') this.ouvrirFormulaire(question);
  }

  ouvrirFormulaire(question: AssessmentQuestionDraft): void {
    this.formulaireQuestionId = question.id;
  }

  fermerFormulaire(): void {
    this.formulaireQuestionId = null;
  }

  ajouterChampFormulaire(question: AssessmentQuestionDraft): void {
    const id = `field-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`;
    question.formFields.push({
      id,
      label: '',
      type: 'TEXT',
      correctAnswer: '',
    });
    this.champFormulaireEnEditionId = id;
  }

  champFormulaireReplie(field: AssessmentFormField): boolean {
    return (
      this.champsFormulaireReplis.has(field.id) ||
      (Boolean(field.label.trim() && field.correctAnswer?.trim()) &&
        this.champFormulaireEnEditionId !== field.id)
    );
  }

  ouvrirChampFormulaire(field: AssessmentFormField): void {
    this.champsFormulaireReplis.delete(field.id);
    this.champFormulaireEnEditionId = field.id;
  }

  replierChampFormulaire(field: AssessmentFormField): void {
    this.champsFormulaireReplis.add(field.id);
    if (this.champFormulaireEnEditionId === field.id) {
      this.champFormulaireEnEditionId = null;
    }
  }

  terminerEditionChampFormulaire(field: AssessmentFormField, event: FocusEvent): void {
    const article = event.currentTarget;
    const prochainElement = event.relatedTarget;
    if (article instanceof HTMLElement && prochainElement instanceof Node && article.contains(prochainElement)) {
      return;
    }
    if (field.label.trim() && field.correctAnswer?.trim()) {
      this.champFormulaireEnEditionId = null;
    }
  }

  supprimerChampFormulaire(question: AssessmentQuestionDraft, field: AssessmentFormField): void {
    question.formFields = question.formFields.filter((item) => item.id !== field.id);
    this.champsFormulaireReplis.delete(field.id);
    if (this.champFormulaireEnEditionId === field.id) this.champFormulaireEnEditionId = null;
  }

  choisirImageFormulaire(question: AssessmentQuestionDraft, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      this.erreursTeleversementImage[question.id] =
        'Choisissez un fichier image compatible avec votre navigateur.';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      this.erreursTeleversementImage[question.id] = 'L’image ne peut pas dépasser 5 Mio.';
      return;
    }

    delete this.erreursTeleversementImage[question.id];
    this.televersementsImagesEnCours.add(question.id);
    this.changeDetectorRef.markForCheck();
    this.api.uploadQuizOptionImage(file).subscribe({
      next: ({ url }) => {
        question.imageUrl = url;
        this.televersementsImagesEnCours.delete(question.id);
        this.changeDetectorRef.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Impossible de téléverser l’image de référence du formulaire.', error);
        this.televersementsImagesEnCours.delete(question.id);
        this.erreursTeleversementImage[question.id] =
          'Le téléversement a échoué. Vérifiez le format et la taille de l’image.';
        this.changeDetectorRef.markForCheck();
      },
    });
  }

  choisirImage(option: AssessmentQuestionDraft['options'][number], event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      this.erreursTeleversementImage[option.id] =
        'Choisissez un fichier image compatible avec votre navigateur.';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      this.erreursTeleversementImage[option.id] = 'L’image ne peut pas dépasser 5 Mio.';
      return;
    }

    delete this.erreursTeleversementImage[option.id];
    this.televersementsImagesEnCours.add(option.id);
    this.api.uploadQuizOptionImage(file).subscribe({
      next: ({ url }) => {
        option.imageUrl = url;
        this.televersementsImagesEnCours.delete(option.id);
        this.changeDetectorRef.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Impossible de téléverser une image de réponse.', error);
        this.televersementsImagesEnCours.delete(option.id);
        this.erreursTeleversementImage[option.id] =
          'Le téléversement a échoué. Vérifiez le format et la taille de l’image.';
        this.changeDetectorRef.markForCheck();
      },
    });
  }

  totalPointsAttribues(): number {
    return calculerTotalPointsAttribues(
      this.questions,
      this.quizSettings.questionPoints,
      true,
    );
  }

  modifierPointsQuestion(question: AssessmentQuestionDraft, value: string | number): void {
    const points = Number(value);
    if (!Number.isFinite(points)) return;
    const maxScore = Number(this.quizSettings.maxScore ?? 20);
    const totalPropose = this.totalPointsAttribues() - this.pointsAttribuesQuestion(question) + points;
    if (points > maxScore || totalPropose > maxScore + 0.000001) {
      this.erreurBareme = `Le total des points (${totalPropose.toLocaleString('fr-FR')}) dépasserait la note maximale configurée (${maxScore.toLocaleString('fr-FR')}).`;
      return;
    }
    this.erreurBareme = '';
    this.scoreQuestionChange.emit({ question, points });
  }

  maxPointsQuestion(question: AssessmentQuestionDraft): number {
    const maxScore = Number(this.quizSettings.maxScore ?? 20);
    return Math.max(0.01, maxScore - this.totalPointsAttribues() + this.pointsAttribuesQuestion(question));
  }

  definirColonneCorrecte(
    question: AssessmentQuestionDraft,
    rowId: string,
    columnId: string,
  ): void {
    question.correctMatrix ??= {};
    if (columnId) {
      question.correctMatrix[rowId] = columnId;
    } else {
      delete question.correctMatrix[rowId];
    }
  }

  demander(action: QuizEditorAction): void {
    this.action.emit(action);
    if (action.type === 'add-question') {
      queueMicrotask(() => {
        requestAnimationFrame(() => this.focusDernierEnonce());
      });
    }
  }
}
