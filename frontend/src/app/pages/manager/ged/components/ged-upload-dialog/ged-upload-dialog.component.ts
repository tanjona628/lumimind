import { Component, EventEmitter, inject, Input, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { GedApiService } from '../../../../../core/api/ged-api.service';
import { GedDocument } from '../../../../../core/models/ged.model';
import { PlpfSelectComponent } from '../../../components/plpf-select/plpf-select.component';
import { PlpfSelectionService } from '../../../shared/plpf-selection.service';

/**
 * Formulaire d'ajout : création d'un document avec sa classification PLPF,
 * ou dépôt d'une nouvelle version sur un document existant.
 *
 * Le service PLPF est fourni au niveau du composant pour que chaque ouverture
 * reparte d'une classification vierge.
 */
@Component({
  selector: 'app-ged-upload-dialog',
  standalone: true,
  imports: [FormsModule, PlpfSelectComponent],
  providers: [PlpfSelectionService],
  templateUrl: './ged-upload-dialog.component.html',
  styleUrl: './ged-upload-dialog.component.css',
})
export class GedUploadDialogComponent implements OnInit {
  @Input() versionnement = false;
  @Input() documentCible?: GedDocument;

  @Output() fermer = new EventEmitter<void>();
  @Output() documentEnregistre = new EventEmitter<GedDocument>();

  readonly api = inject(GedApiService);
  readonly plpf = inject(PlpfSelectionService);

  fichier?: File;
  titre = '';
  description = '';
  commentaire = '';
  erreur = '';
  chargement = false;

  ngOnInit(): void {
    this.plpf.chargerProcessus((message) => (this.erreur = message));
  }

  get processusProduction(): boolean {
    return this.plpf.processusProduction;
  }

  choisirFichier(event: Event): void {
    this.fichier = (event.target as HTMLInputElement).files?.[0];
  }

  get nomFichier(): string {
    return this.fichier ? this.fichier.name : 'Aucun fichier sélectionné';
  }

  fermerPopup(): void {
    this.fermer.emit();
  }

  soumettre(): void {
    if (!this.fichier) {
      this.erreur = 'Sélectionnez un fichier.';
      return;
    }

    if (!this.versionnement && !this.validerDocument()) {
      return;
    }

    this.chargement = true;
    this.erreur = '';

    const formData = this.construireFormData();
    const requete =
      this.versionnement && this.documentCible
        ? this.api.uploadDocumentVersion(this.documentCible.id, formData)
        : this.api.uploadDocument(formData);

    requete.subscribe({
      next: (document) => {
        this.chargement = false;
        this.documentEnregistre.emit(document);
      },
      error: (error) => {
        this.erreur = error?.error?.detail || 'Impossible d’envoyer le fichier.';
        this.chargement = false;
      },
    });
  }

  private validerDocument(): boolean {
    if (!this.processusProduction) {
      this.erreur =
        'Sélectionnez le processus PRODUCTION pour renseigner la classification PLPF.';
      return false;
    }

    if (!this.titre.trim() || !this.plpf.complete) {
      this.erreur = 'Complétez le titre et la classification PLPF.';
      return false;
    }

    return true;
  }

  private construireFormData(): FormData {
    const formData = new FormData();
    formData.append('file', this.fichier as File);
    formData.append('commentaire', this.commentaire);

    if (!this.versionnement) {
      formData.append('titre', this.titre);
      formData.append('description', this.description);
      formData.append('processus_id', this.plpf.processusId);
      formData.append('ligne_id', this.plpf.ligneId);
      formData.append('plan_id', this.plpf.planId);
      formData.append('fonction_id', this.plpf.fonctionId);
    }

    return formData;
  }
}
