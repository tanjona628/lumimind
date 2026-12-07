import { CommonModule } from '@angular/common';
import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import {
  CdkDrag,
  CdkDragDrop,
  CdkDragHandle,
  CdkDropList,
  moveItemInArray,
} from '@angular/cdk/drag-drop';
import { NgxExtendedPdfViewerModule } from 'ngx-extended-pdf-viewer';
import { ConfirmationDialogComponent } from '../../../../../shared/confirmation-dialog.component';
import { ModuleCours, RognagePdfValide } from '../../creation-cours.models';
import { PdfRognageWorkspaceComponent } from '../pdf-rognage-workspace/pdf-rognage-workspace.component';
import { SourceDocumentCoursComponent } from '../source-document-cours/source-document-cours.component';
import { DocxViewerComponent } from '../docx-viewer/docx-viewer.component';
import { XlsxViewerComponent } from '../xlsx-viewer/xlsx-viewer.component';
import { CreationCoursDocxPreviewService } from '../../services/documents/docx/creation-cours-docx-preview.service';
import { CreationCoursHelpersService } from '../../services/structure/creation-cours-helpers.service';
import { CreationCoursPdfOutlineService } from '../../services/documents/pdf/creation-cours-pdf-outline.service';
import { CreationCoursSelectionService } from '../../services/structure/creation-cours-selection.service';
import { CreationCoursDocumentService } from '../../services/documents/creation-cours-document.service';
import { PptxViewerHostComponent } from '../../../../../shared/pptx-viewer-host.component';
import { PptxViewerLoaderService } from '../../../../../shared/pptx-viewer-loader.service';

export type VueParcoursDocument = 'source' | 'pdf' | 'pptx' | 'xlsx' | 'rognage' | 'docx';
const TYPE_TRANSFERT_PAGE_PDF = 'application/x-lumimind-page';

