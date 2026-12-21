import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SimpleChange } from '@angular/core';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiService, Course, Quiz } from '../../../services/api/api.services';
import { CoursCatalogue, CoursCatalogueFacade } from './cours-catalogue.facade';
import { CoursPage } from './cours.page';
import { GlobalContentExportService } from './global-content-export.service';
import { CourseDetailExportService } from './course-detail-export.service';
import { CreationCoursDocxPreviewService } from '../creation-cours/services/documents/docx/creation-cours-docx-preview.service';
import { ModuleCours } from '../creation-cours/creation-cours.models';

describe('CoursPage', () => {
  let component: CoursPage;
  let fixture: ComponentFixture<CoursPage>;
  let api: ApiService;
  const exportGlobal = vi.fn(() => of(undefined));
  const exportDetail = vi.fn(() => of(undefined));

  beforeEach(async () => {
    exportGlobal.mockReset();
    exportGlobal.mockReturnValue(of(undefined));
    exportDetail.mockReset();
    exportDetail.mockReturnValue(of(undefined));
    const apiMock = {
      getCourses: vi.fn(() => of([])),
      getQuizzes: vi.fn(() => of([{ id: 'quiz-1', cours_id: 'c1' }])),
      getCourseDocumentById: vi.fn(() => of(new Blob(['document']))),
      updateCourseSchedule: vi.fn(() =>
        of({
          id: 'c1',
          statut: 'VALIDE_N1',
          date_publication_prevue: null,
          assignations: [{ id: '40001', matricule: '40001', nom: 'Apprenant test' }],
        }),
      ),
      updateQuizSchedule: vi.fn(() =>
        of({ id: 'quiz-1', statut: 'PLANIFIE', date_publication_prevue: '2099-01-02T10:00:00Z' }),
      ),
      publishQuiz: vi.fn(() => of({ id: 'quiz-1', statut: 'PUBLIE' })),
      deleteCourse: vi.fn(() => of({ message: 'Cours supprimé' })),
      getProcessus: vi.fn(() => of([
        { id: 'p1', label: 'Processus production' },
        { id: 'p2', label: 'Processus support' },
      ])),
      getLignesProduction: vi.fn(() => of([
        { id: 'l1', label: 'Ligne A' },
        { id: 'l2', label: 'Ligne B' },
      ])),
      getPlans: vi.fn(() => of([{ id: 'pl1', label: 'Plan 1' }])),
      getFonctions: vi.fn(() => of([{ id: 'f1', label: 'Fonction 1' }])),
    };

    await TestBed.configureTestingModule({
      imports: [CoursPage],
      providers: [
        {
          provide: ApiService,
          useValue: apiMock,
        },
        {
          provide: GlobalContentExportService,
          useValue: { export: exportGlobal },
        },
        {
          provide: CourseDetailExportService,
          useValue: { export: exportDetail },
        },
        {
          provide: CreationCoursDocxPreviewService,
          useValue: { preparerApercu: vi.fn() },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CoursPage);
    component = fixture.componentInstance;
    api = TestBed.inject(ApiService);
    await fixture.whenStable();
  });

  it('deletes a course even when it has associated quizzes', () => {
    const course = { id: 'c1', titre: 'Cours avec quiz' } as any;
    component.chargerQuizsCours();
    component.demanderSuppression(course);
    component.confirmerSuppression();

    expect(api.deleteCourse).toHaveBeenCalledWith('c1');
    expect(component.coursASupprimer).toBeNull();
  });

  it('shows the global export action only when the parent grants admin access', () => {
    expect(fixture.nativeElement.textContent).not.toContain('Exporter');

    component.peutExporter = true;
    fixture.detectChanges();

    const exportButton = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((button) => button.textContent?.trim() === 'Exporter');
    expect(exportButton).toBeDefined();

    exportButton?.click();
    expect(exportGlobal).toHaveBeenCalledOnce();
  });

  it('hides the course description label when no objective is set', () => {
    component.selectedCourse = {
      id: 'course-without-description',
      titre: 'Cours sans description',
      description: '',
      statut: 'BROUILLON',
      categorie: '',
      ligneId: '',
      planId: '',
      fonctionId: '',
      processusLabel: '',
      ligneLabel: '',
      planLabel: '',
      fonctionLabel: '',
      duree: '',
      nombreDocuments: 0,
      objectifs: [],
      modules: [],
      image: '',
      courseModules: [],
    } satisfies CoursCatalogue;

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('Description :');
    expect(fixture.nativeElement.textContent).not.toContain('Aucune description pour le moment.');
    expect(fixture.nativeElement.textContent).toContain('Ajouter une description');
  });

  it('returns from a nested course view to the course catalog', () => {
    component.selectedCourse = { id: 'course-1', titre: 'Cours test' } as CoursCatalogue;
    component.ouvrirSuiviCours();
    component.quizsDuCoursOuverts = true;
    component.popupCreationQuizOuvert = true;
    component.audiencePlanificationOuverte = true;

    component.retourAccueil();
    fixture.detectChanges();

    expect(component.selectedCourse).toBeNull();
    expect(component.suiviCoursOuvert).toBe(false);
    expect(component.quizsDuCoursOuverts).toBe(false);
    expect(component.popupCreationQuizOuvert).toBe(false);
    expect(component.audiencePlanificationOuverte).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Consignes & QCM');
  });

  it('refreshes course publication status when returning to the catalog', () => {
    const publishedCourse: Course = {
      id: 'course-1',
      titre: 'Cours publié',
      processus_id: 'process-1',
      ligne_id: null,
      plan_id: null,
      fonction_id: null,
      statut: 'PUBLIE',
      cree_par: 'manager-1',
      cree_le: '2026-12-14T00:00:00Z',
    };
    vi.spyOn(api, 'getCourses').mockReturnValue(of([publishedCourse]));

    component.selectedCourse = { id: publishedCourse.id, titre: publishedCourse.titre } as CoursCatalogue;
    component.retourAccueil();

    expect(component.cours()[0].statut).toBe('PUBLIE');
    expect(component.libelleStatut(component.cours()[0].statut)).toBe('Publié');
  });

  it('ouvre le module cliqué et replie le précédent, ou replie le module déjà ouvert', () => {
    const premierModule = { key: 'module-1', titre: 'Introduction', items: ['Page 1'] };
    const secondModule = { key: 'module-2', titre: 'Chapitre 1', items: ['Page 2'] };
    component.selectedCourse = {
      id: 'course-1',
      titre: 'Cours test',
      modules: [premierModule, secondModule],
    } as CoursCatalogue;
    component.moduleActifKey = premierModule.key;
    component.moduleTocOuvertKey = premierModule.key;

    component.activerModule(secondModule);
    expect(component.moduleActifKey).toBe(secondModule.key);
    expect(component.moduleTocOuvertKey).toBe(secondModule.key);

    component.activerModule(secondModule);
    expect(component.moduleActifKey).toBe(secondModule.key);
    expect(component.moduleTocOuvertKey).toBeNull();
  });

  it('exports detailed data for the selected published QCM', () => {
    const course = {
      id: 'course-published',
      titre: 'Cours publié',
      statut: 'PUBLIE',
    } as CoursCatalogue;
    const quiz = {
      id: 'quiz-published',
      titre: 'QCM publié',
      statut: 'PUBLIE',
    } as Quiz;
    component.selectedCourse = course;

    component.exporterDetailQuiz({ ...quiz, statut: 'BROUILLON' });
    expect(exportDetail).not.toHaveBeenCalled();

    component.exporterDetailQuiz(quiz);

    expect(exportDetail).toHaveBeenCalledWith(course, quiz);
  });

  it('enregistre l’audience avant d’ouvrir le planificateur du cours', () => {
    component.selectedCourse = {
      id: 'c1',
      titre: 'Cours à planifier',
      description: '',
      statut: 'VALIDE_N1',
      categorie: 'process-1',
      ligneId: 'line-1',
      planId: 'plan-1',
      fonctionId: 'function-1',
      processusLabel: 'Processus',
      ligneLabel: 'Ligne',
      planLabel: 'Plan',
      fonctionLabel: 'Fonction',
      duree: '',
      nombreDocuments: 0,
      objectifs: [],
      modules: [],
      image: '',
      courseModules: [],
      assignationIds: [],
    };
    component.audienceCours = {
      assignedUserIds: ['40001'],
      assignedGroupIds: [],
      allUsers: false,
      excludedUserIds: [],
    };

    component.confirmerAudienceCours();

    expect(api.updateCourseSchedule).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({
        date_publication_prevue: null,
        assignation_ids: ['40001'],
      }),
    );
    expect(component.audiencePlanificationOuverte).toBe(false);
    expect(component.datePublicationCours).toBe('');
  });

  it('keeps the course access end date visible and saves it with the schedule', () => {
    component.selectedCourse = {
      id: 'c1',
      titre: 'Cours à planifier',
      description: '',
      statut: 'VALIDE_N1',
      categorie: 'process-1',
      ligneId: 'line-1',
      planId: 'plan-1',
      fonctionId: 'function-1',
      processusLabel: 'Processus',
      ligneLabel: 'Ligne',
      planLabel: 'Plan',
      fonctionLabel: 'Fonction',
      duree: '',
      nombreDocuments: 0,
      objectifs: [],
      modules: [],
      image: '',
      courseModules: [],
      assignationIds: [],
    };
    component.audienceCours = {
      assignedUserIds: [],
      assignedGroupIds: [],
      allUsers: true,
      excludedUserIds: [],
    };

    component.ouvrirPlanificationCours();
    component.dateFinAccesCours = '2099-01-02';
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'Date de fin d’accès à la consigne et à ses QCM',
    );

    component.confirmerAudienceCours();

    expect(api.updateCourseSchedule).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({ date_fin_acces: expect.any(String) }),
    );
  });

  it('disables QCM planning until a start date and audience are selected', () => {
    const course = {
      id: 'course-planning',
      titre: 'Cours',
      statut: 'VALIDE_N1',
      modules: [],
      courseModules: [],
      assignationIds: [],
      assignationGroupeIds: [],
      assignerTousUtilisateurs: false,
      assignationExclueIds: [],
    } as CoursCatalogue;
    const quiz: Quiz = {
      id: 'quiz-planning',
      titre: 'QCM à planifier',
      description: '',
      cours_id: course.id,
      module_id: null,
      questions: [],
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'VALIDE_N1',
      cree_par: 'manager-1',
      cree_le: '2026-01-01T00:00:00Z',
    };
    component.selectedCourse = course;
    component.ouvrirPlanificationCours(quiz);
    fixture.detectChanges();

    const button = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((item) => item.textContent?.trim() === 'Planifier');
    expect(button?.disabled).toBe(true);

    component.datePublicationCours = '2099-01-02';
    fixture.detectChanges();
    expect(button?.disabled).toBe(true);

    component.audienceCours.assignedUserIds = ['learner-1'];
    fixture.detectChanges();
    expect(button?.disabled).toBe(false);
  });

  it('planifie un quiz lié sans modifier ni republier le cours', () => {
    const course = {
      id: 'c1',
      titre: 'Cours déjà publié',
      description: '',
      statut: 'PUBLIE',
      categorie: 'process-1',
      ligneId: 'line-1',
      planId: 'plan-1',
      fonctionId: 'function-1',
      processusLabel: 'Processus',
      ligneLabel: 'Ligne',
      planLabel: 'Plan',
      fonctionLabel: 'Fonction',
      duree: '',
      nombreDocuments: 0,
      objectifs: [],
      modules: [],
      image: '',
      courseModules: [],
      assignationIds: ['learner-1'],
      assignationGroupeIds: [],
      assignerTousUtilisateurs: false,
      assignationExclueIds: [],
    } as CoursCatalogue;
    const quiz: Quiz = {
      id: 'quiz-1',
      titre: 'Quiz indépendant',
      description: '',
      cours_id: course.id,
      questions: [],
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'VALIDE_N1',
      cree_par: 'manager-1',
      cree_le: '2026-11-13T00:00:00Z',
    };
    component.selectedCourse = course;

    component.ouvrirPlanificationCours(quiz);

    expect(component.audiencePlanificationOuverte).toBe(true);
    component.datePublicationCours = '2099-01-02';
    component.dateFinPublicationQuiz = '2099-01-03';
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Date de fin de publication du QCM');
    component.confirmerAudienceCours();

    expect(api.updateQuizSchedule).toHaveBeenCalledWith(
      quiz.id,
      expect.any(String),
      expect.objectContaining({ assignedUserIds: ['learner-1'] }),
      new Date(2099, 0, 4, 6, 0, 0, 0).toISOString(),
    );
    expect(api.updateCourseSchedule).not.toHaveBeenCalled();
    expect(component.audiencePlanificationOuverte).toBe(false);
    expect(component.selectedCourse?.statut).toBe('PUBLIE');
    expect(component.quizPublieConfirmation).toBeNull();
  });

  it('confirme la publication d’un QCM seulement après la réponse serveur', () => {
    const course = {
      id: 'c1',
      titre: 'Cours publié',
      description: '',
      statut: 'PUBLIE',
      categorie: 'process-1',
      ligneId: 'line-1',
      planId: 'plan-1',
      fonctionId: 'function-1',
      processusLabel: 'Processus',
      ligneLabel: 'Ligne',
      planLabel: 'Plan',
      fonctionLabel: 'Fonction',
      duree: '',
      nombreDocuments: 0,
      objectifs: [],
      modules: [],
      image: '',
      courseModules: [],
      assignationIds: [],
      assignationGroupeIds: [],
      assignerTousUtilisateurs: true,
      assignationExclueIds: [],
    } as CoursCatalogue;
    const quiz: Quiz = {
      id: 'quiz-now',
      titre: 'QCM immédiat',
      description: '',
      cours_id: course.id,
      module_id: null,
      questions: [],
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'VALIDE_N1',
      cree_par: 'manager-1',
      cree_le: '2026-01-01T00:00:00Z',
    };
    vi.spyOn(api, 'updateQuizSchedule').mockReturnValue(
      of({ ...quiz, statut: 'VALIDE_N1' }),
    );
    vi.spyOn(api, 'publishQuiz').mockReturnValue(of({ ...quiz, statut: 'PUBLIE' }));
    component.selectedCourse = course;
    component.ouvrirPlanificationCours(quiz);
    component.datePublicationCours = component.dateLocaleActuelle;
    component.dateFinPublicationQuiz = component.dateLocaleActuelle;

    component.confirmerAudienceCours();

    expect(component.quizPublieConfirmation).toEqual({ titre: quiz.titre });
    expect(component.audiencePlanificationOuverte).toBe(false);
    expect(api.updateQuizSchedule).toHaveBeenCalledWith(
      quiz.id,
      null,
      expect.objectContaining({ allUsers: true }),
      expect.any(String),
    );
    expect(api.publishQuiz).toHaveBeenCalledWith(quiz.id);
  });

  it('opens the course quiz list before starting a new quiz', () => {
    vi.spyOn(api, 'getQuizzes').mockReturnValue(
      of([
        {
          id: 'quiz-1',
          titre: 'Quiz du cours',
          description: '',
          cours_id: 'c1',
          module_id: 'module-1',
          questions: [
            {
              enonce: 'Question 1',
              type_question: 'QCM',
              propositions: ['A', 'B'],
              reponse_correcte: 'A',
              points: 1,
            },
            {
              enonce: 'Question 2',
              type_question: 'QCM',
              propositions: ['C', 'D'],
              reponse_correcte: 'C',
              points: 1,
            },
          ],
          niveau: 'INTERMEDIAIRE',
          langue: 'fr',
          statut: 'BROUILLON',
          cree_par: 'manager-1',
          cree_le: '2026-11-13T00:00:00Z',
        },
        {
          id: 'course-quiz-1',
          titre: 'Quiz complet',
          description: '',
          cours_id: 'c1',
          module_id: null,
          questions: [
            {
              enonce: 'Question générale',
              type_question: 'QCM',
              propositions: ['A', 'B'],
              reponse_correcte: 'A',
              points: 1,
            },
          ],
          niveau: 'INTERMEDIAIRE',
          langue: 'fr',
          statut: 'BROUILLON',
          cree_par: 'manager-1',
          cree_le: '2026-11-13T00:00:00Z',
        },
      ]),
    );
    const course = {
      id: 'c1',
      titre: 'Cours test',
      description: '',
      statut: 'BROUILLON',
      categorie: '',
      ligneId: '',
      planId: '',
      fonctionId: '',
      processusLabel: '',
      ligneLabel: '',
      planLabel: '',
      fonctionLabel: '',
      duree: '',
      nombreDocuments: 0,
      objectifs: [],
      modules: [],
      image: '',
      courseModules: [],
    } satisfies CoursCatalogue;
    component.selectedCourse = course;

    component.chargerQuizsCours();

    expect(component.nombreQuestionsCours('c1')).toBe(2);
    expect(component.nombreQuiz('c1')).toBe(1);
    expect(component.nombreElementsAssocies('c1')).toBe(2);
    component.ouvrirBanqueQuestionsCours();
    expect(component.quizsDuCoursOuverts).toBe(true);
    expect(component.demarrerCreationQuizInitiale).toBe(false);

    component.fermerQuizsCours();
    component.selectedCourse = course;
    vi.mocked(api.getQuizzes).mockReturnValue(of([]));
    component.ouvrirCreationQuizCours();

    expect(component.demarrerCreationQuizInitiale).toBe(false);
    expect(component.modeQuestionsCours).toBe('quiz');
    expect(component.titreQuizInitial).toBe('');
  });

  it('remplace les autres documents par un aperçu de deux QCM et ouvre la liste complète', () => {
    const quizzes = ['QCM sécurité', 'QCM qualité', 'QCM avancé'].map((titre, index) => ({
      id: `quiz-${index + 1}`,
      titre,
      description: '',
      cours_id: 'c1',
      module_id: null,
      questions: [],
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'BROUILLON',
      cree_par: 'manager-1',
      cree_le: '2026-12-10T00:00:00Z',
      settings: { questionBank: false, courseId: 'c1' },
    })) satisfies Quiz[];
    vi.mocked(api.getQuizzes).mockReturnValue(of(quizzes));
    component.selectedCourse = {
      id: 'c1',
      titre: 'Cours test',
      description: '',
      statut: 'BROUILLON',
      categorie: '',
      ligneId: '',
      planId: '',
      fonctionId: '',
      processusLabel: '',
      ligneLabel: '',
      planLabel: '',
      fonctionLabel: '',
      duree: '',
      nombreDocuments: 0,
      objectifs: [],
      modules: [],
      image: '',
      courseModules: [],
    } satisfies CoursCatalogue;

    component.chargerQuizsCours();
    fixture.detectChanges();

    expect(component.nombreQuiz('c1')).toBe(3);
    expect(component.qcmsDuCoursApercu().map((quiz) => quiz.titre)).toEqual([
      'QCM sécurité',
      'QCM qualité',
    ]);
    expect(fixture.nativeElement.textContent).not.toContain('Autres documents');
    expect(fixture.nativeElement.textContent).not.toContain('QCM avancé');

    const viewMore = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((button) => button.textContent?.trim() === 'Voir plus');
    expect(viewMore).toBeDefined();
    viewMore?.click();

    expect(component.quizsDuCoursOuverts).toBe(true);
    expect(component.modeQuestionsCours).toBe('quiz');
  });

  it('affiche les documents avant leur table des matières et permet de revenir à la liste', () => {
    const catalogue = TestBed.inject(CoursCatalogueFacade);
    vi.spyOn(catalogue, 'getExcelTocSupplement').mockReturnValue(of([]));
    const document = {
      key: 'document-1',
      id: 'document-1',
      nom: 'Support.xlsx',
      format: 'xlsx',
      legacy: false,
      nombreElements: 5,
    } as const;
    component.selectedCourse = {
      id: 'c1',
      titre: 'Cours test',
      description: '',
      statut: 'BROUILLON',
      categorie: '',
      ligneId: '',
      planId: '',
      fonctionId: '',
      processusLabel: '',
      ligneLabel: '',
      planLabel: '',
      fonctionLabel: '',
      duree: '',
      nombreDocuments: 1,
      objectifs: [],
      modules: [],
      image: '',
      courseModules: [],
      documentsApercu: [document],
    } satisfies CoursCatalogue;
    component.documentActif = document;
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Documents du cours');
    const documentButton = fixture.nativeElement.querySelector(
      '[aria-label="Consulter la table des matières de Support.xlsx"]',
    ) as HTMLButtonElement;
    expect(documentButton.textContent).toContain('5 contenus');
    documentButton.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Table des matières');
    expect(fixture.nativeElement.textContent).toContain('Support.xlsx');
    const backButton = fixture.nativeElement.querySelector(
      '[aria-label="Retour à la liste des documents"]',
    ) as HTMLButtonElement;
    backButton.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Documents du cours');
  });

  it('affiche le nombre de contenus du DOCX et sa table des matières après sélection', () => {
    const docxPreview = TestBed.inject(CreationCoursDocxPreviewService);
    const document = {
      key: 'docx-1',
      id: 'docx-1',
      nom: 'support.docx',
      format: 'docx',
      legacy: false,
    } as const;
    const modulesImportes: ModuleCours[] = Array.from({ length: 5 }, (_, index) => ({
      code: String(index + 1).padStart(2, '0'),
      titre: `Module ${index + 1}`,
      lecons: [
        {
          code: `${index + 1}.1`,
          titre: 'Contenu',
          complete: false,
          contenu: '',
        },
      ],
    }));
    vi.spyOn(docxPreview, 'preparerApercu').mockImplementation((file, onSuccess) =>
      onSuccess({
        planPdfExtrait: modulesImportes,
        modeExtractionDocx: 'headings',
        nombrePagesDocx: 1,
        sourceNumerosPagesDocx: 'table_of_contents',
        documentApercu: file,
      }),
    );
    component.selectedCourse = {
      id: 'course-docx',
      titre: 'Cours DOCX',
      description: '',
      statut: 'BROUILLON',
      categorie: '',
      ligneId: '',
      planId: '',
      fonctionId: '',
      processusLabel: '',
      ligneLabel: '',
      planLabel: '',
      fonctionLabel: '',
      duree: '',
      nombreDocuments: 1,
      objectifs: [],
      modules: [],
      image: '',
      courseModules: [],
      documentsApercu: [document],
    } satisfies CoursCatalogue;

    component.ouvrirDocument(document);

    expect(component.documentListeOuverte).toBe(false);
    expect(docxPreview.preparerApercu).toHaveBeenCalledOnce();
    expect(component.modulesDuDocumentActif()).toHaveLength(5);
    expect(component.libelleElementsDocument(document)).toBe('5 contenus');
  });

  it('ouvre directement la liste des quiz depuis le compteur du cours', () => {
    const course = {
      id: 'course-2',
      titre: 'Cours avec quiz',
      description: '',
      statut: 'VALIDE_N1',
      categorie: '',
      ligneId: '',
      planId: '',
      fonctionId: '',
      processusLabel: '',
      ligneLabel: '',
      planLabel: '',
      fonctionLabel: '',
      duree: '',
      nombreDocuments: 0,
      objectifs: [],
      modules: [],
      image: '',
      courseModules: [],
    } satisfies CoursCatalogue;

    component.ouvrirListeQuizCours(course);

    expect(component.selectedCourse).toBe(course);
    expect(component.quizsDuCoursOuverts).toBe(true);
    expect(component.modeQuestionsCours).toBe('quiz');
    expect(component.popupCreationQuizOuvert).toBe(false);
  });

  it('ouvre automatiquement la banque du cours demandé après son chargement', () => {
    const course = {
      id: 'course-saved',
      titre: 'Cours enregistré',
      description: '',
      statut: 'BROUILLON',
      categorie: '',
      ligneId: '',
      planId: '',
      fonctionId: '',
      processusLabel: '',
      ligneLabel: '',
      planLabel: '',
      fonctionLabel: '',
      duree: '',
      nombreDocuments: 0,
      objectifs: [],
      modules: [],
      image: '',
      courseModules: [],
    } satisfies CoursCatalogue;
    const demandeConsommee = vi.fn();
    component.cours.set([course]);
    component.chargement.set(false);
    component.banqueQuestionsDemandeeConsommee.subscribe(demandeConsommee);
    component.courseIdBanqueDemandee = course.id;

    component.ngOnChanges({
      courseIdBanqueDemandee: new SimpleChange(null, course.id, false),
    });

    expect(component.selectedCourse).toBe(course);
    expect(component.quizsDuCoursOuverts).toBe(true);
    expect(component.modeQuestionsCours).toBe('banque');
    expect(demandeConsommee).toHaveBeenCalledWith(course.id);
  });

  it('filters courses by selected PLPF process', () => {
    component.cours.set([
      { id: 'c1', titre: 'Cours production', description: '', statut: 'BROUILLON', categorie: 'p1', ligneId: 'l1', planId: 'pl1', fonctionId: 'f1', processusLabel: 'Production', ligneLabel: 'Ligne A', planLabel: 'Plan 1', fonctionLabel: 'Fonction 1', duree: '', objectifs: [], modules: [], image: '' },
      { id: 'c2', titre: 'Cours support', description: '', statut: 'BROUILLON', categorie: 'p2', ligneId: 'l2', planId: '', fonctionId: '', processusLabel: 'Support', ligneLabel: 'Ligne B', planLabel: '', fonctionLabel: '', duree: '', objectifs: [], modules: [], image: '' },
    ]);

    component.filtreProcessus = 'p1';

    expect(component.coursFiltres.map((cours) => cours.id)).toEqual(['c1']);
  });

  it('filters courses by ligne, plan and fonction', () => {
    component.cours.set([
      { id: 'c1', titre: 'Cours ligne A', description: '', statut: 'BROUILLON', categorie: 'p1', ligneId: 'l1', planId: 'pl1', fonctionId: 'f1', processusLabel: 'Production', ligneLabel: 'Ligne A', planLabel: 'Plan 1', fonctionLabel: 'Fonction 1', duree: '', objectifs: [], modules: [], image: '' },
      { id: 'c2', titre: 'Cours ligne B', description: '', statut: 'BROUILLON', categorie: 'p1', ligneId: 'l2', planId: '', fonctionId: '', processusLabel: 'Production', ligneLabel: 'Ligne B', planLabel: '', fonctionLabel: '', duree: '', objectifs: [], modules: [], image: '' },
    ]);

    component.filtreProcessus = 'p1';
    component.filtreLigne = 'l2';

    expect(component.coursFiltres.map((cours) => cours.id)).toEqual(['c2']);
  });

  it('resets the deeper PLPF filters when the process changes', () => {
    component.filtreProcessus = 'p1';
    component.filtreLigne = 'l1';
    component.filtrePlan = 'pl1';
    component.filtreFonction = 'f1';

    component.onFiltreProcessusChange('p2');

    expect(component.filtreLigne).toBe('');
    expect(component.filtrePlan).toBe('');
    expect(component.filtreFonction).toBe('');
  });

  it('keeps a user-visible search field in the PLPF selector', () => {
    const selection = fixture.nativeElement.querySelector('app-plpf-select');

    expect(selection).not.toBeNull();
    expect(selection.getAttribute('placeholder')).toBe('Sélectionner un processus');
  });
});
