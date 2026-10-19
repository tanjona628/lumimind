import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { CourseMetadata } from '../../../../core/models/cours.model';
import { PlpfSelection } from '../../shared/plpf-selection.service';
import { prefillMetadata } from './prefill-metadata';

/**
 * Deuxième étape de la création d'un cours : saisie des métadonnées.
 *
 * Les champs sont préremplis à partir de la classification PLPF validée à
 * l'étape précédente ; le formateur les ajuste avant d'ouvrir l'éditeur.
 */
@Component({
  selector: 'app-creation-metadata-dialog',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './creation-metadata-dialog.component.html',
  styleUrl: './creation-metadata-dialog.component.css',
})
export class CreationMetadataDialogComponent implements OnInit {
  @Input({ required: true }) selection!: PlpfSelection;
  @Input() initialMetadata: CourseMetadata | null = null;

  @Output() retour = new EventEmitter<void>();
  @Output() valider = new EventEmitter<CourseMetadata>();

  metadata: CourseMetadata = { titre: '', description: '', objectifs: '', modeCreation: 'manuelle' };
  erreur = '';

  ngOnInit(): void {
    this.metadata = this.initialMetadata
      ? { ...this.initialMetadata }
      : prefillMetadata(this.selection);
  }

  /** Niveaux PLPF effectivement renseignés, pour le récapitulatif. */
  get etapes(): { label: string; valeur: string }[] {
    const { processus, ligne, plan, fonction } = this.selection.libelles;
    return [
      { label: 'Processus', valeur: processus },
      { label: 'Ligne', valeur: ligne },
      { label: 'Plan', valeur: plan },
      { label: 'Fonction', valeur: fonction },
    ].filter((etape) => etape.valeur.trim().length > 0);
  }

  get complet(): boolean {
    return this.metadata.titre.trim().length > 0;
  }

  soumettre(): void {
    const titre = this.metadata.titre.trim();

    if (!titre) {
      this.erreur = 'Le titre du cours est obligatoire.';
      return;
    }

    this.erreur = '';
    this.valider.emit({
      ...this.metadata,
      titre,
      description: this.metadata.description.trim(),
      objectifs: this.metadata.objectifs.trim(),
      modeCreation: this.metadata.modeCreation,
    });
  }
}
