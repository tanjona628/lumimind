import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CdkDragDrop,
  DragDropModule,
  moveItemInArray,
  transferArrayItem,
} from '@angular/cdk/drag-drop';

import {
  AssessmentQuestionDraft,
  AssessmentQuestionType,
  SurveyConditionGroup,
  SurveyEditorSettings,
  SurveyGroupDraft,
} from '../../../services/api/api.services';
import { AssessmentQuestionEditorService } from '../shared/assessment-question-editor.service';
import { SondageQuestionTypePreviewComponent } from './question-type-preview/sondage-question-type-preview.component';
import { SurveyConditionEditorComponent } from './survey-condition-editor.component';
import { calculateSurveyVisibility } from './survey-logic';
import {
  getSondageQuestionTypeDefinition,
  SONDAGE_OTHER_OPTION_ID,
  SONDAGE_TYPE_CATEGORIES,
  typeSondageAvecOptions,
  typeSondageMatrice,
  typeSondageMultiChamp,
} from './question-type-preview/sondage-question-types';

type SurveyEditorTab = 'questions' | 'apercu';

@Component({
  selector: 'app-sondage-builder',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DragDropModule,
    SondageQuestionTypePreviewComponent,
    SurveyConditionEditorComponent,
  ],
  templateUrl: './sondage-builder.component.html',
  styleUrl: './sondage-builder.component.css',
})
export class SondageBuilderComponent implements OnChanges {
  @Input() settings!: SurveyEditorSettings;
  @Input() groupes: SurveyGroupDraft[] = [];
  @Input() onglet: SurveyEditorTab = 'questions';
  @Input() sondageId: string | null = null;
  @Input() commentaireCorrection = '';
  @Input() chargement = false;
  @Input() erreur = '';
  @Input() message = '';
  @Input() modeRepondant = false;
  @Input() reponsesInitiales: Record<string, unknown> = {};

  @Output() ongletChange = new EventEmitter<SurveyEditorTab>();
  @Output() loadExampleRequested = new EventEmitter<void>();
  @Output() reponseSoumise = new EventEmitter<Record<string, unknown>>();

  questionSelectionneeId: string | null = null;
  groupeSelectionneId: string | null = null;
  selecteurTypeOuvert = false;
  readonly optionAutreId = SONDAGE_OTHER_OPTION_ID;
  categorieTypeActive = 'Choix unique';
  reponsesApercu: Record<string, unknown> = {};
  erreurApercu = '';
  private questionRepondantSelectionneeId: string | null = null;

  readonly categoriesTypes = SONDAGE_TYPE_CATEGORIES;
  private readonly iconesTypes: Partial<Record<AssessmentQuestionType, string>> = {
    SINGLE_CHOICE: '☷',
    DROPDOWN: '⌄',
    SINGLE_CHOICE_COMMENT: '▤',
    YES_NO: '↔',
    FIVE_RADIO: '•••',
    GENDER: '♀',
    MULTIPLE_CHOICE: '☑',
    MULTIPLE_CHOICE_COMMENT: '☷',
    SHORT_TEXT: 'T',
    LONG_TEXT: '¶',
    MULTIPLE_SHORT_TEXT: 'T+',
    VERY_LONG_TEXT: '¶',
    NUMERIC: '123',
    DATETIME: '◷',
    FILE_UPLOAD: '↑',
    MULTIPLE_NUMERIC: '123+',
    MATRIX: '▦',
    RANKING: '↕',
    MATRIX_5_RADIO: '▦',
    MATRIX_10_RADIO: '▦',
    MATRIX_INCREASE_NOCHANGE_DECREASE: '↗',
    MATRIX_YES_NO_NA: '☑',
    MATRIX_NUMBERS: '123',
    MATRIX_TEXTS: 'T',
    MATRIX_DOUBLE_SCALE: '▦',
    MATRIX_BY_COLUMN: '▦',
    TEXT_DISPLAY: 'i',
    LANGUAGE_CHANGE: '文',
    EQUATION: 'Σ',
  };
  private readonly libellesTypesAnciens: Partial<Record<AssessmentQuestionType, string>> = {
    VISUAL_IDENTIFICATION: 'Identification visuelle',
    FORM: 'Formulaire',
    TRUE_FALSE: 'Vrai / faux',
    FILL_IN_THE_BLANK: 'Texte à trous',
    RATING: 'Échelle de notation',
    NPS: 'Recommandation (NPS)',
    DATE: 'Date',
  };

