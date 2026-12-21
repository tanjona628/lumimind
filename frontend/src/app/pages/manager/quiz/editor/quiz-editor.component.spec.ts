import '@angular/compiler';

import { ChangeDetectorRef, ElementRef, QueryList } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import {
  ApiService,
  AssessmentAnswerOption,
  QuizEditorSettings,
} from '../../../../services/api/api.services';
import { AssessmentQuestionEditorService } from '../../shared/assessment-question-editor.service';
import { QuizEditorComponent } from './quiz-editor.component';

describe('QuizEditorComponent', () => {
  const createComponent = () =>
    new QuizEditorComponent(
      new AssessmentQuestionEditorService(),
      { uploadQuizOptionImage: vi.fn() } as unknown as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );

  it('uses question-focused titles for the question bank and quiz titles for quiz editing', () => {
    const component = createComponent();

    component.modeBanqueQuestions = true;
    expect(component.titreFormulaire).toBe('Nouvelle question');

    component.quizIdEnCours = 'quiz-1';
    expect(component.titreFormulaire).toBe('Modifier les questions');

    component.modeBanqueQuestions = false;
    expect(component.titreFormulaire).toBe('Modifier le brouillon');

    component.quizIdEnCours = null;
    expect(component.titreFormulaire).toBe('Nouveau QCM');
  });

  it('emits score edits above the total so the parent can track and validate them', () => {
    const component = createComponent();
    component.quizSettings = {
      scoreMode: 'CUSTOM',
      maxScore: 20,
      questionPoints: { 'question-1': 9, 'question-2': 9 },
    } as QuizEditorSettings;
    const questionEditor = new AssessmentQuestionEditorService();
    const first = questionEditor.createQuestion('SINGLE_CHOICE');
    first.id = 'question-1';
    first.points = 10;
    const second = questionEditor.createQuestion('SINGLE_CHOICE');
    second.id = 'question-2';
    second.points = 10;
    component.questions = [first, second];
    const changed = vi.fn();
    component.scoreQuestionChange.subscribe(({ question, points }) => {
      changed(question, points);
      question.points = points;
    });

    expect(component.totalPointsAttribues()).toBe(20);

    component.modifierPointsQuestion(first, 12);

    expect(changed).toHaveBeenCalledOnce();
    expect(component.totalPointsAttribues()).toBe(22);
  });

  it('omits the behavior, grading, and audience settings from the quiz editor', async () => {
    await TestBed.configureTestingModule({
      imports: [QuizEditorComponent],
      providers: [
        {
          provide: ApiService,
          useValue: { uploadQuizOptionImage: vi.fn() },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(QuizEditorComponent);
    fixture.componentInstance.quizSettings = {
      title: 'Test',
      description: '',
      courseId: '',
      moduleId: '',
      language: 'fr',
      difficulty: 'INTERMEDIAIRE',
      durationMinutes: null,
      attemptsAllowed: 0,
      passingScore: 10,
      passingGrade: 50,
      gradingMethod: 'HIGHEST',
      shuffleQuestions: false,
      shuffleAnswers: false,
      oneQuestionPerPage: false,
      showFeedback: false,
      availableFrom: '',
      availableUntil: '',
      scoreMode: 'CUSTOM',
      assignedUserIds: [],
      assignedGroupIds: [],
      allUsers: false,
      excludedUserIds: [],
    } satisfies QuizEditorSettings;
    fixture.detectChanges();

    const content = fixture.nativeElement.textContent as string;
    const titleInput = fixture.nativeElement.querySelector<HTMLInputElement>(
      'input[aria-label="Nom du QCM"]',
    );
    expect(content).toContain('Questions (0)');
    expect(titleInput?.value).toBe('Test');
    expect(content).not.toContain('Comportement et notation');
    expect(content).not.toContain('Note maximale');
    expect(content).not.toContain('Personnes qui pourront faire le QCM');

    if (titleInput) {
      titleInput.value = 'QCM renommé';
      titleInput.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }
    expect(fixture.componentInstance.quizSettings.title).toBe('QCM renommé');

    fixture.destroy();
    TestBed.resetTestingModule();
  });

  it('keeps a bank save action sticky at the top of the question editor', async () => {
    await TestBed.configureTestingModule({
      imports: [QuizEditorComponent],
      providers: [
        {
          provide: ApiService,
          useValue: { uploadQuizOptionImage: vi.fn() },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(QuizEditorComponent);
    const component = fixture.componentInstance;
    const actions: string[] = [];
    component.modeBanqueQuestions = true;
    component.action.subscribe((action) => actions.push(action.type));
    fixture.detectChanges();

    const saveButtons = Array.from(fixture.nativeElement.querySelectorAll('button')).filter(
      (element) => element.textContent.trim() === 'Enregistrer les questions',
    );

    expect(saveButtons).toHaveLength(0);
    expect(actions).not.toContain('save');

    fixture.destroy();
    TestBed.resetTestingModule();
  });

  it('focuses the latest question statement after adding a question', async () => {
    const component = createComponent();
    const firstFocus = vi.fn();
    const latestFocus = vi.fn();
    const fields = new QueryList<ElementRef<Pick<HTMLTextAreaElement, 'focus'>>>();
    fields.reset([
      new ElementRef<Pick<HTMLTextAreaElement, 'focus'>>({ focus: firstFocus }),
      new ElementRef<Pick<HTMLTextAreaElement, 'focus'>>({ focus: latestFocus }),
    ]);
    component.questionEnonces = fields;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });

    try {
      component.demander({ type: 'add-question', questionType: 'SINGLE_CHOICE' });
      await new Promise<void>((resolve) => queueMicrotask(resolve));

      expect(latestFocus).toHaveBeenCalledOnce();
      expect(firstFocus).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('refreshes the editor as soon as an image upload completes', () => {
    const markForCheck = vi.fn();
    const option: AssessmentAnswerOption = { id: 'option-1', label: '' };
    const imageUrl = '/quizzes/options/images/11111111-1111-4111-8111-111111111111';
    const component = new QuizEditorComponent(
      new AssessmentQuestionEditorService(),
      { uploadQuizOptionImage: vi.fn(() => of({ url: imageUrl })) } as unknown as ApiService,
      { markForCheck } as unknown as ChangeDetectorRef,
    );
    const input = {
      files: [{ type: 'image/png', size: 12 }],
      value: 'image.png',
    } as unknown as HTMLInputElement;

    component.choisirImage(option, { target: input } as unknown as Event);

    expect(option.imageUrl).toBe(imageUrl);
    expect(component.televersementsImagesEnCours.has(option.id)).toBe(false);
    expect(markForCheck).toHaveBeenCalledOnce();
    expect(input.value).toBe('');
  });

  it('adds, edits and immediately removes fields in the form editor', () => {
    const editor = new AssessmentQuestionEditorService();
    const component = new QuizEditorComponent(
      editor,
      { uploadQuizOptionImage: vi.fn() } as unknown as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    component.action.subscribe((action) => {
      if (action.type === 'add-question') {
        component.questions.push(editor.createQuestion(action.questionType));
      }
    });

    component.ajouterTypeQuestion('FORM');

    const question = component.formulaireQuestionEnEdition;
    expect(question?.type).toBe('FORM');
    expect(question?.formFields).toHaveLength(0);

    component.ajouterChampFormulaire(question!);

    expect(question?.formFields).toHaveLength(1);
    expect(question?.formFields[0].type).toBe('TEXT');

    const field = question!.formFields[0];
    component.replierChampFormulaire(field);
    expect(component.champFormulaireReplie(field)).toBe(true);

    component.ouvrirChampFormulaire(field);
    expect(component.champFormulaireReplie(field)).toBe(false);

    component.supprimerChampFormulaire(question!, field);
    expect(question?.formFields).toHaveLength(0);
  });

  it('uses the form title instead of the generic statement and context fields', async () => {
    await TestBed.configureTestingModule({
      imports: [QuizEditorComponent],
      providers: [
        {
          provide: ApiService,
          useValue: { uploadQuizOptionImage: vi.fn() },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(QuizEditorComponent);
    const component = fixture.componentInstance;
    component.modeBanqueQuestions = true;
    const question = new AssessmentQuestionEditorService().createQuestion('FORM');
    component.questions = [question];
    fixture.detectChanges();

    const editButton = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((button) => button.textContent?.trim() === 'Modifier le formulaire');
    expect(editButton).toBeDefined();
    editButton?.click();
    fixture.detectChanges();

    const content = fixture.nativeElement.textContent as string;
    expect(content).toContain('Modifier le formulaire');
    expect(content).toContain('Titre ou consigne');
    expect(content).not.toContain('Énoncé *');
    expect(content).not.toContain('Aide ou contexte');
  });
});
