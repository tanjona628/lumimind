import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { NEVER } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiService, CourseModule, Quiz } from '../../../../services/api/api.services';
import { AssessmentOptionImageComponent } from '../../shared/assessment-option-image.component';
import { QuizContextualBankComponent, QuizModuleBankGroup } from './quiz-contextual-bank.component';

function creerQuiz(): Quiz {
  return {
    id: 'quiz-bank',
    titre: 'Banque de questions',
    statut: 'BROUILLON',
    niveau: 'INTERMEDIAIRE',
    langue: 'fr',
    cree_par: 'manager-1',
    cree_le: '2026-01-01T00:00:00Z',
    questions: [
      {
        id: 'visual-question',
        type: 'VISUAL_IDENTIFICATION',
        type_question: 'VISUAL_IDENTIFICATION',
        title: 'Identifier la bonne image',
        enonce: 'Identifier la bonne image',
        propositions: [],
        points: 1,
        options: [
          { id: 'image-1', label: '', imageUrl: '/image-1' },
          { id: 'image-2', label: '', imageUrl: '/image-2' },
        ],
        correctOptionIds: ['image-2'],
      },
      {
        id: 'form-question',
        type: 'FORM',
        type_question: 'FORM',
        title: 'Compléter les champs',
        enonce: 'Compléter les champs',
        propositions: [],
        points: 1,
        formFields: [
          { id: 'field-1', label: 'Type de document', type: 'TEXT', correctAnswer: 'Facture' },
        ],
      },
    ],
  };
}

describe('QuizContextualBankComponent', () => {
  async function creerFixture() {
    await TestBed.configureTestingModule({
      imports: [QuizContextualBankComponent],
      providers: [
        {
          provide: ApiService,
          useValue: { getQuizOptionImage: vi.fn(() => NEVER) },
        },
      ],
    }).compileComponents();
    return TestBed.createComponent(QuizContextualBankComponent);
  }

  it('affiche les images et les réponses des champs dans la banque complète', async () => {
    const fixture = await creerFixture();
    fixture.componentInstance.quizsBanqueDuCours = [creerQuiz()];
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Bonne réponse');
    expect(text).toContain('Type de document');
    expect(text).toContain('Facture');
    expect(
      fixture.debugElement.queryAll(
        (element) => element.componentInstance instanceof AssessmentOptionImageComponent,
      ),
    ).toHaveLength(2);
  });

  it('affiche aussi ces réponses dans la banque organisée par module', async () => {
    const fixture = await creerFixture();
    const quiz = creerQuiz();
    fixture.componentInstance.banqueQuestionsParModule = true;
    fixture.componentInstance.modules = [
      {
        module: { id: 'module-1', titre: 'Module 1' } as CourseModule,
        quizs: [quiz],
        nombreQuestions: quiz.questions.length,
        libelleCreationQuestions: 'Créer des questions',
        ouvert: true,
      } as QuizModuleBankGroup,
    ];
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Bonne réponse');
    expect(text).toContain('Facture');
    expect(
      fixture.debugElement.queryAll(
        (element) => element.componentInstance instanceof AssessmentOptionImageComponent,
      ),
    ).toHaveLength(2);
  });
});
