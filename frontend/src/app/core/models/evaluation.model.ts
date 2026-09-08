import { Question } from './question.model';
export interface Evaluation {
  id: string;
  coursId: string;
  titre: string;
  questions: Question[];
}

