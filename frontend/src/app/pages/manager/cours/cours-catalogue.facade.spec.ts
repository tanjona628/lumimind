import { firstValueFrom, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ApiService, Course, Quiz } from '../../../services/api/api.services';
import { CreationCoursDocumentService } from '../creation-cours/services/documents/creation-cours-document.service';
import { CoursCatalogue, CoursCatalogueFacade } from './cours-catalogue.facade';

function creerServiceDocument(): CreationCoursDocumentService {
  return {
    extrairePlanExcel: vi.fn(async () => []),
    extrairePlanPowerPoint: vi.fn(async () => []),
  } as unknown as CreationCoursDocumentService;
}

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
    const facade = new CoursCatalogueFacade(api as unknown as ApiService, creerServiceDocument());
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
    const facade = new CoursCatalogueFacade(api as unknown as ApiService, creerServiceDocument());
    let statistics = {
      quizCountByCourse: new Map<string, number>(),
      questionCountByCourse: new Map<string, number>(),
      associatedQuizCountByCourse: new Map<string, number>(),
      quizzesByCourse: new Map<string, Quiz[]>(),
    };

    facade.getQuizStatistics().subscribe((value) => (statistics = value));

    expect(statistics.quizCountByCourse.get('course-1')).toBe(2);
    expect(statistics.questionCountByCourse.get('course-1')).toBe(2);
    expect(statistics.associatedQuizCountByCourse.get('course-1')).toBe(2);
    expect(statistics.quizzesByCourse.get('course-1')?.map((quiz) => quiz.id)).toEqual([
      'quiz-1',
      'quiz-2',
    ]);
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
    const facade = new CoursCatalogueFacade(
      { getCourses: vi.fn(() => of([course])) } as unknown as ApiService,
      creerServiceDocument(),
    );
    let catalogue: CoursCatalogue[] = [];

    facade.getCourses().subscribe((items) => {
      catalogue = items;
    });

    expect(catalogue[0].nombreDocuments).toBe(2);
  });

  it('extrait les diapositives PPTX en éléments de table des matières', async () => {
    const blob = new Blob(['pptx']);
    const api = {
      getCourseDocumentById: vi.fn(() => of(blob)),
    };
    const extrairePlanPowerPoint = vi.fn(async () => [
      {
        code: '01',
        titre: 'Présentation',
        lecons: [
          { code: '01.1', titre: 'Introduction', complete: false, contenu: '' },
          { code: '01.2', titre: 'Conclusion', complete: false, contenu: '' },
        ],
      },
    ]);
    const documentService = {
      extrairePlanExcel: vi.fn(async () => []),
      extrairePlanPowerPoint,
    } as unknown as CreationCoursDocumentService;
    const facade = new CoursCatalogueFacade(api as unknown as ApiService, documentService);
    const course = {
      id: 'course-pptx',
      titre: 'Présentation',
      documents: [{
        id: 'pptx-1',
        nom: 'presentation.pptx',
        format: 'pptx',
        source_modules: [],
      }],
    } as unknown as CoursCatalogue;

    const modules = await firstValueFrom(facade.getPowerPointTocSupplement(course));

    expect(api.getCourseDocumentById).toHaveBeenCalledWith('course-pptx', 'pptx-1');
    expect(extrairePlanPowerPoint).toHaveBeenCalledOnce();
    expect(modules).toMatchObject([
      {
        documentId: 'pptx-1',
        documentFormat: 'pptx',
        titre: 'Présentation',
        items: ['Introduction', 'Conclusion'],
      },
    ]);
  });

  it('affiche les tables des matières de chaque document et leurs sous-chapitres', () => {
    const course: Course = {
      id: 'multi-document-course',
      titre: 'Cours multi-documents',
      description: 'Objectifs saisis avant la mise à jour.',
      processus_id: 'process-1',
      ligne_id: null,
      plan_id: null,
      fonction_id: null,
      statut: 'BROUILLON',
      cree_par: 'manager-1',
      cree_le: '2026-10-23T00:00:00Z',
      modules: [],
      source_modules: [
        {
          titre: 'Sécurité',
          ordre: 1,
          lecons: [
            {
              titre: 'Principes',
              sous_chapitres: [{ titre: 'Équipements de protection' }],
            },
          ],
        },
      ],
      documents: [
        {
          id: 'doc-1',
          nom: 'support-a.pdf',
          format: 'pdf',
          ordre: 1,
          url: '',
          source_modules: [
            {
              titre: 'Sécurité',
              ordre: 1,
              lecons: [
                {
                  titre: 'Principes',
                  sous_chapitres: [{ titre: 'Équipements de protection' }],
                },
              ],
            },
          ],
        },
        {
          id: 'doc-2',
          nom: 'support-b.pdf',
          format: 'pdf',
          ordre: 2,
          url: '',
          source_modules: [
            {
              titre: 'Procédures',
              ordre: 1,
              lecons: [{ titre: 'Consignation' }],
            },
          ],
        },
      ],
    };
    const facade = new CoursCatalogueFacade({
      getCourses: vi.fn(() => of([course])),
    } as unknown as ApiService, creerServiceDocument());
    let catalogue: CoursCatalogue[] = [];

    facade.getCourses().subscribe((items) => {
      catalogue = items;
    });

    expect(
      catalogue[0].modules?.map(({ titre, duree, items, document }) => ({
        titre,
        duree,
        items,
        document,
      })),
    ).toEqual([
      {
        titre: 'Sécurité',
        duree: '2 leçons',
        items: ['Principes', 'Équipements de protection'],
        document: 'support-a.pdf',
      },
      {
        titre: 'Procédures',
        duree: '1 leçon',
        items: ['Consignation'],
        document: 'support-b.pdf',
      },
    ]);
    expect(catalogue[0].duree).toBe('2 modules · 3 leçons');
    expect(catalogue[0].objectifs).toEqual(['Objectifs saisis avant la mise à jour.']);
  });

  it('conserve la table des matières principale si elle complète celles des documents', () => {
    const course: Course = {
      id: 'legacy-primary-document-course',
      titre: 'Cours avec document principal historique',
      processus_id: 'process-1',
      ligne_id: null,
      plan_id: null,
      fonction_id: null,
      statut: 'BROUILLON',
      cree_par: 'manager-1',
      cree_le: '2026-10-23T00:00:00Z',
      modules: [],
      source_modules: [
        {
          titre: 'Sécurité',
          ordre: 1,
          lecons: [{ titre: 'Principes' }],
        },
      ],
      documents: [
        {
          id: 'doc-2',
          nom: 'support-b.pdf',
          format: 'pdf',
          ordre: 2,
          url: '',
          source_modules: [
            {
              titre: 'Procédures',
              ordre: 1,
              lecons: [{ titre: 'Consignation' }],
            },
          ],
        },
      ],
    };
    const facade = new CoursCatalogueFacade({
      getCourses: vi.fn(() => of([course])),
    } as unknown as ApiService, creerServiceDocument());
    let catalogue: CoursCatalogue[] = [];

    facade.getCourses().subscribe((items) => {
      catalogue = items;
    });

    expect(catalogue[0].modules?.map(({ titre, document }) => [titre, document])).toEqual([
      ['Sécurité', 'Document principal'],
      ['Procédures', 'support-b.pdf'],
    ]);
  });

  it('extrait les onglets du fichier Excel historique quand sa table des matières manque', async () => {
    const course: Course = {
      id: 'legacy-excel-course',
      titre: 'Cours Excel',
      processus_id: 'process-1',
      ligne_id: null,
      plan_id: null,
      fonction_id: null,
      statut: 'BROUILLON',
      cree_par: 'manager-1',
      cree_le: '2026-10-23T00:00:00Z',
      xlsx_url: '/api/courses/legacy-excel-course/xlsx',
    };
    const api = {
      getCourses: vi.fn(() => of([course])),
      getCourseDocument: vi.fn(() => of(new Blob(['xlsx']))),
    };
    const extrairePlanExcel = vi.fn(async () => [
      {
        titre: 'Cours Excel',
        lecons: [{ titre: 'Synthèse' }, { titre: 'Données' }],
      },
    ]);
    const documentService = {
      extrairePlanExcel,
    } as unknown as CreationCoursDocumentService;
    const facade = new CoursCatalogueFacade(api as unknown as ApiService, documentService);
    let catalogue: CoursCatalogue[] = [];
    facade.getCourses().subscribe((items) => {
      catalogue = items;
    });
    const modulesExcel = await firstValueFrom(facade.getExcelTocSupplement(catalogue[0]));

    expect(api.getCourseDocument).toHaveBeenCalledWith('legacy-excel-course', 'xlsx');
    expect(extrairePlanExcel).toHaveBeenCalledOnce();
    expect(modulesExcel).toMatchObject([
      {
        titre: 'Cours Excel',
        duree: '2 leçons',
        items: ['Synthèse', 'Données'],
        document: 'Cours Excel.xlsx',
        documentFormat: 'xlsx',
      },
    ]);
  });

  it('extrait les onglets d’un document Excel enregistré sans table des matières', async () => {
    const course: Course = {
      id: 'course-with-excel-document',
      titre: 'Cours',
      processus_id: 'process-1',
      ligne_id: null,
      plan_id: null,
      fonction_id: null,
      statut: 'BROUILLON',
      cree_par: 'manager-1',
      cree_le: '2026-10-23T00:00:00Z',
      documents: [
        {
          id: 'excel-document',
          nom: 'support.xlsx',
          format: 'xlsx',
          ordre: 2,
          url: '/api/courses/course-with-excel-document/documents/excel-document',
          source_modules: [],
        },
      ],
    };
    const api = {
      getCourses: vi.fn(() => of([course])),
      getCourseDocumentById: vi.fn(() => of(new Blob(['xlsx']))),
    };
    const documentService = {
      extrairePlanExcel: vi.fn(async () => [
        { titre: 'support', lecons: [{ titre: 'Résumé' }] },
      ]),
    } as unknown as CreationCoursDocumentService;
    const facade = new CoursCatalogueFacade(api as unknown as ApiService, documentService);
    const catalogue = await firstValueFrom(facade.getCourses());

    await firstValueFrom(facade.getExcelTocSupplement(catalogue[0]));

    expect(api.getCourseDocumentById).toHaveBeenCalledWith(
      'course-with-excel-document',
      'excel-document',
    );
    expect(documentService.extrairePlanExcel).toHaveBeenCalledOnce();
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
    const facade = new CoursCatalogueFacade(api as unknown as ApiService, creerServiceDocument());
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
