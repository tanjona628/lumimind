import { CommonModule } from '@angular/common';
import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
} from '@angular/core';
import {
  CdkDrag,
  CdkDragDrop,
  CdkDragHandle,
  CdkDropList,
  moveItemInArray,
} from '@angular/cdk/drag-drop';
import { SafeResourceUrl } from '@angular/platform-browser';
import { ConfirmationDialogComponent } from '../../../../../shared/confirmation-dialog.component';
import {
  ModuleCours,
  RognagePdfValide,
} from '../../creation-cours.models';
import { PdfRognageWorkspaceComponent } from '../pdf-rognage-workspace/pdf-rognage-workspace.component';
import { SourceDocumentCoursComponent } from '../source-document-cours/source-document-cours.component';
import { CreationCoursDocxPreviewService } from '../../services/documents/docx/creation-cours-docx-preview.service';
import { CreationCoursHelpersService } from '../../services/structure/creation-cours-helpers.service';
import { CreationCoursPdfOutlineService } from '../../services/documents/pdf/creation-cours-pdf-outline.service';
import { CreationCoursSelectionService } from '../../services/structure/creation-cours-selection.service';

export type VueParcoursDocument = 'source' | 'pdf' | 'rognage';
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
  @Input() peutRemplacerArborescence = true;
  @Input() modules: ModuleCours[] = [];
  @Input() modulesTableDesMatieres: ModuleCours[] = [];
  @Input() pdfUrl = '';
  @Input() peutOuvrirPdf = false;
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
  @Input() pdfUrlSecurisee: SafeResourceUrl | null = null;
  @Input() pdfNavigationVersion = 0;
  @Input() plagesSourceFigees = false;

  @Output() documentSelectionne = new EventEmitter<File>();
  @Output() documentApercuChange = new EventEmitter<File | null>();
  @Output() planImporte = new EventEmitter<ModuleCours[]>();
  @Output() pdfUrlChange = new EventEmitter<string>();
  @Output() afficherPdf = new EventEmitter<void>();
  @Output() afficherPdfSource = new EventEmitter<void>();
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
  @Output() pageEntiereDeposee = new EventEmitter<{ cibleCode: string; page: number }>();
  @Output() retourStructure = new EventEmitter<void>();
  @Output() retourImportDocument = new EventEmitter<void>();

  planPdfExtrait: ModuleCours[] | null = null;
  modeExtractionDocx: 'headings' | 'pages' | null = null;
  nombrePagesDocx = 0;
  sourceNumerosPagesDocx:
    | 'table_of_contents'
    | 'page_breaks'
    | 'mixed'
    | 'document_properties'
    | 'content_estimate' = 'page_breaks';
  chargementPlanPdf = false;
  erreurPlanPdf = '';
  confirmationRemplacementOuverte = false;
  pageDropActif = false;
  notificationFlottante = '';
  notificationFlottanteEstErreur = false;

  private fichierEnCours: File | null = null;
  private notificationTimer: ReturnType<typeof setTimeout> | null = null;

  get elementRedirectionSelectionne(): { code: string; titre: string } | null {
    const cible = this.ciblesRognage.find((item) => item.code === this.cibleNavigationPdfCode);
    return cible ? { code: cible.code, titre: cible.titre } : null;
  }

  get rognagesRediriges(): RognagePdfValide[] {
    return this.toutesLesRognages.filter(
      (rognage) => rognage.cibleCode === this.cibleNavigationPdfCode,
    ).sort((premier, second) => (premier.ordre ?? 0) - (second.ordre ?? 0));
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
      Number.isInteger(page) && page > 0 &&
      this.ciblesRognage.some((cible) => cible.code === this.cibleNavigationPdfCode)
    ) {
      this.pageEntiereDeposee.emit({ cibleCode: this.cibleNavigationPdfCode, page });
    }
    this.pageDropActif = false;
  }

  constructor(
    private readonly docxPreview: CreationCoursDocxPreviewService,
    private readonly pdfOutline: CreationCoursPdfOutlineService,
    private readonly helpers: CreationCoursHelpersService,
    private readonly selectionService: CreationCoursSelectionService,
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
