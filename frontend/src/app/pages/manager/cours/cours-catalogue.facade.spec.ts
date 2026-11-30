import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ApiService, Course } from '../../../services/api/api.services';
import { CoursCatalogue, CoursCatalogueFacade } from './cours-catalogue.facade';

describe('CoursCatalogueFacade', () => {
  it('adapts courses and groups them by process with quiz counts', () => {
    const courses: Course[] = [
      {
        id: 'course-2',
        titre: 'Cours B',
        processus_id: 'process-1',
        processus_label: 'Production',
        ligne_id: null,
        plan_id: null,
        fonction_id: null,
        statut: 'BROUILLON',
        cree_par: 'manager-1',
        cree_le: '2026-10-23T00:00:00Z',
        modules: [],
        documents: [
          { id: 'doc-1', nom: 'support.pdf', format: 'pdf', ordre: 1, url: '', source_modules: [] },
          { id: 'doc-2', nom: 'support.docx', format: 'docx', ordre: 2, url: '', source_modules: [] },
        ],
      },
      {
        id: 'course-1',
        titre: 'Cours A',
        processus_id: 'process-1',
        ligne_id: null,
        plan_id: null,
        fonction_id: null,
        processus_label: 'Production',
        statut: 'BROUILLON',
        cree_par: 'manager-1',
        cree_le: '2026-10-23T00:00:00Z',
        modules: [],
      },
    ];
    const api = {
      getCourses: vi.fn(() => of(courses)),
      getQuizzes: vi.fn(() =>
        of([
          { id: 'quiz-1', cours_id: 'course-1' },
          { id: 'quiz-2', cours_id: 'course-1' },
          { id: 'quiz-3', cours_id: null },
        ]),
      ),
    };
    const facade = new CoursCatalogueFacade(api as unknown as ApiService);
    let catalogue: CoursCatalogue[] = [];
    facade.getCourses().subscribe((items) => {
      catalogue = items;
    });

    expect(facade.groupByProcessus(catalogue)).toMatchObject([
      {
        processusId: 'process-1',
        processusLabel: 'Production',
        cours: [{ id: 'course-1' }, { id: 'course-2' }],
        isOpen: false,
      },
    ]);
    expect(catalogue.find((course) => course.id === 'course-2')?.nombreDocuments).toBe(2);
    let quizCounts = new Map<string, number>();
    facade.getQuizCounts().subscribe((counts) => (quizCounts = counts));
    expect(quizCounts.get('course-1')).toBe(2);
    expect(quizCounts.has('course-2')).toBe(false);
  });

  it('ne compte pas les banques de questions comme des quiz du cours', () => {
    const api = {
      getQuizzes: vi.fn(() =>
        of([
          {
            id: 'bank-1',
            cours_id: 'course-1',
            module_id: 'module-1',
            questions: [{ id: 'q1' }, { id: 'q2' }],
            settings: { questionBank: true },
          },
          {
            id: 'quiz-1',
            cours_id: 'course-1',
            module_id: 'module-1',
            questions: [{ id: 'q3' }],
            settings: { questionBank: false },
          },
          {
            id: 'quiz-2',
            cours_id: 'course-1',
            module_id: null,
            questions: [{ id: 'q4' }],
            settings: { questionBank: false },
          },
        ]),
      ),
    };
    const facade = new CoursCatalogueFacade(api as unknown as ApiService);
    let statistics = {
      quizCountByCourse: new Map<string, number>(),
      questionCountByCourse: new Map<string, number>(),
      associatedQuizCountByCourse: new Map<string, number>(),
    };

    facade.getQuizStatistics().subscribe((value) => (statistics = value));

    expect(statistics.quizCountByCourse.get('course-1')).toBe(2);
    expect(statistics.questionCountByCourse.get('course-1')).toBe(2);
    expect(statistics.associatedQuizCountByCourse.get('course-1')).toBe(2);
  });

  it('compte les documents historiques à partir de leur format lorsqu’il n’y a pas de liste', () => {
    const course: Course = {
      id: 'legacy-course',
      titre: 'Cours historique',
      processus_id: 'process-1',
      ligne_id: null,
      plan_id: null,
      fonction_id: null,
      statut: 'BROUILLON',
      cree_par: 'manager-1',
      cree_le: '2026-10-23T00:00:00Z',
      pdf_url: '/api/courses/legacy-course/pdf',
      xlsx_url: '/api/courses/legacy-course/xlsx',
    };
    const facade = new CoursCatalogueFacade({ getCourses: vi.fn(() => of([course])) } as unknown as ApiService);
    let catalogue: CoursCatalogue[] = [];

    facade.getCourses().subscribe((items) => {
      catalogue = items;
    });

    expect(catalogue[0].nombreDocuments).toBe(2);
  });

  it('uses the rognage marker in modules and source modules to select the question-bank mode', () => {
    const courses: Course[] = [
      {
        id: 'cropped-module-course',
        titre: 'Rognage dans un sous-chapitre',
        processus_id: 'process-1',
        ligne_id: null,
        plan_id: null,
        fonction_id: null,
        statut: 'BROUILLON',
        cree_par: 'manager-1',
        cree_le: '2026-10-23T00:00:00Z',
        modules: [{
          id: 'module-1',
          cours_id: 'cropped-module-course',
          titre: 'Module 1',
          ordre: 1,
          lecons: [{
            id: 'lesson-1',
            cours_id: 'cropped-module-course',
            titre: 'Leçon 1',
            ordre: 1,
            statut: 'BROUILLON',
            sous_chapitres: [{
              id: 'lesson-2',
              cours_id: 'cropped-module-course',
              titre: 'Sous-chapitre',
              ordre: 1,
              statut: 'BROUILLON',
              contenu_texte: '<section data-rognage-id="crop-1"></section>',
            }],
          }],
        }],
      },
      {
        id: 'cropped-source-course',
        titre: 'Rognage dans une source',
        processus_id: 'process-1',
        ligne_id: null,
        plan_id: null,
        fonction_id: null,
        statut: 'BROUILLON',
        cree_par: 'manager-1',
        cree_le: '2026-10-23T00:00:00Z',
        source_modules: [{
          titre: 'Module source',
          ordre: 1,
          lecons: [{
            titre: 'Leçon source',
            contenu_texte: '<section data-rognage-id="crop-2"></section>',
          }],
        }],
      },
      {
        id: 'uncropped-course',
        titre: 'Sans rognage',
        processus_id: 'process-1',
        ligne_id: null,
        plan_id: null,
        fonction_id: null,
        statut: 'BROUILLON',
        cree_par: 'manager-1',
        cree_le: '2026-10-23T00:00:00Z',
      },
    ];
    const api = { getCourses: vi.fn(() => of(courses)) };
    const facade = new CoursCatalogueFacade(api as unknown as ApiService);
    let catalogue: CoursCatalogue[] = [];

    facade.getCourses().subscribe((items) => {
      catalogue = items;
    });

    expect(catalogue.map((course) => course.banqueQuestionsParModule)).toEqual([
      true,
      true,
      false,
    ]);
  });
});
