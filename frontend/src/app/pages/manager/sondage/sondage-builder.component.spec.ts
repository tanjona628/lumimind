import { describe, expect, it } from 'vitest';

import { AssessmentQuestionEditorService } from '../shared/assessment-question-editor.service';
import { SondageBuilderComponent } from './sondage-builder.component';

describe('SondageBuilderComponent preview responses', () => {
  const createComponent = () =>
    new SondageBuilderComponent(new AssessmentQuestionEditorService());

  it('keeps preview selections separate from the survey question', () => {
    const component = createComponent();
    const question = new AssessmentQuestionEditorService().createQuestion(
      'MULTIPLE_CHOICE',
      'SURVEY',
    );
    const originalOptions = question.options.map((option) => ({ ...option }));

    component.basculerOptionApercu(question.id, question.options[0].id, true);
    component.basculerOptionApercu(question.id, question.options[1].id, true);

    expect(component.reponsesApercu[question.id]).toEqual(
      question.options.map((option) => option.id),
    );
    expect(question.options).toEqual(originalOptions);

    component.basculerOptionApercu(question.id, question.options[0].id, false);
    expect(component.reponsesApercu[question.id]).toEqual([question.options[1].id]);
  });

  it('reorders ranking choices only in the preview response', () => {
    const component = createComponent();
    const question = new AssessmentQuestionEditorService().createQuestion('RANKING', 'SURVEY');
    question.options[0].label = 'Premier';
    question.options[1].label = 'Second';

    component.deplacerClassementApercu(question, 0, 1);

    expect(component.optionsClassementApercu(question).map((option) => option.label)).toEqual([
      'Second',
      'Premier',
    ]);
    expect(question.options.map((option) => option.label)).toEqual(['Premier', 'Second']);
  });
});
