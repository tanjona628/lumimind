import type {
  AssessmentQuestionDraft,
  SurveyConditionGroup,
  SurveyConditionRule,
  SurveyGroupDraft,
} from '../../../services/api/api.services';

export interface SurveyVisibility {
  visibleGroupIds: Set<string>;
  visibleQuestionIds: Set<string>;
  answers: Record<string, unknown>;
}

const nestedQuantifier = /\([^()]*[+*{][^()]*\)[+*{]/;

export function isSurveyConditionGroup(
  node: SurveyConditionGroup | SurveyConditionRule,
): node is SurveyConditionGroup {
  return 'rules' in node;
}

export function isSurveyConditionSatisfied(
  condition: SurveyConditionGroup,
  answers: Record<string, unknown>,
): boolean {
  const results = condition.rules.map((rule) =>
    isSurveyConditionGroup(rule)
      ? isSurveyConditionSatisfied(rule, answers)
      : evaluateSurveyRule(rule, answers),
  );
  return condition.logic === 'AND' ? results.every(Boolean) : results.some(Boolean);
}

export function calculateSurveyVisibility(
  groups: SurveyGroupDraft[],
  answers: Record<string, unknown>,
): SurveyVisibility {
  const visibleGroupIds = new Set<string>();
  const visibleQuestionIds = new Set<string>();
  const visibleAnswers: Record<string, unknown> = {};
  const allQuestions = groups.flatMap((group) => group.questions);
  const conditionAnswers = { ...answers };
  for (const question of allQuestions) {
    if (Object.prototype.hasOwnProperty.call(conditionAnswers, question.id)) continue;
    const fieldIds = [
      ...(question.subQuestions ?? []).map((field) => field.id),
      ...question.matrixRows.map((row) => row.id),
    ];
    const fieldValues = Object.fromEntries(
      fieldIds
        .filter((id) => Object.prototype.hasOwnProperty.call(answers, `${question.id}::${id}`))
        .map((id) => [id, answers[`${question.id}::${id}`]]),
    );
    if (Object.keys(fieldValues).length > 0) conditionAnswers[question.id] = fieldValues;
  }

  for (const group of groups) {
    if (group.visibleIf && !isSurveyConditionSatisfied(group.visibleIf, visibleAnswers)) continue;
    visibleGroupIds.add(group.id);

    for (const question of group.questions) {
      const visible = question.visibleIf
        ? isSurveyConditionSatisfied(question.visibleIf, visibleAnswers)
        : isLegacyConditionSatisfied(question, allQuestions, visibleAnswers);
      if (!visible) continue;

      visibleQuestionIds.add(question.id);
      if (Object.prototype.hasOwnProperty.call(conditionAnswers, question.id)) {
        visibleAnswers[question.id] = conditionAnswers[question.id];
      }
    }
  }

  for (const [key, value] of Object.entries(conditionAnswers)) {
    const sourceQuestionId = key.split('::', 1)[0];
    if (visibleQuestionIds.has(sourceQuestionId) && key !== sourceQuestionId) {
      visibleAnswers[key] = value;
    }
  }

  return { visibleGroupIds, visibleQuestionIds, answers: visibleAnswers };
}

function isLegacyConditionSatisfied(
  question: AssessmentQuestionDraft,
  questions: AssessmentQuestionDraft[],
  answers: Record<string, unknown>,
): boolean {
  const sourceId = question.showIfQuestionId;
  if (!sourceId) return true;
  if (!Object.prototype.hasOwnProperty.call(answers, sourceId)) return false;

  const answer = answers[sourceId];
  if (answer === question.showIfValue) return true;
  const selectedOption = questions
    .find((item) => item.id === sourceId)
    ?.options.find((option) => option.id === answer);
  return selectedOption?.label === question.showIfValue;
}

function evaluateSurveyRule(
  rule: SurveyConditionRule,
  answers: Record<string, unknown>,
): boolean {
  const answer = answers[rule.source];
  if (isEmptyAnswer(answer)) return false;

  switch (rule.op) {
    case '==':
      return sameValue(answer, rule.value);
    case '!=':
      return !sameValue(answer, rule.value);
    case '>':
      return numericAnswer(answer) > numericAnswer(rule.value);
    case '<':
      return numericAnswer(answer) < numericAnswer(rule.value);
    case '>=':
      return numericAnswer(answer) >= numericAnswer(rule.value);
    case '<=':
      return numericAnswer(answer) <= numericAnswer(rule.value);
    case 'contains':
      return typeof answer === 'string' && typeof rule.value === 'string'
        ? answer.includes(rule.value)
        : false;
    case 'not_contains':
      return typeof answer === 'string' && typeof rule.value === 'string'
        ? !answer.includes(rule.value)
        : false;
    case 'includes':
      return Array.isArray(answer) && answer.includes(rule.value);
    case 'not_includes':
      return Array.isArray(answer) && !answer.includes(rule.value);
    case 'regex':
      if (
        typeof answer !== 'string' ||
        typeof rule.value !== 'string' ||
        answer.length > 2048 ||
        rule.value.length > 128 ||
        nestedQuantifier.test(rule.value)
      ) {
        return false;
      }
      try {
        return new RegExp(rule.value).test(answer);
      } catch {
        return false;
      }
  }
}

function isEmptyAnswer(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return true;
  if (Array.isArray(value)) return value.length === 0 || value.every(isEmptyAnswer);
  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).every(isEmptyAnswer);
  }
  return false;
}

function sameValue(left: unknown, right: unknown): boolean {
  if (typeof left === 'number' && typeof right === 'number') return left === right;
  if (typeof left === 'number' && typeof right === 'string' && right.trim()) {
    return left === Number(right);
  }
  if (typeof right === 'number' && typeof left === 'string' && left.trim()) {
    return Number(left) === right;
  }
  return typeof left === typeof right && left === right;
}

function numericAnswer(value: unknown): number {
  if (value === '' || value === null || value === undefined || typeof value === 'boolean') {
    return Number.NaN;
  }
  return Number(value);
}
