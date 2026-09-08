import { Injectable, signal } from '@angular/core';
import { Cours } from '../models/cours.model';

@Injectable({ providedIn: 'root' })
export class CoursService {
  private readonly coursListe = signal<Cours[]>([]);
  readonly cours = this.coursListe.asReadonly();

  ajouter(nouveauCours: Cours): void {
    this.coursListe.update((liste) => [...liste, nouveauCours]);
  }
}
