import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/env.dev';
import { GedDocument, GedHistoryEntry } from '../models/ged.model';

@Injectable({ providedIn: 'root' })
export class GedApiService {
  private readonly base = `${environment.apiUrl}/ged`;

  constructor(private readonly http: HttpClient) {}

  getDocuments(): Observable<GedDocument[]> {
    return this.http.get<GedDocument[]>(`${this.base}/documents`);
  }

  getDocument(documentId: string): Observable<GedDocument> {
    return this.http.get<GedDocument>(`${this.base}/documents/${documentId}`);
  }

  getDocumentHistory(documentId: string): Observable<GedHistoryEntry[]> {
    return this.http.get<GedHistoryEntry[]>(`${this.base}/documents/${documentId}/history`);
  }

  uploadDocument(formData: FormData): Observable<GedDocument> {
    return this.http.post<GedDocument>(`${this.base}/documents`, formData);
  }

  uploadDocumentVersion(documentId: string, formData: FormData): Observable<GedDocument> {
    return this.http.post<GedDocument>(`${this.base}/documents/${documentId}/versions`, formData);
  }

  deleteDocument(documentId: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/documents/${documentId}`);
  }

  getDownloadUrl(documentId: string, versionId: string): string {
    return `${this.base}/documents/${documentId}/versions/${versionId}/download`;
  }
}
