import { Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';

import {
  AssessmentDraftPayload,
  AssessmentQuestionDraft,
  AssessmentQuestionType,
  ApiService,
  Course,
  ParametrageOption,
  Quiz,
  QuizAudienceSettings,
  QuizEditorSettings,
  QuizGenerationDraft,
  QuizGenerationRequest,
} from '../../../services/api/api.services';

@Injectable({ providedIn: 'root' })
export class QuizFacade {
  constructor(private readonly api: ApiService) {}

  getCourses(): Observable<Course[]> {
    return this.api.getCourses();
  }

  getProcessus(): Observable<ParametrageOption[]> {
    return this.api.getProcessus();
  }

  getGenerationConfig(): Observable<{ provider: string; model: string }> {
    return this.api.getQuizGenerationConfig();
  }

  getQuizzes(): Observable<Quiz[]> {
    return this.api.getQuizzes();
  }

  generate(request: QuizGenerationRequest): Observable<QuizGenerationDraft> {
    return this.api.generateQuiz(request);
  }

  save(id: string | null, payload: AssessmentDraftPayload<QuizEditorSettings>): Observable<Quiz> {
    return id ? this.api.updateQuiz(id, payload) : this.api.createAssessmentQuiz(payload);
  }

  publish(id: string): Observable<Quiz> {
    return this.api.publishQuiz(id);
  }

  unpublish(id: string): Observable<Quiz> {
    return this.api.unpublishQuiz(id);
  }

  planifier(
    id: string,
    datePublicationPrevue: string | null,
    audience: QuizAudienceSettings,
  ): Observable<Quiz> {
    return this.api.updateQuizSchedule(id, datePublicationPrevue, audience);
  }

  dupliquerVers(quizId: string, courseId: string): Observable<Quiz> {
    return this.api.duplicateQuizToCourse(quizId, courseId);
  }

  delete(id: string): Observable<void> {
    return this.api.deleteQuiz(id);
  }

  toDraftQuestions(
    quiz: Quiz,
    supportedTypes: AssessmentQuestionType[],
  ): AssessmentQuestionDraft[] | null {
    const typeLegacy: Record<string, AssessmentQuestionType> = {
      QCM: 'SINGLE_CHOICE',
      VRAI_FAUX: 'TRUE_FALSE',
      REPONSE_COURTE: 'SHORT_TEXT',
    };
    const questions = quiz.questions.map((question, index): AssessmentQuestionDraft | null => {
      const type = question.type ?? typeLegacy[question.type_question];
      if (!type || !supportedTypes.includes(type)) return null;
      const options =
        question.type && question.options
          ? question.options.map((option) => ({ ...option }))
          : question.propositions.map((label, optionIndex) => ({
              id: `${question.id ?? `legacy-${index}`}-option-${optionIndex}`,
              label,
              score: 0,
            }));
      const legacyCorrect = Array.isArray(question.reponse_correcte)
        ? question.reponse_correcte
        : question.reponse_correcte
          ? [question.reponse_correcte]
          : [];
      return {
        id: question.id ?? `legacy-question-${index}`,
        type,
        title: question.title ?? question.enonce,
        description: question.description ?? '',
        required: question.required ?? true,
        points: question.points,
        options,
        imageUrl: question.imageUrl ?? null,
        formFields: question.formFields?.map((field) => ({ ...field })) ?? [],
        matrixRows: question.matrixRows?.map((item) => ({ ...item })) ?? [],
        matrixColumns: question.matrixColumns?.map((item) => ({ ...item })) ?? [],
        correctMatrix: { ...question.correctMatrix },
        correctOptionIds:
          question.correctOptionIds ??
          options
            .filter((option) => legacyCorrect.includes(option.label))
            .map((option) => option.id),
        correctAnswer:
          question.correctAnswer ??
          (type === 'SHORT_TEXT' && typeof question.reponse_correcte === 'string'
            ? question.reponse_correcte
            : ''),
        feedbackCorrect: question.feedbackCorrect ?? '',
        feedbackIncorrect: question.feedbackIncorrect ?? '',
        minimum: question.minimum,
        maximum: question.maximum,
        showIfQuestionId: question.showIfQuestionId ?? '',
        showIfValue: question.showIfValue ?? '',
        source: question.source ? { ...question.source } : null,
      };
    });
    return questions.some((question) => question === null)
      ? null
      : questions.filter((question): question is AssessmentQuestionDraft => question !== null);
  }
}
