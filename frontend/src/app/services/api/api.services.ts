import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/env.dev';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly API_URL = environment.apiUrl;

  constructor(private readonly http: HttpClient) {}

  private endpoint(path: string): string {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    return `${this.API_URL}${normalizedPath}`;
  }

  // Administration et utilisateur
  getAdminData(): Observable<any> {
    return this.http.get(this.endpoint('/admin/data'));
  }

  getUserData(): Observable<any> {
    return this.http.get(this.endpoint('/user/data'));
  }

  // Référentiels de paramétrage PLPF
  getProcessus(): Observable<ParametrageOption[]> {
    return this.http.get<ParametrageOption[]>(this.endpoint('/parametrage/processus'));
  }

  getLignesProduction(processusId: string): Observable<ParametrageOption[]> {
    return this.http.get<ParametrageOption[]>(this.endpoint('/parametrage/lignes-production'), {
      params: { processus_id: processusId },
    });
  }

  getPlans(ligneId: string): Observable<ParametrageOption[]> {
    return this.http.get<ParametrageOption[]>(this.endpoint('/parametrage/plans'), {
      params: { ligne_id: ligneId },
    });
  }

  getFonctions(planId: string): Observable<ParametrageOption[]> {
    return this.http.get<ParametrageOption[]>(this.endpoint('/parametrage/fonctions'), {
      params: { plan_id: planId },
    });
  }

  // Cours et leçons
  getCourses(skip: number = 0, limit: number = 100): Observable<Course[]> {
    return this.http.get<Course[]>(this.endpoint('/courses'), { params: { skip, limit } });
  }

  getMyCourses(skip: number = 0, limit: number = 100): Observable<Course[]> {
    return this.http.get<Course[]>(this.endpoint('/courses/my-courses'), { params: { skip, limit } });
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

  updateSurveySchedule(surveyId: string, date_publication_prevue: string | null): Observable<SurveyRecord> {
    return this.http.put<SurveyRecord>(
      this.endpoint(`/surveys/${surveyId}/planification`),
      { date_publication_prevue },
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

  submitCourseForValidation(courseId: string): Observable<Course> {
    return this.http.post<Course>(this.endpoint(`/courses/${courseId}/soumettre-validation`), {});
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
    return this.http.get<Quiz[]>(this.endpoint('/quizzes'));
  }

  createQuiz(quiz: QuizCreate): Observable<Quiz> {
    return this.http.post<Quiz>(this.endpoint('/quizzes'), quiz);
  }

  getTests(): Observable<EvaluationTestRecord[]> {
    return this.http.get<EvaluationTestRecord[]>(this.endpoint('/tests'));
  }

  getMyTests(): Observable<EvaluationTestRecord[]> {
    return this.http.get<EvaluationTestRecord[]>(this.endpoint('/tests/mes'));
  }

  getAssignableCourseUsers(search = '', first = 0): Observable<AssignableKeycloakUser[]> {
    return this.http.get<AssignableKeycloakUser[]>(
      this.endpoint('/courses/utilisateurs-assignables'),
      { params: { search: search.trim(), first } },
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
    return this.http.post<Quiz>(this.endpoint('/quizzes'), quiz);
  }

  updateQuiz(id: string, quiz: AssessmentDraftPayload<QuizEditorSettings>): Observable<Quiz> {
    return this.http.put<Quiz>(this.endpoint(`/quizzes/${id}`), quiz);
  }

  publishQuiz(id: string): Observable<Quiz> {
    return this.http.post<Quiz>(this.endpoint(`/quizzes/${id}/publier`), {});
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

  createSurvey(survey: AssessmentDraftPayload<SurveyEditorSettings>): Observable<SurveyRecord> {
    return this.http.post<SurveyRecord>(this.endpoint('/surveys'), survey);
  }

  updateSurvey(
    id: string,
    survey: AssessmentDraftPayload<SurveyEditorSettings>,
  ): Observable<SurveyRecord> {
    return this.http.put<SurveyRecord>(this.endpoint(`/surveys/${id}`), survey);
  }

  publishSurvey(id: string): Observable<SurveyRecord> {
    return this.http.post<SurveyRecord>(this.endpoint(`/surveys/${id}/publier`), {});
  }

  submitSurveyForValidation(id: string): Observable<SurveyRecord> {
    return this.http.post<SurveyRecord>(this.endpoint(`/surveys/${id}/soumettre-validation`), {});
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

  generateQuiz(request: QuizGenerationRequest): Observable<QuizGenerationDraft> {
    return this.http.post<QuizGenerationDraft>(this.endpoint('/quizzes/generer'), request);
  }

  deleteLesson(courseId: string, lessonId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(this.endpoint(`/courses/${courseId}/lessons/${lessonId}`));
  }
}

// Contrat de paramétrage
export interface ParametrageOption {
  id: string | number;
  label: string;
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
  processus_id: string;
  ligne_id: string | null;
  plan_id: string | null;
  fonction_id: string | null;
  assignation_id?: string | null;
  assignation_matricule?: string | null;
  assignation_nom?: string | null;
  assignation_ids?: string[];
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
  publie_le?: string | null;
  numero_version?: number;
  commentaire_correction?: string | null;
  cree_par: string;
  cree_le: string;
  lecons?: Lesson[];
  modules?: CourseModule[];
  source_modules?: CourseModuleCreate[];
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
  modules: { id: string; date_ouverture: string | null }[];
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
  matrixRows?: AssessmentAnswerOption[];
  matrixColumns?: AssessmentAnswerOption[];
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

export interface SurveyRecord extends AssessmentDraftPayload<SurveyEditorSettings> {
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

export interface QuizCreate {
  titre: string;
  description?: string;
  cours_id?: string;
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
  | 'MULTIPLE_CHOICE'
  | 'TRUE_FALSE'
  | 'SHORT_TEXT'
  | 'LONG_TEXT'
  | 'NUMERIC'
  | 'RATING'
  | 'NPS'
  | 'DATE'
  | 'DROPDOWN'
  | 'RANKING'
  | 'MATRIX';

export interface AssessmentAnswerOption {
  id: string;
  label: string;
  score?: number;
}

export interface AssessmentQuestionDraft {
  id: string;
  type: AssessmentQuestionType;
  title: string;
  description: string;
  required: boolean;
  points: number;
  options: AssessmentAnswerOption[];
  matrixRows: AssessmentAnswerOption[];
  matrixColumns: AssessmentAnswerOption[];
  correctOptionIds: string[];
  correctAnswer: string;
  feedbackCorrect: string;
  feedbackIncorrect: string;
  minimum?: number;
  maximum?: number;
  showIfQuestionId: string;
  showIfValue: string;
  source?: AssessmentQuestionSource | null;
}

export interface QuizEditorSettings {
  title: string;
  description: string;
  courseId: string;
  moduleId: string;
  language: string;
  difficulty: string;
  durationMinutes: number | null;
  attemptsAllowed: number;
  passingGrade: number;
  gradingMethod: 'HIGHEST' | 'AVERAGE' | 'FIRST' | 'LAST';
  shuffleQuestions: boolean;
  shuffleAnswers: boolean;
  oneQuestionPerPage: boolean;
  showFeedback: boolean;
  availableFrom: string;
  availableUntil: string;
}

export interface SurveyEditorSettings {
  title: string;
  description: string;
  category: string;
  language: string;
  access: 'PUBLIC' | 'LINK' | 'AUTHENTICATED';
  responseMode: 'ANONYMOUS' | 'IDENTIFIED';
  oneResponsePerParticipant: boolean;
  allowResponseEditing: boolean;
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
