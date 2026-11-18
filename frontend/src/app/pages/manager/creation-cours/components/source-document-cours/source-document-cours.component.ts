import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModuleCours } from '../../creation-cours.models';
import { FormatDocumentGed } from '../../services/documents/creation-cours-lien-ged.service';

@Component({
  selector: 'app-source-document-cours',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './source-document-cours.component.html',
})
export class SourceDocumentCoursComponent {
  @Input() courseId: string | null = null;
  @Input() erreurSauvegarde = '';
  @Input() documentSelection: File | null = null;
  @Input() structureSuffisante = false;
  @Input() sauvegardeEnCours = false;
  @Input() modeLienGed = false;
  @Input() formatDocumentGed: FormatDocumentGed | null = null;
  @Input() documentSelectionPeutExtraire = false;
  @Input() peutRemplacerArborescence = true;
  @Input() documentSelectionEstDocx = false;
  @Input() documentSelectionEstPdf = false;
  @Input() documentSelectionEstPowerPoint = false;
  @Input() documentSelectionEstExcel = false;
  @Input() chargementPlanPdf = false;
  @Input() planPdfExtrait: ModuleCours[] | null = null;
  @Input() nombreElementsPlanPdf = 0;
  @Input() nombrePagesDocx = 0;
  @Input() sourceNumerosPagesDocx:
    'table_of_contents' | 'page_breaks' | 'mixed' | 'document_properties' | 'content_estimate' =
    'page_breaks';
  @Input() modeExtractionDocx: 'headings' | 'pages' | null = null;
  @Input() erreurPlanPdf = '';
  @Input() modules: ModuleCours[] = [];
  @Input() pdfUrl = '';
  @Input() peutOuvrirPdf = false;
  @Input() erreurPdf = '';
  @Input() chargementApercuDocument = false;
  @Input() erreurApercuDocument = '';

  @Output() documentSelectionne = new EventEmitter<File | null>();
  @Output() lienGedAnalyseDemandee = new EventEmitter<void>();
  @Output() importerPlan = new EventEmitter<void>();
  @Output() ouvrirFichierLocal = new EventEmitter<void>();
  @Output() pdfUrlChange = new EventEmitter<string>();
  @Output() afficherPdf = new EventEmitter<void>();
  @Output() afficherDocument = new EventEmitter<void>();
  @Output() modifierDocument = new EventEmitter<void>();
  @Output() enregistrerCours = new EventEmitter<void>();

  get documentSourceOffice(): boolean {
    return (
      this.documentSelectionEstPowerPoint ||
      this.documentSelectionEstExcel ||
      this.formatDocumentGed === 'pptx' ||
      this.formatDocumentGed === 'xlsx' ||
      /\.(pptx|xlsx)(?:$|[?#])/i.test(this.pdfUrl)
    );
  }

  get peutEnregistrerCours(): boolean {
    return (
      this.structureSuffisante ||
      (this.modeLienGed && !!this.formatDocumentGed && !!this.pdfUrl.trim())
    );
  }

  selectionnerFichier(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.documentSelectionne.emit(input.files?.[0] ?? null);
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
}
