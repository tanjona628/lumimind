import { Injectable, signal } from '@angular/core';
import { Sondage } from '../models/sondage.model';

@Injectable({ providedIn: 'root' })
export class SondageService {
  private readonly sondagesListe = signal<Sondage[]>([]);
  readonly sondages = this.sondagesListe.asReadonly();

  ajouter(sondage: Sondage): void {
    this.sondagesListe.update((liste) => [...liste, sondage]);
  }
}
