import { AssessmentQuestionDraft } from '../../../../services/api/api.services';

export function libelleReponseBrouillon(question: AssessmentQuestionDraft): string {
  const reponses = question.options
    .filter((option) => question.correctOptionIds.includes(option.id))
    .map((option) => option.label)
    .filter(Boolean);
  if (reponses.length) return reponses.join(', ');
  return question.correctAnswer.trim() || 'Non renseignée';
}
