import { Injectable, signal } from '@angular/core';
import { Inscription } from '../models/inscription.model';

@Injectable({ providedIn: 'root' })
export class InscriptionService {
  private readonly inscriptionsListe = signal<Inscription[]>([]);
  readonly inscriptions = this.inscriptionsListe.asReadonly();

  inscrire(inscription: Inscription): void {
    this.inscriptionsListe.update((liste) => [...liste, inscription]);
  }
}
