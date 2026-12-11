import { describe, expect, it } from 'vitest';
import type { Course, Quiz } from '../../../../services/api/api.services';
import {
  categorieQuiz,
  classeStatutQuiz,
  estBanqueDeQuestions,
  libelleNiveauQuiz,
  libelleStatutQuiz,
  peutGererQuiz,
  sourceQuiz,
} from './quiz-list-display';

function quiz(overrides: Partial<Quiz> = {}): Quiz {
  return {
    id: 'quiz-1',
    titre: 'QCM de test',
    statut: 'BROUILLON',
    niveau: 'INTERMEDIAIRE',
    questions: [],
    cree_le: '2025-01-01T00:00:00Z',
    cours_id: null,
    lecon_id: null,
    ...overrides,
  } as Quiz;
}

describe('quiz list display helpers', () => {
  it('classifies course and lesson quizzes and resolves their source', () => {
    const courseQuiz = quiz({ cours_id: 'course-1' });
    const lessonQuiz = quiz({ lecon_id: 'lesson-1' });

    expect(categorieQuiz(courseQuiz)).toBe('Cours');
    expect(categorieQuiz(lessonQuiz)).toBe('Cours');
    expect(categorieQuiz(quiz())).toBe('Autres');
    expect(sourceQuiz(courseQuiz, [{ id: 'course-1', titre: 'Formation' } as Course])).toBe(
      'Formation',
    );
    expect(sourceQuiz(lessonQuiz, [])).toBe('Leçon associée');
    expect(sourceQuiz(quiz(), [])).toBe('Aucune source');
  });

  it('keeps status, level, management and question-bank labels consistent', () => {
    expect(libelleNiveauQuiz('MOYEN')).toBe('Intermédiaire');
    expect(libelleStatutQuiz('PUBLIE')).toBe('Publié');
    expect(libelleStatutQuiz('VALIDE_N1')).toBe('Validé');
    expect(classeStatutQuiz('PUBLIE')).toContain('bg-[#DFF7E5]');
    expect(peutGererQuiz(quiz({ statut: 'BROUILLON' }))).toBe(true);
    expect(peutGererQuiz(quiz({ statut: 'PUBLIE' }))).toBe(false);
    expect(
      estBanqueDeQuestions(
        quiz({ settings: { questionBank: true } as Quiz['settings'] }),
        null,
      ),
    ).toBe(true);
  });
});
