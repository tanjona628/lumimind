import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import type { Quiz } from '../../../../services/api/api.services';
import { QuizListComponent } from './quiz-list.component';

function quiz(overrides: Partial<Quiz> = {}): Quiz {
  return {
    id: 'quiz-1',
    titre: 'QCM alpha',
    statut: 'BROUILLON',
    niveau: 'INTERMEDIAIRE',
    questions: [],
    cree_le: '2025-01-01T00:00:00Z',
    cours_id: 'course-1',
    lecon_id: null,
    ...overrides,
  } as Quiz;
}

describe('QuizListComponent', () => {
  it('gère localement la recherche et le filtre de catégorie', () => {
    const component = new QuizListComponent();
    component.quizs = [
      quiz(),
      quiz({
        id: 'quiz-2',
        titre: 'QCM beta',
        cours_id: null,
      }),
    ];

    component.filtreActif = 'Cours';
    expect(component.quizsFiltres.map((item) => item.id)).toEqual(['quiz-1']);

    component.recherche = 'beta';
    expect(component.quizsFiltres).toEqual([]);

    component.filtreActif = 'Tous';
    expect(component.quizsFiltres.map((item) => item.id)).toEqual(['quiz-2']);
  });
});
