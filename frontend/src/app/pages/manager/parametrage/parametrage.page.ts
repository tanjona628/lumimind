import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-manager-parametrage',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './parametrage.page.html',
})
export class ParametragePage {
  processus = '';
  ligneProduction = '';
  plan = '';
  fonction = '';

  readonly processusOptions = ['Production', 'Qualité', 'Maintenance', 'Sécurité'];
  readonly lignesParProcessus: Record<string, string[]> = {
    Production: ['Ligne assemblage A', 'Ligne assemblage B', 'Ligne conditionnement'],
    Qualité: ['Laboratoire contrôle', 'Ligne contrôle final'],
    Maintenance: ['Atelier mécanique', 'Atelier électrique'],
    Sécurité: ['Site principal', 'Zone logistique'],
  };
  readonly plansParLigne: Record<string, string[]> = {
    'Ligne assemblage A': ['Plan de production A', 'Plan qualité A'],
    'Ligne assemblage B': ['Plan de production B', 'Plan qualité B'],
    'Ligne conditionnement': ['Plan conditionnement standard'],
    'Laboratoire contrôle': ['Plan contrôle laboratoire'],
    'Ligne contrôle final': ['Plan contrôle produit fini'],
    'Atelier mécanique': ['Plan maintenance mécanique'],
    'Atelier électrique': ['Plan maintenance électrique'],
    'Site principal': ['Plan prévention site'],
    'Zone logistique': ['Plan sécurité logistique'],
  };
  readonly fonctions = ['Opérateur', 'Responsable de ligne', 'Technicien', 'Manager qualité'];

  get lignesProduction(): string[] {
    return this.lignesParProcessus[this.processus] ?? [];
  }

  get plans(): string[] {
    return this.plansParLigne[this.ligneProduction] ?? [];
  }

  choisirProcessus(): void {
    this.ligneProduction = '';
    this.plan = '';
    this.fonction = '';
  }

  choisirLigne(): void {
    this.plan = '';
    this.fonction = '';
  }

  choisirPlan(): void {
    this.fonction = '';
  }
}
