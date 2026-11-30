import '@angular/compiler';

import { ElementRef, QueryList } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';

import { QuizEditorComponent } from './quiz-editor.component';

describe('QuizEditorComponent', () => {
  it('uses question-focused titles for the question bank and quiz titles for quiz editing', () => {
    const component = new QuizEditorComponent();

    component.modeBanqueQuestions = true;
    expect(component.titreFormulaire).toBe('Nouvelle question');

    component.quizIdEnCours = 'quiz-1';
    expect(component.titreFormulaire).toBe('Modifier les questions');

    component.modeBanqueQuestions = false;
    expect(component.titreFormulaire).toBe('Modifier le brouillon');

    component.quizIdEnCours = null;
    expect(component.titreFormulaire).toBe('Nouveau QCM');
  });

  it('focuses the latest question statement after adding a question', async () => {
    const component = new QuizEditorComponent();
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
});