@Component({
  selector: 'app-parcours-document-cours',
  standalone: true,
  imports: [
    CommonModule,
    CdkDrag,
    CdkDragHandle,
    CdkDropList,
    ConfirmationDialogComponent,
    DocxViewerComponent,
    XlsxViewerComponent,
    NgxExtendedPdfViewerModule,
    PptxViewerHostComponent,
    SourceDocumentCoursComponent,
    PdfRognageWorkspaceComponent,
  ],
  templateUrl: './parcours-document-cours.component.html',
  styleUrl: './parcours-document-cours.component.css',
})
export class ParcoursDocumentCoursComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) vue!: VueParcoursDocument;
  @Input() courseId: string | null = null;
  @Input() titreCours = '';
  @Input() structureSuffisante = false;
  @Input() titreLecon = '';
  @Input() erreurSauvegarde = '';
  @Input() documentSelection: File | null = null;
  @Input() documentApercu: File | null = null;
  @Input() sourcesDocuments: Array<{ fichier: File; modules: ModuleCours[]; documentId?: string }> = [];
  @Input() modeDocumentsMultiples = false;
  @Input() pdfLocalEnregistre = false;
  @Input() documentSuppressionEnCours: File | null = null;
  @Input() lectureSeule = false;
  @Input() peutRemplacerArborescence = true;
  @Input() modules: ModuleCours[] = [];
  @Input() modulesTableDesMatieres: ModuleCours[] = [];
  @Input() pdfUrl = '';
  @Input() erreurPdf = '';
  @Input() fichierSourceExtrait: File | null = null;
  @Input() elementRognageSelectionne: { code: string; titre: string } | null = null;
  @Input() toutesLesRognages: RognagePdfValide[] = [];
  @Input() ciblesRognage: { code: string; titre: string; idSource?: string }[] = [];
  @Input() selectionCode = '';
  @Input() pageNavigationDemandee: { code: string; page: number; version: number } | null = null;
  @Input() cibleNavigationPdfCode = '';
  @Input() chargementExtrait = false;
  @Input() sauvegardeEnCours = false;
  @Input() messageExtractionPdf = '';
  @Input() pdfSource: Blob | string | null = null;
  @Input() pdfPage = 1;
  @Input() pdfApercuDocument: File | null = null;
  @Input() contenuPptxDocument: ArrayBuffer | null = null;
  @Input() pdfNavigationVersion = 0;
  @Input() plagesSourceFigees = false;

  @Output() documentSelectionne = new EventEmitter<File>();
  @Output() supprimerDocument = new EventEmitter<File>();
  @Output() documentApercuSelectionne = new EventEmitter<File>();
  @Output() documentApercuChange = new EventEmitter<File | null>();
  @Output() planImporte = new EventEmitter<ModuleCours[]>();
  @Output() afficherPdfSource = new EventEmitter<void>();
  @Output() pdfApercuDocumentDemandee = new EventEmitter<File>();
  @Output() pptxApercuDocumentDemandee = new EventEmitter<ArrayBuffer>();
  @Output() docxApercuDemandee = new EventEmitter<void>();
  @Output() xlsxApercuDemandee = new EventEmitter<File>();
  @Output() modifierDocument = new EventEmitter<void>();
  @Output() rognageValide = new EventEmitter<RognagePdfValide>();
  @Output() plagePagesChange = new EventEmitter<{
    cibleCode: string;
    idSource?: string;
    pageDebut: number;
    pageFin: number;
  }>();
  @Output() plagesSourceCalculees = new EventEmitter<ModuleCours[]>();
  @Output() rognageSupprime = new EventEmitter<string>();
  @Output() ordreRognagesChange = new EventEmitter<string[]>();
  @Output() finaliserRognages = new EventEmitter<void>();
  @Output() cibleRedirectionChange = new EventEmitter<string>();
  @Output() pageEntiereDeposee = new EventEmitter<{
    cibleCode: string;
    page: number;
    contenuHtml?: string;
  }>();
  @Output() retourStructure = new EventEmitter<void>();
  @Output() retourImportDocument = new EventEmitter<void>();
  @Output() enregistrerCours = new EventEmitter<void>();
  @Output() sauvegardeDepuisApercuDemandee = new EventEmitter<void>();
  @ViewChild(DocxViewerComponent) private docxViewer?: DocxViewerComponent;

  planPdfExtrait: ModuleCours[] | null = null;
  tableDesMatieresPdfDetectee = false;
  pdfSansStructure = false;
  modeExtractionDocx: 'headings' | 'pages' | 'text' | null = null;
  nombrePagesDocx = 0;
  sourceNumerosPagesDocx:
    | 'table_of_contents'
    | 'page_breaks'
    | 'mixed'
    | 'document_properties'
    | 'content_estimate'
    | 'unavailable' = 'page_breaks';
  chargementPlanPdf = false;
  erreurPlanPdf = '';
  chargementApercuDocument = false;
  erreurApercuDocument = '';
  erreurPdfApercuDocument = '';
  confirmationRemplacementOuverte = false;
  pageDropActif = false;
  notificationFlottante = '';
  notificationFlottanteEstErreur = false;
  private fichierEnCours: File | null = null;
  private planEnAttente: ModuleCours[] | null = null;

  private versionApercuDocument = 0;
  private notificationTimer: ReturnType<typeof setTimeout> | null = null;

  get elementRedirectionSelectionne(): { code: string; titre: string } | null {
    const cible = this.ciblesRognage.find((item) => item.code === this.cibleNavigationPdfCode);
    return cible ? { code: cible.code, titre: cible.titre } : null;
  }

  get rognagesRediriges(): RognagePdfValide[] {
    return this.toutesLesRognages
      .filter((rognage) => rognage.cibleCode === this.cibleNavigationPdfCode)
      .sort((premier, second) => (premier.ordre ?? 0) - (second.ordre ?? 0));
  }

  reordonnerRognages(event: CdkDragDrop<RognagePdfValide[]>): void {
    if (event.previousIndex === event.currentIndex) return;
    const rognages = [...this.rognagesRediriges];
    moveItemInArray(rognages, event.previousIndex, event.currentIndex);
    this.ordreRognagesChange.emit(rognages.map((rognage) => rognage.id));
  }

  get idSourceNavigationPdf(): string {
    return this.ciblesRognage.find((cible) => cible.code === this.selectionCode)?.idSource ?? '';
  }

  get indexDocumentSelectionne(): string {
    const index = this.sourcesDocuments.findIndex(
      ({ fichier }) => fichier === this.documentSelection,
    );
    return index >= 0 ? String(index) : '';
  }

  selectionnerDocumentApercu(event: Event): void {
    const index = Number((event.target as HTMLSelectElement).value);
    if (!Number.isInteger(index)) return;
    const source = this.sourcesDocuments[index];
    if (!source || source.fichier === this.documentSelection) return;
    this.documentSelection = source.fichier;
    this.documentApercuSelectionne.emit(source.fichier);
    void this.ouvrirFichierLocal();
  }

  selectionnerCibleRedirection(event: Event): void {
    const code = (event.target as HTMLSelectElement).value;
    if (this.ciblesRognage.some((cible) => cible.code === code)) {
      this.cibleRedirectionChange.emit(code);
    }
  }

  autoriserDepotPage(event: DragEvent): void {
    const types = Array.from(event.dataTransfer?.types ?? []);
    if (!types.includes(TYPE_TRANSFERT_PAGE_PDF) || !this.cibleNavigationPdfCode) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    this.pageDropActif = true;
  }

  terminerSurvolDepotPage(event: DragEvent): void {
    const zone = event.currentTarget as HTMLElement;
    if (!zone.contains(event.relatedTarget as Node | null)) this.pageDropActif = false;
  }

  deposerPageDansPanneau(event: DragEvent): void {
    const transfert = event.dataTransfer;
    if (!transfert || !Array.from(transfert.types).includes(TYPE_TRANSFERT_PAGE_PDF)) return;
    event.preventDefault();
    const page = Number(transfert.getData(TYPE_TRANSFERT_PAGE_PDF));
    if (
      Number.isInteger(page) &&
      page > 0 &&
      this.ciblesRognage.some((cible) => cible.code === this.cibleNavigationPdfCode)
    ) {
      if (this.vue === 'docx') {
        const contenuHtml = this.docxViewer?.exporterContenuPage(page);
        if (!contenuHtml) {
          this.afficherNotification(`La page ${page} ne contient aucun contenu importable.`, true);
          this.pageDropActif = false;
          return;
        }
        this.pageEntiereDeposee.emit({
          cibleCode: this.cibleNavigationPdfCode,
          page,
          contenuHtml,
        });
        this.afficherNotification(`Page ${page} ajoutée au contenu sélectionné.`, false);
      } else {
        this.pageEntiereDeposee.emit({ cibleCode: this.cibleNavigationPdfCode, page });
      }
    }
    this.pageDropActif = false;
  }

  constructor(
    private readonly docxPreview: CreationCoursDocxPreviewService,
    private readonly pdfOutline: CreationCoursPdfOutlineService,
    private readonly helpers: CreationCoursHelpersService,
    private readonly selectionService: CreationCoursSelectionService,
    private readonly documentService: CreationCoursDocumentService,
    private readonly pptxViewerLoader: PptxViewerLoaderService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    const erreur = changes['erreurSauvegarde']?.currentValue as string | undefined;
    const message = changes['messageExtractionPdf']?.currentValue as string | undefined;
    const notification = erreur || message;
    if (notification) {
      this.afficherNotification(notification, !!erreur);
    } else if (changes['erreurSauvegarde'] || changes['messageExtractionPdf']) {
      this.masquerNotification();
    }

    if (changes['documentSelection'] && this.documentSelection !== this.fichierEnCours) {
      this.preparerDocumentSelectionne(this.documentSelection);
    }
  }

  ngOnDestroy(): void {
    this.annulerNotificationTimer();
  }

  private afficherNotification(message: string, estErreur: boolean): void {
    this.annulerNotificationTimer();
    this.notificationFlottante = message;
    this.notificationFlottanteEstErreur = estErreur;
    this.notificationTimer = setTimeout(() => this.masquerNotification(), 5000);
  }

  private masquerNotification(): void {
    this.annulerNotificationTimer();
    this.notificationFlottante = '';
  }

  private annulerNotificationTimer(): void {
    if (this.notificationTimer !== null) {
      clearTimeout(this.notificationTimer);
      this.notificationTimer = null;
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
    this.planEnAttente = this.planPdfExtrait;
    if (this.modules.length > 0) {
      this.confirmationRemplacementOuverte = true;
      return;
    }
    this.appliquerPlanExtrait();
  }

  annulerRemplacement(): void {
    this.confirmationRemplacementOuverte = false;
    this.planEnAttente = null;
  }

  confirmerRemplacement(): void {
    this.confirmationRemplacementOuverte = false;
    this.appliquerPlanExtrait(this.planEnAttente ?? undefined);
  }

  private appliquerPlanExtrait(plan = this.planPdfExtrait): void {
    if (!plan?.length) return;
    this.planImporte.emit(
      plan.map((module) => ({
        ...module,
        lecons: module.lecons.map((lecon) => this.helpers.copierLecon(lecon)),
      })),
    );
    this.planEnAttente = null;
  }

  get documentSelectionEstPdf(): boolean {
    return (
      this.documentSelection?.type.toLowerCase() === 'application/pdf' ||
      this.documentSelection?.name.toLowerCase().endsWith('.pdf') === true
    );
  }

  get documentSelectionEstDocx(): boolean {
    return this.documentSelection?.name.toLowerCase().endsWith('.docx') === true;
  }

  get documentSelectionEstPowerPoint(): boolean {
    return (
      this.documentSelection?.name.toLowerCase().endsWith('.pptx') === true ||
      this.documentSelection?.type.toLowerCase() ===
        'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    );
  }

  get documentSelectionEstExcel(): boolean {
    return (
      this.documentSelection?.name.toLowerCase().endsWith('.xlsx') === true ||
      this.documentSelection?.type.toLowerCase() ===
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  }

  get documentSelectionPeutExtraire(): boolean {
    return this.documentSelectionEstPdf || this.documentSelectionEstDocx;
  }

  get nombreElementsPlanPdf(): number {
    return (
      this.planPdfExtrait?.reduce(
        (total, module) => total + this.selectionService.compterLecons(module.lecons),
        0,
      ) ?? 0
    );
  }

  private preparerDocumentSelectionne(file: File | null): void {
    if (!file || file === this.fichierEnCours) return;
    this.fichierEnCours = file;
    this.planPdfExtrait = null;
    this.tableDesMatieresPdfDetectee = false;
    this.pdfSansStructure = false;
    this.modeExtractionDocx = null;
    this.nombrePagesDocx = 0;
    this.sourceNumerosPagesDocx = 'page_breaks';
    this.chargementPlanPdf = false;
    this.erreurPlanPdf = '';
    this.confirmationRemplacementOuverte = false;
    this.planEnAttente = null;
    this.documentApercuChange.emit(null);

    if (this.documentSelectionEstPdf) {
      void this.extrairePlanPdf(file);
    } else if (this.documentSelectionEstDocx) {
      this.extraireDocx(file);
    } else if (this.documentSelectionEstPowerPoint || this.documentSelectionEstExcel) {
      if (this.documentSelectionEstPowerPoint) this.pptxViewerLoader.preload();
      void this.extrairePlanDiapositivesOuFeuilles(file);
    }
  }

  private async extrairePlanDiapositivesOuFeuilles(file: File): Promise<void> {
    this.chargementPlanPdf = true;
    this.erreurPlanPdf = '';
    try {
      const modules = this.documentSelectionEstPowerPoint
        ? await this.documentService.extrairePlanPowerPoint(file)
        : await this.documentService.extrairePlanExcel(file);
      if (this.fichierEnCours !== file) return;
      this.planPdfExtrait = modules;
      if (!this.modules.length || this.peutRemplacerArborescence) this.importerPlan();
    } catch (error) {
      if (this.fichierEnCours !== file) return;
      this.planPdfExtrait = null;
      this.erreurPlanPdf =
        error instanceof Error
          ? error.message
          : 'Impossible d’extraire les diapositives ou les feuilles du document.';
    } finally {
      if (this.fichierEnCours === file) this.chargementPlanPdf = false;
    }
  }

  signalerErreurPdfApercuDocument(error: Error): void {
    this.erreurPdfApercuDocument = error.message || 'Impossible d’afficher le PDF.';
  }

  async ouvrirFichierLocal(): Promise<void> {
    const file = this.documentSelection;
    if (!file || this.chargementApercuDocument) return;

    const nom = file.name.toLocaleLowerCase('fr');
    const type = file.type.toLocaleLowerCase('fr');
    this.erreurApercuDocument = '';

    if (
      nom.endsWith('.pptx') ||
      type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    ) {
      const version = ++this.versionApercuDocument;
      this.chargementApercuDocument = true;
      try {
        const contenu = await file.arrayBuffer();
        if (version !== this.versionApercuDocument || this.documentSelection !== file) return;
        this.pptxApercuDocumentDemandee.emit(contenu);
      } catch (error) {
        if (version !== this.versionApercuDocument) return;
        this.erreurApercuDocument =
          error instanceof Error
            ? error.message
            : 'Impossible de lire le fichier PowerPoint local.';
      } finally {
        if (version === this.versionApercuDocument) this.chargementApercuDocument = false;
      }
      return;
    }

    if (nom.endsWith('.pdf') || type === 'application/pdf') {
      this.pdfApercuDocumentDemandee.emit(file);
      return;
    }

    if (
      nom.endsWith('.docx') ||
      type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ) {
      this.docxApercuDemandee.emit();
      return;
    }

    if (
      nom.endsWith('.xlsx') ||
      type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ) {
      this.xlsxApercuDemandee.emit(file);
      return;
    }

    this.erreurApercuDocument =
      'Format local non pris en charge. Choisissez un fichier PDF, DOCX, PPTX ou XLSX.';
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
        if (!preview.planPdfExtrait.length) {
          this.erreurPlanPdf =
            'Aucun contenu exploitable n’a été extrait du document DOCX.';
        } else if (!this.modules.length) {
          this.appliquerPlanExtrait(preview.planPdfExtrait);
        }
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
      this.tableDesMatieresPdfDetectee = resultat.tableDesMatieresDetectee;
      this.erreurPlanPdf = resultat.erreur ?? '';
      this.pdfSansStructure = resultat.lectureSeule;
      if (resultat.modules?.length && (!this.modules.length || this.peutRemplacerArborescence)) {
        this.importerPlan();
      }
    } catch (error) {
      if (this.fichierEnCours !== file) return;
      this.planPdfExtrait = null;
      this.tableDesMatieresPdfDetectee = false;
      this.pdfSansStructure = false;
      this.erreurPlanPdf =
        error instanceof Error
          ? error.message
          : 'Impossible de lire la table des matières de ce PDF.';
    } finally {
      if (this.fichierEnCours === file) this.chargementPlanPdf = false;
    }
  }
}
