import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '../../../environments/env.dev';
import { AdminApiService } from '../../core/api/admin-api.service';
import { ParametrageApiService } from '../../core/api/parametrage-api.service';
import {
  ApiService,
  type AssessmentDraftPayload,
  type QuizEditorSettings,
} from './api.services';

describe('ApiService quiz collection routes', () => {
  let api: ApiService;
  let httpTestingController: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ApiService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AdminApiService, useValue: {} },
        { provide: ParametrageApiService, useValue: {} },
      ],
    });

    api = TestBed.inject(ApiService);
    httpTestingController = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTestingController.verify());

  it('uses the slash-terminated collection URL for quiz list and creation calls', () => {
    api.getQuizzes().subscribe();
    const listRequest = httpTestingController.expectOne(
      `${environment.apiUrl}/quizzes/`,
    );
    expect(listRequest.request.method).toBe('GET');
    listRequest.flush([]);

    api.createQuiz({
      titre: 'Test',
      questions: [],
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
    }).subscribe();
    const createRequest = httpTestingController.expectOne(
      `${environment.apiUrl}/quizzes/`,
    );
    expect(createRequest.request.method).toBe('POST');
    createRequest.flush({});

    const assessmentPayload: AssessmentDraftPayload<QuizEditorSettings> = {
      schemaVersion: '1.0',
      standard: 'LUMIMIND_ASSESSMENT_V1',
      kind: 'QUIZ',
      settings: {
        assignedUserIds: [],
        assignedGroupIds: [],
        allUsers: false,
        excludedUserIds: [],
        title: 'Test',
        description: '',
        courseId: '',
        moduleId: '',
        language: 'fr',
        difficulty: 'INTERMEDIAIRE',
        durationMinutes: null,
        attemptsAllowed: 1,
        passingScore: 0,
        passingGrade: 0,
        gradingMethod: 'HIGHEST',
        shuffleQuestions: false,
        shuffleAnswers: false,
        oneQuestionPerPage: false,
        showFeedback: false,
        availableFrom: '',
        availableUntil: '',
        scoreMode: 'CUSTOM',
      },
      questions: [],
    };
    api.createAssessmentQuiz(assessmentPayload).subscribe();
    const assessmentRequest = httpTestingController.expectOne(
      `${environment.apiUrl}/quizzes/`,
    );
    expect(assessmentRequest.request.method).toBe('POST');
    assessmentRequest.flush({});
  });
});
