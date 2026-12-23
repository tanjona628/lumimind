import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';

import { AdminApiService } from '../../core/api/admin-api.service';
import { ParametrageApiService } from '../../core/api/parametrage-api.service';
import { ParametrageOption } from '../../core/models/parametrage.model';
import { environment } from '../../../environments/env.dev';

export type { ParametrageOption } from '../../core/models/parametrage.model';

export interface ManagerPlpfScope {
  processus_id: string;
  processus_label?: string;
  ligne_id?: string | null;
  ligne_label?: string | null;
}

export interface ManagerPlpfScopeAssignment {
  processus_id: string;
  ligne_id?: string | null;
}

export interface ReclamationProcessResponsibility {
  processus_id: string;
  processus_label?: string;
}

export interface GpaoUserAccess {
  id: string;
  matricule: string;
  nom: string;
  roles: Array<'admin' | 'manager' | 'reclamation_responsable'>;
  manager_scopes: ManagerPlpfScope[];
  reclamation_processes: ReclamationProcessResponsibility[];
}

export interface UserRoleAssignmentPayload {
  roles: Array<'admin' | 'manager' | 'reclamation_responsable'>;
  manager_scopes: ManagerPlpfScopeAssignment[];
  reclamation_processes: ReclamationProcessResponsibility[];
}

export interface GlobalContentExportRow {
  course_name: string;
  quiz_name: string;
  process: string;
  created_at: string;
  author: string;
  question_count: number | '';
  learner_count: number | '';
  max_grade: number | string;
  min_grade: number | '';
  average_grade: number | '';
  max_learner_grade: number | '';
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly API_URL = environment.apiUrl;

  constructor(
    private readonly http: HttpClient,
    private readonly adminApi: AdminApiService,
    private readonly parametrageApi: ParametrageApiService,
  ) {}

  private endpoint(path: string): string {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    return `${this.API_URL}${normalizedPath}`;
  }

  // Administration et utilisateur
  getAdminData(): Observable<any> {
    return this.adminApi.getAdminData();
  }

  getUserData(): Observable<any> {
    return this.adminApi.getUserData();
  }

  getMyManagerScopes(): Observable<ManagerPlpfScope[]> {
    return this.http.get<ManagerPlpfScope[]>(this.endpoint('/admin/manager-scopes'));
  }

  getGlobalContentExport(): Observable<GlobalContentExportRow[]> {
    return this.http.get<GlobalContentExportRow[]>(this.endpoint('/admin/export/contenus'));
  }

  // Référentiels de paramétrage PLPF
  getProcessus(): Observable<ParametrageOption[]> {
    return this.parametrageApi.getProcessus();
  }

  getLignesProduction(processusId: string): Observable<ParametrageOption[]> {
    return this.parametrageApi.getLignesProduction(processusId);
  }

  getPlans(ligneId: string): Observable<ParametrageOption[]> {
    return this.parametrageApi.getPlans(ligneId);
  }

  getFonctions(planId: string): Observable<ParametrageOption[]> {
    return this.parametrageApi.getFonctions(planId);
  }

  // Cours et leçons
  getCourses(skip: number = 0, limit: number = 100): Observable<Course[]> {
    return this.http.get<Course[]>(this.endpoint('/courses'), { params: { skip, limit } });
  }

  getMyCourses(skip: number = 0, limit: number = 100): Observable<Course[]> {
    return this.http.get<Course[]>(this.endpoint('/courses/my-courses'), { params: { skip, limit } });
  }

  getReclamations(vue: 'apprenant' | 'gestion' | 'responsable'): Observable<Reclamation[]> {
    return this.http.get<Reclamation[]>(this.endpoint('/reclamations'), { params: { vue } });
  }

  getReclamationTypes(): Observable<TypeReclamation[]> {
    return this.http.get<TypeReclamation[]>(this.endpoint('/reclamations/types'));
  }

  createReclamationType(libelle: string): Observable<TypeReclamation> {
    return this.http.post<TypeReclamation>(this.endpoint('/reclamations/types'), { libelle });
  }

  createReclamation(payload: ReclamationCreate): Observable<Reclamation> {
    return this.http.post<Reclamation>(this.endpoint('/reclamations'), payload);
  }

  updateReclamation(
    id: string,
    payload: ReclamationUpdate,
  ): Observable<Reclamation> {
    return this.http.patch<Reclamation>(this.endpoint(`/reclamations/${id}`), payload);
  }

  updateCourseSchedule(courseId: string, schedule: CourseScheduleUpdate): Observable<Course> {
    return this.http.put<Course>(
      this.endpoint(`/courses/${courseId}/planification`),
      schedule,
    );
  }

  publishCourse(courseId: string): Observable<Course> {
    return this.http.post<Course>(this.endpoint(`/courses/${courseId}/publier`), {});
  }

  updateSurveySchedule(
    surveyId: string,
    schedule: SurveyPublicationScheduleUpdate,
  ): Observable<SurveyRecord> {
    return this.http.put<SurveyRecord>(
      this.endpoint(`/surveys/${surveyId}/planification`),
      schedule,
    );
  }

  updateTestSchedule(testId: string, date_publication_prevue: string | null): Observable<EvaluationTestRecord> {
    return this.http.put<EvaluationTestRecord>(
      this.endpoint(`/tests/${testId}/planification`),
      { date_publication_prevue },
    );
  }

  publishTest(id: string): Observable<EvaluationTestRecord> {
    return this.http.post<EvaluationTestRecord>(this.endpoint(`/tests/${id}/publier`), {});
  }

  submitTestForValidation(id: string): Observable<EvaluationTestRecord> {
    return this.http.post<EvaluationTestRecord>(this.endpoint(`/tests/${id}/soumettre-validation`), {});
  }

