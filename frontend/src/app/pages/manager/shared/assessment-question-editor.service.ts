import { Injectable } from '@angular/core';

import {
  AssessmentQuestionDraft,
  AssessmentQuestionType,
} from '../../../services/api/api.services';

export type AssessmentQuestionContext = 'QUIZ' | 'SURVEY';

const FEEDBACK_PAR_TYPE: Partial<Record<
  AssessmentQuestionType,
  { correct: string; incorrect: string }
>> = {
  SINGLE_CHOICE: {
    correct: 'Votre réponse est correcte.',
    incorrect: 'Votre réponse est incorrecte. Vérifiez l’option attendue.',
  },
  SINGLE_CHOICE_COMMENT: {
    correct: 'Votre réponse est correcte.',
    incorrect: 'Votre réponse est incorrecte.',
  },
  VISUAL_IDENTIFICATION: {
    correct: 'Votre réponse est correcte.',
    incorrect: 'Votre réponse est incorrecte. Vérifiez l’image attendue.',
  },
  FORM: {
    correct: 'Toutes les réponses du formulaire sont correctes.',
    incorrect: 'Certaines réponses du formulaire sont incorrectes.',
  },
  MULTIPLE_CHOICE: {
    correct: 'Les réponses sélectionnées sont correctes.',
    incorrect: 'Certaines réponses sont incorrectes ou manquantes.',
  },
  MULTIPLE_CHOICE_COMMENT: {
    correct: 'Vos réponses sont enregistrées.',
    incorrect: 'Certaines réponses sont incorrectes.',
  },
  TRUE_FALSE: {
    correct: 'Votre réponse est correcte : vous avez bien évalué l’affirmation.',
    incorrect: 'Votre réponse est incorrecte. Vérifiez si l’affirmation est vraie ou fausse.',
  },
  YES_NO: {
    correct: 'Votre réponse est correcte.',
    incorrect: 'Votre réponse est incorrecte.',
  },
  FILL_IN_THE_BLANK: {
    correct: 'Les mots saisis complètent correctement la phrase.',
    incorrect: 'Les mots saisis ne correspondent pas aux éléments attendus.',
  },
  SHORT_TEXT: {
    correct: 'Votre réponse est correcte.',
    incorrect: 'Votre réponse ne correspond pas à la réponse attendue.',
  },
  VERY_LONG_TEXT: {
    correct: 'Votre réponse contient les éléments attendus.',
    incorrect: 'Votre réponse ne contient pas encore tous les éléments attendus.',
  },
  LONG_TEXT: {
    correct: 'Votre réponse contient les éléments attendus.',
    incorrect: 'Votre réponse ne contient pas encore tous les éléments attendus.',
  },
  NUMERIC: {
    correct: 'La valeur numérique saisie est correcte.',
    incorrect: 'La valeur numérique saisie est incorrecte. Vérifiez votre calcul.',
  },
  MULTIPLE_NUMERIC: {
    correct: 'Vos valeurs numériques sont correctes.',
    incorrect: 'Certaines valeurs numériques sont incorrectes.',
  },
  RATING: {
    correct: 'Votre évaluation est correcte.',
    incorrect: 'Votre évaluation ne correspond pas à la valeur attendue.',
  },
  NPS: {
    correct: 'Votre note est correcte.',
    incorrect: 'Votre note ne correspond pas à la valeur attendue.',
  },
  DATE: {
    correct: 'La date saisie est correcte.',
    incorrect: 'La date saisie est incorrecte. Vérifiez la date attendue.',
  },
  DATETIME: {
    correct: 'La date et l’heure saisies sont correctes.',
    incorrect: 'La date ou l’heure saisie est incorrecte.',
  },
  DROPDOWN: {
    correct: 'L’option choisie est correcte.',
    incorrect: 'L’option choisie est incorrecte. Sélectionnez l’option attendue.',
  },
  RANKING: {
    correct: 'Votre classement est correct.',
    incorrect: 'Votre classement ne correspond pas à l’ordre attendu.',
  },
  MATRIX: {
    correct: 'Les associations sont correctes.',
    incorrect: 'Certaines associations sont incorrectes. Revoyez les correspondances.',
  },
};

