import '@angular/compiler';

import { ChangeDetectorRef, ElementRef, QueryList } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ApiService, AssessmentAnswerOption } from '../../../../services/api/api.services';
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

    const button = Array.from(fixture.nativeElement.querySelectorAll('button')).find(
      (element) => element.textContent.trim() === 'Enregistrer les questions',
    ) as HTMLButtonElement | undefined;

    expect(button).toBeDefined();
    expect(button?.parentElement?.className).toContain('fixed');
    expect(button?.parentElement?.className).toContain('top-[10px]');
    expect(button?.parentElement?.className).toContain('right-[150px]');
    button?.click();
    expect(actions).toContain('save');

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

  it('opens the large form editor for a new form question and adds fields', () => {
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
    component.ouvrirFormulaire(question);
    fixture.detectChanges();

    const content = fixture.nativeElement.textContent as string;
    expect(content).toContain('Titre ou consigne');
    expect(content).not.toContain('Énoncé *');
    expect(content).not.toContain('Aide ou contexte');
  });
});