  validateTest(id: string): Observable<EvaluationTestRecord> {
    return this.http.post<EvaluationTestRecord>(this.endpoint(`/tests/${id}/valider`), {});
  }

  getAssignedCourses(skip: number = 0, limit: number = 100): Observable<Course[]> {
    return this.http.get<Course[]>(this.endpoint('/courses/assigned-courses'), {
      params: { skip, limit },
    });
  }

  getCourse(courseId: string): Observable<Course> {
    return this.http.get<Course>(this.endpoint(`/courses/${courseId}`));
  }

  recordCourseConsultation(courseId: string): Observable<void> {
    return this.http.post<void>(this.endpoint(`/courses/${courseId}/consultations`), {});
  }

  getLearningActivityDashboard(): Observable<LearningActivityDashboard> {
    return this.http.get<LearningActivityDashboard>(
      this.endpoint('/admin/dashboard/apprentissage'),
    );
  }

  getAdminUsers(
    recherche = '',
    skip = 0,
    limit = 100,
  ): Observable<GpaoUserAccess[]> {
    return this.http.get<GpaoUserAccess[]>(this.endpoint('/admin/users'), {
      params: { recherche, skip, limit },
    });
  }

  updateAdminUserAccess(
    matricule: string,
    access: UserRoleAssignmentPayload,
  ): Observable<GpaoUserAccess> {
    return this.http.put<GpaoUserAccess>(
      this.endpoint(`/admin/users/${encodeURIComponent(matricule)}/access`),
      access,
    );
  }

  getModuleContentPreview(
    courseId: string,
    moduleId: string,
  ): Observable<ModuleContentPreview> {
    return this.http.get<ModuleContentPreview>(
      this.endpoint(`/courses/${courseId}/modules/${moduleId}/content-preview`),
    );
  }

  getCoursePdf(courseId: string): Observable<Blob> {
    return this.http.get(this.endpoint(`/courses/${courseId}/pdf`), {
      responseType: 'blob',
    });
  }

  getCourseDocument(
    courseId: string,
    format: 'docx' | 'pptx' | 'xlsx',
  ): Observable<Blob> {
    return this.http.get(this.endpoint(`/courses/${courseId}/${format}`), {
      responseType: 'blob',
    });
  }

  getCourseDocumentById(courseId: string, documentId: string): Observable<Blob> {
    return this.http.get(this.endpoint(`/courses/${courseId}/documents/${documentId}`), {
      responseType: 'blob',
    });
  }

  uploadCourseModulePage(
    courseId: string,
    moduleId: string,
    pageNumber: number,
    image: File,
  ): Observable<{ url: string }> {
    const formData = new FormData();
    formData.set('file', image);
    return this.http.put<{ url: string }>(
      this.endpoint(`/courses/${courseId}/modules/${moduleId}/pages/${pageNumber}`),
      formData,
    );
  }

  getCourseModulePage(courseId: string, moduleId: string, pageNumber: number): Observable<Blob> {
    return this.http.get(
      this.endpoint(`/courses/${courseId}/modules/${moduleId}/pages/${pageNumber}`),
      { responseType: 'blob' },
    );
  }

  createCourse(courseData: CourseCreate): Observable<Course> {
    return this.http.post<Course>(this.endpoint('/courses'), courseData);
  }

  updateCourse(courseId: string, courseData: Partial<Course>): Observable<Course> {
    return this.http.put<Course>(this.endpoint(`/courses/${courseId}`), courseData);
  }

  deleteCourse(courseId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(this.endpoint(`/courses/${courseId}`));
  }

  requestCourseCorrection(courseId: string, commentaire: string): Observable<Course> {
    return this.http.post<Course>(this.endpoint(`/courses/${courseId}/demander-correction`), {
      commentaire,
    });
  }

  validateCourse(courseId: string): Observable<Course> {
    return this.http.post<Course>(this.endpoint(`/courses/${courseId}/valider`), {});
  }

  getLessons(courseId: string): Observable<Lesson[]> {
    return this.http.get<Lesson[]>(this.endpoint(`/courses/${courseId}/lessons`));
  }

  addLesson(courseId: string, lessonData: LessonCreate): Observable<Lesson> {
    return this.http.post<Lesson>(this.endpoint(`/courses/${courseId}/lessons`), lessonData);
  }

  updateLesson(courseId: string, lessonId: string, lessonData: Partial<Lesson>): Observable<Lesson> {
    return this.http.put<Lesson>(this.endpoint(`/courses/${courseId}/lessons/${lessonId}`), lessonData);
  }

  // Quiz
  getQuizzes(): Observable<Quiz[]> {
    return this.http.get<Quiz[]>(this.endpoint('/quizzes/'));
  }

  getMyQuizzes(): Observable<Quiz[]> {
    return this.http.get<Quiz[]>(this.endpoint('/quizzes/mes'));
  }

  getPublishedQuizzes(): Observable<Quiz[]> {
    return this.http.get<Quiz[]>(this.endpoint('/quizzes/publies'));
  }

  uploadQuizOptionImage(file: File): Observable<{ url: string }> {
    const formData = new FormData();
    formData.set('file', file);
    return this.http.post<{ url: string }>(this.endpoint('/quizzes/options/images'), formData);
  }

  getQuizOptionImage(url: string): Observable<Blob> {
    const prefix = '/quizzes/options/images/';
    if (!url.startsWith(prefix) || url.includes('..')) {
      throw new Error('URL d’image de réponse invalide.');
    }
    return this.http.get(this.endpoint(url), { responseType: 'blob' });
  }

