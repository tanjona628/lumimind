import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiService, Quiz } from '../../services/api/api.services';
import { CoursApiService } from '../../core/api/cours-api.service';
import { ValidationItem } from './models/admin.models';
import { AdminComponent } from './admin.component';

describe('AdminComponent', () => {
  let component: AdminComponent;
  let fixture: ComponentFixture<AdminComponent>;
  let coursApi: {
    getCoursePptx: ReturnType<typeof vi.fn>;
    getCourseXlsx: ReturnType<typeof vi.fn>;
  };

  const quiz: Quiz = {
    id: 'quiz-1',
    titre: 'Exemple de validation',
    description: 'Quiz de démonstration',
    statut: 'SOUMIS_N1',
    cree_par: 'test',
    cree_le: '2026-01-01T00:00:00Z',
    niveau: 'INTERMEDIAIRE',
    langue: 'fr',
    questions: [
      {
        id: 'q1',
        type: 'SINGLE_CHOICE',
        title: 'La bonne réponse est A',
        enonce: 'La bonne réponse est A',
        type_question: 'QCM',
        propositions: ['A', 'B'],
        points: 2,
        options: [
          { id: 'a', label: 'A', score: 1 },
          { id: 'b', label: 'B', score: 0 },
        ],
        correctOptionIds: ['a'],
      },
      {
        id: 'q2',
        type: 'MULTIPLE_CHOICE',
        title: 'Réponses correctes : A et C',
        enonce: 'Réponses correctes : A et C',
        type_question: 'QCM',
        propositions: ['A', 'B', 'C'],
        points: 3,
        options: [
          { id: 'a', label: 'A', score: 1 },
          { id: 'b', label: 'B', score: 0 },
          { id: 'c', label: 'C', score: 1 },
        ],
        correctOptionIds: ['a', 'c'],
      },
      {
        id: 'q3',
        type: 'TRUE_FALSE',
        title: 'La Terre est ronde',
        enonce: 'La Terre est ronde',
        type_question: 'VRAI_FAUX',
        propositions: ['Vrai', 'Faux'],
        points: 2,
        options: [
          { id: 'true', label: 'Vrai', score: 1 },
          { id: 'false', label: 'Faux', score: 0 },
        ],
        correctOptionIds: ['true'],
      },
    ],
    settings: {},
  };

  beforeEach(async () => {
    coursApi = {
      getCoursePptx: vi.fn(() => of(new Blob(['pptx']))),
      getCourseXlsx: vi.fn(() => of(new Blob(['xlsx']))),
    };
    await TestBed.configureTestingModule({
      imports: [AdminComponent],
      providers: [
        { provide: CoursApiService, useValue: coursApi },
        {
          provide: ApiService,
          useValue: {
            getCourses: () => of([]),
            getQuizzes: () => of([quiz]),
            getSurveys: () => of([]),
            getTests: () => of([]),
            validateCourse: () => of(undefined),
            validateQuiz: () => of(undefined),
            validateSurvey: () => of(undefined),
            validateTest: () => of(undefined),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('calculates the quiz score and shows the selected and correct answers', () => {
    component.ouvrirApercuQuiz({
      id: quiz.id,
      type: 'quiz',
      titre: quiz.titre,
      description: quiz.description ?? '',
      statut: quiz.statut,
      creeLe: quiz.cree_le,
      quiz,
    });

    component.selectionnerOption(quiz.questions[0], 'a');
    component.selectionnerOption(quiz.questions[1], 'a');
    component.selectionnerOption(quiz.questions[1], 'c');
    component.selectionnerOption(quiz.questions[2], 'false');

    component.corrigerQuiz();
    const resultat = component.resultatQuiz;

    expect(resultat?.noteObtenue).toBe(5);
    expect(resultat?.noteMaximale).toBe(7);
    expect(resultat?.pourcentage).toBe(71);
    expect(resultat?.questions[0].reponseCorrecte).toEqual(['a']);
    expect(resultat?.questions[0].reponsesUtilisateur).toEqual(['a']);
    expect(resultat?.questions[1].pointsObtenus).toBe(3);
    expect(resultat?.questions[2].reponseCorrecte).toEqual(['true']);
    expect(resultat?.questions[0].estCorrect).toBe(true);
  });

  it('shows one correction question at a time and advances with pass', () => {
    component.ouvrirApercuQuiz({
      id: quiz.id,
      type: 'quiz',
      titre: quiz.titre,
      description: quiz.description ?? '',
      statut: quiz.statut,
      creeLe: quiz.cree_le,
      quiz,
    });

    component.corrigerQuiz();
    expect(component.indexQuestionCorrection).toBe(0);

    component.passerQuestionCorrection();
    expect(component.indexQuestionCorrection).toBe(1);

    component.passerQuestionCorrection();
    component.passerQuestionCorrection();
    expect(component.resultatQuiz?.questions.length).toBe(3);
  });

  it('returns all answers and the exact result for an incorrect selection', () => {
    component.ouvrirApercuQuiz({
      id: quiz.id,
      type: 'quiz',
      titre: quiz.titre,
      description: quiz.description ?? '',
      statut: quiz.statut,
      creeLe: quiz.cree_le,
      quiz,
    });

    component.selectionnerOption(quiz.questions[0], 'b');
    component.selectionnerOption(quiz.questions[1], 'a');
    component.selectionnerOption(quiz.questions[2], 'false');

    component.corrigerQuiz();
    const resultat = component.resultatQuiz;

    expect(resultat?.noteObtenue).toBe(0);
    expect(resultat?.questions[0].estCorrect).toBe(false);
    expect(resultat?.questions[1].pointsObtenus).toBe(0);
    expect(resultat?.questions[2].estCorrect).toBe(false);
  });

  it('accepts the expected answer for a short-text question ignoring case and extra spaces', () => {
    const question = {
      id: 'q-short-text',
      type: 'SHORT_TEXT' as const,
      title: 'Quel cadenas doit être utilisé ?',
      enonce: 'Quel cadenas doit être utilisé ?',
      type_question: 'REPONSE_COURTE',
      propositions: [],
      points: 2,
      correctAnswer: 'Cadenas personnel',
      reponse_correcte: 'Cadenas personnel',
    };
    const quizOuvert: Quiz = { ...quiz, id: 'quiz-open', questions: [question], settings: {} };

    component.ouvrirApercuQuiz({
      id: quizOuvert.id,
      type: 'quiz',
      titre: quizOuvert.titre,
      description: quizOuvert.description ?? '',
      statut: quizOuvert.statut,
      creeLe: quizOuvert.cree_le,
      quiz: quizOuvert,
    });
    component.repondre(question, '  CADENAS   personnel  ');

    component.corrigerQuiz();

    expect(component.resultatQuiz?.questions[0].estCorrect).toBe(true);
    expect(component.resultatQuiz?.questions[0].reponsesUtilisateur).toEqual([
      '  CADENAS   personnel  ',
    ]);
    expect(component.resultatQuiz?.questions[0].reponseCorrecte).toEqual(['Cadenas personnel']);
    expect(component.resultatQuiz?.noteObtenue).toBe(2);
  });

  it('opens a learner PDF preview when the course has no lessons', () => {
    const coursePdf: ValidationItem = {
      id: 'course-pdf',
      type: 'cours',
      titre: 'Formation PDF',
      description: '',
      statut: 'SOUMIS_N1',
      creeLe: '2026-10-14T00:00:00Z',
      cours: {
        id: 'course-pdf',
        titre: 'Formation PDF',
        processus_id: 'processus-1',
        ligne_id: null,
        plan_id: null,
        fonction_id: null,
        statut: 'SOUMIS_N1',
        cree_par: 'manager-1',
        cree_le: '2026-10-14T00:00:00Z',
        pdf_url: 'http://192.168.12.172:3000/uploads/formation.pdf',
        modules: [],
        lecons: [],
      },
    };

    component.ouvrirApercuCours(coursePdf);
    fixture.detectChanges();

    expect(component.pdfUrlApercu).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.reader-pdf-frame')).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Document PDF');
  });

  it('loads the Excel source in the learner preview during course validation', () => {
    const course = {
      id: 'course-xlsx',
      titre: 'Formation Excel',
      processus_id: 'processus-1',
      ligne_id: null,
      plan_id: null,
      fonction_id: null,
      statut: 'SOUMIS_N1',
      cree_par: 'manager-1',
      cree_le: '2026-10-14T00:00:00Z',
      xlsx_url: '/api/courses/course-xlsx/xlsx',
      modules: [],
    } as NonNullable<ValidationItem['cours']>;

    component.ouvrirApercuCours({
      id: course.id,
      type: 'cours',
      titre: course.titre,
      description: '',
      statut: course.statut,
      creeLe: course.cree_le,
      cours: course,
    });

    expect(coursApi.getCourseXlsx).toHaveBeenCalledWith(course.id);
    expect(component.vueDocumentSource).toBe(true);
    expect(component.documentXlsxApercu?.name).toBe('Formation Excel.xlsx');
    expect(component.formatDocumentSource).toBe('xlsx');
  });

  it('loads the PowerPoint source in the learner preview during course validation', async () => {
    const course = {
      id: 'course-pptx',
      titre: 'Formation PowerPoint',
      processus_id: 'processus-1',
      ligne_id: null,
      plan_id: null,
      fonction_id: null,
      statut: 'SOUMIS_N1',
      cree_par: 'manager-1',
      cree_le: '2026-10-14T00:00:00Z',
      pptx_url: '/api/courses/course-pptx/pptx',
      modules: [],
    } as NonNullable<ValidationItem['cours']>;

    component.ouvrirApercuCours({
      id: course.id,
      type: 'cours',
      titre: course.titre,
      description: '',
      statut: course.statut,
      creeLe: course.cree_le,
      cours: course,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(coursApi.getCoursePptx).toHaveBeenCalledWith(course.id);
    expect(component.vueDocumentSource).toBe(true);
    expect(component.documentPptxApercu).toBeInstanceOf(ArrayBuffer);
    expect(component.formatDocumentSource).toBe('pptx');
  });

  it('shows only terminal subchapters in the course validation preview', () => {
    const course = {
      id: 'course-hierarchy',
      titre: 'Formation hiérarchique',
      processus_id: 'processus-1',
      ligne_id: null,
      plan_id: null,
      fonction_id: null,
      statut: 'SOUMIS_N1',
      cree_par: 'manager-1',
      cree_le: '2026-10-14T00:00:00Z',
      modules: [
        {
          id: 'module-1',
          cours_id: 'course-hierarchy',
          titre: 'Module',
          ordre: 1,
          lecons: [
            {
              id: 'parent-1',
              cours_id: 'course-hierarchy',
              module_id: 'module-1',
              parent_id: null,
              titre: 'Chapitre parent',
              ordre: 1,
              statut: 'BROUILLON',
              contenu_texte: 'Texte parent à ignorer',
              sous_chapitres: [
                {
                  id: 'child-1',
                  cours_id: 'course-hierarchy',
                  module_id: 'module-1',
                  parent_id: 'parent-1',
                  titre: 'Sous-chapitre affichable',
                  ordre: 1,
                  statut: 'BROUILLON',
                  contenu_texte: '<p>Contenu enfant</p>',
                  sous_chapitres: [],
                },
              ],
            },
          ],
        },
      ],
    } as unknown as NonNullable<ValidationItem['cours']>;

    component.ouvrirApercuCours({
      id: course.id,
      type: 'cours',
      titre: course.titre,
      description: '',
      statut: course.statut,
      creeLe: course.cree_le,
      cours: course,
    });
    fixture.detectChanges();

    expect(component.modulesApercu[0].lecons.map((lecon) => lecon.id)).toEqual(['child-1']);
    expect(component.leconApercue?.contenu_texte).toBe('<p>Contenu enfant</p>');
  });

  it('renders table markup in the learner preview during course validation', () => {
    const course = {
      id: 'course-table',
      titre: 'Formation avec tableau',
      processus_id: 'processus-1',
      ligne_id: null,
      plan_id: null,
      fonction_id: null,
      statut: 'SOUMIS_N1',
      cree_par: 'manager-1',
      cree_le: '2026-10-14T00:00:00Z',
      modules: [
        {
          id: 'module-table',
          cours_id: 'course-table',
          titre: 'Module',
          ordre: 1,
          lecons: [
            {
              id: 'lesson-table',
              cours_id: 'course-table',
              module_id: 'module-table',
              parent_id: null,
              titre: 'Leçon avec tableau',
              ordre: 1,
              statut: 'BROUILLON',
              contenu_texte:
                '<table><thead><tr><th>Rang</th><th>Exportateur</th></tr></thead><tbody><tr><td>1</td><td>France</td></tr></tbody></table>',
              sous_chapitres: [],
            },
          ],
        },
      ],
    } as unknown as NonNullable<ValidationItem['cours']>;

    component.ouvrirApercuCours({
      id: course.id,
      type: 'cours',
      titre: course.titre,
      description: '',
      statut: course.statut,
      creeLe: course.cree_le,
      cours: course,
    });
    fixture.detectChanges();

    const table = fixture.nativeElement.querySelector('.reader-body table');
    expect(table).toBeTruthy();
    expect(table.querySelectorAll('th')).toHaveLength(2);
    expect(table.textContent).toContain('Exportateur');
    expect(table.textContent).toContain('France');
  });
});