  constructor(private readonly questionEditor: AssessmentQuestionEditorService) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['groupes']) {
      this.questionRepondantSelectionneeId = null;
      this.reponsesApercu = calculateSurveyVisibility(
        this.groupes,
        this.modeRepondant ? { ...this.reponsesInitiales } : {},
      ).answers;
      for (const question of this.questions) {
        if (!question.visibleIf && question.showIfQuestionId) {
          const legacyValue = this.questions
            .find((item) => item.id === question.showIfQuestionId)
            ?.options.find((option) => option.label === question.showIfValue)?.id;
          question.visibleIf = {
            logic: 'AND',
            rules: [
              {
                source: question.showIfQuestionId,
                op: '==',
                value: legacyValue ?? question.showIfValue,
              },
            ],
          };
        }
      }
      if (!this.groupes.some((group) => group.id === this.groupeSelectionneId)) {
        this.groupeSelectionneId = this.groupes[0]?.id ?? null;
      }
      if (!this.questions.some((question) => question.id === this.questionSelectionneeId)) {
        this.questionSelectionneeId = this.questions[0]?.id ?? null;
      }
    }
  }

  get questions(): AssessmentQuestionDraft[] {
    return this.groupes.flatMap((group) => group.questions);
  }

  get groupeActif(): SurveyGroupDraft | undefined {
    return this.groupes.find((group) => group.id === this.groupeSelectionneId);
  }

  get questionActive(): AssessmentQuestionDraft | undefined {
    return this.groupeActif?.questions.find((question) => question.id === this.questionSelectionneeId) ??
      this.questions.find((question) => question.id === this.questionSelectionneeId);
  }

  get groupeQuestionActive(): SurveyGroupDraft | undefined {
    return this.groupes.find((group) =>
      group.questions.some((question) => question.id === this.questionSelectionneeId),
    );
  }

  get indexQuestionActive(): number {
    return this.questions.findIndex((question) => question.id === this.questionSelectionneeId);
  }

  get indexQuestionGroupeActif(): number {
    return this.groupeQuestionActive?.questions.findIndex(
      (question) => question.id === this.questionSelectionneeId,
    ) ?? -1;
  }

  get questionsPrecedentes(): AssessmentQuestionDraft[] {
    return this.questions.slice(0, Math.max(this.indexQuestionActive, 0));
  }

  questionsAvantGroupe(group: SurveyGroupDraft): AssessmentQuestionDraft[] {
    const groupIndex = this.groupes.findIndex((item) => item.id === group.id);
    return this.groupes.slice(0, Math.max(groupIndex, 0)).flatMap((item) => item.questions);
  }

  get typesCategorieActive(): AssessmentQuestionType[] {
    return this.categoriesTypes.find((category) => category.nom === this.categorieTypeActive)?.types ?? [];
  }

  get identifiantsListesQuestions(): string[] {
    return this.groupes.map((group) => `survey-questions-${group.id}`);
  }

  libelleType(type: AssessmentQuestionType): string {
    return getSondageQuestionTypeDefinition(type)?.label ?? this.libellesTypesAnciens[type] ?? type;
  }

  typesAvecOptions(type: AssessmentQuestionType): boolean {
    return typeSondageAvecOptions(type);
  }

  typePeutAvoirAutre(type: AssessmentQuestionType): boolean {
    return type !== 'RANKING' && typeSondageAvecOptions(type);
  }

  typeEstMatrice(type: AssessmentQuestionType): boolean {
    return typeSondageMatrice(type);
  }

  matriceAvecColonnes(type: AssessmentQuestionType): boolean {
    return !['MATRIX_NUMBERS', 'MATRIX_TEXTS'].includes(type);
  }

  typeEstMultiChamp(type: AssessmentQuestionType): boolean {
    return typeSondageMultiChamp(type);
  }

  ajouterSousQuestion(question: AssessmentQuestionDraft): void {
    question.subQuestions ??= [];
    question.subQuestions.push({
      id: this.nouvelId('field'),
      label: '',
    });
  }

  supprimerSousQuestion(question: AssessmentQuestionDraft, index: number): void {
    question.subQuestions?.splice(index, 1);
  }

  modifierFileTypes(question: AssessmentQuestionDraft, value: string): void {
    question.fileTypes = value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  descriptionType(type: AssessmentQuestionType): string {
    return getSondageQuestionTypeDefinition(type)?.description ?? '';
  }

  iconeType(type: AssessmentQuestionType): string {
    return this.iconesTypes[type] ?? '☷';
  }

  choisirOnglet(tab: SurveyEditorTab): void {
    this.ongletChange.emit(tab);
  }

  ajouterQuestion(type: AssessmentQuestionType = 'SINGLE_CHOICE'): void {
    let group = this.groupeActif;
    if (!group) {
      this.ajouterGroupe();
      group = this.groupeActif;
    }
    if (!group) return;
    this.questionEditor.addQuestion(group.questions, type, 'SURVEY');
    const newQuestion = group.questions[group.questions.length - 1];
    if (newQuestion) {
      newQuestion.id = this.nouvelIdQuestion();
      this.questionSelectionneeId = newQuestion.id;
    }
    this.selecteurTypeOuvert = false;
    this.choisirOnglet('questions');
  }

  ouvrirSelecteurPourGroupe(group: SurveyGroupDraft): void {
    this.groupeSelectionneId = group.id;
    this.questionSelectionneeId = null;
    this.selecteurTypeOuvert = true;
  }

  choisirType(type: AssessmentQuestionType): void {
    const question = this.questionActive;
    if (!question) {
      this.ajouterQuestion(type);
      return;
    }
    question.type = type;
    if (!this.typePeutAvoirAutre(type)) question.allowOther = false;
    this.questionEditor.changeQuestionType(question, 'SURVEY');
    this.selecteurTypeOuvert = false;
  }

  ouvrirSelecteurType(): void {
    const type = this.questionActive?.type;
    this.categorieTypeActive =
      this.categoriesTypes.find((category) => type && category.types.includes(type))?.nom ?? 'Choix unique';
    this.selecteurTypeOuvert = true;
  }

  ajouterOption(question: AssessmentQuestionDraft): void {
    this.questionEditor.addOption(question, 'SURVEY');
  }

  supprimerOption(question: AssessmentQuestionDraft, index: number): void {
    this.questionEditor.removeOption(question, index);
  }

  deplacerOption(question: AssessmentQuestionDraft, index: number, direction: -1 | 1): void {
    this.questionEditor.moveOption(question, index, direction);
  }

  ajouterElementMatrice(question: AssessmentQuestionDraft, axis: 'row' | 'column'): void {
    this.questionEditor.addMatrixElement(question, axis);
  }

  supprimerElementMatrice(
    question: AssessmentQuestionDraft,
    axis: 'row' | 'column',
    index: number,
  ): void {
    this.questionEditor.removeMatrixElement(question, axis, index);
  }

  deplacerQuestion(group: SurveyGroupDraft, question: AssessmentQuestionDraft, direction: -1 | 1): void {
    const questionIndex = group.questions.findIndex((item) => item.id === question.id);
    if (questionIndex < 0) return;
    this.questionEditor.moveQuestion(group.questions, questionIndex, direction);
    this.groupeSelectionneId = group.id;
    this.questionSelectionneeId = question.id;
  }

  deplacerQuestionSelectionnee(direction: -1 | 1): void {
    const group = this.groupeQuestionActive;
    const question = this.questionActive;
    if (group && question) this.deplacerQuestion(group, question, direction);
  }

  dupliquerQuestion(group: SurveyGroupDraft, source: AssessmentQuestionDraft): void {
    const sourceIndex = group.questions.findIndex((question) => question.id === source.id);
    if (sourceIndex < 0) return;
    const copy = this.duplicateQuestionContent(source);
    group.questions.splice(sourceIndex + 1, 0, copy);
    this.groupeSelectionneId = group.id;
    this.questionSelectionneeId = copy.id;
  }

  dupliquerQuestionSelectionnee(): void {
    const group = this.groupeQuestionActive;
    const question = this.questionActive;
    if (group && question) this.dupliquerQuestion(group, question);
  }

  supprimerQuestion(group: SurveyGroupDraft, question: AssessmentQuestionDraft): void {
    const index = group.questions.findIndex((item) => item.id === question.id);
    if (index < 0) return;
    this.questionEditor.removeQuestion(group.questions, index);
    this.groupeSelectionneId = group.id;
    this.questionSelectionneeId = group.questions[Math.min(index, group.questions.length - 1)]?.id ?? null;
  }

  supprimerQuestionSelectionnee(): void {
    const group = this.groupeQuestionActive;
    const question = this.questionActive;
    if (group && question) this.supprimerQuestion(group, question);
  }

  ajouterGroupe(): void {
    const group: SurveyGroupDraft = {
      id: this.nouvelId('group'),
      titre: `Section ${this.groupes.length + 1}`,
      description: '',
      ordre: this.groupes.length,
      questions: [],
    };
    this.groupes.push(group);
    this.groupeSelectionneId = group.id;
    this.questionSelectionneeId = null;
    this.choisirOnglet('questions');
  }

  dupliquerGroupe(group: SurveyGroupDraft): void {
    const copy: SurveyGroupDraft = {
      ...group,
      id: this.nouvelId('group'),
      titre: `${group.titre} (copie)`,
      questions: [],
    };
    const index = this.groupes.findIndex((item) => item.id === group.id);
    this.groupes.splice(index + 1, 0, copy);
    for (const question of group.questions) {
      copy.questions.push(this.duplicateQuestionContent(question));
    }
    this.normaliserOrdreGroupes();
    this.groupeSelectionneId = copy.id;
    this.questionSelectionneeId = copy.questions[0]?.id ?? null;
  }

  supprimerGroupe(group: SurveyGroupDraft): void {
    this.groupes.splice(this.groupes.findIndex((item) => item.id === group.id), 1);
    if (this.groupes.length === 0) this.ajouterGroupe();
    this.normaliserOrdreGroupes();
    this.groupeSelectionneId = this.groupes[0]?.id ?? null;
    this.questionSelectionneeId = this.groupeActif?.questions[0]?.id ?? null;
  }

  reordonnerGroupes(event: CdkDragDrop<SurveyGroupDraft[]>): void {
    if (event.previousIndex === event.currentIndex) return;
    moveItemInArray(this.groupes, event.previousIndex, event.currentIndex);
    this.normaliserOrdreGroupes();
  }

  deplacerQuestionParGlisser(
    event: CdkDragDrop<AssessmentQuestionDraft[]>,
    destination: SurveyGroupDraft,
  ): void {
    if (event.previousContainer === event.container) {
      moveItemInArray(destination.questions, event.previousIndex, event.currentIndex);
    } else {
      transferArrayItem(
        event.previousContainer.data,
        destination.questions,
        event.previousIndex,
        event.currentIndex,
      );
    }
    this.groupeSelectionneId = destination.id;
    this.questionSelectionneeId = destination.questions[event.currentIndex]?.id ?? null;
    this.normaliserOrdreGroupes();
  }

  changerConditionQuestion(
    question: AssessmentQuestionDraft,
    condition: SurveyConditionGroup | null,
  ): void {
    question.visibleIf = condition;
    question.showIfQuestionId = '';
    question.showIfValue = '';
    this.reponsesApercu = calculateSurveyVisibility(this.groupes, this.reponsesApercu).answers;
  }

  changerConditionGroupe(group: SurveyGroupDraft, condition: SurveyConditionGroup | null): void {
    group.visibleIf = condition;
    this.reponsesApercu = calculateSurveyVisibility(this.groupes, this.reponsesApercu).answers;
  }

  valeursEchelle(question: AssessmentQuestionDraft): number[] {
    const min = question.minimum ?? (question.type === 'NPS' ? 0 : 1);
    const max = question.maximum ?? (question.type === 'NPS' ? 10 : 5);
    const count = Math.max(0, Math.min(max - min + 1, 21));
    return Array.from({ length: count }, (_value, index) => min + index);
  }

  definirReponseApercu(questionId: string, value: unknown): void {
    if (this.modeRepondant && this.questions.some((question) => question.id === questionId)) {
      this.questionRepondantSelectionneeId = questionId;
    }
    const answers = { ...this.reponsesApercu, [questionId]: value };
    const question = this.questions.find((item) => item.id === questionId);
    if (
      question?.allowOther &&
      !(Array.isArray(value) ? value.includes(this.optionAutreId) : value === this.optionAutreId)
    ) {
      delete answers[this.cleChampApercu(questionId, 'other')];
    }
    this.reponsesApercu = calculateSurveyVisibility(
      this.groupes,
      answers,
    ).answers;
    this.erreurApercu = '';
  }

  groupeVisibleApercu(group: SurveyGroupDraft): boolean {
    return calculateSurveyVisibility(this.groupes, this.reponsesApercu)
      .visibleGroupIds.has(group.id);
  }

  questionVisibleApercu(question: AssessmentQuestionDraft): boolean {
    return calculateSurveyVisibility(this.groupes, this.reponsesApercu)
      .visibleQuestionIds.has(question.id);
  }

  get questionCouranteApercu(): AssessmentQuestionDraft | null {
    const visibles = this.questions.filter((question) => this.questionVisibleApercu(question));
    const selectionnee = visibles.find(
      (question) => question.id === this.questionRepondantSelectionneeId,
    );
    if (selectionnee) return selectionnee;
    return visibles.find((question) => !this.reponseApercueRenseignee(question))
      ?? visibles[visibles.length - 1]
      ?? null;
  }

  get derniereQuestionVisibleApercu(): boolean {
    const visibles = this.questions.filter((question) => this.questionVisibleApercu(question));
    return visibles.length > 0 && visibles[visibles.length - 1].id === this.questionCouranteApercu?.id;
  }

  get questionCouranteNumeroApercu(): number {
    const question = this.questionCouranteApercu;
    return question ? this.questions.indexOf(question) + 1 : 0;
  }

  get progressionQuestionApercu(): number {
    return this.questions.length
      ? (this.questionCouranteNumeroApercu / this.questions.length) * 100
      : 0;
  }

  get groupeCourantTitreApercu(): string {
    const question = this.questionCouranteApercu;
    if (!question) return '';
    return this.groupes.find((group) => group.questions.some((item) => item.id === question.id))
      ?.titre ?? '';
  }

  get peutEnvoyerReponseApercu(): boolean {
    const question = this.questionCouranteApercu;
    if (!question) return false;
    if (
      question.required &&
      !['TEXT_DISPLAY', 'EQUATION'].includes(question.type) &&
      !this.reponseApercueRenseignee(question)
    ) {
      return false;
    }
    if (question.allowOther && this.autreOptionSelectionnee(question.id)) {
      const otherAnswer = this.reponsesApercu[this.cleChampApercu(question.id, 'other')];
      if (typeof otherAnswer !== 'string' || !otherAnswer.trim()) return false;
    }
    if (!this.derniereQuestionVisibleApercu) return true;
    const visibles = this.questions.filter((item) => this.questionVisibleApercu(item));
    return visibles.every(
      (item) =>
        !item.required ||
        ['TEXT_DISPLAY', 'EQUATION'].includes(item.type) ||
        this.reponseApercueRenseignee(item),
    );
  }

  continuerQuestionApercu(): void {
    const question = this.questionCouranteApercu;
    if (!question) return;
    if (
      question.required &&
      !['TEXT_DISPLAY', 'EQUATION'].includes(question.type) &&
      !this.reponseApercueRenseignee(question)
    ) {
      this.erreurApercu = `La question « ${question.title || 'sans titre'} » est obligatoire.`;
      return;
    }
    if (question.allowOther && this.autreOptionSelectionnee(question.id)) {
      const otherAnswer = this.reponsesApercu[this.cleChampApercu(question.id, 'other')];
      if (typeof otherAnswer !== 'string' || !otherAnswer.trim()) {
        this.erreurApercu = `Précisez votre réponse « Autre » pour « ${question.title || 'cette question'} ».`;
        return;
      }
    }

    if (!this.derniereQuestionVisibleApercu) {
      const visibles = this.questions.filter((item) => this.questionVisibleApercu(item));
      const index = visibles.findIndex((item) => item.id === question.id);
      this.questionRepondantSelectionneeId = visibles[index + 1]?.id ?? question.id;
      this.erreurApercu = '';
      requestAnimationFrame(() => this.allerAQuestionApercu(this.questionRepondantSelectionneeId ?? undefined));
      return;
    }
    this.envoyerReponseApercu();
  }

  envoyerReponseApercu(): void {
    const missingOther = this.questions.find(
      (question) => {
        if (!question.allowOther || !this.autreOptionSelectionnee(question.id)) return false;
        const answer = this.reponsesApercu[this.cleChampApercu(question.id, 'other')];
        return typeof answer !== 'string' || !answer.trim();
      },
    );
    if (missingOther) {
      this.erreurApercu = `Précisez votre réponse « Autre » pour « ${missingOther.title || 'cette question'} ».`;
      return;
    }

    const missing = this.questions.find(
      (question) =>
        this.questionVisibleApercu(question) &&
        question.required &&
        !['TEXT_DISPLAY', 'EQUATION'].includes(question.type) &&
        !this.reponseApercueRenseignee(question),
    );
    if (missing) {
      this.erreurApercu = `La question « ${missing.title || 'sans titre'} » est obligatoire.`;
      return;
    }
    this.erreurApercu = '';
    this.reponseSoumise.emit(
      calculateSurveyVisibility(this.groupes, this.reponsesApercu).answers,
    );
  }

  private reponseVide(value: unknown): boolean {
    if (value === null || value === undefined || value === '') return true;
    if (Array.isArray(value)) return value.length === 0 || value.every((item) => this.reponseVide(item));
    if (typeof value === 'object') {
      return Object.values(value as Record<string, unknown>).every((item) => this.reponseVide(item));
    }
    return false;
  }

  private reponseApercueRenseignee(question: AssessmentQuestionDraft): boolean {
    const prefix = `${question.id}::`;
    return Object.entries(this.reponsesApercu).some(
      ([key, value]) =>
        (key === question.id || key.startsWith(prefix)) && !this.reponseVide(value),
    );
  }

  cleChampApercu(questionId: string, fieldId: string): string {
    return `${questionId}::${fieldId}`;
  }

  optionSelectionneeApercu(questionId: string, optionId: string): boolean {
    const value = this.reponsesApercu[questionId];
    return Array.isArray(value) ? value.includes(optionId) : value === optionId;
  }

  autreOptionSelectionnee(questionId: string): boolean {
    return this.optionSelectionneeApercu(questionId, this.optionAutreId);
  }

  basculerOptionApercu(questionId: string, optionId: string, selected: boolean): void {
    const current = this.reponsesApercu[questionId];
    const selectedIds = Array.isArray(current)
      ? current.filter((value): value is string => typeof value === 'string')
      : [];
    this.definirReponseApercu(
      questionId,
      selected
        ? [...new Set([...selectedIds, optionId])]
        : selectedIds.filter((value) => value !== optionId),
    );
  }

  reponseMatriceApercu(questionId: string, rowId: string): string {
    const value = this.reponsesApercu[questionId];
    if (!value || typeof value !== 'object' || Array.isArray(value)) return '';
    const rowValue = (value as Record<string, unknown>)[rowId];
    return typeof rowValue === 'string' ? rowValue : '';
  }

  matriceSansReponseApercu(questionId: string, rowId: string): boolean {
    const value = this.reponsesApercu[questionId];
    return !!value
      && typeof value === 'object'
      && !Array.isArray(value)
      && Object.prototype.hasOwnProperty.call(value, rowId)
      && (value as Record<string, unknown>)[rowId] === '';
  }

  definirReponseMatriceApercu(questionId: string, rowId: string, columnId: string): void {
    const current = this.reponsesApercu[questionId];
    const matrix = current && typeof current === 'object' && !Array.isArray(current)
      ? { ...(current as Record<string, unknown>) }
      : {};
    matrix[rowId] = columnId;
    this.reponsesApercu[questionId] = matrix;
  }

  optionsClassementApercu(question: AssessmentQuestionDraft): AssessmentQuestionDraft['options'] {
    const value = this.reponsesApercu[question.id];
    if (!Array.isArray(value)) return question.options;
    const byId = new Map(question.options.map((option) => [option.id, option]));
    const ordered = value
      .filter((id): id is string => typeof id === 'string')
      .map((id) => byId.get(id))
      .filter((option): option is AssessmentQuestionDraft['options'][number] => !!option);
    for (const option of question.options) {
      if (!ordered.some((item) => item.id === option.id)) ordered.push(option);
    }
    return ordered;
  }

  deplacerClassementApercu(question: AssessmentQuestionDraft, index: number, direction: -1 | 1): void {
    const ordered = [...this.optionsClassementApercu(question)];
    const target = index + direction;
    if (target < 0 || target >= ordered.length) return;
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    this.reponsesApercu[question.id] = ordered.map((option) => option.id);
  }

  allerAQuestionApercu(questionId: string | undefined): void {
    if (!questionId || typeof document === 'undefined') return;
    if (this.modeRepondant) this.questionRepondantSelectionneeId = questionId;
    document
      .getElementById(`survey-preview-question-${questionId}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  private duplicateQuestionContent(source: AssessmentQuestionDraft): AssessmentQuestionDraft {
    const id = this.nouvelIdQuestion();
    const optionIds = new Map(source.options.map((option) => [option.id, this.nouvelId(id)]));
    const rowIds = new Map(source.matrixRows.map((row) => [row.id, this.nouvelId(id)]));
    const columnIds = new Map(source.matrixColumns.map((column) => [column.id, this.nouvelId(id)]));
    return {
      ...source,
      id,
      options: source.options.map((option) => ({ ...option, id: optionIds.get(option.id) ?? this.nouvelId(id) })),
      formFields: source.formFields.map((field) => ({ ...field, id: this.nouvelId(id) })),
      matrixRows: source.matrixRows.map((row) => ({ ...row, id: rowIds.get(row.id) ?? this.nouvelId(id) })),
      matrixColumns: source.matrixColumns.map((column) => ({
        ...column,
        id: columnIds.get(column.id) ?? this.nouvelId(id),
      })),
      subQuestions: (source.subQuestions ?? []).map((item) => ({
        ...item,
        id: this.nouvelId(id),
      })),
      correctOptionIds: source.correctOptionIds.map((optionId) => optionIds.get(optionId) ?? optionId),
      correctMatrix: source.correctMatrix
        ? Object.fromEntries(
            Object.entries(source.correctMatrix).map(([rowId, columnId]) => [
              rowIds.get(rowId) ?? rowId,
              columnIds.get(columnId) ?? columnId,
            ]),
          )
        : undefined,
    };
  }

  private normaliserOrdreGroupes(): void {
    this.groupes.forEach((group, index) => {
      group.ordre = index;
    });
  }

  private nouvelIdQuestion(): string {
    const usedIds = new Set(this.questions.map((question) => question.id));
    let order = 1;
    while (usedIds.has(`Q${String(order).padStart(4, '0')}`)) order += 1;
    return `Q${String(order).padStart(4, '0')}`;
  }

  private nouvelId(prefix: string): string {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
}
