import { EMPTY, catchError, concatMap, finalize, from, take, tap, timeout } from 'rxjs';
import type { AssessmentQuestionDraft, AssessmentQuestionType, Course, CourseModule, Quiz, QuizEditorSettings } from '../../../../services/api/api.services';
import { ManagerGlobalSaveAction } from '../../shared/manager-global-save-action';
import { QuizPageState } from './quiz-page-state';
import { TYPES_QUESTION_SUPPORTES } from './quiz-page.types';
import type { RetourSelectionApresCreation } from './quiz-page.types';
import { copierQuestionAvecIdentifiant, reconstruireQuestionsSelectionnees } from '../domain/quiz-question-copy';
import type { QuestionBanqueEntry } from '../domain/quiz-question-copy';
import type { QuizModuleBankGroup } from '../contextual-bank/quiz-contextual-bank.component';
import { estNomQuizDuCours, nomQuizDuCours, titreQuizParDefautDuCours } from '../domain/quiz-naming';
import { libelleReponseBrouillon as formaterReponseBrouillon } from '../domain/quiz-question-labels';
import { calculerRepartitionAleatoire, pointsAttribuesQuestion as calculerPointsAttribuesQuestion, repartitionAleatoireValide, totalPointsAttribues as calculerTotalPointsAttribues } from '../domain/quiz-scoring';
import { estBanqueDeQuestions as estUneBanqueDeQuestions, peutGererQuiz as quizPeutEtreGere } from '../list/quiz-list-display';

export abstract class QuizPageBankWorkflow extends QuizPageState {
  abstract ajouterQuestion(type?: AssessmentQuestionType): void;
  abstract ouvrirGenerationIA(module: CourseModule, pourBanqueCours?: boolean): void;
  abstract preparerBrouillon(apresSauvegarde?: () => void): void;
  abstract get nomQuizDuCours(): string;
  abstract titreQuizParDefautDuCours(): string;

