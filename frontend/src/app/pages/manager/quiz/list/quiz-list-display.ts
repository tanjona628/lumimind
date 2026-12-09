import type { Course, Quiz } from '../../../../services/api/api.services';
import { estNomQuizDuCours } from '../domain/quiz-naming';

export function categorieQuiz(quiz: Quiz): string {
  return quiz.cours_id || quiz.settings?.courseId || quiz.lecon_id ? 'Cours' : 'Autres';
}

export function libelleNiveauQuiz(niveau: string): string {
  const libelles: Record<string, string> = {
    FACILE: 'Facile',
    DEBUTANT: 'Débutant',
    INTERMEDIAIRE: 'Intermédiaire',
    MOYEN: 'Intermédiaire',
    DIFFICILE: 'Difficile',
    AVANCE: 'Avancé',
  };
  return libelles[niveau.toUpperCase()] ?? niveau;
}

export function libelleStatutQuiz(statut: string): string {
  const libelles: Record<string, string> = {
    PUBLIE: 'Publié',
    BROUILLON: 'Brouillon',
    SOUMIS_N1: 'En attente de validation',
    VALIDE_N1: 'Validé · prêt à publier',
    PLANIFIE: 'Publication programmée',
    ARCHIVE: 'Archivé',
  };
  return libelles[statut.toUpperCase()] ?? statut;
}

export function classeStatutQuiz(statut: string): string {
  return statut === 'PUBLIE' ? 'bg-[#DFF7E5] text-[#1E1E1E]' : 'bg-[#EEF3EF] text-[#3E4D47]';
}

export function sourceQuiz(quiz: Quiz, courses: Course[]): string {
  const courseId = quiz.cours_id || quiz.settings?.courseId || null;
  if (courseId) {
    return courses.find((course) => course.id === courseId)?.titre ?? 'Consigne associée';
  }
  return quiz.lecon_id ? 'Leçon associée' : 'Aucune source';
}

export function peutGererQuiz(quiz: Quiz): boolean {
  return ['BROUILLON', 'VALIDE_N1', 'PLANIFIE'].includes(quiz.statut);
}

export function estBanqueDeQuestions(
  quiz: Quiz,
  titreCours: string | null | undefined,
): boolean {
  return (
    quiz.settings?.questionBank === true ||
    quiz.titre.startsWith('Banque · ') ||
    estNomQuizDuCours(quiz.titre, titreCours)
  );
}
