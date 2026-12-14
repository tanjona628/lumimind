import { describe, expect, it } from 'vitest';

import {
  SONDAGE_QUESTION_TYPES,
  SONDAGE_TYPE_CATEGORIES,
} from './sondage-question-types';

describe('sondage question type catalog', () => {
  it('exposes 29 distinct, described types across the requested categories', () => {
    expect(SONDAGE_QUESTION_TYPES).toHaveLength(29);
    expect(new Set(SONDAGE_QUESTION_TYPES.map(({ type }) => type)).size).toBe(29);
    expect(SONDAGE_TYPE_CATEGORIES.map(({ nom }) => nom)).toEqual([
      'Choix unique',
      'Choix multiples',
      'Texte',
      'Saisie spécifique',
      'Évaluation',
      'Affichage et fonctions spéciales',
    ]);
    expect(SONDAGE_QUESTION_TYPES.every(({ label, description }) => label && description)).toBe(true);

    const textLabels = SONDAGE_QUESTION_TYPES
      .filter(
        ({ type }) =>
          type === 'SHORT_TEXT' || type === 'LONG_TEXT' || type === 'VERY_LONG_TEXT',
      )
      .map(({ label }) => label);
    expect(new Set(textLabels).size).toBe(3);
  });
});
