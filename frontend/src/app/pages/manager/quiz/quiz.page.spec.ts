import '@angular/compiler';
import { ChangeDetectorRef, SimpleChange, SimpleChanges } from '@angular/core';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiService,
  AssessmentQuestionDraft,
  CourseModule,
  Quiz,
} from '../../../services/api/api.services';
import { AssessmentQuestionEditorService } from '../shared/assessment-question-editor.service';
import { QuizFacade } from './quiz.facade';
import { QuizPage } from './quiz.page';

describe('QuizPage', () => {
  let component: QuizPage;
  let quiz: Quiz;
  let markForCheck: ReturnType<typeof vi.fn>;
  let detectChanges: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    quiz = {
      id: 'quiz-module-1',
      titre: 'Évaluation du module',
      description: '',
      cours_id: 'course-1',
      module_id: 'module-1',
      questions: Array.from({ length: 10 }, (_, index) => ({
        id: `question-${index + 1}`,
        enonce: `Question numéro ${index + 1}`,
        type_question: 'QCM',
        propositions: [`Choix ${index + 1}A`, `Choix ${index + 1}B`],
        points: 1,
      })),
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'BROUILLON',
      cree_par: 'manager-1',
      cree_le: '2026-10-23T00:00:00Z',
    };
    const api = {
      getCourses: vi.fn(() => of([])),
      getProcessus: vi.fn(() => of([])),
      getQuizGenerationConfig: vi.fn(() =>
        of({ provider: 'Groq', model: 'openai/gpt-oss-120b' }),
      ),
      getQuizzes: vi.fn(() => of([quiz])),
    };
    markForCheck = vi.fn();
    detectChanges = vi.fn();
    component = new QuizPage(
      new QuizFacade(api as unknown as ApiService),
      new AssessmentQuestionEditorService(),
      { markForCheck, detectChanges } as unknown as ChangeDetectorRef,
    );
  });

  it('propose seulement les types de questions courants et explicites', () => {
    expect(component.typesQuestion.map((type) => type.value)).toEqual([
      'SINGLE_CHOICE',
      'MULTIPLE_CHOICE',
      'TRUE_FALSE',
      'FILL_IN_THE_BLANK',
      'SHORT_TEXT',
      'LONG_TEXT',
    ]);
    expect(component.typesQuestion.find((type) => type.value === 'LONG_TEXT')?.label)
      .toBe('Réponse longue');
  });

  it('émet une demande de création de quiz', () => {
    const demandeCreationQuizDepuisBanque = vi.fn();
    component.demandeCreationQuizDepuisBanque.subscribe(demandeCreationQuizDepuisBanque);

    component.demanderCreationQuiz();

    expect(demandeCreationQuizDepuisBanque).toHaveBeenCalledOnce();
  });

  it('expose et déclenche l’enregistrement global de la banque de questions', () => {
    component.coursContextuelId = 'course-1';
    component.modePage = 'banque';
    component.editeurOuvert = true;
    const enregistrer = vi.spyOn(component, 'preparerBrouillon');

    expect(component.globalSaveAction).toMatchObject({
      label: 'Enregistrer les questions',
      disabled: false,
    });

    component.enregistrerGlobalement();

    expect(enregistrer).toHaveBeenCalledOnce();
  });

  it('présente l’action globale de sauvegarde lors de la création du QCM', () => {
    component.creationQuizCoursOuverte = true;

    expect(component.globalSaveAction?.label).toBe('Enregistrer le QCM');
  });

  it('émet une demande de planification pour le quiz sélectionné', () => {
    const demandePlanification = vi.fn();
    component.planificationQuizDemandee.subscribe(demandePlanification);

    component.demanderPlanificationQuiz(quiz);

    expect(demandePlanification).toHaveBeenCalledWith(quiz);
  });

  it('émet une demande d’export détaillé pour le QCM sélectionné', () => {
    const demandeExport = vi.fn();
    component.exportDetailQcmDemandee.subscribe(demandeExport);

    component.demanderExportDetailQcm(quiz);

    expect(demandeExport).toHaveBeenCalledWith(quiz);
  });

  it('inclut la création du cours dans la progression du QCM', () => {
    expect(component.etapesProgressionQuiz).toEqual([
      'Créer des consignes',
      'Banque de questions',
      'Créer un QCM ',
      'Sélection des questions',
      'Planification',
    ]);
    expect(component.etapeProgressionQuiz).toBe(2);

    component.modePage = 'quiz';
    expect(component.etapeProgressionQuiz).toBe(3);
  });

  it('confirme la publication du QCM et du cours associé', () => {
    const published = { ...quiz, statut: 'PUBLIE' as const };
    vi.spyOn((component as any).quizFacade, 'publish').mockReturnValue(of(published));
    component.coursContextuelId = 'course-1';
    component.coursContextuelTitre = 'Cours de sécurité';
    const quizsModifies = vi.fn();
    component.quizsModifies.subscribe(quizsModifies);

    component.publierQuiz(quiz);

    expect(component.quizPublieConfirmation).toEqual({
      titre: published.titre,
      coursTitre: 'Cours de sécurité',
    });
    expect(quizsModifies).toHaveBeenCalledOnce();
    component.fermerConfirmationPublication();
    expect(component.quizPublieConfirmation).toBeNull();
  });

  it('propose le cours source et les autres cours du même périmètre PLPF', () => {
    const course = (
      id: string,
      processus_id: string,
      ligne_id: string | null,
      plan_id: string | null,
      fonction_id: string | null,
    ) => ({
      id,
      titre: id,
      processus_id,
      ligne_id,
      plan_id,
      fonction_id,
      statut: 'VALIDE_N1',
      cree_par: 'manager-1',
      cree_le: '2026-10-23T00:00:00Z',
    });
    component.cours = [
      course('source', 'process-1', 'line-1', 'plan-1', 'function-1'),
      course('compatible', 'process-1', 'line-1', 'plan-1', 'function-1'),
      course('different-function', 'process-1', 'line-1', 'plan-1', 'function-2'),
    ];
    component.quizADupliquer = { ...quiz, cours_id: 'source' };

    expect(component.coursCompatiblesPourDuplication.map((item) => item.id)).toEqual([
      'source',
      'compatible',
    ]);
  });

  it('sélectionne automatiquement la nouvelle question lors du retour depuis la banque', () => {
    component.coursContextuelId = 'course-1';
    component.coursModules = [
      { id: 'module-1', cours_id: 'course-1', titre: 'Module 1', ordre: 1, lecons: [] },
    ];
    component.banqueQuestionsParModule = true;
    component.quizs = [quiz];

    const existingQuestion = quiz.questions[0] as unknown as AssessmentQuestionDraft;
    const newQuestion = {
      id: 'question-new',
      title: 'Nouvelle question',
      description: '',
      type: 'SINGLE_CHOICE',
      options: [{ id: 'option-new', label: 'Bonne réponse', score: 1 }],
      matrixRows: [],
      matrixColumns: [],
      correctMatrix: {},
      correctOptionIds: ['option-new'],
      correctAnswer: '',
      feedbackCorrect: '',
      feedbackIncorrect: '',
      minimum: null,
      maximum: null,
      points: 1,
    } as AssessmentQuestionDraft;
    const savedBank = {
      ...quiz,
      id: 'quiz-bank-new',
      titre: 'Banque · Module 1',
      settings: { questionBank: true, courseId: 'course-1', moduleId: 'module-1' },
      questions: [
        {
          id: 'question-new',
          title: 'Nouvelle question',
          enonce: 'Nouvelle question',
          type: 'SINGLE_CHOICE',
          type_question: 'SINGLE_CHOICE',
          propositions: ['Bonne réponse'],
          points: 1,
          options: [{ id: 'option-new', label: 'Bonne réponse', score: 1 }],
          correctOptionIds: ['option-new'],
        },
      ],
    } as Quiz;
    component.quizs = [savedBank, quiz];

    (component as any).retournerALaSelectionApresCreation(
      savedBank,
      {
        settings: component.quizSettings,
        editionTitre: false,
        creationQuizCoursOuverte: true,
        quizCreationModuleId: null,
        questionsSelectionnees: new Map([
          [`${quiz.id}:${existingQuestion.id}`, existingQuestion],
        ]),
        questionNouvelle: newQuestion,
      },
      newQuestion,
    );

    expect(component.modePage).toBe('quiz');
    expect(component.creationQuizCoursOuverte).toBe(true);
    expect(component.questionBanqueSelectionnees.has('quiz-bank-new:question-new')).toBe(true);
    expect(component.questions.map((question) => question.title)).toContain('Nouvelle question');
  });

  it('ouvre le sélecteur depuis la modification et sauvegarde sur le même QCM', () => {
    component.coursContextuelId = 'course-1';
    component.modePage = 'quiz';
    component.banqueQuestionsParModule = false;
    const bankQuestion = {
      id: 'bank-question',
      title: 'Question existante',
      enonce: 'Question existante',
      type: 'SHORT_TEXT',
      type_question: 'REPONSE_COURTE',
      propositions: [],
      points: 20,
      correctAnswer: 'Réponse',
      reponse_correcte: 'Réponse',
    };
    const bankQuiz = {
      ...quiz,
      id: 'bank-quiz',
      titre: 'Banque · Cours',
      cours_id: 'course-1',
      module_id: null,
      settings: { questionBank: true, courseId: 'course-1' },
      questions: [bankQuestion],
    } as Quiz;
    const targetQuiz = {
      ...quiz,
      id: 'target-quiz',
      cours_id: 'course-1',
      module_id: null,
      statut: 'BROUILLON',
      settings: {
        questionBank: false,
        courseId: 'course-1',
        scoreMode: 'CUSTOM',
        maxScore: 20,
      },
      questions: [
        {
          ...bankQuestion,
          id: 'qcm-copy-question',
        },
      ],
    } as Quiz;
    component.quizs = [bankQuiz, targetQuiz];
    component.modifierQuiz(targetQuiz);
    const save = vi
      .spyOn((component as any).quizFacade, 'save')
      .mockReturnValue(of(targetQuiz));

    component.traiterActionEditeur({ type: 'select-questions' });

    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0][0]).toBe(targetQuiz.id);
    expect(component.quizIdEnCours).toBe(targetQuiz.id);
    expect(component.creationQuizCoursOuverte).toBe(true);
    expect(component.questionBanqueSelectionnees.has('bank-quiz:bank-question')).toBe(true);
    expect(component.questions.map((question) => question.title)).toEqual(['Question existante']);

    component.preparerBrouillon();

    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls.map(([id]) => id)).toEqual([targetQuiz.id, targetQuiz.id]);
  });

  it('préremplit les retours manquants quand une banque de questions est modifiée', () => {
    const banque = {
      ...quiz,
      id: 'bank-quiz',
      titre: 'Banque · Cours',
      cours_id: 'course-1',
      module_id: null,
      statut: 'BROUILLON',
      settings: { questionBank: true, courseId: 'course-1' },
      questions: [{
        id: 'question-short-text',
        type: 'SHORT_TEXT',
        type_question: 'REPONSE_COURTE',
        title: 'Question courte',
        enonce: 'Question courte',
        propositions: [],
        points: 1,
        feedbackCorrect: '',
        feedbackIncorrect: '',
      }],
    } as Quiz;
    component.coursContextuelId = 'course-1';
    component.banqueQuestionsParModule = false;
    component.quizs = [banque];

    component.modifierQuiz(banque);

    expect(component.questions[0].feedbackCorrect).toBe('Votre réponse est correcte.');
    expect(component.questions[0].feedbackIncorrect).toBe(
      'Votre réponse ne correspond pas à la réponse attendue.',
    );
  });

  it('convertit le seuil historique en points lors de la modification d’un quiz', () => {
    const existingQuiz = {
      ...quiz,
      settings: {
        questionBank: false,
        maxScore: 12,
        passingGrade: 50,
      },
      questions: [
        {
          id: 'legacy-question',
          type: 'SHORT_TEXT',
          title: 'Question courte',
          description: '',
          required: true,
          points: 12,
          options: [],
          matrixRows: [],
          matrixColumns: [],
          correctOptionIds: [],
          correctAnswer: 'Réponse',
          feedbackCorrect: '',
          feedbackIncorrect: '',
          showIfQuestionId: '',
          showIfValue: '',
        },
      ],
    } as Quiz;

    component.modifierQuiz(existingQuiz);

    expect(component.quizSettings.passingScore).toBe(6);
  });

  it('recalcule le détecteur après la duplication et conserve les modifications successives', () => {
    const duplicatedQuestions = quiz.questions.slice(0, 5).map((question) => ({
      ...question,
      points: 4,
    }));
    const duplicatedQuiz: Quiz = {
      ...quiz,
      settings: {
        scoreMode: 'CUSTOM',
        maxScore: 20,
        passingScore: 10,
        questionPoints: Object.fromEntries(
          duplicatedQuestions.map((question) => [question.id!, 3.6]),
        ),
      },
      questions: duplicatedQuestions,
    };
    component.erreurBareme =
      'Le total attribué aux questions (18) doit être égal à la note maximale configurée (20).';

    component.modifierQuiz(duplicatedQuiz);

    expect(component.totalPointsAttribues()).toBe(20);
    expect(component.baremeValide).toBe(true);
    expect(component.erreurBareme).toBe('');

    component.mettreAJourPointsQuestion(component.questions[4], 6);
    expect(component.totalPointsAttribues()).toBe(22);
    expect(component.erreurBareme).toContain('(22)');

    component.mettreAJourPointsQuestion(component.questions[3], 2);
    expect(component.totalPointsAttribues()).toBe(20);
    expect(component.baremeValide).toBe(true);
    expect(component.erreurBareme).toBe('');
  });

  it('ouvre et focalise le formulaire de nouvelle question depuis la préparation du quiz', async () => {
    const banqueQuestionsDemandee = vi.fn();
    const focusDernierEnonce = vi.fn();
    component.banqueQuestionsDemandee.subscribe(banqueQuestionsDemandee);
    component.coursContextuelId = 'course-1';
    component.coursModules = [
      { id: 'module-1', cours_id: 'course-1', titre: 'Module 1', ordre: 1, lecons: [] },
    ];
    component.modePage = 'quiz';
    component.quizCreationModuleId = 'module-1';
    component.creationQuizCoursOuverte = true;
    component.questionBanqueSelectionnees.set('entry-1', { id: 'question-1' } as AssessmentQuestionDraft);
    (component as any).quizEditor = { focusDernierEnonce };

    component.allerALaBanqueQuestions();
    await vi.waitFor(() => expect(focusDernierEnonce).toHaveBeenCalledOnce());

    expect(banqueQuestionsDemandee).toHaveBeenCalledOnce();
    expect(component.quizCreationModuleId).toBeNull();
    expect(component.creationQuizCoursOuverte).toBe(false);
    expect(component.modePage).toBe('banque');
    expect(component.editeurOuvert).toBe(true);
    expect(component.questions).toHaveLength(1);
    expect(component.questionBanqueSelectionnees.size).toBe(0);
  });

  it('sauvegarde le quiz sélectionné avant d’ouvrir et focaliser le formulaire', async () => {
    component.coursContextuelId = 'course-1';
    component.coursContextuelTitre = 'Cours de test';
    component.coursModules = [
      { id: 'module-1', cours_id: 'course-1', titre: 'Module 1', ordre: 1, lecons: [] },
    ];
    component.modePage = 'quiz';
    component.creationQuizCoursOuverte = true;
    component.quizSettings = {
      ...component.quizSettings,
      title: 'Quiz du cours',
      courseId: 'course-1',
      moduleId: '',
      scoreMode: 'CUSTOM',
      maxScore: 20,
    };
    component.questions = [
      {
        id: 'selected-question',
        type: 'SHORT_TEXT',
        title: 'Question sélectionnée',
        description: '',
        required: true,
        points: 20,
        options: [],
        matrixRows: [],
        matrixColumns: [],
        correctMatrix: {},
        correctOptionIds: [],
        correctAnswer: 'Réponse',
        feedbackCorrect: '',
        feedbackIncorrect: '',
        showIfQuestionId: '',
        showIfValue: '',
        source: null,
      },
    ];
    const savedQuiz = { ...quiz, id: 'saved-quiz', statut: 'VALIDE_N1' };
    const save = vi
      .spyOn((component as any).quizFacade, 'save')
      .mockReturnValue(of(savedQuiz));
    const banqueQuestionsDemandee = vi.fn();
    const focusDernierEnonce = vi.fn();
    component.banqueQuestionsDemandee.subscribe(banqueQuestionsDemandee);
    (component as any).quizEditor = { focusDernierEnonce };

    component.allerALaBanqueQuestions();
    await vi.waitFor(() => expect(focusDernierEnonce).toHaveBeenCalledOnce());

    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0][0]).toBeNull();
    expect(save.mock.calls[0][1].questions).toHaveLength(1);
    expect((component as any).retourSelectionApresCreation.quizId).toBe(savedQuiz.id);
    expect(banqueQuestionsDemandee).toHaveBeenCalledOnce();
    expect(component.modePage).toBe('banque');
    expect(component.editeurOuvert).toBe(true);
    expect(component.questions).toHaveLength(1);
    expect(component.quizIdEnCours).toBeNull();
  });

  it('autorise modifier et supprimer les quiz validés mais pas les quiz publiés', () => {
    const valide = { ...quiz, statut: 'VALIDE_N1' };
    const publie = { ...quiz, statut: 'PUBLIE' };

    expect(component.peutGererQuiz(valide)).toBe(true);
    expect(component.peutGererQuiz(publie)).toBe(false);
  });

  it('demande confirmation avant de dépublier le QCM', () => {
    const publie = { ...quiz, statut: 'PUBLIE' };
    const depublie = { ...publie, statut: 'VALIDE_N1' };
    component.quizs = [publie];
    const unpublish = vi
      .spyOn((component as any).quizFacade, 'unpublish')
      .mockReturnValue(of(depublie));
    const quizsModifies = vi.fn();
    component.quizsModifies.subscribe(quizsModifies);

    component.depublierQuiz(publie);

    expect(component.quizADepublier).toEqual(publie);
    expect(unpublish).not.toHaveBeenCalled();

    component.confirmerDepublicationQuiz();

    expect(unpublish).toHaveBeenCalledWith(publie.id);
    expect(component.quizs[0].statut).toBe('VALIDE_N1');
    expect(component.message).toContain('s’il ne reste aucun autre QCM publié');
    expect(quizsModifies).toHaveBeenCalledOnce();
  });

  it('demande confirmation avant de supprimer une question de la banque', () => {
    markForCheck.mockClear();
    component.modePage = 'banque';
    component.coursContextuelId = 'course-1';
    component.questions = [{
      id: 'question-bank-1',
      type: 'SINGLE_CHOICE',
      title: 'Question à supprimer',
      description: '',
      required: true,
      points: 1,
      options: [],
      imageUrl: null,
      formFields: [],
      matrixRows: [],
      matrixColumns: [],
      correctOptionIds: [],
      correctAnswer: '',
      feedbackCorrect: '',
      feedbackIncorrect: '',
      showIfQuestionId: '',
      showIfValue: '',
    }];

    component.traiterActionEditeur({ type: 'delete-question', index: 0 });

    expect(component.questionSuppressionEnAttente).toBe(0);
    expect(markForCheck).toHaveBeenCalledOnce();
    expect(component.questions).toHaveLength(1);
    expect(component.messageSuppressionQuestion).toContain('Question à supprimer');

    component.annulerSuppressionQuestion();
    expect(component.questions).toHaveLength(1);

    markForCheck.mockClear();
    component.traiterActionEditeur({ type: 'delete-question', index: 0 });
    expect(markForCheck).toHaveBeenCalledOnce();
    markForCheck.mockClear();
    const questionsAvantSuppression = component.questions;
    component.confirmerSuppressionQuestion();

    expect(component.questionSuppressionEnAttente).toBeNull();
    expect(component.questions).toHaveLength(0);
    expect(component.questions).not.toBe(questionsAvantSuppression);
    expect(detectChanges).toHaveBeenCalledOnce();
  });

  it('marque la vue après une demande de suppression dans un QCM', () => {
    markForCheck.mockClear();
    component.modePage = 'quiz';
    component.questions = [new AssessmentQuestionEditorService().createQuestion()];

    component.traiterActionEditeur({ type: 'delete-question', index: 0 });

    expect(component.actionSuppressionEnAttente).toEqual({
      type: 'delete-question',
      index: 0,
    });
    expect(markForCheck).toHaveBeenCalledOnce();

    detectChanges.mockClear();
    component.confirmerSuppressionAction();

    expect(component.questions).toHaveLength(0);
    expect(component.actionSuppressionEnAttente).toBeNull();
    expect(detectChanges).toHaveBeenCalledOnce();
  });

  it('répartit le total aléatoire de manière équilibrée entre les questions', () => {
    component.quizSettings.scoreMode = 'RANDOM';
    component.quizSettings.maxScore = 20;
    component.questions = Array.from({ length: 3 }, (_, index) => ({
      id: `question-${index + 1}`,
      type: 'SINGLE_CHOICE',
      title: `Question ${index + 1}`,
      description: '',
      required: true,
      points: 1,
      options: [],
      imageUrl: null,
      formFields: [],
      matrixRows: [],
      matrixColumns: [],
      correctMatrix: {},
      correctOptionIds: [],
      correctAnswer: '',
      feedbackCorrect: '',
      feedbackIncorrect: '',
      showIfQuestionId: '',
      showIfValue: '',
    }));

    component.recalculerRepartitionAleatoire();

    const points = Object.values(component.quizSettings.questionPoints ?? {});
    expect(points).toHaveLength(3);
    expect(points.reduce((sum, value) => sum + value, 0)).toBeCloseTo(20, 2);
    expect(Math.max(...points) - Math.min(...points)).toBeLessThanOrEqual(0.01);
  });

  it('répartit à nouveau les points après avoir tout décoché puis recoché', () => {
    component.coursContextuelId = 'course-1';
    component.coursModules = [
      { id: 'module-1', cours_id: 'course-1', titre: 'Module 1', ordre: 1, lecons: [] },
    ];
    component.quizs = [quiz];
    component.ouvrirCreationQuizDepuisBanque('module-1');
    const entries = component.questionsDisponiblesDuModule('module-1').slice(0, 3);

    entries.forEach((entry) => component.basculerQuestionBanque(entry, true));
    const anciensIds = component.questions.map((question) => question.id);
    expect(component.totalPointsAttribues()).toBeCloseTo(20, 2);

    entries.forEach((entry) => component.basculerQuestionBanque(entry, false));
    expect(component.questions).toHaveLength(0);
    expect(component.quizSettings.questionPoints).toEqual({});

    entries.forEach((entry) => component.basculerQuestionBanque(entry, true));
    const nouveauxIds = component.questions.map((question) => question.id);
    const points = Object.values(component.quizSettings.questionPoints ?? {});

    expect(nouveauxIds.every((id) => !anciensIds.includes(id))).toBe(true);
    expect(Object.keys(component.quizSettings.questionPoints ?? {})).toEqual(nouveauxIds);
    expect(points.reduce((sum, value) => sum + value, 0)).toBeCloseTo(20, 2);
    expect(Math.max(...points) - Math.min(...points)).toBeLessThanOrEqual(0.01);
  });

  it('utilise la répartition aléatoire par défaut et conserve les points ajustés par question', () => {
    expect(component.quizSettings.scoreMode).toBe('RANDOM');
    const questions = [
      { id: 'q1', points: 1 } as AssessmentQuestionDraft,
      { id: 'q2', points: 1 } as AssessmentQuestionDraft,
    ];
    component.questions = questions;
    component.questionBanqueSelectionnees = new Map(
      questions.map((question) => [question.id, { ...question }]),
    );
    component.recalculerRepartitionAleatoire();
    const pointsInitiaux = component.questions.map((question) =>
      component.pointsAttribuesQuestion(question),
    );

    component.mettreAJourPointsQuestion(questions[0], 7);

    expect(component.quizSettings.scoreMode).toBe('CUSTOM');
    expect(component.quizSettings.questionPoints).toBeUndefined();
    expect(component.questions.map((question) => question.points)).toEqual([7, pointsInitiaux[1]]);
    expect([...component.questionBanqueSelectionnees.values()].map((question) => question.points))
      .toEqual([7, pointsInitiaux[1]]);

    component.mettreAJourPointsQuestion(questions[0], 8);

    expect(component.totalPointsAttribues()).toBe(8 + pointsInitiaux[1]);
    expect([...component.questionBanqueSelectionnees.values()].map((question) => question.points))
      .toEqual([8, pointsInitiaux[1]]);
  });

  it('conserve les modifications intermédiaires au-dessus du total et affiche une alerte', () => {
    component.quizSettings.scoreMode = 'CUSTOM';
    component.quizSettings.maxScore = 5;
    component.quizSettings.passingScore = 5;
    component.questions = [
      { id: 'q1', points: 2 } as AssessmentQuestionDraft,
      { id: 'q2', points: 2 } as AssessmentQuestionDraft,
    ];

    component.mettreAJourPointsQuestion(component.questions[0], 4);

    expect(component.questions[0].points).toBe(4);
    expect(component.totalPointsAttribues()).toBe(6);
    expect(component.baremeValide).toBe(false);
    expect(component.erreurBareme).toContain('dépasse la note maximale configurée');

    component.mettreAJourPointsQuestion(component.questions[1], 1);

    expect(component.totalPointsAttribues()).toBe(5);
    expect(component.baremeValide).toBe(true);
    expect(component.erreurBareme).toBe('');
  });

  it('refuse une valeur de question supérieure à la note maximale', () => {
    component.quizSettings.scoreMode = 'RANDOM';
    component.quizSettings.maxScore = 20;
    component.questions = [
      { id: 'q1', points: 1 } as AssessmentQuestionDraft,
      { id: 'q2', points: 1 } as AssessmentQuestionDraft,
    ];
    component.recalculerRepartitionAleatoire();

    component.mettreAJourPointsQuestion(component.questions[0], 44);

    expect(component.totalPointsAttribues()).toBeCloseTo(20, 2);
    expect(component.erreurBareme).toContain('doivent être compris');
    expect(component.baremeValide).toBe(false);
  });

  it('marque les enregistrements de banque sans auto-valider les quiz créés', () => {
    component.coursContextuelId = 'course-1';
    component.modePage = 'banque';
    component.editeurOuvert = true;

    expect(component.payloadQuiz.settings.questionBank).toBe(true);

    component.creationQuizCoursOuverte = true;

    expect(component.payloadQuiz.settings.questionBank).toBe(false);
  });

  it('convertit les dates de disponibilité locales en instants UTC dans le payload', () => {
    component.quizSettings.availableFrom = '2026-11-26T09:00';
    component.quizSettings.availableUntil = '2026-11-26T17:00';

    const payload = component.payloadQuiz;

    expect(payload.settings.availableFrom).toBe(new Date('2026-11-26T09:00').toISOString());
    expect(payload.settings.availableUntil).toBe(new Date('2026-11-26T17:00').toISOString());
    expect(payload.settings.availableFrom).toMatch(/Z$/);
    expect(payload.settings.availableUntil).toMatch(/Z$/);
  });

  it('adapte le libellé de création selon que la banque contient des questions', () => {
    component.coursContextuelId = 'course-1';
    const module = {
      id: 'module-1',
      cours_id: 'course-1',
      titre: 'Module 1',
      ordre: 1,
      lecons: [],
    };
    component.coursModules = [module];

    expect(component.libelleBoutonCreationQuestions()).toBe('Créer des questions');
    expect(component.libelleBoutonCreationQuestions(module)).toBe('Créer des questions');

    component.quizs = [quiz];

    expect(component.libelleBoutonCreationQuestions()).toBe('Ajouter des questions');
    expect(component.libelleBoutonCreationQuestions(module)).toBe('Ajouter des questions');
  });

  it('propose les types de questions compatibles pour la génération IA', () => {
    expect(component.typesQuestionIA.map((type) => type.value)).toEqual([
      'SINGLE_CHOICE',
      'MULTIPLE_CHOICE',
      'TRUE_FALSE',
      'FILL_IN_THE_BLANK',
      'SHORT_TEXT',
      'LONG_TEXT',
    ]);
    expect(component.typesQuestionIA.find((type) => type.value === 'LONG_TEXT')?.label)
      .toBe('Réponse longue');
  });

  it('supprime au chargement les brouillons sans question uniquement', () => {
    const emptyDraft = { ...quiz, questions: [] };
    const emptySubmitted = { ...emptyDraft, id: 'submitted-quiz', statut: 'SOUMIS_N1' as const };
    const api = {
      getCourses: vi.fn(() => of([])),
      getProcessus: vi.fn(() => of([])),
      getQuizGenerationConfig: vi.fn(() =>
        of({ provider: 'Groq', model: 'openai/gpt-oss-120b' }),
      ),
      getQuizzes: vi.fn(() => of([emptyDraft, emptySubmitted])),
      deleteQuiz: vi.fn(() => of(undefined)),
    };

    const page = new QuizPage(
      new QuizFacade(api as unknown as ApiService),
      new AssessmentQuestionEditorService(),
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );

    expect(api.deleteQuiz).toHaveBeenCalledOnce();
    expect(api.deleteQuiz).toHaveBeenCalledWith(emptyDraft.id);
    expect(page.quizs.map((item) => item.id)).toEqual(['submitted-quiz']);
  });

  it('refuse plus de dix questions avant d’appeler le générateur', () => {
    component.coursContextuelId = 'course-1';
    component.moduleGenerationId = 'module-1';
    component.generationNombreQuestions = 11;

    component.genererQuizAvecIA();

    expect(component.generationErreur).toBe(
      'Le nombre de questions doit être compris entre 1 et 10.',
    );
  });

  it('laisse les modules fermés au chargement et compte toutes leurs questions', () => {
    const module = (id: string, titre: string): CourseModule => ({
      id,
      cours_id: 'course-1',
      titre,
      ordre: 1,
      lecons: [],
    });
    component.coursContextuelId = 'course-1';
    component.coursModules = [
      module('module-1', 'Premier module'),
      module('module-2', 'Deuxième module'),
    ];
    component.ngOnChanges({
      coursModules: new SimpleChange([], component.coursModules, true),
    });
    component.quizs = [quiz];

    expect(component.moduleEstOuvert('module-1')).toBe(false);
    expect(component.moduleEstOuvert('module-2')).toBe(false);
    expect(component.nombreQuestionsDuModule('module-1')).toBe(10);
    expect(component.quizsDuModule('module-1')[0].questions.map((question) => question.enonce))
      .toEqual(Array.from({ length: 10 }, (_, index) => `Question numéro ${index + 1}`));
  });

  it('inclut dans la banque un brouillon rattaché via ses paramètres', () => {
    component.coursContextuelId = 'course-1';
    component.coursModules = [
      { id: 'module-1', cours_id: 'course-1', titre: 'Module sécurité', ordre: 1, lecons: [] },
    ];
    component.quizs = [{
      ...quiz,
      id: 'settings-linked-draft',
      cours_id: null,
      module_id: null,
      settings: { courseId: 'course-1', moduleId: 'module-1' },
      questions: [{
        type: 'SHORT_TEXT',
        title: 'Question moderne',
        enonce: '',
        type_question: 'SHORT_TEXT',
        propositions: [],
        points: 1,
      }],
    }];

    expect(component.quizsDuModule('module-1').map((item) => item.id))
      .toEqual(['settings-linked-draft']);
    expect(component.nombreQuestionsDuModule('module-1')).toBe(1);
    expect(component.nombreQuestionsFiltres).toBe(1);
    expect(component.banquesParModule).toMatchObject([
      {
        module: { id: 'module-1' },
        quizs: [{ id: 'settings-linked-draft' }],
        nombreQuestions: 1,
        ouvert: false,
      },
    ]);

    component.basculerModule('module-1');
    expect(component.banquesParModule[0].ouvert).toBe(true);
  });

  it('prépare un quiz à partir des questions cochées dans la banque du module', () => {
    component.coursContextuelId = 'course-1';
    component.coursModules = [
      { id: 'module-1', cours_id: 'course-1', titre: 'Module sécurité', ordre: 1, lecons: [] },
    ];
    component.quizs = [quiz];

    component.ouvrirCreationQuizDepuisBanque('module-1');
    const entry = component.questionsDisponiblesDuModule('module-1')[0];
    entry.question.correctOptionIds = [entry.question.options[0].id];

    component.basculerQuestionBanque(entry, true);

    expect(component.quizCreationModuleId).toBe('module-1');
    expect(component.questions).toHaveLength(1);
    expect(component.questions[0].title).toBe(entry.question.title);
    expect(component.libelleReponseBrouillon(entry.question)).toBe(
      entry.question.options[0].label,
    );
    expect(component.questions[0].id).not.toBe(entry.question.id);
    expect(component.questions[0].options[0].id).not.toBe(entry.question.options[0].id);
    expect(quiz.questions[0].id).toBe('question-1');

    component.basculerQuestionBanque(entry, false);

    expect(component.questions).toHaveLength(0);
  });

  it('compose un quiz de cours depuis les banques de plusieurs modules', () => {
    component.modePage = 'quiz';
    component.coursContextuelId = 'course-1';
    component.coursContextuelTitre = 'Cours complet';
    component.coursModules = [
      { id: 'module-1', cours_id: 'course-1', titre: 'Module 1', ordre: 1, lecons: [] },
      { id: 'module-2', cours_id: 'course-1', titre: 'Module 2', ordre: 2, lecons: [] },
    ];
    component.quizs = [
      quiz,
      { ...quiz, id: 'bank-module-2', module_id: 'module-2', titre: 'Banque module 2' },
      { ...quiz, id: 'course-quiz', module_id: null, titre: 'Quiz du cours' },
    ];

    component.nouveauQuiz();
    const moduleOneQuestion = component.questionsDisponiblesDuCours()[0];
    const moduleTwoQuestion = component.questionsDisponiblesDuCours().find(
      (entry) => entry.moduleTitle === 'Module 2',
    )!;

    component.basculerQuestionBanque(moduleOneQuestion, true);
    component.basculerQuestionBanque(moduleTwoQuestion, true);

    expect(component.creationQuizCoursOuverte).toBe(true);
    expect(component.quizsDuCours().map((item) => item.id)).toEqual(['course-quiz']);
    expect(component.questions).toHaveLength(2);
    expect(component.quizSettings.courseId).toBe('course-1');
    expect(component.quizSettings.moduleId).toBe('');
  });

  it('garde dans la banque une ancienne banque dont le titre correspond au cours', () => {
    component.coursContextuelId = 'course-1';
    component.coursContextuelTitre = 'Cours complet';
    component.coursModules = [
      { id: 'module-1', cours_id: 'course-1', titre: 'Module 1', ordre: 1, lecons: [] },
    ];
    const ancienQuizDeCours = {
      ...quiz,
      id: 'legacy-course-quiz',
      titre: component.nomQuizDuCours,
      module_id: 'module-1',
      questions: quiz.questions.slice(0, 9),
    };
    component.quizs = [quiz, ancienQuizDeCours];

    expect(component.nombreQuestionsDuModule('module-1')).toBe(19);
    expect(component.questionsDisponiblesDuModule('module-1')).toHaveLength(19);
    expect(component.quizsDuCours()).toEqual([]);
  });

  it('réserve la liste des quiz de cours aux quiz sans module', () => {
    component.coursContextuelId = 'course-1';
    component.quizs = [
      quiz,
      { ...quiz, id: 'course-quiz', module_id: null, titre: 'Quiz du cours' },
    ];

    expect(component.quizsDuCours().map((item) => item.id)).toEqual(['course-quiz']);
  });

  it('génère un titre de quiz normalisé avec le prochain numéro du cours', () => {
    component.coursContextuelId = 'course-1';
    component.coursContextuelTitre = 'Management';
    component.quizs = [
      { ...quiz, id: 'existing-quiz-1', titre: 'quiz-management-1', module_id: null },
      { ...quiz, id: 'existing-quiz-3', titre: 'quiz-management-3', module_id: null },
      { ...quiz, id: 'legacy-course-bank', titre: 'quiz-management', module_id: null },
      { ...quiz, id: 'module-bank', titre: 'Banque module', module_id: 'module-1' },
    ];

    expect(component.titreQuizParDefautDuCours()).toBe('QCM_Management_4');

    component.quizs = [];
    component.coursContextuelTitre = 'Développement - Formation';

    expect(component.titreQuizParDefautDuCours()).toBe('QCM_Développement_Formation_1');
  });

  it('regroupe les banques existantes au niveau du cours sans les confondre avec ses quiz', () => {
    component.coursContextuelId = 'course-1';
    component.coursContextuelTitre = 'Cours complet';
    component.banqueQuestionsParModule = false;
    const bankForCourse = {
      ...quiz,
      id: 'course-bank',
      titre: 'Banque · Cours complet',
      module_id: null,
    };
    const courseQuiz = { ...quiz, id: 'course-quiz', titre: 'Quiz du cours', module_id: null };
    component.quizs = [quiz, bankForCourse, courseQuiz];

    expect(component.quizsBanqueDuCours().map((item) => item.id)).toEqual([
      'quiz-module-1',
      'course-bank',
    ]);
    expect(component.quizsDuCours().map((item) => item.id)).toEqual(['course-quiz']);
    expect(component.questionsDisponiblesDuCours()).toHaveLength(20);
    expect(component.questionsDisponiblesDuCours()[0].moduleTitle).toBeUndefined();
  });

  it('utilise une banque du cours même quand les questions sont organisées par module', () => {
    component.coursContextuelId = 'course-1';
    component.coursContextuelTitre = 'Cours complet';
    component.banqueQuestionsParModule = true;
    component.quizs = [
      {
        ...quiz,
        id: 'course-bank',
        titre: 'QCM_Cours_complet',
        cours_id: 'course-1',
        module_id: null,
        settings: { questionBank: true, courseId: 'course-1' } as Quiz['settings'],
      },
    ];

    expect(component.questionsDisponiblesDuCours()).toHaveLength(10);
  });

  it('sélectionne et désélectionne toutes les questions disponibles dans la banque', () => {
    component.coursContextuelId = 'course-1';
    component.banqueQuestionsParModule = false;
    component.creationQuizCoursOuverte = true;
    component.quizs = [
      {
        ...quiz,
        id: 'course-bank',
        titre: 'Banque · Cours complet',
        module_id: null,
      },
    ];
    const entries = component.questionsDisponiblesPourQuiz();

    component.basculerToutesQuestionsBanque(true);

    expect(component.questionBanqueSelectionnees.size).toBe(entries.length);
    expect(component.questions).toHaveLength(entries.length);
    expect(component.toutesQuestionsBanqueSelectionnees()).toBe(true);

    component.basculerQuestionBanque(entries[0], false);
    expect(component.selectionPartielleQuestionsBanque()).toBe(true);

    component.basculerToutesQuestionsBanque(false);

    expect(component.questionBanqueSelectionnees.size).toBe(0);
    expect(component.questions).toHaveLength(0);
    expect(component.toutesQuestionsBanqueSelectionnees()).toBe(false);
    expect(component.selectionPartielleQuestionsBanque()).toBe(false);
  });

  it('change le bouton de sélection quand un QCM de cours existe déjà', () => {
    component.coursContextuelId = 'course-1';
    expect(component.libelleBoutonSelectionQuestions()).toBe('Sélectionner des questions');

    component.quizs = [{
      ...quiz,
      id: 'course-quiz',
      titre: 'QCM du cours',
      module_id: null,
    }];

    expect(component.libelleBoutonSelectionQuestions()).toBe('Créer un QCM');
  });

  it('enregistre une banque de cours sans module pour les cours non rognés', () => {
    const api = {
      getCourses: vi.fn(() => of([])),
      getProcessus: vi.fn(() => of([])),
      getQuizGenerationConfig: vi.fn(() =>
        of({ provider: 'Groq', model: 'openai/gpt-oss-120b' }),
      ),
      getQuizzes: vi.fn(() => of([])),
      createAssessmentQuiz: vi.fn(() =>
        of({ ...quiz, id: 'course-bank', titre: 'Banque · Cours complet', module_id: null }),
      ),
    };
    const page = new QuizPage(
      new QuizFacade(api as unknown as ApiService),
      new AssessmentQuestionEditorService(),
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    page.coursContextuelId = 'course-1';
    page.coursContextuelTitre = 'Cours complet';
    page.banqueQuestionsParModule = false;
    page.nouveauQuiz();
    page.quizSettings.durationMinutes = 15;
    page.ajouterQuestion('SHORT_TEXT');
    page.questions[0].title = 'Question de cours';
    page.questions[0].correctAnswer = 'Réponse attendue';

    page.preparerBrouillon();

    expect(api.createAssessmentQuiz).toHaveBeenCalledWith(
      expect.objectContaining({
        settings: expect.objectContaining({
          courseId: 'course-1',
          moduleId: '',
          title: 'Banque · Cours complet',
          durationMinutes: 15,
        }),
      }),
    );
    expect(page.erreur).toBe('');
  });

  it('refuse une question à choix multiples qui ne contient qu’un choix', () => {
    const api = {
      getCourses: vi.fn(() => of([])),
      getProcessus: vi.fn(() => of([])),
      getQuizGenerationConfig: vi.fn(() =>
        of({ provider: 'Groq', model: 'openai/gpt-oss-120b' }),
      ),
      getQuizzes: vi.fn(() => of([])),
      createAssessmentQuiz: vi.fn(() => of(quiz)),
    };
    const page = new QuizPage(
      new QuizFacade(api as unknown as ApiService),
      new AssessmentQuestionEditorService(),
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    page.coursContextuelId = 'course-1';
    page.banqueQuestionsParModule = false;
    page.nouveauQuiz();
    page.ajouterQuestion('MULTIPLE_CHOICE');
    page.questions[0].title = 'Question à choix multiples';
    page.questions[0].options = page.questions[0].options.slice(0, 1);
    page.questions[0].correctOptionIds = [page.questions[0].options[0].id];

    page.preparerBrouillon();

    expect(page.erreur).toContain('au moins deux choix');
    expect(api.createAssessmentQuiz).not.toHaveBeenCalled();
  });

  it('refuse une question à choix multiples avec deux options mais une seule bonne réponse', () => {
    const api = {
      getCourses: vi.fn(() => of([])),
      getProcessus: vi.fn(() => of([])),
      getQuizGenerationConfig: vi.fn(() =>
        of({ provider: 'Groq', model: 'openai/gpt-oss-120b' }),
      ),
      getQuizzes: vi.fn(() => of([])),
      createAssessmentQuiz: vi.fn(() => of(quiz)),
    };
    const page = new QuizPage(
      new QuizFacade(api as unknown as ApiService),
      new AssessmentQuestionEditorService(),
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    page.coursContextuelId = 'course-1';
    page.banqueQuestionsParModule = false;
    page.nouveauQuiz();
    page.ajouterQuestion('MULTIPLE_CHOICE');
    page.questions[0].title = 'Question à choix multiples';
    page.questions[0].options = page.questions[0].options.slice(0, 2);
    page.questions[0].correctOptionIds = [page.questions[0].options[0].id];

    page.preparerBrouillon();

    expect(page.erreur).toContain('au moins deux bonnes réponses');
    expect(api.createAssessmentQuiz).not.toHaveBeenCalled();
  });

  it('redirige les choix manuels et IA vers leurs parcours respectifs', () => {
    const module = {
      id: 'module-1',
      cours_id: 'course-1',
      titre: 'Module sécurité',
      ordre: 1,
      lecons: [],
    };
    component.coursContextuelId = 'course-1';
    component.coursModules = [module];

    component.selectionnerModeCreationQuestions(module, {
      target: { value: 'manuelle' },
    } as unknown as Event);

    expect(component.editeurOuvert).toBe(true);
    expect(component.quizSettings.moduleId).toBe('module-1');

    component.editeurOuvert = false;
    component.selectionnerModeCreationQuestions(module, {
      target: { value: 'ia' },
    } as unknown as Event);

    expect(component.moduleGenerationId).toBe('module-1');
    expect(component.generationPourBanqueCours).toBe(false);
  });

  it('enregistre dans la banque du cours les questions générées depuis un module source', () => {
    const api = {
      getCourses: vi.fn(() => of([])),
      getProcessus: vi.fn(() => of([])),
      getQuizGenerationConfig: vi.fn(() =>
        of({ provider: 'Groq', model: 'openai/gpt-oss-120b' }),
      ),
      getQuizzes: vi.fn(() => of([])),
      generateQuiz: vi.fn(() =>
        of({
          settings: { title: 'Banque · Module sécurité', moduleId: 'module-1' },
          questions: [],
        }),
      ),
    };
    const page = new QuizPage(
      new QuizFacade(api as unknown as ApiService),
      new AssessmentQuestionEditorService(),
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    page.coursContextuelId = 'course-1';
    page.coursContextuelTitre = 'Cours complet';
    page.banqueQuestionsParModule = false;
    page.coursModules = [
      { id: 'module-1', cours_id: 'course-1', titre: 'Module sécurité', ordre: 1, lecons: [] },
    ];
    page.selectionnerModeCreationQuestions(null, {
      target: { value: 'ia' },
    } as unknown as Event);

    page.genererQuizAvecIA();

    expect(api.generateQuiz).toHaveBeenCalledWith(
      expect.objectContaining({ cours_id: 'course-1', module_id: 'module-1' }),
    );
    expect(page.quizSettings).toMatchObject({
      courseId: 'course-1',
      moduleId: '',
      title: 'Banque · Cours complet',
    });
  });

  it('ouvre le sélecteur split-screen demandé depuis la fiche du cours', () => {
    component.coursContextuelId = 'course-1';
    component.coursModules = [
      { id: 'module-1', cours_id: 'course-1', titre: 'Module sécurité', ordre: 1, lecons: [] },
    ];

    component.ngOnChanges({
      coursModules: new SimpleChange([], component.coursModules, true),
      demarrerCreationQuizInitiale: new SimpleChange(false, true, true),
    } as SimpleChanges);

    expect(component.quizCreationModuleId).toBe('module-1');
  });

  it('supprime un brouillon existant lorsqu’on retire sa dernière question', () => {
    const emptyQuiz = { ...quiz, questions: [] };
    const api = {
      getCourses: vi.fn(() => of([])),
      getProcessus: vi.fn(() => of([])),
      getQuizGenerationConfig: vi.fn(() =>
        of({ provider: 'Groq', model: 'openai/gpt-oss-120b' }),
      ),
      getQuizzes: vi.fn(() => of([quiz])),
      updateQuiz: vi.fn(() => of(emptyQuiz)),
      deleteQuiz: vi.fn(() => of(undefined)),
    };
    const page = new QuizPage(
      new QuizFacade(api as unknown as ApiService),
      new AssessmentQuestionEditorService(),
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    page.coursContextuelId = 'course-1';
    page.quizIdEnCours = quiz.id;
    page.quizSettings.moduleId = 'module-1';
    page.questions = [];

    page.preparerBrouillon();

    expect(api.deleteQuiz).not.toHaveBeenCalled();
    expect(page.quizASupprimer?.id).toBe(quiz.id);

    page.confirmerSuppressionQuiz();

    expect(api.deleteQuiz).toHaveBeenCalledWith(quiz.id);
    expect(api.updateQuiz).not.toHaveBeenCalled();
    expect(page.quizs).toEqual([]);
    expect(page.editeurOuvert).toBe(false);
    expect(page.message).toBe('Le brouillon du QCM a été supprimé.');
  });

  it('met à jour le QCM initial après le retour du formulaire de nouvelle question', () => {
    const creerQuestion = (id: string, title: string): AssessmentQuestionDraft => ({
      id,
      type: 'SHORT_TEXT',
      title,
      description: '',
      required: true,
      points: 1,
      options: [],
      matrixRows: [],
      matrixColumns: [],
      correctMatrix: {},
      correctOptionIds: [],
      correctAnswer: 'Réponse',
      feedbackCorrect: '',
      feedbackIncorrect: '',
      showIfQuestionId: '',
      showIfValue: '',
      source: null,
    });
    const oldQuestion = creerQuestion('old-question', 'Question déjà sélectionnée');
    const newQuestion = creerQuestion('new-question', 'Question nouvellement créée');
    const banque = {
      ...quiz,
      id: 'question-bank-1',
      titre: 'Banque du cours',
      cours_id: 'course-1',
      module_id: null,
      settings: {
        ...component.quizSettings,
        title: 'Banque du cours',
        courseId: 'course-1',
        moduleId: '',
        questionBank: true,
      },
      questions: [
        {
          id: oldQuestion.id,
          type: oldQuestion.type,
          title: oldQuestion.title,
          enonce: oldQuestion.title,
          type_question: 'SHORT_TEXT',
          propositions: [],
          points: oldQuestion.points,
          correctAnswer: oldQuestion.correctAnswer,
        },
        {
          id: newQuestion.id,
          type: newQuestion.type,
          title: newQuestion.title,
          enonce: newQuestion.title,
          type_question: 'SHORT_TEXT',
          propositions: [],
          points: newQuestion.points,
          correctAnswer: newQuestion.correctAnswer,
        },
      ],
    } satisfies Quiz;
    component.coursContextuelId = 'course-1';
    component.banqueQuestionsParModule = false;
    component.quizs = [banque];

    const retour = {
      quizId: 'original-quiz-id',
      settings: {
        ...component.quizSettings,
        title: 'QCM initial',
        courseId: 'course-1',
        moduleId: '',
        scoreMode: 'CUSTOM' as const,
        maxScore: 20,
        questionPoints: {},
      },
      editionTitre: false,
      creationQuizCoursOuverte: true,
      quizCreationModuleId: null,
      questionsSelectionnees: new Map([
        [`${banque.id}:${oldQuestion.id}`, oldQuestion],
      ]),
      questionNouvelle: null,
    };
    (component as any).retournerALaSelectionApresCreation(banque, retour, newQuestion);

    expect(component.quizIdEnCours).toBe('original-quiz-id');
    expect(component.questions.map((question) => question.title)).toEqual([
      oldQuestion.title,
      newQuestion.title,
    ]);
    expect(component.quizSettings.scoreMode).toBe('RANDOM');
    expect(component.totalPointsAttribues()).toBeCloseTo(20, 2);
    expect(
      Math.max(...component.questions.map((question) => component.pointsAttribuesQuestion(question))) -
      Math.min(...component.questions.map((question) => component.pointsAttribuesQuestion(question))),
    ).toBeLessThanOrEqual(0.01);
    const questionsSelectionnees = component.questions.map((question) => question.id);

    const save = vi
      .spyOn((component as any).quizFacade, 'save')
      .mockReturnValue(of({ ...quiz, id: 'original-quiz-id', statut: 'VALIDE_N1' }));
    component.preparerBrouillon();

    expect(save).toHaveBeenCalledWith(
      'original-quiz-id',
      expect.objectContaining({
        questions: expect.arrayContaining([
          expect.objectContaining({ id: questionsSelectionnees[0] }),
          expect.objectContaining({ id: questionsSelectionnees[1] }),
        ]),
      }),
    );
  });

  it('charge le brouillon IA dans l’éditeur sans sauvegarde automatique', () => {
    const question = {
      id: 'generated-question-1',
      type: 'SINGLE_CHOICE',
      title: 'Quelle étape est prioritaire ?',
      description: '',
      required: true,
      points: 1,
      options: [
        { id: 'option-1', label: 'Contrôler la pression', score: 1 },
        { id: 'option-2', label: 'Purger le circuit', score: 0 },
      ],
      matrixRows: [],
      matrixColumns: [],
      correctOptionIds: ['option-1'],
      correctAnswer: '',
      feedbackCorrect: '',
      feedbackIncorrect: '',
      source: {
        moduleId: 'module-1',
        moduleTitle: 'Module sécurité',
        lessonTitle: null,
        page: 12,
        sourceType: 'page_pdf',
        sourceTitle: 'Page 12',
        excerpt: 'Contrôler la pression avant la purge.',
      },
    };
    const api = {
      getCourses: vi.fn(() => of([])),
      getProcessus: vi.fn(() => of([])),
      getQuizGenerationConfig: vi.fn(() =>
        of({ provider: 'Groq', model: 'openai/gpt-oss-120b' }),
      ),
      getQuizzes: vi.fn(() => of([quiz])),
      generateQuiz: vi.fn(() =>
        of({
          settings: {
            title: 'Quiz module',
            description: '',
            courseId: 'course-1',
            moduleId: 'module-1',
            language: 'fr',
            difficulty: 'INTERMEDIAIRE',
            durationMinutes: null,
            attemptsAllowed: 1,
            passingGrade: 50,
            gradingMethod: 'HIGHEST',
            shuffleQuestions: false,
            shuffleAnswers: true,
            oneQuestionPerPage: false,
            showFeedback: true,
            availableFrom: '',
            availableUntil: '',
          },
          questions: [question],
        }),
      ),
      createAssessmentQuiz: vi.fn(),
    };
    const page = new QuizPage(
      new QuizFacade(api as unknown as ApiService),
      new AssessmentQuestionEditorService(),
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    page.coursContextuelId = 'course-1';
    page.ouvrirGenerationIA({
      id: 'module-1',
      cours_id: 'course-1',
      titre: 'Module sécurité',
      ordre: 1,
      lecons: [],
    });

    page.genererQuizAvecIA();

    expect(api.generateQuiz).toHaveBeenCalledWith(
      expect.objectContaining({ cours_id: 'course-1', module_id: 'module-1' }),
    );
    expect(page.editeurOuvert).toBe(true);
    expect(page.quizSettings.moduleId).toBe('module-1');
    expect(page.questions[0].source?.page).toBe(12);
    expect(api.createAssessmentQuiz).not.toHaveBeenCalled();
  });
});
