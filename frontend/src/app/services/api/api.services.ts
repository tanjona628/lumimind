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

  // Gestion électronique des documents
  getDocumentsGed(): Observable<GedDocument[]> {
    return this.http.get<GedDocument[]>(this.endpoint('/ged/documents'));
  }

  getDocumentHistory(documentId: string): Observable<GedHistoryEntry[]> {
    return this.http.get<GedHistoryEntry[]>(this.endpoint(`/ged/documents/${documentId}/history`));
  }

  uploadDocument(formData: FormData): Observable<GedDocument> {
    return this.http.post<GedDocument>(this.endpoint('/ged/documents'), formData);
  }

  uploadDocumentVersion(documentId: string, formData: FormData): Observable<GedDocument> {
    return this.http.post<GedDocument>(this.endpoint(`/ged/documents/${documentId}/versions`), formData);
  }

  getGedDownloadUrl(documentId: string, versionId: string): string {
    return this.endpoint(`/ged/documents/${documentId}/versions/${versionId}/download`);
  }

  downloadGedVersion(documentId: string, versionId: string): Observable<Blob> {
    return this.http.get(this.getGedDownloadUrl(documentId, versionId), {
      responseType: 'blob',
    });
  }

  // Cours et leçons
  getCourses(skip: number = 0, limit: number = 100): Observable<Course[]> {
    return this.http.get<Course[]>(this.endpoint('/courses'), { params: { skip, limit } });
  }

  getMyCourses(skip: number = 0, limit: number = 100): Observable<Course[]> {
    return this.http.get<Course[]>(this.endpoint('/courses/my-courses'), { params: { skip, limit } });
  }

  getCourse(courseId: string): Observable<Course> {
    return this.http.get<Course>(this.endpoint(`/courses/${courseId}`));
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

  getAssignableCourseUsers(search = '', first = 0): Observable<AssignableKeycloakUser[]> {
    return this.http.get<AssignableKeycloakUser[]>(
      this.endpoint('/courses/utilisateurs-assignables'),
      { params: { search: search.trim(), first } },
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

  getSurveys(): Observable<SurveyRecord[]> {
    return this.http.get<SurveyRecord[]>(this.endpoint('/surveys'));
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

  deleteSurvey(id: string): Observable<void> {
    return this.http.delete<void>(this.endpoint(`/surveys/${id}`));
  }

  generateQuiz(request: QuizGenerationRequest): Observable<Quiz> {
    return this.http.post<Quiz>(this.endpoint('/quizzes/generer'), request);
  }

  deleteLesson(courseId: string, lessonId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(this.endpoint(`/courses/${courseId}/lessons/${lessonId}`));
  }
}

// Contrats de paramétrage et de GED
export interface ParametrageOption {
  id: string | number;
  label: string;
}

export interface GedVersion {
  id: string;
  number: number;
  filename: string;
  size: number;
  sha256: string;
  mime_type: string;
  comment: string;
  uploaded_by: string;
  uploaded_at: string;
}

export interface GedDocument {
  id: string;
  titre: string;
  description: string;
  processus_id: string;
  ligne_id: string | null;
  plan_id: string | null;
  fonction_id: string | null;
  assignation_id?: string | null;
  assignation_matricule?: string | null;
  assignation_nom?: string | null;
  created_at: string;
  created_by: string;
  current_version: number;
  version_count: number;
  versions: GedVersion[];
}

export interface GedHistoryEntry {
  id: string;
  action: string;
  user_id: string;
  date: string;
  details: string;
}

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
  numero_version?: number;
  commentaire_correction?: string | null;
  cree_par: string;
  cree_le: string;
  lecons?: Lesson[];
  modules?: CourseModule[];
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
  assignation_matricule?: string | null;
  assignation_nom?: string | null;
  modules?: CourseModuleCreate[];
}

export interface CourseModuleCreate {
  titre: string;
  ordre: number;
  lecons: CourseLessonCreate[];
}

export interface CourseLessonCreate {
  titre: string;
  contenu_texte?: string | null;
  duree_estimee?: number | null;
}

export interface CourseModule {
  id: string;
  cours_id: string;
  titre: string;
  ordre: number;
  lecons: Lesson[];
}

export interface Lesson {
  id: string;
  cours_id: string;
  titre: string;
  ordre: number;
  contenu_texte?: string;
  duree_estimee?: number;
  statut: string;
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
}

export interface SurveyRecord extends AssessmentDraftPayload<SurveyEditorSettings> {
  id: string;
  cours_id: string | null;
  statut: 'BROUILLON' | 'SOUMIS_N1' | 'PUBLIE' | 'ARCHIVE';
  cree_par: string;
  cree_le: string;
  mis_a_jour_le: string | null;
}

export interface QuizCreate {
  titre: string;
  description?: string;
  cours_id?: string;
  lecon_id?: string;
  document_id?: string;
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
  document_ids?: string[];
  document_id?: string;
  cours_id?: string;
  lecon_id?: string;
  titre: string;
  nombre_questions: number;
  difficulte: 'FACILE' | 'INTERMEDIAIRE' | 'DIFFICILE';
  type_question: 'VRAI_FAUX' | 'QCM' | 'REPONSE_COURTE' | 'TEXTE_A_TROUS';
  langue: string;
  ton: 'NEUTRE' | 'FORMEL' | 'PEDAGOGIQUE';
  explications: 'AUCUNE' | 'COURTES' | 'DETAILLEES';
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
}

export interface QuizEditorSettings {
  title: string;
  description: string;
  documentId: string;
  courseId: string;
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
  statut: string;
  cree_par: string;
  cree_le: string;
}
