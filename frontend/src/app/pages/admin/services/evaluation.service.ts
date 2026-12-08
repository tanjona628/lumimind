import { Injectable } from '@angular/core';
import { AssessmentAnswerOption, QuizQuestion } from '../../../services/api/api.services';
import { ResultatQuestionQuiz, ResultatQuiz } from '../models/admin.models';

/** Service autonome pour l'évaluation d'un quiz ou sondage en simulation apprenant. */
@Injectable({ providedIn: 'root' })
export class EvaluationService {
  private reponses: Record<string, string | string[] | Record<string, string>> = {};
  private questions: QuizQuestion[] = [];
  private questionActiveId: string | null = null;
  private resultatQuiz: ResultatQuiz | null = null;
  indexQuestionCorrection = 0;
  correctionTerminee = false;

  /** Charge un nouveau jeu de questions. */
  charger(questions: QuizQuestion[]): void {
    this.questions = [...questions];
    this.reponses = {};
    this.questionActiveId = questions[0] ? this.identifiantQuestion(questions[0], 0) : null;
    this.resultatQuiz = null;
    this.indexQuestionCorrection = 0;
    this.correctionTerminee = false;
  }

  /** Réinitialise l'état. */
  reinitialiser(): void {
    this.questions = [];
    this.reponses = {};
    this.questionActiveId = null;
    this.resultatQuiz = null;
    this.indexQuestionCorrection = 0;
    this.correctionTerminee = false;
  }

  // ── Getters ────────────────────────────────────────────────────────────────

  get questionsEvaluation(): QuizQuestion[] {
    return this.questions;
  }

  get questionActive(): QuizQuestion | null {
    const index = this.questions.findIndex(
      (q, i) => this.identifiantQuestion(q, i) === this.questionActiveId,
    );
    return this.questions[index] ?? this.questions[0] ?? null;
  }

  get positionQuestionActive(): number {
    return this.questions.findIndex(
      (q, i) => this.identifiantQuestion(q, i) === this.questionActiveId,
    );
  }

  get resultat(): ResultatQuiz | null {
    return this.resultatQuiz;
  }

  exporterReponses(): Record<string, string | string[] | Record<string, string>> {
    return Object.fromEntries(
      Object.entries(this.reponses).map(([questionId, answer]) => [
        questionId,
        Array.isArray(answer) ? [...answer] : typeof answer === 'object' ? { ...answer } : answer,
      ]),
    );
  }

  // ── Navigation ─────────────────────────────────────────────────────────────

  selectionnerQuestion(question: QuizQuestion, index: number): void {
    this.questionActiveId = this.identifiantQuestion(question, index);
  }

  naviguerQuestion(decalage: number): void {
    const question = this.questions[this.positionQuestionActive + decalage];
    if (question) {
      this.selectionnerQuestion(question, this.positionQuestionActive + decalage);
    }
  }

  // ── Réponses utilisateur ───────────────────────────────────────────────────

  optionsQuestion(question: QuizQuestion): AssessmentAnswerOption[] {
    if (question.options?.length) {
      return question.options.map((opt) => ({ ...opt }));
    }
    return (question.propositions ?? []).map((label, i) => ({ id: `option-${i}`, label }));
  }

  typeQuestion(question: QuizQuestion): string {
    return question.type ?? question.type_question;
  }

  titreQuestion(question: QuizQuestion): string {
    return question.title ?? question.enonce;
  }

  idQuestion(question: QuizQuestion): string {
    const index = this.questions.indexOf(question);
    return this.identifiantQuestion(question, Math.max(index, 0));
  }

  selectionnerOption(question: QuizQuestion, optionId: string): void {
    const questionId = this.idQuestion(question);
    if (question.type === 'MULTIPLE_CHOICE') {
      const current = this.reponses[questionId];
      const selected = Array.isArray(current) ? current : [];
      this.reponses[questionId] = selected.includes(optionId)
        ? selected.filter((id) => id !== optionId)
        : [...selected, optionId];
      return;
    }
    this.reponses[questionId] = optionId;
  }

  reponseClassement(question: QuizQuestion): string[] {
    const current = this.reponses[this.idQuestion(question)];
    return Array.isArray(current)
      ? current
      : this.optionsQuestion(question).map((opt) => opt.id);
  }