  get editionBanqueQuestions(): boolean {
    return this.modePage === 'banque' && !!this.coursContextuelId;
  }
  get globalSaveAction(): ManagerGlobalSaveAction | null {
    if (!this.editeurOuvert && !this.quizCreationModuleId && !this.creationQuizCoursOuverte) {
      return null;
    }

    const enregistrerBanque =
      this.editeurOuvert &&
      this.editionBanqueQuestions &&
      !this.quizCreationModuleId &&
      !this.creationQuizCoursOuverte;
    const disabled = this.editeurOuvert
      ? this.sauvegardeEnCours ||
        !!this.erreurBareme ||
        (!enregistrerBanque && this.questions.length > 0 && !this.baremeValide)
      : this.sauvegardeEnCours || this.questions.length === 0 || !this.baremeValide;

    return {
      label: enregistrerBanque ? 'Enregistrer les questions' : 'Enregistrer le QCM',
      savingLabel: 'Enregistrement…',
      disabled,
      saving: this.sauvegardeEnCours,
    };
  }
  enregistrerGlobalement(): void {
    if (this.globalSaveAction?.disabled) return;
    this.preparerBrouillon();
  }
  get etapeProgressionQuiz(): number {
    if (this.quizCreationModuleId || this.creationQuizCoursOuverte) return 4;
    if (this.editeurOuvert && this.editionBanqueQuestions) return 2;
    if (this.editeurOuvert) return 3;
    if (this.quizProgressionTerminee) return 5;
    if (this.modePage === 'quiz') return 3;
    return 2;
  }
  get nombreQuestionsFiltres(): number {
    const quizs = this.coursContextuelId
      ? this.modePage === 'quiz'
        ? this.quizsDuCours()
        : this.banqueQuestionsParModule
          ? this.quizs.filter(
              (quiz) =>
                this.idCoursQuiz(quiz) === this.coursContextuelId &&
                this.idModuleQuiz(quiz) !== null,
            )
          : this.quizsBanqueDuCours()
      : this.quizs;
    return quizs.reduce((total, quiz) => total + quiz.questions.length, 0);
  }
  libelleBoutonCreationQuestions(module: CourseModule | null = null): string {
    const nombreQuestions = module
      ? this.nombreQuestionsDuModule(module.id)
      : this.nombreQuestionsFiltres;
    return nombreQuestions > 0 ? 'Ajouter des questions' : 'Créer des questions';
  }
  override chargerQuiz(): void {
    this.chargementQuiz = true;
    this.erreurChargement = '';
    this.quizFacade.getQuizzes().subscribe({
      next: (quizs) => {
        this.quizs = quizs;
        this.supprimerBrouillonsVides(quizs);
        this.changeDetector.markForCheck();
      },
      error: (error) => {
        this.erreurChargement =
          error.error?.detail ?? 'Impossible de charger les QCM enregistrés.';
        this.chargementQuiz = false;
        this.changeDetector.markForCheck();
      },
      complete: () => {
        this.chargementQuiz = false;
        this.ouvrirCreationQuizDemandee();
        this.changeDetector.markForCheck();
      },
    });
  }
  private supprimerBrouillonsVides(quizs: Quiz[]): void {
    const brouillonsVides = quizs.filter(
      (quiz) =>
        quiz.statut === 'BROUILLON' &&
        quiz.questions.length === 0 &&
        (!this.coursContextuelId || this.idCoursQuiz(quiz) === this.coursContextuelId),
    );
    if (!brouillonsVides.length) return;

    this.erreur = '';
    let supprimés = 0;
    const erreurs: string[] = [];
    from(brouillonsVides)
      .pipe(
        concatMap((quiz) =>
          this.quizFacade.delete(quiz.id).pipe(
            timeout({ first: 30_000 }),
            take(1),
            tap(() => {
              this.quizs = this.quizs.filter((item) => item.id !== quiz.id);
              supprimés += 1;
            }),
            catchError((error) => {
              erreurs.push(
                error.error?.detail ??
                  `Impossible de supprimer le brouillon vide « ${quiz.titre} ».`,
              );
              return EMPTY;
            }),
          ),
        ),
        finalize(() => {
          if (supprimés > 0) {
            this.message = `${supprimés} brouillon(s) vide(s) supprimé(s).`;
            this.quizsModifies.emit();
          }
          if (erreurs.length) this.erreur = erreurs.join(' ');
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe();
  }
  protected override ouvrirCreationQuizDemandee(): void {
    if (!this.creationQuizDemandee || this.chargementQuiz) return;
    if (this.modePage === 'quiz') {
      if (!this.questionsDisponiblesDuCours().length) {
        this.creationQuizDemandee = false;
        this.erreur = 'Aucune banque de questions n’est encore disponible pour ces consignes.';
        return;
      }
      this.creationQuizDemandee = false;
      this.ouvrirCreationQuizPourCours();
      return;
    }
    if (!this.banqueQuestionsParModule) {
      if (!this.questionsDisponiblesDuCours().length) {
        this.creationQuizDemandee = false;
        this.erreur = 'Aucune question n’est encore associée à ces consignes.';
        return;
      }
      this.creationQuizDemandee = false;
      this.ouvrirCreationQuizPourCours();
      return;
    }
    const module = this.coursModules.find((item) => this.nombreQuestionsDuModule(item.id) > 0);
    if (!module) {
      this.creationQuizDemandee = false;
      this.erreur = 'Aucune question n’est encore associée aux modules des consignes.';
      return;
    }
    this.creationQuizDemandee = false;
    this.ouvrirCreationQuizDepuisBanque(module.id);
  }
  nouveauQuiz(moduleId = ''): void {
    if (this.coursContextuelId && this.modePage === 'quiz') {
      this.ouvrirCreationQuizPourCours();
      return;
    }
    this.quizCreationModuleId = null;
    this.creationQuizCoursOuverte = false;
    this.quizProgressionTerminee = false;
    this.questionBanqueSelectionnees.clear();
    this.questionsHorsBanqueSelectionnees = [];
    this.editeurOuvert = true;
    this.erreur = '';
    this.erreurBareme = '';
    this.message = '';
    this.quizIdEnCours = null;
    const moduleIdBanque = this.banqueQuestionsParModule
      ? moduleId || this.coursModules[0]?.id || ''
      : '';
    this.quizSettings = {
      ...this.nouveauxParametresQuiz(),
      ...(this.coursContextuelId
        ? {
            title: moduleIdBanque
              ? `Banque · ${this.titreModule(moduleIdBanque)}`
              : this.banqueQuestionsParModule
                ? this.nomQuizDuCours
                : `Banque · ${this.coursContextuelTitre ?? 'Consignes'}`,
            description: this.titreIntroductionQuizInitial.trim(),
            courseId: this.coursContextuelId,
            moduleId: moduleIdBanque,
          }
        : {}),
    };
    this.questions = [];
    if (moduleIdBanque) {
      this.modulesOuverts.add(moduleIdBanque);
      this.ajouterQuestion();
      this.recalculerRepartitionAleatoire();
    }
  }
  demanderCreationQuiz(): void {
    this.demandeCreationQuizDepuisBanque.emit();
  }
  peutGererQuiz(quiz: Quiz): boolean {
    return quizPeutEtreGere(quiz);
  }
  private dateVersChampLocal(date: string | null | undefined): string {
    if (!date) return '';
    const parsed = new Date(date);
    if (!Number.isFinite(parsed.getTime())) return '';
    return this.versDateHeureLocale(parsed);
  }
  protected dateVersIsoUtc(date: string): string {
    if (!date) return '';
    const parsed = new Date(date);
    return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : date;
  }
  private versDateHeureLocale(date: Date): string {
    const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
    return localDate.toISOString().slice(0, 16);
  }
  selectionnerModeCreationQuestions(module: CourseModule | null, event: Event): void {
    const select = event.target as HTMLSelectElement;
    const mode = select.value;
    select.value = '';
    this.erreur = '';

    if (mode === 'manuelle') {
      this.nouveauQuiz(module?.id ?? '');
      return;
    }
    if (mode !== 'ia') return;

    const moduleSource = module ?? this.coursModules[0];
    if (!moduleSource) {
      this.erreur = 'Aucun module disponible pour générer des questions avec l’IA.';
      return;
    }
    this.ouvrirGenerationIA(moduleSource, !this.banqueQuestionsParModule);
  }
  basculerModule(moduleId: string): void {
    if (this.modulesOuverts.has(moduleId)) {
      this.modulesOuverts.delete(moduleId);
    } else {
      this.modulesOuverts.add(moduleId);
    }
  }
  moduleEstOuvert(moduleId: string): boolean {
    return this.modulesOuverts.has(moduleId);
  }
  quizsDuModule(moduleId: string): Quiz[] {
    return this.quizs.filter(
      (quiz) =>
        this.idModuleQuiz(quiz) === moduleId &&
        (!this.coursContextuelId || this.idCoursQuiz(quiz) === this.coursContextuelId),
    );
  }
  quizsDuCours(): Quiz[] {
    return this.quizs.filter(
      (quiz) =>
        this.idCoursQuiz(quiz) === this.coursContextuelId &&
        this.idModuleQuiz(quiz) === null &&
        !this.estBanqueCours(quiz),
    );
  }
  libelleBoutonSelectionQuestions(): string {
    return this.quizsDuCours().length > 0 ? 'Créer un QCM' : 'Sélectionner des questions';
  }
  quizsBanqueDuCours(): Quiz[] {
    return this.quizs.filter(
      (quiz) =>
        this.idCoursQuiz(quiz) === this.coursContextuelId &&
        (this.idModuleQuiz(quiz) !== null || this.estBanqueCours(quiz)),
    );
  }
  private estBanqueCours(quiz: Quiz): boolean {
    return (
      quiz.settings?.questionBank === true ||
      (this.idModuleQuiz(quiz) === null &&
        (this.estNomQuizDuCours(quiz.titre) || quiz.titre.startsWith('Banque · ')))
    );
  }
  estBanqueDeQuestions(quiz: Quiz): boolean {
    return estUneBanqueDeQuestions(quiz, this.coursContextuelTitre);
  }
  private estNomQuizDuCours(titre: string): boolean {
    return estNomQuizDuCours(titre, this.coursContextuelTitre);
  }
  protected idCoursQuiz(quiz: Quiz): string | null {
    return quiz.cours_id || quiz.settings?.courseId || null;
  }
  protected idModuleQuiz(quiz: Quiz): string | null {
    return quiz.module_id || quiz.settings?.moduleId || null;
  }
  nombreQuestionsDuModule(moduleId: string): number {
    return this.quizsDuModule(moduleId).reduce(
      (total, quiz) => total + quiz.questions.length,
      0,
    );
  }
  get banquesParModule(): QuizModuleBankGroup[] {
    return this.coursModules.map((module) => {
      const quizs = this.quizsDuModule(module.id);
      const nombreQuestions = quizs.reduce((total, quiz) => total + quiz.questions.length, 0);
      return {
        module,
        quizs,
        nombreQuestions,
        libelleCreationQuestions:
          nombreQuestions > 0 ? 'Ajouter des questions' : 'Créer des questions',
        ouvert: this.moduleEstOuvert(module.id),
      };
    });
  }
  titreModule(moduleId: string): string {
    return this.coursModules.find((module) => module.id === moduleId)?.titre ?? 'Module';
  }
  questionsDisponiblesDuModule(moduleId: string): QuestionBanqueEntry[] {
    return this.quizsDuModule(moduleId).flatMap((quiz) => {
      const questions = this.quizFacade.toDraftQuestions(quiz, TYPES_QUESTION_SUPPORTES);
      return questions?.map((question) => ({
        key: `${quiz.id}:${question.id}`,
        question,
      })) ?? [];
    });
  }
  questionsDisponiblesDuCours(): QuestionBanqueEntry[] {
    if (!this.banqueQuestionsParModule) {
      return this.quizsBanqueDuCours().flatMap((quiz) => {
        const questions = this.quizFacade.toDraftQuestions(quiz, TYPES_QUESTION_SUPPORTES);
        return questions?.map((question) => ({
          key: `${quiz.id}:${question.id}`,
          question,
        })) ?? [];
      });
    }
    const banqueDuCours = this.quizsBanqueDuCours()
      .filter((quiz) => this.idModuleQuiz(quiz) === null)
      .flatMap((quiz) => {
        const questions = this.quizFacade.toDraftQuestions(quiz, TYPES_QUESTION_SUPPORTES);
        return questions?.map((question) => ({
          key: `${quiz.id}:${question.id}`,
          question,
        })) ?? [];
      });
    const banquesDesModules = this.coursModules.flatMap((module) =>
      this.questionsDisponiblesDuModule(module.id).map((entry) => ({
        ...entry,
        moduleTitle: module.titre,
      })),
    );
    return [...banqueDuCours, ...banquesDesModules];
  }
  questionsDisponiblesPourQuiz(): QuestionBanqueEntry[] {
    if (this.creationQuizCoursOuverte) return this.questionsDisponiblesDuCours();
    return this.quizCreationModuleId
      ? this.questionsDisponiblesDuModule(this.quizCreationModuleId)
      : [];
  }
  libelleReponseBrouillon(question: AssessmentQuestionDraft): string {
    return formaterReponseBrouillon(question);
  }
  ouvrirCreationQuizDepuisBanque(moduleId: string): void {
    if (!this.nombreQuestionsDuModule(moduleId)) return;
    this.quizProgressionTerminee = false;
    this.quizCreationModuleId = moduleId;
    this.creationQuizCoursOuverte = false;
    this.questionBanqueSelectionnees.clear();
    this.questionsHorsBanqueSelectionnees = [];
    this.quizIdEnCours = null;
    this.editeurOuvert = false;
    this.erreur = '';
    this.erreurBareme = '';
    this.message = '';
    this.questions = [];
    this.quizSettings = {
      ...this.nouveauxParametresQuiz(),
      title: `QCM · ${this.titreModule(moduleId)}`,
      courseId: this.coursContextuelId ?? '',
      moduleId,
    };
  }
  protected retournerALaSelectionApresCreation(
    quizEnregistre: Quiz,
    retour: RetourSelectionApresCreation,
    questionNouvelle: AssessmentQuestionDraft | null,
  ): void {
    this.modePage = 'quiz';
    this.creationQuizCoursOuverte = retour.creationQuizCoursOuverte;
    this.quizCreationModuleId = retour.creationQuizCoursOuverte ? null : retour.quizCreationModuleId;
    this.quizSettings = {
      ...retour.settings,
      questionPoints: { ...retour.settings.questionPoints },
    };
    this.editionTitreQuizOuverte = retour.editionTitre;
    this.quizIdEnCours = retour.quizId;
    this.questionBanqueSelectionnees = new Map(
      [...retour.questionsSelectionnees].map(([key, question]) => [
        key,
        this.copierQuestionPourQuiz(question),
      ]),
    );
    this.questionsHorsBanqueSelectionnees = [];

    const questionsSauvegardees = this.quizFacade.toDraftQuestions(
      quizEnregistre,
      TYPES_QUESTION_SUPPORTES,
    );
    const questionsSauvegardeesDisponibles = questionsSauvegardees ?? [];
    let entryNouvelle: QuestionBanqueEntry | undefined;
    if (questionNouvelle) {
      entryNouvelle = this.questionsDisponiblesPourQuiz().find((entry) =>
        entry.question.title.trim() === questionNouvelle.title.trim(),
      );
    }
    if (!entryNouvelle && questionsSauvegardeesDisponibles.length) {
      entryNouvelle = this.questionsDisponiblesPourQuiz().find((entry) =>
        entry.question.id ===
        questionsSauvegardeesDisponibles[questionsSauvegardeesDisponibles.length - 1].id,
      );
    }
    if (!entryNouvelle) {
      entryNouvelle = this.questionsDisponiblesPourQuiz().find((entry) =>
        entry.question.title.trim() === questionNouvelle?.title.trim(),
      );
    }
    if (entryNouvelle) {
      this.questionBanqueSelectionnees.set(
        entryNouvelle.key,
        this.copierQuestionPourQuiz(entryNouvelle.question),
      );
      this.quizSettings.scoreMode = 'RANDOM';
    }

    const availableEntries = this.creationQuizCoursOuverte
      ? this.questionsDisponiblesDuCours()
      : this.quizCreationModuleId
        ? this.questionsDisponiblesDuModule(this.quizCreationModuleId)
        : [];
    this.questions = reconstruireQuestionsSelectionnees(
      availableEntries,
      this.questionBanqueSelectionnees,
    );
    this.recalculerRepartitionAleatoire();
    this.message = 'Nouvelle question enregistrée et automatiquement sélectionnée.';
  }
  private ouvrirCreationQuizPourCours(): void {
    if (!this.coursContextuelId || !this.questionsDisponiblesDuCours().length) return;
    this.quizProgressionTerminee = false;
    this.quizCreationModuleId = null;
    this.creationQuizCoursOuverte = true;
    this.questionBanqueSelectionnees.clear();
    this.questionsHorsBanqueSelectionnees = [];
    this.quizIdEnCours = null;
    this.quizSelectionne = null;
    this.editeurOuvert = false;
    this.editionTitreQuizOuverte = false;
    this.erreur = '';
    this.erreurBareme = '';
    this.message = '';
    this.questions = [];
    this.quizSettings = {
      ...this.nouveauxParametresQuiz(),
      title: this.titreQuizInitial.trim() || this.titreQuizParDefautDuCours(),
      description: this.titreIntroductionQuizInitial.trim(),
      courseId: this.coursContextuelId,
      moduleId: '',
    };
  }
  fermerCreationQuizDepuisBanque(): void {
    this.quizCreationModuleId = null;
    this.creationQuizCoursOuverte = false;
    this.editionTitreQuizOuverte = false;
    this.questionBanqueSelectionnees.clear();
    this.questionsHorsBanqueSelectionnees = [];
    this.questions = [];
    this.erreur = '';
    this.erreurBareme = '';
  }
  allerALaBanqueQuestions(): void {
    this.retourSelectionApresCreation = {
      quizId: this.quizIdEnCours,
      settings: {
        ...this.quizSettings,
        questionPoints: { ...this.quizSettings.questionPoints },
      },
      editionTitre: this.editionTitreQuizOuverte,
      creationQuizCoursOuverte: this.creationQuizCoursOuverte,
      quizCreationModuleId: this.quizCreationModuleId,
      questionsSelectionnees: new Map(
        [...this.questionBanqueSelectionnees].map(([key, question]) => [
          key,
          this.copierQuestionPourQuiz(question),
        ]),
      ),
      questionNouvelle: null,
    };
    if (this.questions.length) {
      this.preparerBrouillon(() => this.ouvrirFormulaireNouvelleQuestionBanque());
      return;
    }
    this.ouvrirFormulaireNouvelleQuestionBanque();
  }
  selectionnerQuestionsDuQcm(): void {
    if (!this.coursContextuelId || !this.quizIdEnCours || !this.questions.length) return;

    this.preparerBrouillon(() => {
      const entreesDisponibles = this.questionsDisponiblesDuCours();
      const entreesSelectionnees = new Map<string, AssessmentQuestionDraft>();
      const questionsHorsBanque: AssessmentQuestionDraft[] = [];
      const clesUtilisees = new Set<string>();

      for (const question of this.questions) {
        const titre = question.title.trim().toLocaleLowerCase('fr');
        const entree =
          entreesDisponibles.find(
            (item) => !clesUtilisees.has(item.key) && item.question.id === question.id,
          ) ??
          entreesDisponibles.find(
            (item) =>
              !clesUtilisees.has(item.key) &&
              item.question.title.trim().toLocaleLowerCase('fr') === titre,
          );
        if (entree) {
          clesUtilisees.add(entree.key);
          entreesSelectionnees.set(entree.key, this.copierQuestionPourQuiz(question));
        } else {
          questionsHorsBanque.push(question);
        }
      }

      this.modePage = 'quiz';
      this.creationQuizCoursOuverte = true;
      this.quizCreationModuleId = null;
      this.questionBanqueSelectionnees = entreesSelectionnees;
      this.questionsHorsBanqueSelectionnees = questionsHorsBanque;
      this.editeurOuvert = false;
      this.erreur = '';
      this.message = '';
      this.quizProgressionTerminee = false;
      this.actualiserQuestionsDepuisBanque(entreesDisponibles);
    });
  }
  private ouvrirFormulaireNouvelleQuestionBanque(): void {
    this.quizCreationModuleId = null;
    this.creationQuizCoursOuverte = false;
    this.questionBanqueSelectionnees.clear();
    this.questionsHorsBanqueSelectionnees = [];
    this.quizSelectionne = null;
    this.erreur = '';
    this.erreurBareme = '';
    this.modePage = 'banque';
    this.banqueQuestionsDemandee.emit();
    const moduleId = this.banqueQuestionsParModule ? this.coursModules[0]?.id ?? '' : '';
    this.nouveauQuiz(moduleId);
    if (!this.questions.length) {
      this.ajouterQuestion();
      this.recalculerRepartitionAleatoire();
    }
    setTimeout(() => {
      if (this.editeurOuvert && this.modePage === 'banque') {
        this.quizEditor?.focusDernierEnonce();
      }
    });
  }
  basculerQuestionBanque(entry: QuestionBanqueEntry, checked: boolean): void {
    if (checked && !this.questionBanqueSelectionnees.has(entry.key)) {
      this.questionBanqueSelectionnees.set(entry.key, this.copierQuestionPourQuiz(entry.question));
    } else if (!checked) {
      this.questionBanqueSelectionnees.delete(entry.key);
    }

    const availableEntries = this.creationQuizCoursOuverte
      ? this.questionsDisponiblesDuCours()
      : this.quizCreationModuleId
        ? this.questionsDisponiblesDuModule(this.quizCreationModuleId)
        : [];
    this.actualiserQuestionsDepuisBanque(availableEntries);
  }
  toutesQuestionsBanqueSelectionnees(): boolean {
    const entries = this.questionsDisponiblesPourQuiz();
    return entries.length > 0 && entries.every((entry) => this.questionBanqueSelectionnees.has(entry.key));
  }
  selectionPartielleQuestionsBanque(): boolean {
    const entries = this.questionsDisponiblesPourQuiz();
    const nombreSelectionne = entries.filter((entry) =>
      this.questionBanqueSelectionnees.has(entry.key),
    ).length;
    return nombreSelectionne > 0 && nombreSelectionne < entries.length;
  }
  basculerToutesQuestionsBanque(checked: boolean): void {
    const entries = this.questionsDisponiblesPourQuiz();
    for (const entry of entries) {
      if (checked) {
        if (!this.questionBanqueSelectionnees.has(entry.key)) {
          this.questionBanqueSelectionnees.set(
            entry.key,
            this.copierQuestionPourQuiz(entry.question),
          );
        }
      } else {
        this.questionBanqueSelectionnees.delete(entry.key);
      }
    }
    this.actualiserQuestionsDepuisBanque(entries);
  }
  private actualiserQuestionsDepuisBanque(availableEntries: QuestionBanqueEntry[]): void {
    this.questions = reconstruireQuestionsSelectionnees(
      availableEntries,
      this.questionBanqueSelectionnees,
    );
    this.questions = [...this.questions, ...this.questionsHorsBanqueSelectionnees];
    this.recalculerRepartitionAleatoire();
  }
  recalculerRepartitionAleatoire(): void {
    if (this.quizSettings.scoreMode !== 'RANDOM') return;
    const repartition = calculerRepartitionAleatoire(
      this.questions,
      Number(this.quizSettings.maxScore ?? 20),
    );
    if (repartition === null) return;
    this.quizSettings.questionPoints = repartition;
    this.verifierTotalBareme();
  }
  pointsAttribuesQuestion(question: AssessmentQuestionDraft): number {
    return calculerPointsAttribuesQuestion(
      question,
      this.quizSettings.questionPoints,
      this.quizSettings.scoreMode === 'RANDOM',
    );
  }
  totalPointsAttribues(): number {
    return calculerTotalPointsAttribues(
      this.questions,
      this.quizSettings.questionPoints,
      this.quizSettings.scoreMode === 'RANDOM',
    );
  }
  get baremeValide(): boolean {
    if (this.editionBanqueQuestions && !this.quizCreationModuleId && !this.creationQuizCoursOuverte) {
      return true;
    }
    if (this.erreurBareme) return false;
    if (!this.questions.length) return false;
    const maxScore = Number(this.quizSettings.maxScore ?? 20);
    if (!Number.isFinite(maxScore) || maxScore <= 0) return false;
    if (!this.noteSeuilAccepteValide) return false;
    if (Math.abs(this.totalPointsAttribues() - maxScore) > 0.001) return false;
    return this.quizSettings.scoreMode !== 'RANDOM' || this.repartitionAleatoireValide();
  }
  private get noteSeuilAccepteValide(): boolean {
    const passingScore = this.quizSettings.passingScore;
    const maxScore = Number(this.quizSettings.maxScore ?? 20);
    return (
      typeof passingScore === 'number' &&
      Number.isFinite(passingScore) &&
      passingScore >= 0 &&
      passingScore <= maxScore &&
      Math.abs(passingScore * 100 - Math.round(passingScore * 100)) <= 0.000001
    );
  }
  mettreAJourNoteMaximale(): void {
    this.erreurBareme = '';
    this.recalculerRepartitionAleatoire();
    this.verifierTotalBareme();
  }
  mettreAJourNoteSeuilAccepte(): void {
    this.erreur = '';
    this.verifierTotalBareme();
  }
  mettreAJourPointsQuestion(question: AssessmentQuestionDraft, points: number): void {
    if (!Number.isFinite(points)) return;
    const questionActuelle = this.questions.find((current) => current.id === question.id);
    if (!questionActuelle) return;
    const maxScore = Number(this.quizSettings.maxScore ?? 20);
    if (points < 0.01 || points > maxScore) {
      this.erreurBareme = `Les points d’une question doivent être compris entre 0,01 et la note maximale configurée (${maxScore.toLocaleString('fr-FR')}).`;
      return;
    }
    if (this.quizSettings.scoreMode === 'RANDOM') {
      this.questions = this.questions.map((current) => ({
        ...current,
        points: this.pointsAttribuesQuestion(current),
      }));
      this.quizSettings.scoreMode = 'CUSTOM';
      delete this.quizSettings.questionPoints;
      this.quizSettings = { ...this.quizSettings };
    }
    this.questions = this.questions.map((current) =>
      current.id === question.id ? { ...current, points } : current,
    );
    const pointsParQuestion = new Map(
      this.questions.map((current) => [current.id, current.points]),
    );
    const memoriserPoints = (selectedQuestion: AssessmentQuestionDraft) => {
      const pointsSelectionnes = pointsParQuestion.get(selectedQuestion.id);
      return pointsSelectionnes === undefined
        ? selectedQuestion
        : { ...selectedQuestion, points: pointsSelectionnes };
    };
    this.questionBanqueSelectionnees = new Map(
      [...this.questionBanqueSelectionnees].map(([key, selectedQuestion]) => [
        key,
        memoriserPoints(selectedQuestion),
      ]),
    );
    this.questionsHorsBanqueSelectionnees =
      this.questionsHorsBanqueSelectionnees.map(memoriserPoints);
    this.verifierTotalBareme();
  }
  maxPointsQuestion(question: AssessmentQuestionDraft): number {
    const maxScore = Number(this.quizSettings.maxScore ?? 20);
    const totalAutresQuestions = this.totalPointsAttribues() - this.pointsAttribuesQuestion(question);
    return Math.max(0.01, maxScore - totalAutresQuestions);
  }
  protected verifierTotalBareme(): void {
    if (!this.noteSeuilAccepteValide) {
      this.erreurBareme =
        'La note seuil accepté doit être comprise entre 0 et la note maximale, avec au plus deux décimales.';
      return;
    }
    if (!this.questions.length) {
      this.erreurBareme = '';
      return;
    }
    const maxScore = Number(this.quizSettings.maxScore ?? 20);
    const totalPoints = this.totalPointsAttribues();
    if (!Number.isFinite(maxScore) || Math.abs(totalPoints - maxScore) <= 0.001) {
      this.erreurBareme = '';
    } else if (totalPoints > maxScore) {
      this.erreurBareme = `Le total des points (${totalPoints.toLocaleString('fr-FR')}) dépasse la note maximale configurée (${maxScore.toLocaleString('fr-FR')}). Réduisez les points d’une question ou augmentez la note maximale.`;
    } else {
      this.erreurBareme = `Le total attribué aux questions (${totalPoints.toLocaleString('fr-FR')}) doit être égal à la note maximale configurée (${maxScore.toLocaleString('fr-FR')}). Ajustez les points des questions.`;
    }
  }
  protected repartitionAleatoireValide(): boolean {
    return repartitionAleatoireValide(
      this.questions,
      this.quizSettings.questionPoints,
      Number(this.quizSettings.maxScore ?? 20),
    );
  }
  protected copierQuestionPourQuiz(question: AssessmentQuestionDraft): AssessmentQuestionDraft {
    return copierQuestionAvecIdentifiant(question, this.nouvelIdentifiant('question'));
  }
  private nouvelIdentifiant(prefix: string): string {
    return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`;
  }
}
