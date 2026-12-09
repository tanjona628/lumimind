import { AssessmentQuestionDraft } from '../../../../services/api/api.services';

type QuestionScorable = Pick<AssessmentQuestionDraft, 'id' | 'points'>;

export function pointsAttribuesQuestion(
  question: QuestionScorable,
  pointsParQuestion: Record<string, number> | undefined,
  utiliserPointsParQuestion: boolean,
): number {
  return utiliserPointsParQuestion
    ? (pointsParQuestion?.[question.id] ?? question.points)
    : question.points;
}

export function totalPointsAttribues(
  questions: QuestionScorable[],
  pointsParQuestion: Record<string, number> | undefined,
  utiliserPointsParQuestion: boolean,
): number {
  return questions.reduce(
    (total, question) =>
      total + pointsAttribuesQuestion(question, pointsParQuestion, utiliserPointsParQuestion),
    0,
  );
}

export function calculerRepartitionAleatoire(
  questions: QuestionScorable[],
  noteMaximale: number,
  aleatoire: () => number = Math.random,
): Record<string, number> | null {
  if (!questions.length) return {};

  const total = Math.round(Number(noteMaximale) * 100);
  if (!Number.isSafeInteger(total) || total < 1) return null;

  const base = Math.floor(total / questions.length);
  const pointsRestants = total % questions.length;
  const indices = questions.map((_, index) => index);
  for (let index = indices.length - 1; index > 0; index--) {
    const randomIndex = Math.floor(aleatoire() * (index + 1));
    [indices[index], indices[randomIndex]] = [indices[randomIndex], indices[index]];
  }
  const indicesSupplementaires = new Set(indices.slice(0, pointsRestants));

  return Object.fromEntries(
    questions.map((question, index) => [
      question.id,
      (base + (indicesSupplementaires.has(index) ? 1 : 0)) / 100,
    ]),
  );
}

export function repartitionAleatoireValide(
  questions: QuestionScorable[],
  pointsParQuestion: Record<string, number> | undefined,
  noteMaximale: number,
): boolean {
  if (!pointsParQuestion || Object.keys(pointsParQuestion).length !== questions.length) {
    return false;
  }
  const values = questions.map((question) => pointsParQuestion[question.id]);
  if (!values.length || values.some((value) => !Number.isFinite(value) || value < 0)) {
    return false;
  }
  const total = Number(noteMaximale);
  return (
    Math.abs(values.reduce((sum, value) => sum + value, 0) - total) <= 0.001 &&
    Math.max(...values) - Math.min(...values) <= 0.010001
  );
}
