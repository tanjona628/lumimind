import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly API_URL = 'http://localhost:8000/api';

  constructor(private http: HttpClient) {}

  getAdminData(): Observable<any> {
    return this.http.get(`${this.API_URL}/admin/data`);
  }

  getUserData(): Observable<any> {
    return this.http.get(`${this.API_URL}/user/data`);
  }
}