  submitQuizAttempt(
    quizId: string,
    answers: Record<string, unknown>,
    skippedQuestionIds: string[] = [],
  ): Observable<QuizAttempt> {
    return this.http.post<QuizAttempt>(this.endpoint(`/quizzes/${quizId}/tentatives`), {
      answers,
      skippedQuestionIds,
    });
  }

  startQuizAttempt(quizId: string): Observable<QuizAttemptSession> {
    return this.http.post<QuizAttemptSession>(
      this.endpoint(`/quizzes/${quizId}/tentatives/demarrer`),
      {},
    );
  }

  getCourseQuizTracking(courseId: string): Observable<CourseQuizTrackingRow[]> {
    return this.http.get<CourseQuizTrackingRow[]>(
      this.endpoint(`/quizzes/cours/${courseId}/suivi`),
    );
  }

  getCourseQuizPublicationCycles(
    courseId: string,
    quizId: string,
  ): Observable<QuizPublicationCycleTracking[]> {
    return this.http.get<QuizPublicationCycleTracking[]>(
      this.endpoint(`/quizzes/cours/${courseId}/quiz/${quizId}/cycles`),
    );
  }

  getCourseQuizTrackingParticipants(
    courseId: string,
    quizId: string,
    cycleId?: string,
  ): Observable<CourseQuizTrackingParticipant[]> {
    return this.http
      .get<{ participants: CourseQuizTrackingParticipant[] }>(
        this.endpoint(`/quizzes/cours/${courseId}/quiz/${quizId}/participants`),
        { params: cycleId ? { cycle_id: cycleId } : {} },
      )
      .pipe(map((response) => response.participants));
  }

  getCourseQuizPendingParticipants(
    courseId: string,
    quizId: string,
    cycleId?: string,
  ): Observable<CourseQuizPendingParticipant[]> {
    return this.http
      .get<{ participants: CourseQuizPendingParticipant[] }>(
        this.endpoint(`/quizzes/cours/${courseId}/quiz/${quizId}/pending`),
        { params: cycleId ? { cycle_id: cycleId } : {} },
      )
      .pipe(map((response) => response.participants));
  }

  getCourseQuizQuestionFailures(
    courseId: string,
    quizId: string,
    cycleId?: string,
  ): Observable<CourseQuizQuestionFailure[]> {
    return this.http.get<CourseQuizQuestionFailure[]>(
      this.endpoint(`/quizzes/cours/${courseId}/quiz/${quizId}/questions`),
      { params: cycleId ? { cycle_id: cycleId } : {} },
    );
  }

  createQuiz(quiz: QuizCreate): Observable<Quiz> {
    return this.http.post<Quiz>(this.endpoint('/quizzes/'), quiz);
  }

  getTests(): Observable<EvaluationTestRecord[]> {
    return this.http.get<EvaluationTestRecord[]>(this.endpoint('/tests'));
  }

  getMyTests(): Observable<EvaluationTestRecord[]> {
    return this.http.get<EvaluationTestRecord[]>(this.endpoint('/tests/mes'));
  }

  getAssignableCourseUsers(
    search = '',
    first = 0,
    limit = 100,
  ): Observable<AssignableKeycloakUser[]> {
    return this.http.get<AssignableKeycloakUser[]>(
      this.endpoint('/courses/utilisateurs-assignables'),
      { params: { search: search.trim(), first, limit } },
    );
  }

  getAssignableGroups(search = '', skip = 0, limit = 100): Observable<AssignableGroup[]> {
    return this.http.get<AssignableGroup[]>(this.endpoint('/courses/groupes-assignables'), {
      params: { search: search.trim(), skip, limit },
    });
  }

  getAssignableGroupUsers(groupId: string, search = '', skip = 0, limit = 100): Observable<AssignableGroupUser[]> {
    return this.http.get<AssignableGroupUser[]>(
      this.endpoint(`/courses/groupes-assignables/${encodeURIComponent(groupId)}/utilisateurs`),
      { params: { search: search.trim(), skip, limit } },
    );
  }

  createTest(test: EvaluationTestCreate): Observable<EvaluationTestRecord> {
    return this.http.post<EvaluationTestRecord>(this.endpoint('/tests'), test);
  }

  deleteTest(id: string): Observable<void> {
    return this.http.delete<void>(this.endpoint(`/tests/${id}`));
  }

  createAssessmentQuiz(quiz: AssessmentDraftPayload<QuizEditorSettings>): Observable<Quiz> {
    return this.http.post<Quiz>(this.endpoint('/quizzes/'), quiz);
  }

  updateQuiz(id: string, quiz: AssessmentDraftPayload<QuizEditorSettings>): Observable<Quiz> {
    return this.http.put<Quiz>(this.endpoint(`/quizzes/${id}`), quiz);
  }

  publishQuiz(id: string): Observable<Quiz> {
    return this.http.post<Quiz>(this.endpoint(`/quizzes/${id}/publier`), {});
  }

  unpublishQuiz(id: string): Observable<Quiz> {
    return this.http.post<Quiz>(this.endpoint(`/quizzes/${id}/depublier`), {});
  }

  updateQuizSchedule(
    id: string,
    datePublicationPrevue: string | null,
    audience: QuizAudienceSettings,
    dateFinPublication?: string | null,
  ): Observable<Quiz> {
    return this.http.put<Quiz>(this.endpoint(`/quizzes/${id}/planification`), {
      date_publication_prevue: datePublicationPrevue,
      ...(dateFinPublication !== undefined
        ? { date_fin_publication: dateFinPublication }
        : {}),
      ...audience,
    });
  }

