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
      },
    ]);
    let quizCounts = new Map<string, number>();
    facade.getQuizCounts().subscribe((counts) => (quizCounts = counts));
    expect(quizCounts.get('course-1')).toBe(2);
    expect(quizCounts.has('course-2')).toBe(false);
  });
});
