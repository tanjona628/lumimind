import { ChangeDetectorRef, Component, OnInit } from '@angular/core';

import { GedApiService } from '../../../core/api/ged-api.service';
import { GedDocument, GedHistoryEntry } from '../../../core/models/ged.model';
import { ParametrageOption } from '../../../core/models/parametrage.model';
import { GedDetailDialogComponent } from './components/ged-detail-dialog/ged-detail-dialog.component';
import { GedFiltersComponent } from './components/ged-filters/ged-filters.component';
import { GedHistoryDialogComponent } from './components/ged-history-dialog/ged-history-dialog.component';
import { GedTableComponent } from './components/ged-table/ged-table.component';
import { GedUploadDialogComponent } from './components/ged-upload-dialog/ged-upload-dialog.component';
import {
  FILTRES_VIDES,
  FiltresGed,
  filtrerDocuments,
  optionsPlpf,
} from './utils/ged-documents.utils';

const TAILLE_PAGE = 50;

@Component({
  selector: 'app-manager-ged',
  standalone: true,
  imports: [
    GedFiltersComponent,
    GedTableComponent,
    GedDetailDialogComponent,
    GedHistoryDialogComponent,
    GedUploadDialogComponent,
  ],
  templateUrl: './ged.page.html',
})
export class GedPage implements OnInit {
  documents: GedDocument[] = [];
  filtres: FiltresGed = { ...FILTRES_VIDES };
  pageIndex = 0;
  readonly pageSize = TAILLE_PAGE;

  documentSelectionne?: GedDocument;
  documentHistorique?: GedDocument;
  historique: GedHistoryEntry[] = [];
  detailOuvert = false;
  historiqueOuvert = false;

  uploadOuvert = false;
  uploadVersion = false;

  constructor(
    private readonly api: GedApiService,
    private readonly changeDetectorRef: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.chargerDocuments();
  }

  get documentsFiltres(): GedDocument[] {
    return filtrerDocuments(this.documents, this.filtres);
  }

  get documentsAffiches(): GedDocument[] {
    const debut = this.pageIndex * this.pageSize;
    return this.documentsFiltres.slice(debut, debut + this.pageSize);
  }

  get premiereLigne(): number {
    return this.documentsFiltres.length ? this.pageIndex * this.pageSize + 1 : 0;
  }

  get derniereLigne(): number {
    return Math.min((this.pageIndex + 1) * this.pageSize, this.documentsFiltres.length);
  }

  get nombrePages(): number {
    return Math.max(1, Math.ceil(this.documentsFiltres.length / this.pageSize));
  }

  get processusOptions(): ParametrageOption[] {
    return optionsPlpf(this.documents, 'processus');
  }

  get lignesOptions(): ParametrageOption[] {
    return optionsPlpf(
      this.documents.filter(
        (document) =>
          !this.filtres.processus || document.processus_id === this.filtres.processus,
      ),
      'ligne',
    );
  }

  get plansOptions(): ParametrageOption[] {
    return optionsPlpf(
      this.documents.filter(
        (document) =>
          (!this.filtres.processus || document.processus_id === this.filtres.processus) &&
          (!this.filtres.ligne || document.ligne_id === this.filtres.ligne),
      ),
      'plan',
    );
  }

  get fonctionsOptions(): ParametrageOption[] {
    return optionsPlpf(
      this.documents.filter(
        (document) =>
          (!this.filtres.processus || document.processus_id === this.filtres.processus) &&
          (!this.filtres.ligne || document.ligne_id === this.filtres.ligne) &&
          (!this.filtres.plan || document.plan_id === this.filtres.plan),
      ),
      'fonction',
    );
  }

  chargerDocuments(): void {
    this.api.getDocuments().subscribe({
      next: (documents) => {
        this.documents = documents;
        this.changeDetectorRef.markForCheck();
      },
      error: () => this.changeDetectorRef.markForCheck(),
    });
  }

  changerRecherche(recherche: string): void {
    this.filtres.recherche = recherche;
    this.pageIndex = 0;
  }

  changerFiltreProcessus(processusId: string): void {
    this.filtres.processus = processusId;
    this.filtres.ligne = '';
    this.filtres.plan = '';
    this.filtres.fonction = '';
    this.pageIndex = 0;
  }

  changerFiltreLigne(ligneId: string): void {
    this.filtres.ligne = ligneId;
    this.filtres.plan = '';
    this.filtres.fonction = '';
    this.pageIndex = 0;
  }

  changerFiltrePlan(planId: string): void {
    this.filtres.plan = planId;
    this.filtres.fonction = '';
    this.pageIndex = 0;
  }

  changerFiltreFonction(fonctionId: string): void {
    this.filtres.fonction = fonctionId;
    this.pageIndex = 0;
  }

  changerPage(page: number): void {
    this.pageIndex = Math.min(Math.max(page, 0), this.nombrePages - 1);
  }

  ouvrirUpload(): void {
    this.uploadVersion = false;
    this.uploadOuvert = true;
  }

  ouvrirVersion(document: GedDocument): void {
    this.documentSelectionne = document;
    this.uploadVersion = true;
    this.uploadOuvert = true;
  }

  documentEnregistre(document: GedDocument): void {
    this.documents = this.documents.some((item) => item.id === document.id)
      ? this.documents.map((item) => (item.id === document.id ? document : item))
      : [document, ...this.documents];

    this.pageIndex = 0;
    this.documentSelectionne = document;
    this.uploadOuvert = false;
  }

  afficherDetails(document: GedDocument): void {
    this.documentSelectionne = document;
    this.detailOuvert = true;
  }

  afficherHistorique(document: GedDocument): void {
    this.documentHistorique = document;
    this.historique = [];
    this.historiqueOuvert = true;

    this.api.getDocumentHistory(document.id).subscribe({
      next: (historique) => {
        this.historique = historique;
        this.changeDetectorRef.markForCheck();
      },
    });
  }

  fermerDetails(): void {
    this.detailOuvert = false;
    this.documentSelectionne = undefined;
  }

  fermerHistorique(): void {
    this.historiqueOuvert = false;
    this.documentHistorique = undefined;
    this.historique = [];
  }

  telecharger(document: GedDocument, versionId: string): void {
    window.open(this.api.getDownloadUrl(document.id, versionId), '_blank', 'noopener');
  }
}