  duplicateQuizToCourse(quizId: string, courseId: string): Observable<Quiz> {
    return this.http.post<Quiz>(
      this.endpoint(`/quizzes/${quizId}/dupliquer-vers/${courseId}`),
      {},
    );
  }

  submitQuizForValidation(id: string): Observable<Quiz> {
    return this.http.post<Quiz>(this.endpoint(`/quizzes/${id}/soumettre-validation`), {});
  }

  validateQuiz(id: string): Observable<Quiz> {
    return this.http.post<Quiz>(this.endpoint(`/quizzes/${id}/valider`), {});
  }

  deleteQuiz(id: string): Observable<void> {
    return this.http.delete<void>(this.endpoint(`/quizzes/${id}`));
  }

  getQuizGenerationConfig(): Observable<{ provider: string; model: string }> {
    return this.http.get<{ provider: string; model: string }>(this.endpoint('/quizzes/generation-config'));
  }

  getSurveys(): Observable<SurveyRecord[]> {
    return this.http.get<SurveyRecord[]>(this.endpoint('/surveys'));
  }

  getMySurveys(): Observable<SurveyRecord[]> {
    return this.http.get<SurveyRecord[]>(this.endpoint('/surveys/mes'));
  }

  createSurvey(survey: SurveyDraftPayload<SurveyEditorSettings>): Observable<SurveyRecord> {
    return this.http.post<SurveyRecord>(this.endpoint('/surveys'), survey);
  }

  updateSurvey(
    id: string,
    survey: SurveyDraftPayload<SurveyEditorSettings>,
  ): Observable<SurveyRecord> {
    return this.http.put<SurveyRecord>(this.endpoint(`/surveys/${id}`), survey);
  }

  updateSurveyMessages(
    id: string,
    messages: { welcomeMessage: string; completionMessage: string },
  ): Observable<SurveyRecord> {
    return this.http.put<SurveyRecord>(
      this.endpoint(`/surveys/${id}/messages`),
      messages,
    );
  }

  getSurveyGroups(surveyId: string): Observable<SurveyGroupDraft[]> {
    return this.http.get<SurveyGroupDraft[]>(this.endpoint(`/surveys/${surveyId}/groups`));
  }

  createSurveyGroup(
    surveyId: string,
    group: Pick<SurveyGroupDraft, 'titre' | 'description'>,
  ): Observable<SurveyGroupDraft> {
    return this.http.post<SurveyGroupDraft>(this.endpoint(`/surveys/${surveyId}/groups`), group);
  }

  updateSurveyGroup(
    surveyId: string,
    groupId: string,
    group: Pick<SurveyGroupDraft, 'titre' | 'description'>,
  ): Observable<SurveyGroupDraft> {
    return this.http.put<SurveyGroupDraft>(
      this.endpoint(`/surveys/${surveyId}/groups/${groupId}`),
      group,
    );
  }

  deleteSurveyGroup(surveyId: string, groupId: string): Observable<void> {
    return this.http.delete<void>(this.endpoint(`/surveys/${surveyId}/groups/${groupId}`));
  }

  duplicateSurveyGroup(surveyId: string, groupId: string): Observable<SurveyGroupDraft> {
    return this.http.post<SurveyGroupDraft>(
      this.endpoint(`/surveys/${surveyId}/groups/${groupId}/dupliquer`),
      {},
    );
  }

  reorderSurveyGroups(surveyId: string, groupIds: string[]): Observable<SurveyGroupDraft[]> {
    return this.http.put<SurveyGroupDraft[]>(this.endpoint(`/surveys/${surveyId}/groups/order`), {
      group_ids: groupIds,
    });
  }

  createSurveyQuestion(
    surveyId: string,
    groupId: string,
    question: AssessmentQuestionDraft,
  ): Observable<AssessmentQuestionDraft> {
    return this.http.post<AssessmentQuestionDraft>(
      this.endpoint(`/surveys/${surveyId}/groups/${groupId}/questions`),
      question,
    );
  }

  updateSurveyQuestion(
    surveyId: string,
    groupId: string,
    questionId: string,
    question: AssessmentQuestionDraft,
  ): Observable<AssessmentQuestionDraft> {
    return this.http.put<AssessmentQuestionDraft>(
      this.endpoint(`/surveys/${surveyId}/groups/${groupId}/questions/${questionId}`),
      question,
    );
  }

  deleteSurveyQuestion(surveyId: string, groupId: string, questionId: string): Observable<void> {
    return this.http.delete<void>(
      this.endpoint(`/surveys/${surveyId}/groups/${groupId}/questions/${questionId}`),
    );
  }

  duplicateSurveyQuestion(
    surveyId: string,
    groupId: string,
    questionId: string,
  ): Observable<AssessmentQuestionDraft> {
    return this.http.post<AssessmentQuestionDraft>(
      this.endpoint(`/surveys/${surveyId}/groups/${groupId}/questions/${questionId}/dupliquer`),
      {},
    );
  }

  reorderSurveyQuestions(
    surveyId: string,
    groupId: string,
    questionIds: string[],
  ): Observable<AssessmentQuestionDraft[]> {
    return this.http.put<AssessmentQuestionDraft[]>(
      this.endpoint(`/surveys/${surveyId}/groups/${groupId}/questions/order`),
      { question_ids: questionIds },
    );
  }

  publishSurvey(id: string): Observable<SurveyRecord> {
    return this.http.post<SurveyRecord>(this.endpoint(`/surveys/${id}/publier`), {});
  }

  validateSurvey(id: string): Observable<SurveyRecord> {
    return this.http.post<SurveyRecord>(this.endpoint(`/surveys/${id}/valider`), {});
  }

