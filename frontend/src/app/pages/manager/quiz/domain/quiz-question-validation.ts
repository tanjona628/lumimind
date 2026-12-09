import { AssessmentQuestionDraft } from '../../../../services/api/api.services';

const MESSAGE_CHOIX_INCOMPLETS =
  'Vérifiez les questions : les choix doivent être complets, les formulaires doivent avoir une image et des champs avec réponses attendues, et les choix multiples au moins deux bonnes réponses.';
const MESSAGE_CONDITION_INVALIDE =
  'Chaque règle conditionnelle doit cibler une question précédente et une réponse.';

export function validerContenuQuestions(
  questions: AssessmentQuestionDraft[],
): string | null {
  const questionAvecChoixIncomplets = questions.some((question) => {
    const choixObligatoires =
      question.type === 'SINGLE_CHOICE' ||
      question.type === 'MULTIPLE_CHOICE' ||
      question.type === 'VISUAL_IDENTIFICATION' ||
      question.type === 'TRUE_FALSE' ||
      question.type === 'DROPDOWN';
    const nombreBonnesReponsesMinimum = question.type === 'MULTIPLE_CHOICE' ? 2 : 1;
    const reponsesCorrectesDistinctes = new Set(question.correctOptionIds);

    return (
      (choixObligatoires &&
        (question.options.length < 2 ||
          question.options.some((option) =>
            question.type === 'VISUAL_IDENTIFICATION'
              ? !option.imageUrl?.trim()
              : !option.label.trim(),
          ) ||
          reponsesCorrectesDistinctes.size < nombreBonnesReponsesMinimum ||
          (question.type === 'VISUAL_IDENTIFICATION' && reponsesCorrectesDistinctes.size !== 1) ||
          question.correctOptionIds.some(
            (optionId) => !question.options.some((option) => option.id === optionId),
          ))) ||
      (question.type === 'FORM' &&
        (!question.imageUrl?.trim() ||
          question.formFields.length === 0 ||
          question.formFields.some(
            (field) => !field.label.trim() || !field.correctAnswer?.trim(),
          ) ||
          new Set(question.formFields.map((field) => field.id)).size !== question.formFields.length)) ||
      (question.type === 'RANKING' &&
        (question.options.length < 2 || question.options.some((option) => !option.label.trim()))) ||
      (question.type === 'MATRIX' &&
        (question.matrixRows.length < 2 ||
          question.matrixColumns.length < 2 ||
          [...question.matrixRows, ...question.matrixColumns].some((item) => !item.label.trim()) ||
          question.matrixRows.some((row) => {
            const columnId = question.correctMatrix?.[row.id];
            return !columnId || !question.matrixColumns.some((column) => column.id === columnId);
          }))) ||
      (['RATING', 'NPS', 'NUMERIC'].includes(question.type) &&
        (question.minimum === undefined ||
          question.maximum === undefined ||
          question.minimum >= question.maximum)) ||
      (['SHORT_TEXT', 'LONG_TEXT', 'NUMERIC', 'RATING', 'NPS', 'DATE', 'FILL_IN_THE_BLANK'].includes(
        question.type,
      ) &&
        !question.correctAnswer.trim()) ||
      (question.type === 'NPS' && (question.minimum !== 0 || question.maximum !== 10))
    );
  });

  if (questionAvecChoixIncomplets) return MESSAGE_CHOIX_INCOMPLETS;

  const questionConditionnelleInvalide = questions.some(
    (question, index) =>
      question.showIfQuestionId &&
      (!questions
        .slice(0, index)
        .some((previous) => previous.id === question.showIfQuestionId) ||
        !question.showIfValue.trim()),
  );

  return questionConditionnelleInvalide ? MESSAGE_CONDITION_INVALIDE : null;
}
