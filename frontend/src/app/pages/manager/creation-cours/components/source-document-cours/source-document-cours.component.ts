import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ConfirmationDialogComponent } from '../../../../../shared/confirmation-dialog.component';
import { ModuleCours } from '../../creation-cours.models';

@Component({
  selector: 'app-source-document-cours',
  standalone: true,
  imports: [ConfirmationDialogComponent],
  templateUrl: './source-document-cours.component.html',
})
export class SourceDocumentCoursComponent {
  @Input() courseId: string | null = null;
  @Input() erreurSauvegarde = '';
  @Input() documentSelection: File | null = null;
  @Input() sourcesDocuments: Array<{ fichier: File; modules: ModuleCours[]; documentId?: string }> = [];
  @Input() modeDocumentsMultiples = false;
  @Input() documentSuppressionEnCours: File | null = null;
  @Input() structureSuffisante = false;
  @Input() sauvegardeEnCours = false;
  @Input() documentSelectionPeutExtraire = false;
  @Input() peutRemplacerArborescence = true;
  @Input() documentSelectionEstDocx = false;
  @Input() documentSelectionEstPdf = false;
  @Input() documentSelectionEstPowerPoint = false;
  @Input() documentSelectionEstExcel = false;
  @Input() lectureSeule = false;
  @Input() chargementPlanPdf = false;
  @Input() planPdfExtrait: ModuleCours[] | null = null;
  @Input() tableDesMatieresPdfDetectee = false;
  @Input() documentPdfSansStructure = false;
  @Input() nombreElementsPlanPdf = 0;
  @Input() nombrePagesDocx = 0;
  @Input() sourceNumerosPagesDocx:
    | 'table_of_contents'
    | 'page_breaks'
    | 'mixed'
    | 'document_properties'
    | 'content_estimate'
    | 'unavailable' = 'page_breaks';
  @Input() modeExtractionDocx: 'headings' | 'pages' | 'text' | null = null;
  @Input() erreurPlanPdf = '';
  @Input() modules: ModuleCours[] = [];
  @Input() erreurPdf = '';
  @Input() chargementApercuDocument = false;
  @Input() erreurApercuDocument = '';

  @Output() documentSelectionne = new EventEmitter<File | null>();
  @Output() supprimerDocument = new EventEmitter<File>();
  @Output() importerPlan = new EventEmitter<void>();
  @Output() ouvrirFichierLocal = new EventEmitter<void>();
  @Output() afficherDocument = new EventEmitter<void>();
  @Output() modifierDocument = new EventEmitter<void>();
  @Output() enregistrerCours = new EventEmitter<void>();

  documentSuppressionDemandee: File | null = null;

  get documentSourceOffice(): boolean {
    return (
      this.documentSelectionEstPowerPoint ||
      this.documentSelectionEstExcel
    );
  }

  get peutEnregistrerCours(): boolean {
    const pdfSansStructure =
      this.documentSelectionEstPdf &&
      this.documentPdfSansStructure &&
      !this.chargementPlanPdf;
    return (
      !this.sauvegardeEnCours &&
      (pdfSansStructure ||
        (this.structureSuffisante &&
          (!this.documentSelectionEstPdf ||
            (!this.chargementPlanPdf &&
              !!this.planPdfExtrait?.length &&
              !this.peutRemplacerArborescence))))
    );
  }

  selectionnerFichier(event: Event): void {
    const input = event.target as HTMLInputElement;
    for (const file of Array.from(input.files ?? [])) {
      this.documentSelectionne.emit(file);
    }
    input.value = '';
  }

  demanderImportPlan(): void {
    if (
      !this.planPdfExtrait?.length ||
      (this.modules.length > 0 && !this.peutRemplacerArborescence)
    )
      return;
    this.importerPlan.emit();
  }

  demanderSuppressionDocument(file: File): void {
    if (this.sauvegardeEnCours || this.documentSuppressionEnCours) return;
    this.documentSuppressionDemandee = file;
  }

  confirmerSuppressionDocument(): void {
    const file = this.documentSuppressionDemandee;
    if (!file) return;
    this.documentSuppressionDemandee = null;
    this.supprimerDocument.emit(file);
  }

  annulerSuppressionDocument(): void {
    this.documentSuppressionDemandee = null;
  }
}