  requestSurveyCorrection(id: string, commentaire: string): Observable<SurveyRecord> {
    return this.http.post<SurveyRecord>(this.endpoint(`/surveys/${id}/demander-correction`), {
      commentaire,
    });
  }

  deleteSurvey(id: string): Observable<void> {
    return this.http.delete<void>(this.endpoint(`/surveys/${id}`));
  }

  getPublishedSurveys(): Observable<PublishedSurveySummary[]> {
    return this.http.get<PublishedSurveySummary[]>(this.endpoint('/surveys/publies'));
  }

  getSurveyQuestionnaire(id: string): Observable<SurveyQuestionnaireResponse> {
    return this.http.get<SurveyQuestionnaireResponse>(
      this.endpoint(`/surveys/${id}/questionnaire`),
    );
  }

  verifySurveyMatricules(file: File): Observable<SurveyMatriculeImportResult> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<SurveyMatriculeImportResult>(
      this.endpoint('/surveys/verification-matricules'),
      formData,
    );
  }

  submitSurveyResponse(
    id: string,
    answers: Record<string, unknown>,
    startedAt?: string,
  ): Observable<{ completed: boolean }> {
    return this.http.post<{ completed: boolean }>(
      this.endpoint(`/surveys/${id}/responses`),
      { answers, startedAt },
    );
  }

  getSurveyCompletions(id: string): Observable<SurveyCompletionSummary[]> {
    return this.http.get<SurveyCompletionSummary[]>(
      this.endpoint(`/surveys/${id}/responses/completions`),
    );
  }

  getSurveyResults(id: string): Observable<SurveyResultsSummary> {
    return this.http.get<SurveyResultsSummary>(
      this.endpoint(`/surveys/${id}/responses/results`),
    );
  }

  getSurveyResponseExport(id: string): Observable<SurveyResponseExportData> {
    return this.http.get<SurveyResponseExportData>(
      this.endpoint(`/surveys/${id}/responses/export`),
    );
  }

  generateQuiz(request: QuizGenerationRequest): Observable<QuizGenerationDraft> {
    return this.http.post<QuizGenerationDraft>(this.endpoint('/quizzes/generer'), request);
  }

  deleteLesson(courseId: string, lessonId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(this.endpoint(`/courses/${courseId}/lessons/${lessonId}`));
  }
}

export interface AssignableGroup {
  id: string;
  label: string;
}

export interface AssignableGroupUser extends AssignableKeycloakUser {}

// Contrats de cours et de leçons
export interface Course {
  id: string;
  titre: string;
  description?: string;
  objectifs?: string;
  public_cible?: string;
  niveau?: string;
  ton?: string;
  pdf_url?: string | null;
  docx_url?: string | null;
  pptx_url?: string | null;
  xlsx_url?: string | null;
  processus_id: string;
  ligne_id: string | null;
  plan_id: string | null;
  fonction_id: string | null;
  assignation_id?: string | null;
  assignation_matricule?: string | null;
  assignation_nom?: string | null;
  assignation_ids?: string[];
  assignation_utilisateur_ids?: string[];
  assignation_groupe_ids?: string[];
  assigner_tous_utilisateurs?: boolean;
  assignation_exclue_ids?: string[];
  administrateur_delegue_id?: string | null;
  assignations?: Array<{ id: string; matricule: string | null; nom: string }>;
  processus_label?: string;
  ligne_label?: string;
  plan_label?: string;
  fonction_label?: string;
  processus_source_id?: string;
  ligne_source_id?: string;
  plan_source_id?: string;
  fonction_source_id?: string;
  statut: string;
  date_publication_prevue?: string | null;
  date_fin_acces?: string | null;
  duree_quiz_minutes?: number | null;
  publie_le?: string | null;
  numero_version?: number;
  commentaire_correction?: string | null;
  cree_par: string;
  cree_le: string;
  lecons?: Lesson[];
  modules?: CourseModule[];
  source_modules?: CourseModuleCreate[];
  documents?: CourseDocument[];
}

export type ReclamationStatus = 'NOUVELLE' | 'EN_COURS' | 'RESOLUE' | 'REJETEE';

export interface Reclamation {
  id: string;
  cours_titre: string | null;
  processus_id: string;
  processus_label: string;
  utilisateur_id: string;
  utilisateur_nom: string;
  utilisateur_matricule: string | null;
  type_reclamation: string;
  titre: string;
  description: string;
  statut: ReclamationStatus;
  reponse: string | null;
  responsable_matricule: string | null;
  cree_le: string;
  modifie_le: string;
}

export interface TypeReclamation {
  id: string;
  libelle: string;
  actif: boolean;
  cree_le: string;
}

export interface ReclamationCreate {
  processus_id: string;
  type_reclamation: string;
  titre: string;
  description: string;
}

export interface ReclamationUpdate {
  statut: Exclude<ReclamationStatus, 'NOUVELLE'>;
  reponse: string;
}

export interface CourseDocument {
  id: string;
  nom: string;
  format: 'pdf' | 'docx' | 'pptx' | 'xlsx';
  ordre: number;
  url: string;
  source_modules: CourseModuleCreate[];
}

export interface CourseCreate {
  processus_id: string;
  ligne_id: string | null;
  plan_id: string | null;
  fonction_id: string | null;
  titre: string;
  description?: string;
  objectifs?: string;
  public_cible?: string;
  niveau?: string;
  ton?: string;
  pdf_url?: string | null;
  cree_par?: string;
  assignation_id?: string | null;
  assignation_ids?: string[];
  administrateur_delegue_id?: string | null;
  assignation_groupe_ids?: string[];
  assigner_tous_utilisateurs?: boolean;
  assignation_exclue_ids?: string[];
  assignation_matricule?: string | null;
  assignation_nom?: string | null;
  modules?: CourseModuleCreate[];
  source_modules?: CourseModuleCreate[];
}

