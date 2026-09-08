import { Injectable, signal } from '@angular/core';
import { Role } from '../models/role.model';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly utilisateurRole = signal<Role | null>(null);
  private readonly connecte = signal(false);

  readonly role = this.utilisateurRole.asReadonly();
  readonly estConnecte = this.connecte.asReadonly();

  seConnecter(role: Role): void {
    this.utilisateurRole.set(role);
    this.connecte.set(true);
  }

  seDeconnecter(): void {
    this.utilisateurRole.set(null);
    this.connecte.set(false);
  }
}
