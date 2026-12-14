import { AssessmentQuestionDraft } from '../../../../services/api/api.services';

export interface QuestionBanqueEntry {
  key: string;
  question: AssessmentQuestionDraft;
  moduleTitle?: string;
}

export function copierQuestionAvecIdentifiant(
  question: AssessmentQuestionDraft,
  id: string,
): AssessmentQuestionDraft {
  const sourceOptions = question.options ?? [];
  const sourceMatrixRows = question.matrixRows ?? [];
  const sourceMatrixColumns = question.matrixColumns ?? [];
  const sourceCorrectOptionIds = question.correctOptionIds ?? [];
  const options = sourceOptions.map((option, index) => ({
    ...option,
    id: `${id}-option-${index + 1}`,
  }));
  const optionIds = new Map(sourceOptions.map((option, index) => [option.id, options[index].id]));
  const matrixRows = sourceMatrixRows.map((row, index) => ({
    ...row,
    id: `${id}-row-${index + 1}`,
  }));
  const matrixColumns = sourceMatrixColumns.map((column, index) => ({
    ...column,
    id: `${id}-column-${index + 1}`,
  }));
  const rowIds = new Map(sourceMatrixRows.map((row, index) => [row.id, matrixRows[index].id]));
  const columnIds = new Map(
    sourceMatrixColumns.map((column, index) => [column.id, matrixColumns[index].id]),
  );
  const correctMatrix: Record<string, string> = {};
  for (const [rowId, columnId] of Object.entries(question.correctMatrix ?? {})) {
    const newRowId = rowIds.get(rowId);
    const newColumnId = columnIds.get(columnId);
    if (newRowId && newColumnId) correctMatrix[newRowId] = newColumnId;
  }

  return {
    ...question,
    id,
    options,
    formFields: question.formFields?.map((field) => ({ ...field })) ?? [],
    matrixRows,
    matrixColumns,
    subQuestions: (question.subQuestions ?? []).map((item, index) => ({
      ...item,
      id: `${id}-field-${index + 1}`,
    })),
    correctMatrix,
    correctOptionIds: sourceCorrectOptionIds
      .map((optionId) => optionIds.get(optionId))
      .filter((optionId): optionId is string => !!optionId),
    source: question.source ? { ...question.source } : null,
  };
}

export function reconstruireQuestionsSelectionnees(
  entreesDisponibles: QuestionBanqueEntry[],
  questionsSelectionnees: Map<string, AssessmentQuestionDraft>,
): AssessmentQuestionDraft[] {
  const entreesAvecQuestion = entreesDisponibles.flatMap((entree) => {
    const question = questionsSelectionnees.get(entree.key);
    return question ? [{ entree, question }] : [];
  });
  const idsParQuestionSource = new Map<string, string>();

  for (const { entree, question } of entreesAvecQuestion) {
    if (!idsParQuestionSource.has(entree.question.id)) {
      idsParQuestionSource.set(entree.question.id, question.id);
    }
  }

  return entreesAvecQuestion.map(({ entree, question }) => ({
    ...question,
    showIfQuestionId: question.showIfQuestionId
      ? idsParQuestionSource.get(entree.question.showIfQuestionId) ?? ''
      : '',
  }));
}
