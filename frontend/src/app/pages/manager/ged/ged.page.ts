import { CommonModule, DatePipe } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, GedDocument, GedHistoryEntry, ParametrageOption } from '../../../services/api/api.services';

@Component({
  selector: 'app-manager-ged',
  standalone: true,
  imports: [CommonModule, DatePipe, FormsModule],
  templateUrl: './ged.page.html',
  styles: [`
    section[role='dialog'] { animation: ged-modal-in 180ms ease-out both; }
    section[role='dialog'] > div:first-child { margin: -20px -20px 0; padding: 18px 20px 15px; background: #242222; color: #eeefea; }
    section[role='dialog'] > div:first-child p, section[role='dialog'] > div:first-child h2 { color: inherit; }
    section[role='dialog'] label { display: flex; min-width: 0; flex-direction: column; gap: 7px; font-size: 0.6rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #777676; }
    section[role='dialog'] input:not([type='file']), section[role='dialog'] select, section[role='dialog'] textarea { margin: 0; min-height: 44px; width: 100%; border-color: #d9d8d3; border-radius: 0; background: #fff; padding: 10px 11px; font-size: 0.7rem; font-weight: 400; letter-spacing: normal; text-transform: none; color: #242222; }
    section[role='dialog'] textarea { min-height: 78px; resize: vertical; }
    section[role='dialog'] input:focus, section[role='dialog'] select:focus, section[role='dialog'] textarea:focus { border-color: #242222; box-shadow: 0 0 0 3px rgba(36, 34, 34, 0.08); outline: none; }
    section[role='dialog'] input[type='file'] { min-height: 78px; width: 100%; border: 1px dashed #91e7b1; border-radius: 0; background: #e4f8eb; padding: 25px 12px; font-size: 0.65rem; font-weight: 400; letter-spacing: normal; text-transform: none; color: #242222; cursor: pointer; }
    section[role='dialog'] > div:last-child { margin: 22px -20px -20px; padding: 14px 20px; background: #f5f4f0; }
    @keyframes ged-modal-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
    @media (prefers-reduced-motion: reduce) { section[role='dialog'] { animation: none; } }
  `],
})
export class GedPage implements OnInit {
  documents: GedDocument[] = [];
  documentSelectionne?: GedDocument;
  historique: GedHistoryEntry[] = [];
  recherche = '';
  popupOuvert = false;
  versionnement = false;
  fichier?: File;
  titre = '';
  description = '';
  commentaire = '';
  processus = '';
  ligneProduction = '';
  plan = '';
  fonction = '';
  processusOptions: ParametrageOption[] = [];
  lignesProduction: ParametrageOption[] = [];
  plans: ParametrageOption[] = [];
  fonctions: ParametrageOption[] = [];
  chargement = false;
  erreur = '';

  constructor(private readonly api: ApiService) {}

  ngOnInit(): void {
    this.chargerDocuments();
    this.api.getProcessus().subscribe({ next: (options) => (this.processusOptions = options), error: () => (this.erreur = 'Impossible de charger les processus GPAO.') });
  }

  get documentsFiltres(): GedDocument[] {
    const recherche = this.recherche.trim().toLowerCase();
    return this.documents.filter((document) => `${document.titre} ${document.description}`.toLowerCase().includes(recherche));
  }

  chargerDocuments(): void {
    this.api.getDocumentsGed().subscribe({ next: (documents) => (this.documents = documents), error: () => (this.erreur = 'Impossible de charger la banque documentaire.') });
  }

  ouvrirUpload(): void {
    this.versionnement = false;
    this.popupOuvert = true;
    this.erreur = '';
    this.resetForm();
  }

  ouvrirVersion(document: GedDocument): void {
    this.documentSelectionne = document;
    this.versionnement = true;
    this.popupOuvert = true;
    this.fichier = undefined;
    this.commentaire = '';
    this.erreur = '';
  }

  fermerPopup(): void {
    this.popupOuvert = false;
  }

  fermerPopupDepuisFond(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.fermerPopup();
    }
  }

  choisirFichier(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.fichier = input.files?.[0];
    if (this.fichier) {
      this.popupOuvert = true;
    }
  }

  choisirProcessus(): void {
    this.ligneProduction = '';
    this.plan = '';
    this.fonction = '';
    this.lignesProduction = [];
    this.plans = [];
    this.fonctions = [];
    if (this.processus) this.api.getLignesProduction(this.processus).subscribe({ next: (options) => (this.lignesProduction = options), error: () => (this.erreur = 'Impossible de charger les lignes.') });
  }

  choisirLigne(): void {
    this.plan = '';
    this.fonction = '';
    this.plans = [];
    this.fonctions = [];
    if (this.ligneProduction) this.api.getPlans(this.ligneProduction).subscribe({ next: (options) => (this.plans = options), error: () => (this.erreur = 'Impossible de charger les plans.') });
  }

  choisirPlan(): void {
    this.fonction = '';
    this.fonctions = [];
    if (this.plan) this.api.getFonctions(this.plan).subscribe({ next: (options) => (this.fonctions = options), error: () => (this.erreur = 'Impossible de charger les fonctions.') });
  }

  soumettre(): void {
    if (!this.fichier) {
      this.erreur = 'Sélectionnez un fichier.';
      return;
    }
    const formData = new FormData();
    formData.append('file', this.fichier);
    formData.append('commentaire', this.commentaire);
    if (!this.versionnement) {
      if (!this.titre || !this.processus || !this.ligneProduction || !this.plan || !this.fonction) {
        this.erreur = 'Complétez le titre et la classification PLPF.';
        return;
      }
      formData.append('titre', this.titre);
      formData.append('description', this.description);
      formData.append('processus_id', this.processus);
      formData.append('ligne_id', this.ligneProduction);
      formData.append('plan_id', this.plan);
      formData.append('fonction_id', this.fonction);
    }
    this.chargement = true;
    const request = this.versionnement && this.documentSelectionne ? this.api.uploadDocumentVersion(this.documentSelectionne.id, formData) : this.api.uploadDocument(formData);
    request.subscribe({
      next: (document) => {
        this.documents = this.documents.some((item) => item.id === document.id) ? this.documents.map((item) => item.id === document.id ? document : item) : [document, ...this.documents];
        this.documentSelectionne = document;
        this.popupOuvert = false;
        this.chargement = false;
      },
      error: (error) => { this.erreur = error?.error?.detail || 'Impossible d’envoyer le fichier.'; this.chargement = false; },
    });
  }

  afficherDetails(document: GedDocument): void {
    this.documentSelectionne = document;
    this.api.getDocumentHistory(document.id).subscribe({ next: (history) => (this.historique = history) });
  }

  telecharger(document: GedDocument, versionId: string): void {
    window.open(this.api.getGedDownloadUrl(document.id, versionId), '_blank', 'noopener');
  }

  private resetForm(): void {
    this.titre = '';
    this.description = '';
    this.commentaire = '';
    this.processus = '';
    this.ligneProduction = '';
    this.plan = '';
    this.fonction = '';
    this.lignesProduction = [];
    this.plans = [];
    this.fonctions = [];
    this.fichier = undefined;
  }
}
