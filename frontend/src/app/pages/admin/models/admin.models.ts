import {
  Course,
  CourseModule,
  Lesson,
  Quiz,
  QuizQuestion,
  SurveyRecord,
  EvaluationTestRecord,
} from '../../../services/api/api.services';

/** Élément de la liste de validation (cours, quiz ou sondage). */
export interface ValidationItem {
  id: string;
  type: 'cours' | 'quiz' | 'sondage' | 'test';
  titre: string;
  description: string;
  statut: string;
  creeLe: string;
  cours?: Course;
  quiz?: Quiz;
  sondage?: SurveyRecord;
  test?: EvaluationTestRecord;
}

/** Résultat détaillé d'une question lors de la correction. */
export interface ResultatQuestionQuiz {
  id: string;
  titre: string;
  pointsMaximaux: number;
  pointsObtenus: number;
  reponsesUtilisateur: string[];
  reponseCorrecte: string[];
  estCorrect: boolean;
  feedback: string;
}

/** Résultat global d'un quiz/sondage. */
export interface ResultatQuiz {
  noteObtenue: number;
  noteMaximale: number;
  pourcentage: number;
  questions: ResultatQuestionQuiz[];
}

/** Module enrichi pour l'affichage aperçu cours. */
export interface ModuleApercu {
  id: string;
  titre: string;
  lecons: Lesson[];
}

/** État de la simulation apprenant (quiz ou sondage). */
export interface ApercuEvaluation {
  item: ValidationItem;
  questions: QuizQuestion[];
  reponses: Record<string, string | string[] | Record<string, string>>;
  questionActiveId: string | null;
}
