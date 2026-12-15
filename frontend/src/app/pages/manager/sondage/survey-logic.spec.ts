import { describe, expect, it } from 'vitest';

import type { AssessmentQuestionDraft, SurveyGroupDraft } from '../../../services/api/api.services';
import { calculateSurveyVisibility } from './survey-logic';

const question = (id: string, extra: Partial<AssessmentQuestionDraft> = {}) =>
  ({
    id,
    title: id,
    type: 'SINGLE_CHOICE',
    options: [],
    required: false,
    showIfQuestionId: '',
    showIfValue: '',
    ...extra,
  }) as AssessmentQuestionDraft;

const group = (id: string, questions: AssessmentQuestionDraft[], visibleIf?: SurveyGroupDraft['visibleIf']) =>
  ({ id, titre: id, description: '', ordre: 0, questions, visibleIf }) as SurveyGroupDraft;

describe('survey conditional visibility', () => {
  it('evaluates AND/OR scenarios and reveals groups and questions in order', () => {
    const groups = [
      group('first', [question('age', { type: 'NUMERIC' }), question('consent')]),
      group(
        'conditional',
        [
          question('details', {
            visibleIf: {
              logic: 'OR',
              rules: [
                {
                  logic: 'AND',
                  rules: [
                    { source: 'age', op: '>=', value: 18 },
                    { source: 'consent', op: '==', value: 'yes' },
                  ],
                },
                { logic: 'AND', rules: [{ source: 'consent', op: '==', value: 'guardian' }] },
              ],
            },
          }),
        ],
        { logic: 'AND', rules: [{ source: 'age', op: '>=', value: 18 }] },
      ),
    ];

    const result = calculateSurveyVisibility(groups, { age: 20, consent: 'yes', details: 'value' });

    expect(result.visibleGroupIds).toEqual(new Set(['first', 'conditional']));
    expect(result.visibleQuestionIds).toEqual(new Set(['age', 'consent', 'details']));
    expect(result.answers.details).toBe('value');
  });

  it('treats a hidden source as unanswered and clears dependent answers', () => {
    const groups = [
      group('one', [
        question('source'),
        question('dependent', {
          visibleIf: { logic: 'AND', rules: [{ source: 'source', op: '==', value: 'show' }] },
        }),
      ]),
      group(
        'two',
        [question('cascade', {
          visibleIf: { logic: 'AND', rules: [{ source: 'dependent', op: '!=', value: '' }] },
        })],
        { logic: 'AND', rules: [{ source: 'source', op: '==', value: 'show' }] },
      ),
    ];

    const result = calculateSurveyVisibility(groups, {
      source: 'hide',
      dependent: 'stale',
      cascade: 'stale',
    });

    expect(result.visibleQuestionIds).toEqual(new Set(['source']));
    expect(result.visibleGroupIds).toEqual(new Set(['one']));
    expect(result.answers).toEqual({ source: 'hide' });
  });

  it('supports multi-select operators and does not treat an unanswered != rule as true', () => {
    const groups = [
      group('all', [
        question('choices', { type: 'MULTIPLE_CHOICE' }),
        question('shown', {
          visibleIf: { logic: 'AND', rules: [{ source: 'choices', op: 'includes', value: 'x' }] },
        }),
        question('not-shown', {
          visibleIf: { logic: 'AND', rules: [{ source: 'missing', op: '!=', value: 'x' }] },
        }),
      ]),
    ];

    const result = calculateSurveyVisibility(groups, { choices: ['x'] });

    expect(result.visibleQuestionIds).toEqual(new Set(['choices', 'shown']));
  });

  it('supports text matching and safely rejects invalid regular expressions', () => {
    const groups = [
      group('all', [
        question('text', { type: 'SHORT_TEXT' }),
        question('contains', {
          visibleIf: { logic: 'AND', rules: [{ source: 'text', op: 'contains', value: 'abc' }] },
        }),
        question('regex', {
          visibleIf: { logic: 'AND', rules: [{ source: 'text', op: 'regex', value: '[' }] },
        }),
      ]),
    ];

    const result = calculateSurveyVisibility(groups, { text: 'abc-123' });

    expect(result.visibleQuestionIds).toEqual(new Set(['text', 'contains']));
  });
});