  deplacerOptionClassement(question: QuizQuestion, optionIndex: number, offset: number): void {
    const answers = [...this.reponseClassement(question)];
    const destination = optionIndex + offset;
    if (destination < 0 || destination >= answers.length) return;
    [answers[optionIndex], answers[destination]] = [answers[destination], answers[optionIndex]];
    this.reponses[this.idQuestion(question)] = answers;
  }

  optionSelectionnee(question: QuizQuestion, optionId: string): boolean {
    const answer = this.reponses[this.idQuestion(question)];
    return Array.isArray(answer) ? answer.includes(optionId) : answer === optionId;
  }

  reponseTexte(question: QuizQuestion): string {
    const answer = this.reponses[this.idQuestion(question)];
    return typeof answer === 'string' ? answer : '';
  }

  reponseChampFormulaire(question: QuizQuestion, fieldId: string): string {
    const answer = this.reponses[this.idQuestion(question)];
    if (typeof answer !== 'object' || answer === null || Array.isArray(answer)) return '';
    return answer[fieldId] ?? '';
  }

  repondreChampFormulaire(question: QuizQuestion, fieldId: string, value: string): void {
    const questionId = this.idQuestion(question);
    const answer = this.reponses[questionId];
    const current = typeof answer === 'object' && answer !== null && !Array.isArray(answer)
      ? answer
      : {};
    this.reponses[questionId] = { ...current, [fieldId]: value };
  }

  repondre(question: QuizQuestion, value: string): void {
    this.reponses[this.idQuestion(question)] = value;
  }

  effacerReponse(question: QuizQuestion): void {
    delete this.reponses[this.idQuestion(question)];
  }

  selectionnerCelluleMatrice(question: QuizQuestion, rowId: string, columnId: string): void {
    const questionId = this.idQuestion(question);
    const current = this.reponses[questionId];
    const answers = typeof current === 'object' && !Array.isArray(current) ? current : {};
    this.reponses[questionId] = { ...answers, [rowId]: columnId };
  }

  celluleMatriceSelectionnee(question: QuizQuestion, rowId: string, columnId: string): boolean {
    const answer = this.reponses[this.idQuestion(question)];
    return typeof answer === 'object' && !Array.isArray(answer) && answer[rowId] === columnId;
  }

  reponseEchelle(question: QuizQuestion): number {
    const answer = this.reponses[this.idQuestion(question)];
    return typeof answer === 'string' ? Number(answer) : (question.minimum ?? 1);
  }

  // ── Correction ──────────────────────────────────────────────────────────────

  corriger(): ResultatQuiz {
    this.resultatQuiz = this.calculerResultat();
    this.indexQuestionCorrection = 0;
    this.correctionTerminee = false;
    return this.resultatQuiz;
  }

  passerQuestionCorrection(): void {
    const total = this.resultatQuiz?.questions.length ?? 0;
    if (total === 0) return;
    if (this.indexQuestionCorrection >= total - 1) {
      this.correctionTerminee = true;
      return;
    }
    this.indexQuestionCorrection += 1;
  }

  fermerCorrection(): void {
    this.resultatQuiz = null;
    this.indexQuestionCorrection = 0;
    this.correctionTerminee = false;
  }

  get questionCorrection(): ResultatQuestionQuiz | null {
    return this.resultatQuiz?.questions[this.indexQuestionCorrection] ?? null;
  }

  get nombreQuestionsCorrection(): number {
    return this.resultatQuiz?.questions.length ?? 0;
  }

  // ── Privé ──────────────────────────────────────────────────────────────────

  private calculerResultat(): ResultatQuiz {
    const noteMaximale = this.questions.reduce((t, q) => t + (q.points ?? 0), 0);
    const resultat = this.questions.map((question) => {
      const questionId = this.idQuestion(question);
      const reponsesUtilisateur = this.reponseQuestion(question, questionId);
      const reponseCorrecte = this.reponsesCorrectes(question);
      const estCorrect = this.questionCorrecte(question, reponsesUtilisateur);
      const pointsObtenus = this.typeQuestion(question) === 'FORM'
        ? this.pointsFormulaire(question, reponsesUtilisateur)
        : estCorrect ? question.points ?? 0 : 0;

      return {
        id: questionId,
        titre: this.titreQuestion(question),
        pointsMaximaux: question.points ?? 0,
        pointsObtenus,
        reponsesUtilisateur,
        reponseCorrecte,
        estCorrect,
        feedback: estCorrect
          ? question.feedbackCorrect ?? 'Bonne réponse.'
          : question.feedbackIncorrect ?? 'Réponse incorrecte.',
      };
    });

    const noteObtenue = resultat.reduce((t, q) => t + q.pointsObtenus, 0);

    return {
      noteObtenue,
      noteMaximale,
      pourcentage: noteMaximale > 0 ? Math.round((noteObtenue / noteMaximale) * 100) : 0,
      questions: resultat,
    };
  }