export interface CourseModuleCreate {
  id?: string;
  titre: string;
  ordre: number;
  page_pdf?: number | null;
  page_pdf_fin?: number | null;
  contenu_texte?: string | null;
  lecons: CourseLessonCreate[];
}

export interface CourseScheduleUpdate {
  date_publication_prevue: string | null;
  date_fin_acces: string | null;
  modules: { id: string; date_ouverture: string | null }[];
  assignation_ids?: string[];
  assignation_groupe_ids?: string[];
  assigner_tous_utilisateurs?: boolean;
  assignation_exclue_ids?: string[];
}

export interface LearningActivityDashboard {
  cours_publies: number;
  consultations_apprenants: number;
  quiz_publies: number;
  participants_quiz: number;
  cours: LearningActivityCourse[];
  quiz: LearningActivityQuiz[];
}

export interface LearningActivityCourse {
  id: string;
  titre: string;
  publie_le: string | null;
  apprenants_ayant_consulte: number;
  quiz_publies: number;
  apprenants_ayant_soumis_un_quiz: number;
}

export interface LearningActivityQuiz {
  id: string;
  titre: string;
  cours_id: string | null;
  cours_titre: string | null;
  apprenants_ayant_soumis: number;
  tentatives_soumises: number;
}

export interface CourseLessonCreate {
  id?: string;
  titre: string;
  page_pdf?: number | null;
  page_pdf_fin?: number | null;
  contenu_texte?: string | null;
  duree_estimee?: number | null;
  sous_chapitres?: CourseLessonCreate[];
}

export interface CourseModule {
  id: string;
  cours_id: string;
  titre: string;
  ordre: number;
  page_pdf?: number | null;
  page_pdf_fin?: number | null;
  contenu_texte?: string | null;
  date_ouverture?: string | null;
  lecons: Lesson[];
}

export interface ModuleContentSource {
  type: string;
  id: string;
  titre: string;
  page_pdf: number | null;
  page_pdf_fin?: number | null;
  contenu_texte: string | null;
}

export interface ModuleContentPreview {
  cours_id: string;
  cours_titre: string;
  module_id: string;
  module_titre: string;
  document_type: string | null;
  document_disponible: boolean;
  page_debut: number | null;
  page_fin: number | null;
  pages_pdf_analysees: number[];
  pages_pdf_sans_texte: number[];
  etat_contenu: string;
  sources: ModuleContentSource[];
}

export interface Lesson {
  id: string;
  cours_id: string;
  titre: string;
  ordre: number;
  module_id?: string | null;
  parent_id?: string | null;
  page_pdf?: number | null;
  page_pdf_fin?: number | null;
  contenu_texte?: string;
  duree_estimee?: number;
  statut: string;
  sous_chapitres?: Lesson[];
}

export interface LessonCreate {
  cours_id: string;
  titre: string;
  ordre: number;
  contenu_texte?: string;
  duree_estimee?: number;
}

// Contrats de quiz et de génération
export interface QuizQuestion {
  enonce: string;
  type_question: string;
  propositions: string[];
  reponse_correcte?: string | string[] | null;
  points: number;
  id?: string;
  type?: AssessmentQuestionType;
  title?: string;
  description?: string;
  required?: boolean;
  options?: AssessmentAnswerOption[];
  imageUrl?: string | null;
  formFields?: AssessmentFormField[];
  matrixRows?: AssessmentAnswerOption[];
  matrixColumns?: AssessmentAnswerOption[];
  correctMatrix?: Record<string, string>;
  correctOptionIds?: string[];
  correctAnswer?: string;
  feedbackCorrect?: string;
  feedbackIncorrect?: string;
  minimum?: number;
  maximum?: number;
  showIfQuestionId?: string;
  showIfValue?: string;
  source?: AssessmentQuestionSource | null;
}

export interface SurveyGroupDraft {
  id: string;
  titre: string;
  description: string;
  ordre: number;
  questions: AssessmentQuestionDraft[];
  visibleIf?: SurveyConditionGroup | null;
}

export type SurveyDraftPayload<TSettings> = AssessmentDraftPayload<TSettings> & {
  groups?: SurveyGroupDraft[];
};

export interface SurveyRecord extends SurveyDraftPayload<SurveyEditorSettings> {
  id: string;
  cours_id: string | null;
  statut: 'BROUILLON' | 'SOUMIS_N1' | 'CORRECTION_REQUISE' | 'VALIDE_N1' | 'PLANIFIE' | 'PUBLIE' | 'ARCHIVE';
  date_publication_prevue?: string | null;
  publie_le?: string | null;
  commentaire_correction: string | null;
  cree_par: string;
  cree_le: string;
  mis_a_jour_le: string | null;
}

export interface PublishedSurveySummary {
  id: string;
  title: string;
  description: string;
  category: string;
  responseMode: 'ANONYMOUS' | 'IDENTIFIED';
  completed: boolean;
  canRespond: boolean;
}

export interface SurveyQuestionnaireResponse {
  survey: SurveyRecord;
  completed: boolean;
  answers: Record<string, unknown> | null;
}

export interface SurveyCompletionSummary {
  userId: string;
  name: string;
  matricule: string | null;
  completedAt: string;
}

export interface SurveyResultsSummary {
  responseMode: 'ANONYMOUS' | 'IDENTIFIED';
  responseCount: number;
  questions: Array<{
    questionId: string;
    title: string;
    answeredCount: number;
    valueCounts: Array<{ label: string; count: number }>;
  }>;
}

