import { Injectable, signal } from '@angular/core';
import { Evaluation } from '../models/evaluation.model';

@Injectable({ providedIn: 'root' })
export class EvaluationService {
  private readonly evaluationsListe = signal<Evaluation[]>([]);
  readonly evaluations = this.evaluationsListe.asReadonly();

  ajouter(evaluation: Evaluation): void {
    this.evaluationsListe.update((liste) => [...liste, evaluation]);
  }
}
