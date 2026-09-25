import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/env.dev';

export interface MediaUploadResult {
  url: string;
  filename: string;
  mime_type: string;
}

@Injectable({ providedIn: 'root' })
export class FileUploadService {
  private readonly apiUrl = `${environment.apiUrl}/ged/media`;

  constructor(private readonly http: HttpClient) {}

  upload(file: File): Observable<MediaUploadResult> {
    const data = new FormData();
    data.append('file', file);
    return this.http.post<MediaUploadResult>(this.apiUrl, data);
  }
}
