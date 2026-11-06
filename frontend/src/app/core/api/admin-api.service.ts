import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/env.dev';

/** Sondes de disponibilité des espaces administrateur et utilisateur. */
@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private readonly base = environment.apiUrl;

  constructor(private readonly http: HttpClient) {}

  getAdminData(): Observable<unknown> {
    return this.http.get(`${this.base}/admin/data`);
  }

  getUserData(): Observable<unknown> {
    return this.http.get(`${this.base}/user/data`);
  }
  
}
