import { Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';

import {
  ApiService,
  QuizAudienceSettings,
  SurveyEditorSettings,
  SurveyDraftPayload,
  SurveyResponseExportData,
  SurveyResultsSummary,
  SurveyMatriculeImportResult,
  SurveyRecord,
} from '../../../services/api/api.services';

export interface SurveyListItem {
  id: string;
  payload: SurveyDraftPayload<SurveyEditorSettings>;
  status:
    | 'Brouillon'
    | 'En attente'
    | 'Correction requise'
    | 'Validé'
    | 'Programmée'
    | 'Actif'
    | 'Archivé';
  commentaireCorrection: string | null;
  updatedAt: string;
  datePublicationPrevue: string | null;
}

@Injectable({ providedIn: 'root' })
export class SondageFacade {
  constructor(private readonly api: ApiService) {}

  getSurveys(): Observable<SurveyListItem[]> {
    return this.api
      .getSurveys()
      .pipe(map((surveys) => surveys.map((survey) => this.toListItem(survey))));
  }

  save(
    id: string | null,
    payload: SurveyDraftPayload<SurveyEditorSettings>,
  ): Observable<SurveyListItem> {
    const request = id ? this.api.updateSurvey(id, payload) : this.api.createSurvey(payload);
    return request.pipe(map((survey) => this.toListItem(survey)));
  }

  publish(id: string): Observable<SurveyListItem> {
    return this.api.publishSurvey(id).pipe(map((survey) => this.toListItem(survey)));
  }

  updateMessages(
    id: string,
    welcomeMessage: string,
    completionMessage: string,
  ): Observable<SurveyListItem> {
    return this.api
      .updateSurveyMessages(id, { welcomeMessage, completionMessage })
      .pipe(map((survey) => this.toListItem(survey)));
  }

  updateSchedule(
    id: string,
    datePublication: string | null,
    dateFinPublication: string | null,
    welcomeMessage: string,
    completionMessage: string,
    responseMode: SurveyEditorSettings['responseMode'],
    allowSurveyEditingAfterPublication: boolean,
    audience: QuizAudienceSettings,
  ): Observable<SurveyListItem> {
    return this.api
      .updateSurveySchedule(id, {
        date_publication_prevue: datePublication,
        date_fin_publication: dateFinPublication,
        welcomeMessage,
        completionMessage,
        responseMode,
        allowSurveyEditingAfterPublication,
        ...audience,
      })
      .pipe(map((survey) => this.toListItem(survey)));
  }

  delete(id: string): Observable<void> {
    return this.api.deleteSurvey(id);
  }

  getResponseCount(id: string): Observable<SurveyResultsSummary> {
    return this.api.getSurveyResults(id);
  }

  exportResponses(id: string): Observable<SurveyResponseExportData> {
    return this.api.getSurveyResponseExport(id);
  }

  verifyMatricules(file: File): Observable<SurveyMatriculeImportResult> {
    return this.api.verifySurveyMatricules(file);
  }

  toListItem(survey: SurveyRecord): SurveyListItem {
    const {
      allowResponseEditing: legacyEditSetting,
      ...settings
    } = survey.settings;
    const allowSurveyEditingAfterPublication =
      typeof survey.settings.allowSurveyEditingAfterPublication === 'boolean'
        ? survey.settings.allowSurveyEditingAfterPublication
        : legacyEditSetting === true;
    const status =
      survey.statut === 'PUBLIE'
        ? 'Actif'
        : survey.statut === 'ARCHIVE'
          ? 'Archivé'
          : survey.statut === 'PLANIFIE'
            ? 'Programmée'
            : survey.statut === 'VALIDE_N1'
              ? 'Validé'
              : survey.statut === 'SOUMIS_N1'
                ? 'En attente'
                : survey.statut === 'CORRECTION_REQUISE'
                  ? 'Correction requise'
                  : 'Brouillon';
    return {
      id: survey.id,
      payload: {
        schemaVersion: survey.schemaVersion,
        standard: survey.standard,
        kind: survey.kind,
        settings: {
          ...settings,
          allowSurveyEditingAfterPublication,
        },
        questions: survey.questions,
        groups: survey.groups?.map((group) => ({
          ...group,
          questions: group.questions.map((question) => ({
            ...question,
            options: (question.options ?? []).map((option) => ({ ...option })),
            formFields: (question.formFields ?? []).map((field) => ({ ...field })),
            matrixRows: (question.matrixRows ?? []).map((row) => ({ ...row })),
            matrixColumns: (question.matrixColumns ?? []).map((column) => ({ ...column })),
            correctOptionIds: [...(question.correctOptionIds ?? [])],
            correctMatrix: question.correctMatrix ? { ...question.correctMatrix } : undefined,
          })),
        })),
      },
      status,
      commentaireCorrection: survey.commentaire_correction,
      updatedAt: survey.mis_a_jour_le ?? survey.cree_le,
      datePublicationPrevue: survey.date_publication_prevue ?? null,
    };
  }
}