export interface SurveyResponseExportData {
  title: string;
  responseMode: 'ANONYMOUS' | 'IDENTIFIED';
  questions: Array<{ id: string; title: string }>;
  responses: Array<{
    id: string;
    startedAt: string | null;
    submittedAt: string | null;
    ipAddress: string | null;
    durationSeconds: number | null;
    matricule: string | null;
    name: string | null;
    answers: Record<string, string>;
  }>;
}

export interface SurveyMatriculeImportResult {
  total_fichier: number;
  presents: string[];
  absents: string[];
  doublons_fichier: string[];
  ambigus: string[];
  matching_users: AssignableKeycloakUser[];
  resume: { presents: number; absents: number };
}

export interface QuizCreate {
  titre: string;
  description?: string;
  cours_id?: string | null;
  module_id?: string | null;
  lecon_id?: string;
  questions: QuizQuestion[];
  niveau: string;
  langue: string;
  duree_minutes?: number;
}

export interface Quiz extends QuizCreate {
  id: string;
  statut: string;
  cree_par: string;
  cree_le: string;
  settings?: Partial<QuizEditorSettings>;
  date_publication_prevue?: string | null;
  date_fin_publication?: string | null;
  publie_le?: string | null;
}

export interface QuizAttempt {
  id: string;
  quiz_id: string;
  note_sur_20?: number;
  reponses?: Record<string, unknown>;
  soumise_le: string;
  resultats?: QuizAttemptQuestionResult[];
}

export interface QuizAttemptSession {
  session_id: string;
  demarree_le: string;
  duree_minutes: number;
}

export interface QuizAttemptQuestionResult {
  id: string;
  reussie: boolean;
  feedback: string;
  points_obtenus?: number;
  points_possibles?: number;
  champs_formulaire?: QuizAttemptFormFieldResult[];
}

export interface QuizAttemptFormFieldResult {
  id: string;
  label: string;
  reussie: boolean;
  points_obtenus: number;
  points_possibles: number;
  reponse?: string;
  reponse_correcte?: string;
}

export interface CourseQuizTrackingQuestion {
  id: string;
  enonce: string;
  reussie: boolean;
  points_obtenus?: number;
  reponse: string;
  reponse_correcte: string;
}

export interface CourseQuizTrackingParticipant {
  matricule: string;
  nom_complet: string;
  note_sur_20: number;
  demarree_le?: string | null;
  soumise_le?: string | null;
  temps_utilise_secondes?: number | null;
  questions: CourseQuizTrackingQuestion[];
}

export interface CourseQuizPendingParticipant {
  matricule: string;
  nom_complet: string;
}

export interface CourseQuizTrackingRow {
  quiz_id: string;
  titre: string;
  nombre_questions: number;
  nombre_apprenants: number;
  participation: number;
  en_attente: number;
  note_min: number | null;
  note_max: number | null;
  note_moyenne: number | null;
  cycle_publication_id?: string | null;
  numero_cycle?: number | null;
  cycle_publie_le?: string | null;
  cycle_depublie_le?: string | null;
}

export interface QuizPublicationCycleTracking {
  id: string;
  numero: number;
  titre: string;
  nombre_questions: number;
  publie_le: string;
  depublie_le: string | null;
  historique_incomplet: boolean;
  nombre_apprenants: number;
  participation: number;
  en_attente: number;
  note_min: number | null;
  note_max: number | null;
  note_moyenne: number | null;
  settings?: {
    maxScore?: number;
    passingScore?: number;
    passingGrade?: number;
  };
}

export interface CourseQuizQuestionFailure {
  id: string;
  enonce: string;
  echecs: number;
  total_participants: number;
  taux_echec: number;
  apprenants_en_echec: CourseQuizQuestionFailureParticipant[];
}

export interface CourseQuizQuestionFailureParticipant {
  matricule: string;
  nom_complet: string;
}

export interface QuizGenerationRequest {
  cours_id: string;
  module_id: string;
  titre: string;
  nombre_questions: number;
  difficulte: 'FACILE' | 'INTERMEDIAIRE' | 'DIFFICILE';
  types_question: AssessmentQuestionType[];
  langue: string;
}

export interface QuizGenerationDraft {
  settings: QuizEditorSettings;
  questions: AssessmentQuestionDraft[];
}

export interface AssessmentQuestionSource {
  moduleId: string;
  moduleTitle: string;
  lessonTitle: string | null;
  page: number | null;
  sourceType: string;
  sourceTitle: string;
  excerpt: string;
}

export type AssessmentQuestionType =
  | 'SINGLE_CHOICE'
  | 'SINGLE_CHOICE_COMMENT'
  | 'MULTIPLE_CHOICE'
  | 'MULTIPLE_CHOICE_COMMENT'
  | 'VISUAL_IDENTIFICATION'
  | 'FORM'
  | 'TRUE_FALSE'
  | 'YES_NO'
  | 'FIVE_RADIO'
  | 'GENDER'
  | 'FILL_IN_THE_BLANK'
  | 'SHORT_TEXT'
  | 'LONG_TEXT'
  | 'VERY_LONG_TEXT'
  | 'MULTIPLE_SHORT_TEXT'
  | 'NUMERIC'
  | 'MULTIPLE_NUMERIC'
  | 'FILE_UPLOAD'
  | 'RATING'
  | 'NPS'
  | 'DATE'
  | 'DATETIME'
  | 'DROPDOWN'
  | 'RANKING'
  | 'MATRIX'
  | 'MATRIX_5_RADIO'
  | 'MATRIX_10_RADIO'
  | 'MATRIX_INCREASE_NOCHANGE_DECREASE'
  | 'MATRIX_YES_NO_NA'
  | 'MATRIX_NUMBERS'
  | 'MATRIX_TEXTS'
  | 'MATRIX_DOUBLE_SCALE'
  | 'MATRIX_BY_COLUMN'
  | 'TEXT_DISPLAY'
  | 'LANGUAGE_CHANGE'
  | 'EQUATION';

