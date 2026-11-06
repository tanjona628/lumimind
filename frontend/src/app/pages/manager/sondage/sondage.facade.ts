import { Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';

import {
  AssessmentDraftPayload,
  ApiService,
  SurveyEditorSettings,
  SurveyRecord,
} from '../../../services/api/api.services';

export interface SurveyListItem {
  id: string;
  payload: AssessmentDraftPayload<SurveyEditorSettings>;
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
    payload: AssessmentDraftPayload<SurveyEditorSettings>,
  ): Observable<SurveyListItem> {
    const request = id ? this.api.updateSurvey(id, payload) : this.api.createSurvey(payload);
    return request.pipe(map((survey) => this.toListItem(survey)));
  }

  publish(id: string): Observable<SurveyListItem> {
    return this.api.publishSurvey(id).pipe(map((survey) => this.toListItem(survey)));
  }

  submitForValidation(id: string): Observable<SurveyListItem> {
    return this.api.submitSurveyForValidation(id).pipe(map((survey) => this.toListItem(survey)));
  }

  delete(id: string): Observable<void> {
    return this.api.deleteSurvey(id);
  }

  toListItem(survey: SurveyRecord): SurveyListItem {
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
        settings: { ...survey.settings },
        questions: survey.questions,
      },
      status,
      commentaireCorrection: survey.commentaire_correction,
      updatedAt: survey.mis_a_jour_le
        ? new Date(survey.mis_a_jour_le).toLocaleString('fr-FR')
        : new Date(survey.cree_le).toLocaleString('fr-FR'),
    };
  }
}
