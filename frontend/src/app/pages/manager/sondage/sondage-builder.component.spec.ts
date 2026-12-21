import '@angular/compiler';
import { describe, expect, it } from 'vitest';

import { AssessmentQuestionEditorService } from '../shared/assessment-question-editor.service';
import { SurveyConditionEditorComponent } from './survey-condition-editor.component';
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

  it('moves, duplicates and deletes the question targeted by its own actions', () => {
    const component = createComponent();
    const editor = new AssessmentQuestionEditorService();
    const questions = ['ONE', 'TWO', 'THREE'].map(() =>
      editor.createQuestion('SINGLE_CHOICE', 'SURVEY'),
    );
    const group = {
      id: 'group-1',
      titre: 'Section 1',
      description: '',
      ordre: 0,
      questions,
    };
    component.groupes = [group];
    component.questionSelectionneeId = questions[2].id;

    component.deplacerQuestion(group, questions[0], 1);
    expect(group.questions.map((question) => question.id)).toEqual([
      questions[1].id,
      questions[0].id,
      questions[2].id,
    ]);

    component.dupliquerQuestion(group, questions[0]);
    const duplicate = group.questions[2];
    expect(duplicate.id).not.toBe(questions[0].id);
    expect(component.questionSelectionneeId).toBe(duplicate.id);

    component.supprimerQuestion(group, questions[2]);
    expect(group.questions.map((question) => question.id)).toEqual([
      questions[1].id,
      questions[0].id,
      duplicate.id,
    ]);
  });

  it('applies the shared question actions to the selected question only', () => {
    const component = createComponent();
    const editor = new AssessmentQuestionEditorService();
    const firstGroup = {
      id: 'group-1',
      titre: 'Section 1',
      description: '',
      ordre: 0,
      questions: [editor.createQuestion('SINGLE_CHOICE', 'SURVEY')],
    };
    const selectedQuestions = [
      editor.createQuestion('SINGLE_CHOICE', 'SURVEY'),
      editor.createQuestion('SINGLE_CHOICE', 'SURVEY'),
    ];
    const secondGroup = {
      id: 'group-2',
      titre: 'Section 2',
      description: '',
      ordre: 1,
      questions: selectedQuestions,
    };
    component.groupes = [firstGroup, secondGroup];
    component.groupeSelectionneId = secondGroup.id;
    component.questionSelectionneeId = selectedQuestions[1].id;

    component.deplacerQuestionSelectionnee(-1);
    expect(secondGroup.questions.map((question) => question.id)).toEqual([
      selectedQuestions[1].id,
      selectedQuestions[0].id,
    ]);

    component.dupliquerQuestionSelectionnee();
    const duplicate = secondGroup.questions[1];
    expect(duplicate.id).not.toBe(selectedQuestions[1].id);
    expect(firstGroup.questions).toHaveLength(1);

    component.supprimerQuestionSelectionnee();
    expect(secondGroup.questions.map((question) => question.id)).toEqual([
      selectedQuestions[1].id,
      selectedQuestions[0].id,
    ]);
  });

  it('stores the text attached to an Other choice and clears it when Other is deselected', () => {
    const component = createComponent();
    const editor = new AssessmentQuestionEditorService();
    const question = editor.createQuestion('SINGLE_CHOICE', 'SURVEY');
    question.allowOther = true;
    component.groupes = [{
      id: 'group-1',
      titre: 'Section 1',
      description: '',
      ordre: 0,
      questions: [question],
    }];

    component.definirReponseApercu(question.id, component.optionAutreId);
    component.definirReponseApercu(component.cleChampApercu(question.id, 'other'), 'Pirogue');
    expect(component.reponsesApercu[question.id]).toBe(component.optionAutreId);
    expect(component.reponsesApercu[component.cleChampApercu(question.id, 'other')]).toBe('Pirogue');

    component.definirReponseApercu(question.id, question.options[0].id);
    expect(component.reponsesApercu[component.cleChampApercu(question.id, 'other')]).toBeUndefined();
  });

  it('keeps one respondent question active until the learner selects Next', () => {
    const component = createComponent();
    const editor = new AssessmentQuestionEditorService();
    const first = editor.createQuestion('SINGLE_CHOICE', 'SURVEY');
    const second = editor.createQuestion('SINGLE_CHOICE', 'SURVEY');
    first.required = true;
    second.required = true;
    component.modeRepondant = true;
    component.onglet = 'apercu';
    component.groupes = [{
      id: 'group-1',
      titre: 'Section 1',
      description: '',
      ordre: 0,
      questions: [first, second],
    }];
    vi.stubGlobal('requestAnimationFrame', vi.fn());

    try {
      expect(component.questionCouranteApercu?.id).toBe(first.id);
      expect(component.peutEnvoyerReponseApercu).toBe(false);

      component.definirReponseApercu(first.id, first.options[0].id);
      expect(component.questionCouranteApercu?.id).toBe(first.id);
      expect(component.peutEnvoyerReponseApercu).toBe(true);

      component.continuerQuestionApercu();
      expect(component.questionCouranteApercu?.id).toBe(second.id);
      expect(component.questionCouranteNumeroApercu).toBe(2);
      expect(component.peutEnvoyerReponseApercu).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('SurveyConditionEditorComponent sources', () => {
  it('prevents duplicate sources in one logic group and adds the next unused source', () => {
    const editor = new SurveyConditionEditorComponent();
    const questionEditor = new AssessmentQuestionEditorService();
    const firstQuestion = questionEditor.createQuestion('SINGLE_CHOICE', 'SURVEY');
    const secondQuestion = questionEditor.createQuestion('SINGLE_CHOICE', 'SURVEY');
    const thirdQuestion = questionEditor.createQuestion('SINGLE_CHOICE', 'SURVEY');
    const firstRule = { source: firstQuestion.id, op: '==' as const, value: '' };
    const secondRule = { source: secondQuestion.id, op: '==' as const, value: '' };
    editor.questions = [firstQuestion, secondQuestion, thirdQuestion];
    editor.condition = { logic: 'AND', rules: [firstRule, secondRule] };

    expect(editor.sourceDejaUtilisee(firstRule, secondQuestion.id)).toBe(true);
    expect(editor.sourceDejaUtilisee(secondRule, secondQuestion.id)).toBe(true);
    expect(editor.sourcesDisponibles(secondRule).map((question) => question.id)).toEqual([
      secondQuestion.id,
      thirdQuestion.id,
    ]);
    expect(editor.peutAjouterRegle()).toBe(true);

    editor.changerSource(secondRule, firstQuestion.id);
    expect(secondRule.source).toBe(secondQuestion.id);
    editor.ajouterRegle();
    expect(editor.condition?.rules.map((rule) => 'source' in rule && rule.source)).toEqual([
      firstQuestion.id,
      secondQuestion.id,
      thirdQuestion.id,
    ]);
    expect(editor.peutAjouterRegle()).toBe(false);

    editor.supprimerRegle(0);
    expect(editor.peutAjouterRegle()).toBe(true);
    editor.ajouterRegle();
    expect(editor.condition?.rules.map((rule) => 'source' in rule && rule.source)).toEqual([
      secondQuestion.id,
      thirdQuestion.id,
      firstQuestion.id,
    ]);
  });
});