export interface AssessmentAnswerOption {
  id: string;
  label: string;
  score?: number;
  imageUrl?: string | null;
}

export type AssessmentFormFieldType = 'TEXT' | 'TEXTAREA' | 'NUMBER' | 'DATE';

export interface AssessmentFormField {
  id: string;
  label: string;
  type: AssessmentFormFieldType;
  correctAnswer?: string;
}

export type SurveyConditionOperator =
  | '=='
  | '!='
  | '>'
  | '<'
  | '>='
  | '<='
  | 'contains'
  | 'not_contains'
  | 'includes'
  | 'not_includes'
  | 'regex';

export interface SurveyConditionRule {
  source: string;
  op: SurveyConditionOperator;
  value: string | number | boolean;
}

export interface SurveyConditionGroup {
  logic: 'AND' | 'OR';
  rules: Array<SurveyConditionRule | SurveyConditionGroup>;
}

export interface AssessmentQuestionDraft {
  id: string;
  type: AssessmentQuestionType;
  title: string;
  description: string;
  required: boolean;
  allowOther?: boolean;
  points: number;
  options: AssessmentAnswerOption[];
  imageUrl?: string | null;
  formFields: AssessmentFormField[];
  matrixRows: AssessmentAnswerOption[];
  matrixColumns: AssessmentAnswerOption[];
  subQuestions?: AssessmentAnswerOption[];
  correctMatrix?: Record<string, string>;
  correctOptionIds: string[];
  correctAnswer: string;
  feedbackCorrect: string;
  feedbackIncorrect: string;
  minimum?: number;
  maximum?: number;
  fileTypes?: string[];
  maxFileSizeMb?: number;
  formula?: string;
  showIfQuestionId: string;
  showIfValue: string;
  visibleIf?: SurveyConditionGroup | null;
  source?: AssessmentQuestionSource | null;
}

export interface QuizAudienceSettings {
  assignedUserIds: string[];
  assignedGroupIds: string[];
  allUsers: boolean;
  excludedUserIds: string[];
}

export interface SurveyPublicationScheduleUpdate extends QuizAudienceSettings {
  date_publication_prevue: string | null;
  date_fin_publication: string | null;
  welcomeMessage: string;
  completionMessage: string;
  responseMode: SurveyEditorSettings['responseMode'];
  allowSurveyEditingAfterPublication: boolean;
}

export interface QuizEditorSettings extends QuizAudienceSettings {
  title: string;
  description: string;
  questionBank?: boolean;
  courseId: string;
  moduleId: string;
  language: string;
  difficulty: string;
  durationMinutes: number | null;
  attemptsAllowed: number;
  passingScore: number;
  passingGrade: number;
  gradingMethod: 'HIGHEST' | 'AVERAGE' | 'FIRST' | 'LAST';
  shuffleQuestions: boolean;
  shuffleAnswers: boolean;
  oneQuestionPerPage: boolean;
  showFeedback: boolean;
  availableFrom: string;
  availableUntil: string;
  scoreMode: 'CUSTOM' | 'RANDOM';
  maxScore?: number;
  questionPoints?: Record<string, number>;
  attemptsUsed?: number;
  lastAttempt?: QuizAttempt;
}

export interface SurveyEditorSettings {
  title: string;
  description: string;
  category: string;
  language: string;
  access: 'PUBLIC' | 'LINK' | 'AUTHENTICATED';
  responseMode: 'ANONYMOUS' | 'IDENTIFIED';
  oneResponsePerParticipant: boolean;
  allowSurveyEditingAfterPublication: boolean;
  allowResponseEditing?: boolean;
  randomizeQuestions: boolean;
  showProgressBar: boolean;
  responseLimit: number | null;
  availableFrom: string;
  availableUntil: string;
  welcomeMessage: string;
  completionMessage: string;
  managerCreation?: {
    classification: {
      processusId: string;
      ligneId: string;
      planId: string;
      fonctionId: string;
      libelles: { processus: string; ligne: string; plan: string; fonction: string };
    };
    assignation?: {
      userIds: string[];
      groupIds: string[];
      allUsers: boolean;
      excludedUserIds: string[];
    };
  };
}

export interface AssessmentDraftPayload<TSettings> {
  schemaVersion: '1.0';
  standard: 'LUMIMIND_ASSESSMENT_V1';
  kind: 'QUIZ' | 'SURVEY';
  settings: TSettings;
  questions: AssessmentQuestionDraft[];
}

export interface EvaluationTestCreate {
  titre: string;
  description: string;
  type_test: 'COGNITIF' | 'EMBAUCHE';
  duree_minutes: number | null;
  processus_id: string;
  ligne_id: string | null;
  plan_id: string | null;
  fonction_id: string | null;
  questions: AssessmentQuestionDraft[];
}

export interface AssignableKeycloakUser {
  id: string;
  matricule: string;
  nom: string;
}

export interface EvaluationTestRecord extends EvaluationTestCreate {
  id: string;
  processus_label: string;
  ligne_label: string | null;
  plan_label: string | null;
  fonction_label: string | null;
  statut: 'BROUILLON' | 'SOUMIS_N1' | 'VALIDE_N1' | 'PLANIFIE' | 'PUBLIE';
  date_publication_prevue?: string | null;
  publie_le?: string | null;
  cree_par: string;
  cree_le: string;
}