@Injectable({ providedIn: 'root' })
export class AssessmentQuestionEditorService {
  createQuestion(
    type: AssessmentQuestionType = 'SINGLE_CHOICE',
    context: AssessmentQuestionContext = 'QUIZ',
  ): AssessmentQuestionDraft {
    const id = `question-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optionLabels =
      type === 'YES_NO'
        ? ['Oui', 'Non']
        : type === 'FIVE_RADIO'
          ? ['1', '2', '3', '4', '5']
          : type === 'GENDER'
            ? ['Femme', 'Homme', 'Non binaire', 'Préfère ne pas répondre']
            : type === 'TRUE_FALSE' && context === 'QUIZ'
              ? ['Vrai', 'Faux']
              : type === 'MATRIX'
                ? []
                : [
                    'SINGLE_CHOICE',
                    'SINGLE_CHOICE_COMMENT',
                    'MULTIPLE_CHOICE',
                    'MULTIPLE_CHOICE_COMMENT',
                    'DROPDOWN',
                    'RANKING',
                  ].includes(type)
                  ? ['', '']
                  : type === 'VISUAL_IDENTIFICATION'
                    ? ['']
                    : [];
    const options = optionLabels.map((label, index) => ({
      id: type === 'TRUE_FALSE' && context === 'QUIZ' ? `${id}-${index === 0 ? 'true' : 'false'}` : `${id}-option-${index + 1}`,
      label,
      ...(context === 'QUIZ' ? { score: type === 'TRUE_FALSE' && index === 0 ? 1 : 0 } : {}),
    }));
    const matrixColumns =
      type === 'MATRIX_5_RADIO'
        ? ['1', '2', '3', '4', '5']
        : type === 'MATRIX_10_RADIO'
          ? ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']
          : type === 'MATRIX_INCREASE_NOCHANGE_DECREASE'
            ? ['Augmenter', 'Sans changement', 'Diminuer']
            : type === 'MATRIX_YES_NO_NA'
              ? ['Oui', 'Non', 'Indifférent']
              : type === 'MATRIX_DOUBLE_SCALE'
                ? ['Échelle 1', 'Échelle 2']
                : ['MATRIX', 'MATRIX_BY_COLUMN'].includes(type)
                  ? ['', '']
                  : [];
    const hasMatrixRows = [
      'MATRIX',
      'MATRIX_5_RADIO',
      'MATRIX_10_RADIO',
      'MATRIX_INCREASE_NOCHANGE_DECREASE',
      'MATRIX_YES_NO_NA',
      'MATRIX_NUMBERS',
      'MATRIX_TEXTS',
      'MATRIX_DOUBLE_SCALE',
      'MATRIX_BY_COLUMN',
    ].includes(type);
    const matrixRows =
      hasMatrixRows
        ? [
            { id: `${id}-row-a`, label: '' },
            { id: `${id}-row-b`, label: '' },
          ]
        : [];
    const subQuestions = ['MULTIPLE_SHORT_TEXT', 'MULTIPLE_NUMERIC'].includes(type)
      ? [
          { id: `${id}-field-a`, label: '' },
          { id: `${id}-field-b`, label: '' },
        ]
      : [];

    return {
      id,
      type,
      title: '',
      description: '',
      required: context === 'QUIZ',
      points: context === 'QUIZ' ? 1 : 0,
      options,
      imageUrl: null,
      formFields: [],
      matrixRows,
      matrixColumns: matrixColumns.map((label, index) => ({
        id: `${id}-column-${index + 1}`,
        label,
      })),
      subQuestions,
      correctOptionIds: [],
      correctAnswer: '',
      feedbackCorrect: context === 'QUIZ' ? FEEDBACK_PAR_TYPE[type]?.correct ?? '' : '',
      feedbackIncorrect: context === 'QUIZ' ? FEEDBACK_PAR_TYPE[type]?.incorrect ?? '' : '',
      minimum:
        type === 'RATING'
          ? 1
          : type === 'NPS' || type === 'NUMERIC'
            ? 0
            : undefined,
      maximum:
        type === 'RATING'
          ? 5
          : type === 'NPS'
            ? 10
            : type === 'NUMERIC'
              ? 100
              : undefined,
      fileTypes: type === 'FILE_UPLOAD' ? ['image/*', 'application/pdf'] : [],
      maxFileSizeMb: type === 'FILE_UPLOAD' ? 10 : undefined,
      formula: '',
      showIfQuestionId: '',
      showIfValue: '',
    };
  }

  changeQuestionType(question: AssessmentQuestionDraft, context: AssessmentQuestionContext): void {
    const feedbackCorrectPersonnalise = this.estRetourPersonnalise(question.feedbackCorrect);
    const feedbackIncorrectPersonnalise = this.estRetourPersonnalise(question.feedbackIncorrect);
    const replacement = this.createQuestion(question.type, context);
    question.options = replacement.options;
    question.imageUrl = replacement.imageUrl;
    question.formFields = replacement.formFields;
    question.matrixRows = replacement.matrixRows;
    question.matrixColumns = replacement.matrixColumns;
    question.subQuestions = replacement.subQuestions;
    question.minimum = replacement.minimum;
    question.maximum = replacement.maximum;
    question.fileTypes = replacement.fileTypes;
    question.maxFileSizeMb = replacement.maxFileSizeMb;
    question.formula = replacement.formula;
    if (context === 'QUIZ') {
      question.correctOptionIds = [];
      question.correctAnswer = '';
    }
    if (!feedbackCorrectPersonnalise) question.feedbackCorrect = replacement.feedbackCorrect;
    if (!feedbackIncorrectPersonnalise) question.feedbackIncorrect = replacement.feedbackIncorrect;
  }

  applyDefaultFeedback(question: AssessmentQuestionDraft, context: AssessmentQuestionContext): void {
    if (context !== 'QUIZ') return;
    const feedback = FEEDBACK_PAR_TYPE[question.type];
    if (!feedback) return;
    if (!question.feedbackCorrect.trim()) question.feedbackCorrect = feedback.correct;
    if (!question.feedbackIncorrect.trim()) question.feedbackIncorrect = feedback.incorrect;
  }

  retourIncorrectAvecBonneReponse(question: AssessmentQuestionDraft): string {
    const feedback = question.feedbackIncorrect.trim();
    const reponses = this.bonnesReponses(question);
    if (!reponses.length) return feedback;

    const correction =
      reponses.length === 1
        ? `La bonne réponse est « ${reponses[0]} ».`
        : `Les bonnes réponses sont : ${reponses.map((reponse) => `« ${reponse} »`).join(', ')}.`;
    return [feedback, correction].filter(Boolean).join(' ');
  }

  private bonnesReponses(question: AssessmentQuestionDraft): string[] {
    if (question.type === 'FORM') {
      return question.formFields
        .map((field) => `${field.label.trim()} : ${(field.correctAnswer ?? '').trim()}`)
        .filter((answer) => !answer.startsWith(' : ') && !answer.endsWith(' : '));
    }
    if (question.type === 'MATRIX') {
      return question.matrixRows.flatMap((row) => {
        const columnId = question.correctMatrix?.[row.id];
        const column = question.matrixColumns.find((item) => item.id === columnId);
        return column && row.label.trim() && column.label.trim()
          ? [`${row.label.trim()} → ${column.label.trim()}`]
          : [];
      });
    }

    if (question.type === 'RANKING') {
      return question.options.map((option) => option.label.trim()).filter(Boolean);
    }

    if (question.correctOptionIds.length) {
      return question.options
        .filter((option) => question.correctOptionIds.includes(option.id))
        .map((option) => option.label.trim())
        .filter(Boolean);
    }

    return question.correctAnswer.trim() ? [question.correctAnswer.trim()] : [];
  }

  private estRetourPersonnalise(retour: string): boolean {
    const valeur = retour.trim();
    return (
      valeur !== '' &&
      Object.values(FEEDBACK_PAR_TYPE).every(
        (feedback) =>
          !feedback || (valeur !== feedback.correct && valeur !== feedback.incorrect),
      )
    );
  }

  addQuestion(
    questions: AssessmentQuestionDraft[],
    type: AssessmentQuestionType,
    context: AssessmentQuestionContext,
  ): void {
    questions.push(this.createQuestion(type, context));
  }

  removeQuestion(questions: AssessmentQuestionDraft[], index: number): void {
    questions.splice(index, 1);
  }

  moveQuestion(questions: AssessmentQuestionDraft[], index: number, direction: -1 | 1): void {
    this.move(questions, index, direction);
  }

  addOption(question: AssessmentQuestionDraft, context: AssessmentQuestionContext): void {
    let index = question.options.length + 1;
    let id = `${question.id}-option-${index}`;
    while (question.options.some((option) => option.id === id)) {
      index += 1;
      id = `${question.id}-option-${index}`;
    }
    question.options.push({
      id,
      label: '',
      ...(context === 'QUIZ' ? { score: 0 } : {}),
    });
  }

  removeOption(question: AssessmentQuestionDraft, index: number): void {
    const [removed] = question.options.splice(index, 1);
    question.correctOptionIds = question.correctOptionIds.filter((id) => id !== removed?.id);
  }

  moveOption(question: AssessmentQuestionDraft, index: number, direction: -1 | 1): void {
    this.move(question.options, index, direction);
  }

  addMatrixElement(question: AssessmentQuestionDraft, axis: 'row' | 'column'): void {
    const items = axis === 'row' ? question.matrixRows : question.matrixColumns;
    items.push({ id: `${question.id}-${axis}-${Date.now()}`, label: '' });
  }

  removeMatrixElement(
    question: AssessmentQuestionDraft,
    axis: 'row' | 'column',
    index: number,
  ): void {
    const items = axis === 'row' ? question.matrixRows : question.matrixColumns;
    const [removed] = items.splice(index, 1);
    if (!removed || !question.correctMatrix) return;
    if (axis === 'row') {
      delete question.correctMatrix[removed.id];
    } else {
      for (const [rowId, columnId] of Object.entries(question.correctMatrix)) {
        if (columnId === removed.id) delete question.correctMatrix[rowId];
      }
    }
  }

  toggleCorrectAnswer(question: AssessmentQuestionDraft, optionId: string): void {
    if (question.correctOptionIds.includes(optionId)) {
      question.correctOptionIds = question.correctOptionIds.filter((id) => id !== optionId);
    } else if (
      question.type === 'SINGLE_CHOICE' ||
      question.type === 'VISUAL_IDENTIFICATION' ||
      question.type === 'TRUE_FALSE' ||
      question.type === 'DROPDOWN'
    ) {
      question.correctOptionIds = [optionId];
    } else {
      question.correctOptionIds = [...question.correctOptionIds, optionId];
    }
  }

  private move<T>(items: T[], index: number, direction: -1 | 1): void {
    const destination = index + direction;
    if (destination < 0 || destination >= items.length) return;
    [items[index], items[destination]] = [items[destination], items[index]];
  }
}
