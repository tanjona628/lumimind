import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/env.dev';
import { ParametrageOption } from '../models/parametrage.model';

@Injectable({ providedIn: 'root' })
export class ParametrageApiService {
  private readonly base = `${environment.apiUrl}/parametrage`;

  constructor(private readonly http: HttpClient) {}

  getProcessus(): Observable<ParametrageOption[]> {
    return this.http.get<ParametrageOption[]>(`${this.base}/processus`);
  }

  getLignesProduction(processusId: string): Observable<ParametrageOption[]> {
    return this.http.get<ParametrageOption[]>(`${this.base}/lignes-production`, {
      params: { processus_id: processusId },
    });
  }

  getPlans(ligneId: string): Observable<ParametrageOption[]> {
    return this.http.get<ParametrageOption[]>(`${this.base}/plans`, {
      params: { ligne_id: ligneId },
    });
  }

  getFonctions(planId: string): Observable<ParametrageOption[]> {
    return this.http.get<ParametrageOption[]>(`${this.base}/fonctions`, {
      params: { plan_id: planId },
    });
  }
}
