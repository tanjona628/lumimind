import { finalize, take, timeout } from 'rxjs';
import type { AssessmentQuestionType, CourseModule } from '../../../../services/api/api.services';
import { nomQuizDuCours, titreQuizParDefautDuCours } from '../domain/quiz-naming';
import { QuizPageBankWorkflow } from './quiz-page-bank-workflow';

export abstract class QuizPageGenerationWorkflow extends QuizPageBankWorkflow {
  ouvrirGenerationIA(module: CourseModule, pourBanqueCours = false): void {
    this.moduleGenerationId = module.id;
    this.moduleGenerationTitle = module.titre;
    this.generationPourBanqueCours = pourBanqueCours;
    this.generationNombreQuestions = 5;
    this.generationDifficulte = 'INTERMEDIAIRE';
    this.generationTypesQuestion = ['SINGLE_CHOICE', 'TRUE_FALSE'];
    this.generationErreur = '';
  }
  actualiserModuleGeneration(moduleId: string): void {
    const module = this.coursModules.find((item) => item.id === moduleId);
    if (!module) return;
    this.moduleGenerationId = module.id;
    this.moduleGenerationTitle = module.titre;
  }
  fermerGenerationIA(): void {
    if (this.generationEnCours) return;
    this.moduleGenerationId = null;
    this.generationPourBanqueCours = false;
    this.generationErreur = '';
  }
  basculerTypeGeneration(type: AssessmentQuestionType, checked: boolean): void {
    this.generationTypesQuestion = checked
      ? [...new Set([...this.generationTypesQuestion, type])]
      : this.generationTypesQuestion.filter((item) => item !== type);
  }
  genererQuizAvecIA(): void {
    if (!this.coursContextuelId || !this.moduleGenerationId || this.generationEnCours) return;
    if (
      !Number.isInteger(this.generationNombreQuestions) ||
      this.generationNombreQuestions < 1 ||
      this.generationNombreQuestions > 10
    ) {
      this.generationErreur = 'Le nombre de questions doit être compris entre 1 et 10.';
      return;
    }
    if (!this.generationTypesQuestion.length) {
      this.generationErreur = 'Sélectionnez au moins un type de question.';
      return;
    }

    const moduleId = this.moduleGenerationId;
    const generationPourBanqueCours = this.generationPourBanqueCours;
    this.generationEnCours = true;
    this.generationErreur = '';
    this.quizFacade
      .generate({
        cours_id: this.coursContextuelId,
        module_id: moduleId,
        titre: `Banque · ${this.moduleGenerationTitle}`,
        nombre_questions: this.generationNombreQuestions,
        difficulte: this.generationDifficulte,
        types_question: [...this.generationTypesQuestion],
        langue: 'fr',
      })
      .pipe(
        timeout({ first: 240_000 }),
        take(1),
        finalize(() => {
          this.generationEnCours = false;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
        next: (draft) => {
          this.quizIdEnCours = null;
          this.quizSettings = {
            ...this.nouveauxParametresQuiz(),
            ...draft.settings,
            courseId: this.coursContextuelId ?? '',
            ...(generationPourBanqueCours
              ? {
                  title: `Banque · ${this.coursContextuelTitre ?? 'Consignes'}`,
                  moduleId: '',
                }
              : { moduleId }),
          };
          this.questions = draft.questions.map((question) => ({
            ...question,
            options: question.options.map((option) => ({ ...option })),
            formFields: question.formFields?.map((field) => ({ ...field })) ?? [],
            matrixRows: question.matrixRows.map((row) => ({ ...row })),
            matrixColumns: question.matrixColumns.map((column) => ({ ...column })),
            correctMatrix: { ...question.correctMatrix },
            correctOptionIds: [...question.correctOptionIds],
            source: question.source ? { ...question.source } : null,
          }));
          this.moduleGenerationId = null;
          this.generationPourBanqueCours = false;
          this.editeurOuvert = true;
          this.quizSelectionne = null;
          this.message = 'Brouillon généré. Relisez et modifiez les questions avant de les enregistrer.';
          this.changeDetector.markForCheck();
        },
        error: (error) => {
          this.generationErreur =
            (error.name === 'TimeoutError' && 'La génération prend trop de temps.') ||
            error.error?.detail ||
            'Impossible de générer un QCM pour ce module.';
          this.changeDetector.markForCheck();
        },
      });
  }
  get nomQuizDuCours(): string {
    return nomQuizDuCours(this.coursContextuelTitre);
  }
  titreQuizParDefautDuCours(): string {
    return titreQuizParDefautDuCours(this.coursContextuelTitre, this.quizsDuCours());
  }
}
