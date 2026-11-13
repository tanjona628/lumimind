import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModuleCours } from '../../creation-cours.models';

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
  @Input() documentSelectionPeutExtraire = false;
  @Input() peutRemplacerArborescence = true;
  @Input() documentSelectionEstDocx = false;
  @Input() documentSelectionEstPdf = false;
  @Input() chargementPlanPdf = false;
  @Input() planPdfExtrait: ModuleCours[] | null = null;
  @Input() nombreElementsPlanPdf = 0;
  @Input() nombrePagesDocx = 0;
  @Input() sourceNumerosPagesDocx:
    | 'table_of_contents'
    | 'page_breaks'
    | 'mixed'
    | 'document_properties'
    | 'content_estimate' = 'page_breaks';
  @Input() modeExtractionDocx: 'headings' | 'pages' | null = null;
  @Input() erreurPlanPdf = '';
  @Input() modules: ModuleCours[] = [];
  @Input() pdfUrl = '';
  @Input() peutOuvrirPdf = false;
  @Input() erreurPdf = '';

  @Output() documentSelectionne = new EventEmitter<File | null>();
  @Output() importerPlan = new EventEmitter<void>();
  @Output() pdfUrlChange = new EventEmitter<string>();
  @Output() afficherPdf = new EventEmitter<void>();
  @Output() modifierDocument = new EventEmitter<void>();

  selectionnerFichier(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.documentSelectionne.emit(input.files?.[0] ?? null);
    input.value = '';
  }

  demanderImportPlan(): void {
    if (
      !this.planPdfExtrait?.length ||
      (this.modules.length > 0 && !this.peutRemplacerArborescence)
    ) return;
    this.importerPlan.emit();
  }
}
