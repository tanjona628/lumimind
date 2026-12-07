import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { CourseMetadata } from '../../../../core/models/cours.model';
import { PlpfSelection } from '../../shared/plpf-selection.service';
import { CreationProgressComponent } from '../creation-progress/creation-progress.component';

/**
 * Deuxième étape de la création d'un cours : saisie des métadonnées.
 *
 * Les champs restent vierges à la création et sont conservés en modification.
 */
@Component({
  selector: 'app-creation-metadata-dialog',
  standalone: true,
  imports: [FormsModule, CreationProgressComponent],
  templateUrl: './creation-metadata-dialog.component.html',
  styleUrl: './creation-metadata-dialog.component.css',
})
export class CreationMetadataDialogComponent implements OnInit {
  @Input({ required: true }) selection!: PlpfSelection;
  @Input() initialMetadata: CourseMetadata | null = null;
  @Input() typeCreation: 'cours' | 'sondage' | 'test' = 'cours';
  @Input() etapesAvancement: string[] | null = null;

  @Output() retour = new EventEmitter<void>();
  @Output() annuler = new EventEmitter<void>();
  @Output() valider = new EventEmitter<CourseMetadata>();
  @Output() etapeDemandee = new EventEmitter<{
    etape: number;
    metadonnees?: CourseMetadata;
  }>();

  metadata: CourseMetadata = { titre: '', description: '', objectifs: '', modeCreation: 'manuelle' };
  erreur = '';

  ngOnInit(): void {
    this.metadata = this.initialMetadata
      ? { ...this.initialMetadata }
      : { titre: '', description: '', objectifs: '', modeCreation: 'manuelle' };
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
      this.erreur = `Le titre ${this.typeCreation === 'cours' ? 'de la consigne' : `du ${this.typeCreation}`} est obligatoire.`;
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

  demanderEtape(etape: number): void {
    if (etape === 1) {
      this.etapeDemandee.emit({ etape });
      return;
    }
    if (etape === 3 && this.complet) {
      this.etapeDemandee.emit({
        etape,
        metadonnees: {
          ...this.metadata,
          titre: this.metadata.titre.trim(),
          description: this.metadata.description.trim(),
          objectifs: this.metadata.objectifs.trim(),
        },
      });
    }
  }
}