  private reponseQuestion(question: QuizQuestion, questionId: string): string[] {
    const reponse = this.reponses[questionId];
    if (Array.isArray(reponse)) return reponse;
    if (typeof reponse === 'string') return [reponse];
    if (typeof reponse === 'object' && reponse !== null) {
      if (this.typeQuestion(question) === 'FORM') {
        return (question.formFields ?? []).map((field) => reponse[field.id] ?? '');
      }
      const reponses = Object.entries(reponse)
        .filter(([, v]) => Boolean(v))
        .map(([row, col]) => `${row}:${col}`);
      return reponses.length ? reponses : [];
    }
    return [];
  }

  private questionCorrecte(question: QuizQuestion, reponsesUtilisateur: string[]): boolean {
    const type = this.typeQuestion(question);
    if (type === 'FORM') {
      const fields = question.formFields ?? [];
      return fields.length > 0 && fields.every((field, index) => {
        const answer = reponsesUtilisateur[index] ?? '';
        if (field.type === 'NUMBER') {
          return (
            typeof field.correctAnswer === 'string' &&
            answer.trim() !== '' &&
            Number(answer) === Number(field.correctAnswer)
          );
        }
        return answer.trim() === (field.correctAnswer ?? '').trim();
      });
    }
    if (type === 'SHORT_TEXT' || type === 'REPONSE_COURTE' || type === 'FILL_IN_THE_BLANK') {
      const reponseUtilisateur = this.normaliserReponseTexte(reponsesUtilisateur[0] ?? '');
      return Boolean(
        reponseUtilisateur &&
          this.reponsesCorrectes(question).some(
            (reponse) => this.normaliserReponseTexte(reponse) === reponseUtilisateur,
          ),
      );
    }

    if (question.type === 'MULTIPLE_CHOICE') {
      return (
        reponsesUtilisateur.length === (question.correctOptionIds ?? []).length &&
        (question.correctOptionIds ?? []).every((id) => reponsesUtilisateur.includes(id))
      );
    }
    const reponseCorrecte = question.correctOptionIds ?? [];
    return reponseCorrecte.length === 1 && reponsesUtilisateur[0] === reponseCorrecte[0];
  }

  private pointsFormulaire(question: QuizQuestion, reponsesUtilisateur: string[]): number {
    const fields = question.formFields ?? [];
    if (fields.length === 0) return 0;
    const correctFields = fields.filter((field, index) => {
      const answer = reponsesUtilisateur[index] ?? '';
      if (field.type === 'NUMBER') {
        return (
          typeof field.correctAnswer === 'string' &&
          answer.trim() !== '' &&
          Number(answer) === Number(field.correctAnswer)
        );
      }
      return answer.trim() === (field.correctAnswer ?? '').trim();
    }).length;
    return (question.points ?? 0) * correctFields / fields.length;
  }

  private reponsesCorrectes(question: QuizQuestion): string[] {
    if (this.typeQuestion(question) === 'FORM') {
      return (question.formFields ?? []).map((field) => field.correctAnswer ?? '');
    }
    if (
      this.typeQuestion(question) === 'SHORT_TEXT' ||
      this.typeQuestion(question) === 'REPONSE_COURTE' ||
      this.typeQuestion(question) === 'FILL_IN_THE_BLANK'
    ) {
      const answer = question.correctAnswer ?? question.reponse_correcte;
      if (Array.isArray(answer)) return answer.map(String);
      return typeof answer === 'string' ? [answer] : [];
    }
    return question.correctOptionIds ?? [];
  }

  private normaliserReponseTexte(reponse: string): string {
    return reponse
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLocaleLowerCase('fr-FR');
  }

  private identifiantQuestion(question: QuizQuestion, index: number): string {
    return question.id ?? `question-${index}`;
  }
}
