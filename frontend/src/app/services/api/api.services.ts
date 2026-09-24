import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/env.dev';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly API_URL = environment.apiUrl;

  constructor(private http: HttpClient) {}

  getAdminData(): Observable<any> {
    return this.http.get(`${this.API_URL}/admin/data`);
  }

  getUserData(): Observable<any> {
    return this.http.get(`${this.API_URL}/user/data`);
  }

  getProcessus(): Observable<ParametrageOption[]> {
    return this.http.get<ParametrageOption[]>(`${this.API_URL}/parametrage/processus`);
  }

  getLignesProduction(processusId: string): Observable<ParametrageOption[]> {
    return this.http.get<ParametrageOption[]>(`${this.API_URL}/parametrage/lignes-production`, { params: { processus_id: processusId } });
  }

  getPlans(ligneId: string): Observable<ParametrageOption[]> {
    return this.http.get<ParametrageOption[]>(`${this.API_URL}/parametrage/plans`, { params: { ligne_id: ligneId } });
  }

  getFonctions(planId: string): Observable<ParametrageOption[]> {
    return this.http.get<ParametrageOption[]>(`${this.API_URL}/parametrage/fonctions`, { params: { plan_id: planId } });
  }

  getDocumentsGed(): Observable<GedDocument[]> {
    return this.http.get<GedDocument[]>(`${this.API_URL}/ged/documents`);
  }

  getDocumentHistory(documentId: string): Observable<GedHistoryEntry[]> {
    return this.http.get<GedHistoryEntry[]>(`${this.API_URL}/ged/documents/${documentId}/history`);
  }

  uploadDocument(formData: FormData): Observable<GedDocument> {
    return this.http.post<GedDocument>(`${this.API_URL}/ged/documents`, formData);
  }

  uploadDocumentVersion(documentId: string, formData: FormData): Observable<GedDocument> {
    return this.http.post<GedDocument>(`${this.API_URL}/ged/documents/${documentId}/versions`, formData);
  }

  getGedDownloadUrl(documentId: string, versionId: string): string {
    return `${this.API_URL}/ged/documents/${documentId}/versions/${versionId}/download`;
  }
}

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
  ligne_id: string;
  plan_id: string;
  fonction_id: string;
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
