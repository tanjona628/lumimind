import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { SafeResourceUrl } from '@angular/platform-browser';
import { ConfirmationDialogComponent } from '../../../../../shared/confirmation-dialog.component';
import {
  ModuleCours,
  RognagePdfValide,
  TexteExtraitPdf,
} from '../../creation-cours.models';
import { PdfRognageWorkspaceComponent } from '../pdf-rognage-workspace/pdf-rognage-workspace.component';
import { SourceDocumentCoursComponent } from '../source-document-cours/source-document-cours.component';
import { CreationCoursDocxPreviewService } from '../../services/creation-cours-docx-preview.service';
import { CreationCoursHelpersService } from '../../services/creation-cours-helpers.service';
import { CreationCoursPdfOutlineService } from '../../services/creation-cours-pdf-outline.service';
import { CreationCoursSelectionService } from '../../services/creation-cours-selection.service';

export type VueParcoursDocument = 'source' | 'pdf' | 'rognage';

@Component({
  selector: 'app-parcours-document-cours',
  standalone: true,
  imports: [
    CommonModule,
    ConfirmationDialogComponent,
    SourceDocumentCoursComponent,
    PdfRognageWorkspaceComponent,
  ],
  templateUrl: './parcours-document-cours.component.html',
  styleUrl: './parcours-document-cours.component.css',
})
export class ParcoursDocumentCoursComponent implements OnChanges {
  @Input({ required: true }) vue!: VueParcoursDocument;
  @Input() courseId: string | null = null;
  @Input() titreCours = '';
  @Input() structureSuffisante = false;
  @Input() titreLecon = '';
  @Input() erreurSauvegarde = '';
  @Input() documentSelection: File | null = null;
  @Input() peutRemplacerArborescence = true;
  @Input() modules: ModuleCours[] = [];
  @Input() modulesTableDesMatieres: ModuleCours[] = [];
  @Input() pdfUrl = '';
  @Input() peutOuvrirPdf = false;
  @Input() erreurPdf = '';
  @Input() fichierSourceExtrait: File | null = null;
  @Input() elementRognageSelectionne: { code: string; titre: string } | null = null;
  @Input() rognagesSelectionnes: RognagePdfValide[] = [];
  @Input() toutesLesRognages: RognagePdfValide[] = [];
  @Input() ciblesRognage: { code: string; titre: string }[] = [];
  @Input() selectionCode = '';
  @Input() cibleNavigationPdfCode = '';
  @Input() chargementExtrait = false;
  @Input() sauvegardeEnCours = false;
  @Input() messageExtractionPdf = '';
  @Input() pdfUrlSecurisee: SafeResourceUrl | null = null;
  @Input() pdfNavigationVersion = 0;

  @Output() documentSelectionne = new EventEmitter<File>();
  @Output() documentApercuChange = new EventEmitter<File | null>();
  @Output() planImporte = new EventEmitter<ModuleCours[]>();
  @Output() pdfUrlChange = new EventEmitter<string>();
  @Output() afficherPdf = new EventEmitter<void>();
  @Output() afficherPdfSource = new EventEmitter<void>();
  @Output() modifierDocument = new EventEmitter<void>();
  @Output() rognageValide = new EventEmitter<RognagePdfValide>();
  @Output() texteExtrait = new EventEmitter<TexteExtraitPdf>();
  @Output() plagePagesChange = new EventEmitter<{
    cibleCode: string;
    pageDebut: number;
    pageFin: number;
  }>();
  @Output() rognageSupprime = new EventEmitter<string>();
  @Output() finaliserRognages = new EventEmitter<void>();
  @Output() retourStructure = new EventEmitter<void>();
  @Output() retourImportDocument = new EventEmitter<void>();
  @Output() cibleRognageSelectionnee = new EventEmitter<string>();

  planPdfExtrait: ModuleCours[] | null = null;
  modeExtractionDocx: 'headings' | 'pages' | null = null;
  nombrePagesDocx = 0;
  sourceNumerosPagesDocx: 'table_of_contents' | 'page_breaks' | 'mixed' = 'page_breaks';
  chargementPlanPdf = false;
  erreurPlanPdf = '';
  confirmationRemplacementOuverte = false;

  private fichierEnCours: File | null = null;

  get nombreCiblesRognees(): number {
    return this.ciblesRognage.filter((cible) => this.cibleDejaRognee(cible.code)).length;
  }

  get titreCibleNavigationPdf(): string {
    return this.ciblesRognage.find((cible) => cible.code === this.cibleNavigationPdfCode)?.titre ?? '';
  }

  selectionnerCibleRognage(code: string): void {
    if (this.ciblesRognage.some((cible) => cible.code === code)) {
      this.cibleRognageSelectionnee.emit(code);
    }
  }

  naviguerCibleRognage(direction: -1 | 1, nonRogneeSeulement = false): void {
    if (this.ciblesRognage.length < 2) return;
    const indexActuel = this.ciblesRognage.findIndex(
      (cible) => cible.code === this.cibleNavigationPdfCode,
    );
    for (let pas = 1; pas <= this.ciblesRognage.length; pas++) {
      const index = (indexActuel + direction * pas + this.ciblesRognage.length) % this.ciblesRognage.length;
      const cible = this.ciblesRognage[index];
      if (!nonRogneeSeulement || !this.cibleDejaRognee(cible.code)) {
        this.cibleRognageSelectionnee.emit(cible.code);
        return;
      }
    }
  }

