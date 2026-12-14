import { finalize, take, timeout } from 'rxjs';
import type { Course, Quiz } from '../../../../services/api/api.services';
import { libelleStatutQuiz } from '../list/quiz-list-display';
import { QuizPageEditorWorkflow } from './quiz-page-editor-workflow';

export abstract class QuizPageManagementWorkflow extends QuizPageEditorWorkflow {
  libelleStatut(statut: string): string {
    return libelleStatutQuiz(statut);
  }
  ouvrirQuiz(quiz: Quiz): void {
    this.quizSelectionne = quiz;
  }
  demanderPlanificationQuiz(quiz: Quiz): void {
    this.planificationQuizDemandee.emit(quiz);
    this.erreur = '';
    this.message = '';
  }
  demanderExportDetailQcm(quiz: Quiz): void {
    this.exportDetailQcmDemandee.emit(quiz);
  }
  get coursCompatiblesPourDuplication(): Course[] {
    const source = this.cours.find((course) => course.id === this.quizADupliquer?.cours_id);
    if (!source) return [];
    return this.cours.filter(
      (course) =>
        course.statut !== 'ARCHIVE' &&
        course.processus_id === source.processus_id &&
        course.ligne_id === source.ligne_id &&
        course.plan_id === source.plan_id &&
        course.fonction_id === source.fonction_id,
    );
  }
  ouvrirDuplicationQuiz(quiz: Quiz): void {
    if (this.estBanqueDeQuestions(quiz) || !quiz.cours_id) return;
    this.quizADupliquer = quiz;
    this.coursCibleDuplicationId = '';
    this.erreur = '';
    this.message = '';
  }
  fermerDuplicationQuiz(): void {
    if (this.duplicationEnCours) return;
    this.quizADupliquer = null;
    this.coursCibleDuplicationId = '';
  }
  confirmerDuplicationQuiz(): void {
    const quiz = this.quizADupliquer;
    const courseId = this.coursCibleDuplicationId;
    if (!quiz || !courseId || this.duplicationEnCours) return;
    this.duplicationEnCours = true;
    this.actionQuizEnCours = quiz.id;
    this.erreur = '';
    this.message = '';
    this.quizFacade
      .dupliquerVers(quiz.id, courseId)
      .pipe(
        timeout({ first: 30_000 }),
        take(1),
        finalize(() => {
          this.duplicationEnCours = false;
          this.actionQuizEnCours = null;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
        next: (duplicated) => {
          this.quizs = [duplicated, ...this.quizs];
          this.quizADupliquer = null;
          this.coursCibleDuplicationId = '';
          this.message = 'Le QCM a été dupliqué dans les consignes sélectionnées.';
          this.quizsModifies.emit();
        },
        error: (error) => {
          this.erreur =
            (error.name === 'TimeoutError' && 'La duplication prend trop de temps.') ||
            error.error?.detail ||
            'Impossible de dupliquer ce QCM.';
        },
      });
  }
  publierQuiz(quiz: Quiz): void {
    this.actionQuizEnCours = quiz.id;
    this.erreur = '';
    this.message = '';
    this.quizFacade.publish(quiz.id).subscribe({
      next: (published) => {
        this.quizs = this.quizs.map((item) => (item.id === published.id ? published : item));
        this.quizSelectionne = published;
        this.message = 'Le QCM est publié.';
        const courseId = this.idCoursQuiz(published);
        this.quizPublieConfirmation = {
          titre: published.titre,
          coursTitre:
            courseId === this.coursContextuelId
              ? this.coursContextuelTitre
              : this.cours.find((course) => course.id === courseId)?.titre ?? null,
        };
        this.quizsModifies.emit();
        this.actionQuizEnCours = null;
        this.changeDetector.markForCheck();
      },
      error: (error) => {
        this.erreur = error.error?.detail ?? 'Impossible de publier le QCM.';
        this.actionQuizEnCours = null;
        this.changeDetector.markForCheck();
      },
    });
  }
  fermerConfirmationPublication(): void {
    this.quizPublieConfirmation = null;
  }
  depublierQuiz(quiz: Quiz): void {
    if (quiz.statut !== 'PUBLIE' || this.actionQuizEnCours === quiz.id) return;
    this.quizADepublier = quiz;
  }
  annulerDepublicationQuiz(): void {
    if (this.actionQuizEnCours) return;
    this.quizADepublier = null;
  }
  confirmerDepublicationQuiz(): void {
    const quiz = this.quizADepublier;
    if (!quiz || quiz.statut !== 'PUBLIE' || this.actionQuizEnCours === quiz.id) return;
    this.quizADepublier = null;
    this.actionQuizEnCours = quiz.id;
    this.erreur = '';
    this.message = '';
    this.quizFacade
      .unpublish(quiz.id)
      .pipe(
        timeout({ first: 30_000 }),
        take(1),
        finalize(() => {
          this.actionQuizEnCours = null;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
        next: (unpublished) => {
          this.quizs = this.quizs.map((item) => (item.id === unpublished.id ? unpublished : item));
          if (this.quizSelectionne?.id === unpublished.id) this.quizSelectionne = unpublished;
          this.message =
            'Le QCM a été dépublié. Les consignes associées sont aussi dépubliées s’il ne reste aucun autre QCM publié.';
          this.quizsModifies.emit();
        },
        error: (error) => {
          this.erreur =
            (error.name === 'TimeoutError' && 'La dépublication prend trop de temps.') ||
            error.error?.detail ||
            'Impossible de dépublier le QCM.';
        },
      });
  }
  override supprimerQuiz(quiz: Quiz): void {
    if (!this.peutGererQuiz(quiz)) return;
    this.actionQuizEnCours = quiz.id;
    this.erreur = '';
    this.message = '';
    this.quizFacade
      .delete(quiz.id)
      .pipe(
        timeout({ first: 30_000 }),
        take(1),
        finalize(() => {
          this.actionQuizEnCours = null;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
      next: () => {
        this.quizs = this.quizs.filter((item) => item.id !== quiz.id);
        if (this.quizIdEnCours === quiz.id) {
          this.quizIdEnCours = null;
          this.editeurOuvert = false;
          this.questions = [];
          this.quizSettings = this.nouveauxParametresQuiz();
        }
        if (this.quizSelectionne?.id === quiz.id) this.quizSelectionne = null;
        this.message = 'Le QCM a été supprimé.';
        this.quizsModifies.emit();
      },
      error: (error) => {
        this.erreur =
          (error.name === 'TimeoutError' && 'La suppression prend trop de temps.') ||
          error.error?.detail ||
          'Impossible de supprimer le brouillon du QCM.';
      },
      });
  }
  fermerQuiz(): void {
    this.quizSelectionne = null;
  }
  libelleTypeQuestion(type: string): string {
    const libelles: Record<string, string> = {
      QCM: 'Choix multiple',
      VRAI_FAUX: 'Vrai ou faux',
      REPONSE_COURTE: 'Réponse courte',
    };
    return libelles[type] ?? type;
  }
  libelleReponse(question: Quiz['questions'][number]): string {
    const optionsCorrectes = (question.options ?? [])
      .filter((option) => question.correctOptionIds?.includes(option.id))
      .map((option) => option.label)
      .filter(Boolean);
    if (optionsCorrectes.length) return optionsCorrectes.join(', ');

    if (question.correctAnswer?.trim()) return question.correctAnswer;

    if (Array.isArray(question.reponse_correcte)) {
      return question.reponse_correcte.join(', ') || 'Non renseignée';
    }
    return question.reponse_correcte || 'Non renseignée';
  }
}
