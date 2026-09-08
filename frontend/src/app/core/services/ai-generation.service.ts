import { Injectable, signal } from '@angular/core';
import { Cours } from '../models/cours.model';

@Injectable({ providedIn: 'root' })
export class AiGenerationService {
  private readonly generationEnCours = signal(false);
  private readonly brouillon = signal<Cours | null>(null);

  readonly estEnCours = this.generationEnCours.asReadonly();
  readonly resultat = this.brouillon.asReadonly();

  generer(cadrage: unknown): void {
    this.generationEnCours.set(true);
    this.brouillon.set({ id: 'ia-1', titre: 'Brouillon IA', description: '', statut: 'brouillon' });
    this.generationEnCours.set(false);
  }
}
