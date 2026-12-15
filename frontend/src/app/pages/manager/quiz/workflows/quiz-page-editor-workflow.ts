import { finalize, take, timeout } from 'rxjs';
import type { AssessmentDraftPayload, AssessmentQuestionDraft, AssessmentQuestionType, Course, Quiz, QuizEditorSettings } from '../../../../services/api/api.services';
import type { QuizEditorAction } from '../editor/quiz-editor.component';
import { validerContenuQuestions } from '../domain/quiz-question-validation';
import { QuizPageGenerationWorkflow } from './quiz-page-generation-workflow';
import { TYPES_QUESTION_SUPPORTES } from './quiz-page.types';

export abstract class QuizPageEditorWorkflow extends QuizPageGenerationWorkflow {
  abstract supprimerQuiz(quiz: Quiz): void;

  modifierQuiz(quiz: Quiz): void {
    if (!this.peutGererQuiz(quiz)) return;
    const questions = this.quizFacade.toDraftQuestions(
      quiz,
      TYPES_QUESTION_SUPPORTES,
    );
    if (!questions) {
      this.erreur = 'Ce QCM contient un ancien type de question qui ne peut pas être modifié ici.';
      return;
    }
    questions.forEach((question) => this.questionEditor.applyDefaultFeedback(question, 'QUIZ'));

    const settings = quiz.settings ?? {};
    const maxScore = Number(settings.maxScore ?? 20);
    this.questionsHorsBanqueSelectionnees = [];
    this.quizIdEnCours = quiz.id;
    this.quizSettings = {
      ...this.nouveauxParametresQuiz(),
      ...settings,
      maxScore: settings.maxScore ?? 20,
      passingScore:
        settings.passingScore ??
        (maxScore * Number(settings.passingGrade ?? 50)) / 100,
      title: settings.title ?? quiz.titre,
      description: settings.description ?? quiz.description ?? '',
      courseId: this.coursContextuelId ?? settings.courseId ?? quiz.cours_id ?? '',
      moduleId: settings.moduleId ?? quiz.module_id ?? '',
      language: settings.language ?? quiz.langue,
      difficulty: settings.difficulty ?? quiz.niveau,
      durationMinutes: settings.durationMinutes ?? quiz.duree_minutes ?? null,
    };
    this.questions = questions;
    this.recalculerRepartitionAleatoire();
    this.quizSelectionne = null;
    this.editeurOuvert = true;
    this.erreur = '';
    this.message = '';
  }
  traiterActionEditeur(action: QuizEditorAction): void {
    switch (action.type) {
      case 'close':
        this.editeurOuvert = false;
        this.retourSelectionApresCreation = null;
        if (this.quizCreationModuleId || this.creationQuizCoursOuverte) {
          this.fermerCreationQuizDepuisBanque();
        }
        break;
      case 'example':
        this.chargerExempleQuiz();
        break;
      case 'save':
        this.preparerBrouillon();
        break;
      case 'select-questions':
        this.selectionnerQuestionsDuQcm();
        break;
      case 'add-question':
        this.ajouterQuestion(action.questionType);
        this.recalculerRepartitionAleatoire();
        break;
      case 'delete-question':
        this.supprimerQuestion(action.index);
        this.recalculerRepartitionAleatoire();
        break;
      case 'move-question':
        this.deplacerQuestion(action.index, action.direction);
        break;
      case 'change-question-type':
        this.changerTypeQuestion(action.question);
        break;
      case 'add-option':
        this.ajouterOption(action.question);
        break;
      case 'delete-option':
        this.supprimerOption(action.question, action.index);
        break;
      case 'move-option':
        this.deplacerOption(action.question, action.index, action.direction);
        break;
      case 'add-matrix-element':
        this.ajouterElementMatrice(action.question, action.axis);
        break;
      case 'delete-matrix-element':
        this.supprimerElementMatrice(action.question, action.axis, action.index);
        break;
      case 'delete-form-field':
        this.supprimerChampFormulaire(action.question, action.fieldId);
        break;
      case 'toggle-correct-answer':
        this.basculerBonneReponse(action.question, action.optionId);
        break;
    }
  }
  override ajouterQuestion(type: AssessmentQuestionType = 'SINGLE_CHOICE'): void {
    this.questionEditor.addQuestion(this.questions, type, 'QUIZ');
  }
  chargerExempleQuiz(): void {
    this.quizSettings = {
      ...this.nouveauxParametresQuiz(),
      title: this.coursContextuelId ? this.nomQuizDuCours : 'Évaluation sécurité — premiers gestes',
      description:
        'QCM de validation sur les règles élémentaires de sécurité. Répondez à chaque question sans rédaction libre.',
      courseId: this.coursContextuelId ?? this.cours[0]?.id ?? '',
      moduleId: this.quizSettings.moduleId || this.coursModules[0]?.id || '',
      durationMinutes: 8,
      attemptsAllowed: 2,
      passingScore: 14,
      passingGrade: 70,
      gradingMethod: 'HIGHEST',
      shuffleQuestions: false,
      shuffleAnswers: true,
    };

    const first = this.questionEditor.createQuestion('SINGLE_CHOICE', 'QUIZ');
    first.title = 'Avant toute intervention, quelle action doit être réalisée ?';
    first.points = 2;
    first.options = [
      { id: `${first.id}-a`, label: 'Identifier les risques et isoler la machine', score: 1 },
      { id: `${first.id}-b`, label: 'Démarrer immédiatement l’outil', score: 0 },
      { id: `${first.id}-c`, label: 'Retirer la protection sans vérifier', score: 0 },
    ];
    first.correctOptionIds = [`${first.id}-a`];
    first.feedbackCorrect = 'Bonne réponse. Il faut toujours identifier les risques et isoler la machine.';
    first.feedbackIncorrect = 'La machine doit être isolée et les risques identifiés avant toute intervention.';

    const second = this.questionEditor.createQuestion('TRUE_FALSE', 'QUIZ');
    second.title = 'Une consigne de sécurité peut être levée seulement par la personne qui l’a déposée.';
    second.points = 2;
    second.correctOptionIds = [`${second.id}-true`];
    second.feedbackCorrect = 'Correct. La consignation ne doit être levée que par la personne responsable.';

    const third = this.questionEditor.createQuestion('MULTIPLE_CHOICE', 'QUIZ');
    third.title = 'Quels équipements permettent de se protéger contre les risques électriques ?';
    third.points = 3;
    third.options = [
      { id: `${third.id}-a`, label: 'Gants isolants', score: 1 },
      { id: `${third.id}-b`, label: 'Lunettes de protection', score: 1 },
      { id: `${third.id}-c`, label: 'Clé de désarmement électrique', score: 1 },
      { id: `${third.id}-d`, label: 'Chaussures ouvertes', score: 0 },
    ];
    third.correctOptionIds = [`${third.id}-a`, `${third.id}-b`, `${third.id}-c`];
    third.feedbackCorrect = 'Correct. Ces équipements contribuent à une protection adaptée.';
    third.feedbackIncorrect = 'Les équipements adaptés sont les gants isolants, les lunettes et la clé de désarmement.';

    const fourth = this.questionEditor.createQuestion('SINGLE_CHOICE', 'QUIZ');
    fourth.title = 'Quel signal indique une situation d’urgence ?';
    fourth.points = 2;
    fourth.options = [
      { id: `${fourth.id}-a`, label: 'Signal sonore d’alarme', score: 1 },
      { id: `${fourth.id}-b`, label: 'Un simple message verbal', score: 0 },
      { id: `${fourth.id}-c`, label: 'Une pause de quelques secondes', score: 0 },
    ];
    fourth.correctOptionIds = [`${fourth.id}-a`];

    const fifth = this.questionEditor.createQuestion('TRUE_FALSE', 'QUIZ');
    fifth.title = 'Le port d’une écharpe de sécurité est obligatoire lors d’un déplacement en zone de circulation.';
    fifth.points = 1;
    fifth.correctOptionIds = [`${fifth.id}-true`];

    this.questions = [first, second, third, fourth, fifth];
    this.erreur = '';
  }
  supprimerQuestion(index: number): void {
    this.questionEditor.removeQuestion(this.questions, index);
  }
  changerTypeQuestion(question: AssessmentQuestionDraft): void {
    this.questionEditor.changeQuestionType(question, 'QUIZ');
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
  deplacerOption(question: AssessmentQuestionDraft, index: number, direction: -1 | 1): void {
    this.questionEditor.moveOption(question, index, direction);
  }
  ajouterOption(question: AssessmentQuestionDraft): void {
    this.questionEditor.addOption(question, 'QUIZ');
  }
  supprimerOption(question: AssessmentQuestionDraft, index: number): void {
    this.questionEditor.removeOption(question, index);
  }
  supprimerChampFormulaire(question: AssessmentQuestionDraft, fieldId: string): void {
    question.formFields = question.formFields.filter((field) => field.id !== fieldId);
  }
  basculerBonneReponse(question: AssessmentQuestionDraft, optionId: string): void {
    this.questionEditor.toggleCorrectAnswer(question, optionId);
  }
  deplacerQuestion(index: number, direction: -1 | 1): void {
    this.questionEditor.moveQuestion(this.questions, index, direction);
  }
  get payloadQuiz(): AssessmentDraftPayload<QuizEditorSettings> {
    return {
      schemaVersion: '1.0',
      standard: 'LUMIMIND_ASSESSMENT_V1',
      kind: 'QUIZ',
      settings: {
        ...this.quizSettings,
        availableFrom: this.dateVersIsoUtc(this.quizSettings.availableFrom),
        availableUntil: this.dateVersIsoUtc(this.quizSettings.availableUntil),
        questionBank:
          this.editionBanqueQuestions && !this.quizCreationModuleId && !this.creationQuizCoursOuverte,
      },
      questions: this.questions.map((question) => ({
        ...question,
        options: question.options.map((option) => ({ ...option })),
        matrixRows: question.matrixRows.map((option) => ({ ...option })),
        matrixColumns: question.matrixColumns.map((option) => ({ ...option })),
        correctMatrix: { ...question.correctMatrix },
        correctOptionIds: [...question.correctOptionIds],
      })),
    };
  }
  override preparerBrouillon(apresSauvegarde?: () => void): void {
    this.message = '';
    if (this.retourSelectionApresCreation) {
      this.retourSelectionApresCreation.questionNouvelle =
        this.questions[this.questions.length - 1]
          ? this.copierQuestionPourQuiz(this.questions[this.questions.length - 1])
          : null;
    }
    if (this.quizIdEnCours && this.questions.length === 0) {
      const quiz =
        this.quizs.find((item) => item.id === this.quizIdEnCours) ??
        (this.quizSelectionne?.id === this.quizIdEnCours ? this.quizSelectionne : null);
      if (!quiz) {
        this.erreur = 'Impossible de retrouver le brouillon vide à supprimer.';
        return;
      }
      this.supprimerQuiz(quiz);
      return;
    }
    if (this.coursContextuelId) {
      this.quizSettings.courseId = this.coursContextuelId;
    }
    if (
      this.coursContextuelId &&
      this.modePage === 'banque' &&
      this.banqueQuestionsParModule &&
      !this.quizSettings.moduleId
    ) {
      this.erreur = 'Sélectionnez un module pour ce QCM.';
      return;
    }
    if (
      !this.quizSettings.title.trim() ||
      (this.questions.length === 0 && !this.quizIdEnCours) ||
      this.questions.some((question) => !question.title.trim())
    ) {
      this.erreur =
        this.quizIdEnCours
          ? 'Renseignez un titre et chaque énoncé.'
          : 'Renseignez un titre, au moins une question et chaque énoncé.';
      return;
    }
    const maxScore = Number(this.quizSettings.maxScore ?? 20);
    if (
      !Number.isFinite(maxScore) ||
      maxScore <= 0 ||
      maxScore > 999.99 ||
      Math.abs(maxScore * 100 - Math.round(maxScore * 100)) > 0.000001
    ) {
      this.erreur = 'La note maximale doit être comprise entre 0,01 et 999,99, avec au plus deux décimales.';
      return;
    }
    const passingScore = this.quizSettings.passingScore;
    if (
      typeof passingScore !== 'number' ||
      !Number.isFinite(passingScore) ||
      passingScore < 0 ||
      passingScore > maxScore ||
      Math.abs(passingScore * 100 - Math.round(passingScore * 100)) > 0.000001
    ) {
      this.erreur =
        'La note seuil accepté doit être comprise entre 0 et la note maximale, avec au plus deux décimales.';
      this.erreurBareme = this.erreur;
      return;
    }
    if (
      this.quizSettings.scoreMode === 'RANDOM' &&
      maxScore * 100 < this.questions.length
    ) {
      this.erreur = 'La note maximale doit permettre d’attribuer au moins 0,01 point à chaque question.';
      return;
    }
    this.quizSettings.maxScore = maxScore;
    this.quizSettings.passingScore = passingScore;
    if (
      this.quizSettings.scoreMode === 'CUSTOM' &&
      this.questions.some((question) => !Number.isFinite(question.points) || question.points < 0.01)
    ) {
      this.erreur = 'Attribuez au moins 0,01 point à chaque question.';
      return;
    }
    if (this.quizSettings.scoreMode === 'RANDOM' && !this.repartitionAleatoireValide()) {
      this.recalculerRepartitionAleatoire();
    }
    if (!this.baremeValide) {
      this.verifierTotalBareme();
      this.erreur = this.erreurBareme;
      return;
    }
    if (
      this.quizSettings.availableFrom &&
      this.quizSettings.availableUntil &&
      this.quizSettings.availableFrom > this.quizSettings.availableUntil
    ) {
      this.erreur = 'La date de fin doit être postérieure à la date de début.';
      return;
    }
    const erreurQuestions = validerContenuQuestions(this.questions);
    if (erreurQuestions) {
      this.erreur = erreurQuestions;
      return;
    }
    this.sauvegardeEnCours = true;
    this.erreur = '';
    const save = this.quizFacade.save(this.quizIdEnCours, this.payloadQuiz);
    save
      .pipe(
        timeout({ first: 30_000 }),
        take(1),
        finalize(() => {
          this.sauvegardeEnCours = false;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
        next: (quiz) => {
          const retourSelection = this.retourSelectionApresCreation;
          const questionNouvelle = retourSelection?.questionNouvelle ?? null;
          const retourVersSelection =
            !!retourSelection &&
            this.payloadQuiz.settings.questionBank === true;
          if (retourSelection && !retourVersSelection) {
            retourSelection.quizId = quiz.id;
          }
          this.quizProgressionTerminee = !this.payloadQuiz.settings.questionBank;
          this.quizs = [quiz, ...this.quizs.filter((item) => item.id !== quiz.id)];
          this.editeurOuvert = false;
          if (retourVersSelection) {
            this.retournerALaSelectionApresCreation(quiz, retourSelection, questionNouvelle);
            this.retourSelectionApresCreation = null;
            this.quizsModifies.emit();
            return;
          }
          if (this.quizCreationModuleId) {
            this.quizCreationModuleId = null;
            this.questionBanqueSelectionnees.clear();
          }
          if (this.creationQuizCoursOuverte) {
            this.creationQuizCoursOuverte = false;
            this.questionBanqueSelectionnees.clear();
            this.questionsHorsBanqueSelectionnees = [];
          }
          this.quizIdEnCours = quiz.id;
          this.message =
            quiz.statut === 'VALIDE_N1'
              ? 'Le QCM a été enregistré et validé automatiquement.'
              : 'La banque de questions a été enregistrée.';
          this.quizsModifies.emit();
          apresSauvegarde?.();
        },
        error: (error) => {
          this.erreur =
            (error.name === 'TimeoutError' && 'L’enregistrement prend trop de temps.') ||
            error.error?.detail ||
            'Impossible d’enregistrer le brouillon du QCM.';
        },
      });
  }
}