  cibleDejaRognee(code: string): boolean {
    return this.toutesLesRognages.some((rognage) => rognage.cibleCode === code) ||
      this.modules.some((module) =>
        module.code === code
          ? Boolean(module.contenu?.trim())
          : this.contientContenu(module.lecons, code),
      );
  }

  private contientContenu(lecons: ModuleCours['lecons'], code: string): boolean {
    return lecons.some((lecon) =>
      lecon.code === code
        ? Boolean(lecon.contenu.trim())
        : this.contientContenu(lecon.sousChapitres ?? [], code),
    );
  }

  constructor(
    private readonly docxPreview: CreationCoursDocxPreviewService,
    private readonly pdfOutline: CreationCoursPdfOutlineService,
    private readonly helpers: CreationCoursHelpersService,
    private readonly selectionService: CreationCoursSelectionService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['documentSelection'] && this.documentSelection !== this.fichierEnCours) {
      this.preparerDocumentSelectionne(this.documentSelection);
    }
  }

  selectionnerDocument(file: File | null): void {
    if (!file) return;
    this.documentSelection = file;
    this.documentSelectionne.emit(file);
    this.preparerDocumentSelectionne(file);
  }

  importerPlan(): void {
    if (!this.planPdfExtrait?.length) return;
    if (this.modules.length > 0) {
      this.confirmationRemplacementOuverte = true;
      return;
    }
    this.appliquerPlanExtrait();
  }

  annulerRemplacement(): void {
    this.confirmationRemplacementOuverte = false;
  }

  confirmerRemplacement(): void {
    this.confirmationRemplacementOuverte = false;
    this.appliquerPlanExtrait();
  }

  private appliquerPlanExtrait(): void {
    if (!this.planPdfExtrait?.length) return;
    this.planImporte.emit(this.planPdfExtrait.map((module) => ({
      ...module,
      lecons: module.lecons.map((lecon) => this.helpers.copierLecon(lecon)),
    })));
  }

  get documentSelectionEstPdf(): boolean {
    return this.documentSelection?.type.toLowerCase() === 'application/pdf' ||
      this.documentSelection?.name.toLowerCase().endsWith('.pdf') === true;
  }

  get documentSelectionEstDocx(): boolean {
    return this.documentSelection?.name.toLowerCase().endsWith('.docx') === true;
  }

  get documentSelectionPeutExtraire(): boolean {
    return this.documentSelectionEstPdf || this.documentSelectionEstDocx;
  }

  get nombreElementsPlanPdf(): number {
    return this.planPdfExtrait?.reduce(
      (total, module) => total + this.selectionService.compterLecons(module.lecons),
      0,
    ) ?? 0;
  }

  private preparerDocumentSelectionne(file: File | null): void {
    if (!file || file === this.fichierEnCours) return;
    this.fichierEnCours = file;
    this.planPdfExtrait = null;
    this.modeExtractionDocx = null;
    this.nombrePagesDocx = 0;
    this.sourceNumerosPagesDocx = 'page_breaks';
    this.chargementPlanPdf = false;
    this.erreurPlanPdf = '';
    this.documentApercuChange.emit(null);

    if (this.documentSelectionEstPdf) {
      void this.extrairePlanPdf(file);
    } else if (this.documentSelectionEstDocx) {
      this.extraireDocx(file);
    }
  }

  private extraireDocx(file: File): void {
    this.chargementPlanPdf = true;
    this.docxPreview.preparerApercu(
      file,
      (preview) => {
        if (this.fichierEnCours !== file) return;
        this.planPdfExtrait = preview.planPdfExtrait;
        this.modeExtractionDocx = preview.modeExtractionDocx;
        this.nombrePagesDocx = preview.nombrePagesDocx;
        this.sourceNumerosPagesDocx = preview.sourceNumerosPagesDocx;
        this.chargementPlanPdf = false;
        this.documentApercuChange.emit(preview.documentApercu);
      },
      (message) => {
        if (this.fichierEnCours !== file) return;
        this.planPdfExtrait = null;
        this.erreurPlanPdf = message;
        this.chargementPlanPdf = false;
      },
    );
  }

  private async extrairePlanPdf(file: File): Promise<void> {
    this.chargementPlanPdf = true;
    try {
      const resultat = await this.pdfOutline.extrairePlanPdf(file);
      if (this.fichierEnCours !== file) return;
      this.planPdfExtrait = resultat.modules;
      this.erreurPlanPdf = resultat.erreur ?? '';
    } catch (error) {
      if (this.fichierEnCours !== file) return;
      this.planPdfExtrait = null;
      this.erreurPlanPdf = error instanceof Error
        ? error.message
        : 'Impossible de lire la table des matières de ce PDF.';
    } finally {
      if (this.fichierEnCours === file) this.chargementPlanPdf = false;
    }
  }
}
