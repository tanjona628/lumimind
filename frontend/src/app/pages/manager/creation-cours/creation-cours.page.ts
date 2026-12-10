import {
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import DOMPurify from 'dompurify';
import { CourseMetadata, CourseModuleCreate } from '../../../core/models/cours.model';
import { ChangementArborescence } from './components/arborescence/arborescence.component';
import {
  CreationCoursWorkspaceComponent,
  VueWorkspaceCours,
} from './components/creation-cours-workspace/creation-cours-workspace.component';
import {
  LeconCours,
  ModuleCours,
  RognagePdfValide,
  leconsTerminales,
} from './creation-cours.models';
import { ArborescenceService } from './services/structure/arborescence.service';
import { CreationCoursHelpersService } from './services/structure/creation-cours-helpers.service';
import {
  CoursCoordonne,
  CreationCoursCoordinatorError,
  CreationCoursCoordinatorService,
} from './services/workflow/creation-cours-coordinator.service';
import { CreationCoursPdfPreviewService } from './services/documents/pdf/creation-cours-pdf-preview.service';
import { CreationCoursPdfViewerService } from './services/documents/pdf/creation-cours-pdf-viewer.service';
import { CreationCoursPdfWorkflowService } from './services/documents/pdf/creation-cours-pdf-workflow.service';
import { CreationCoursSauvegardeContext } from './services/persistence/creation-cours-persistence.service';
import { ManagerGlobalSaveAction } from '../shared/manager-global-save-action';

@Component({
  selector: 'app-creation-cours',
  standalone: true,
  imports: [CreationCoursWorkspaceComponent],
  providers: [CreationCoursPdfPreviewService, CreationCoursPdfViewerService],
  templateUrl: './creation-cours.page.html',
  styleUrl: './creation-cours.page.css',
})
export class CreationCoursPage implements OnInit, OnDestroy {
  @Output() banqueQuestionsDemandee = new EventEmitter<string>();
  @ViewChild(CreationCoursWorkspaceComponent)
  private workspace?: CreationCoursWorkspaceComponent;

  @Input() classificationPlpf = { processus: '', ligne: '', plan: '', fonction: '' };
  @Input() classificationIds = { processus: '', ligne: '', plan: '', fonction: '' };
  @Input() metadonnees: CourseMetadata | null = null;
  @Input() courseId: string | null = null;
  titre = '';
  description = '';
  objectifs = '';
  publicCible = '';
  modeCreation: CourseMetadata['modeCreation'] = 'manuelle';
  niveau = 'Intermédiaire';
  ton = 'Pédagogique';
  demandeIa =
    'Construis une progression pratique avec des exemples terrain, une vérification des acquis à la fin de chaque module et un niveau adapté aux opérateurs débutants.';
  selectionCode = '';
  arborescenceGeneree = false;
  documentSelection: File | null = null;
  documentsSelectionnes: File[] = [];
  sourcesDocuments: Array<{ fichier: File; modules: ModuleCours[]; documentId?: string }> = [];
  private readonly modulesSourceParDocument = new Map<string, ModuleCours[]>();
  private readonly documentsTeleverses = new Set<string>();
  private readonly documentIdsParFichier = new Map<string, string>();
  documentSuppressionEnCours: File | null = null;
  modeDocumentsMultiples = false;
  pdfLocalEnregistre = false;
  private pdfEnregistrementDirect = false;
  private documentEnregistrementDirect = false;
  private docxLocalEnregistre = false;
  private pptxLocalEnregistre = false;
  private xlsxLocalEnregistre = false;
  peutRemplacerArborescence = true;
  documentApercu: File | null = null;
  pdfApercuDocument: File | null = null;
  contenuPptxDocument: ArrayBuffer | null = null;
  pdfUrl = '';
  pdfSource: Blob | string | null = null;
  pdfPage = 1;
  pdfNavigationVersion = 0;
  fichierSourceExtrait: File | null = null;
  rognagesPdf: RognagePdfValide[] = [];
  chargementExtrait = false;
  messageExtractionPdf = '';
  erreurPdf = '';
  modeEditionModulesPdf = false;
  modeEditionDocx = false;
  afficherApercuVersion = 0;
  modeWorkspaceInitial: VueWorkspaceCours = 'source';
  processus = '';
  ligneProduction = '';
  plan = '';
  fonction = '';
  sauvegardeEnCours = false;
  versionOuvertureEditeur = 0;
  afficherConfirmationSuppression = false;
  elementsSansContenu: string[] = [];
  coursEnregistreId: string | null = null;
  erreurSauvegarde = '';
  arborescenceValidee = false;
  private actionApresSauvegarde?: () => void;

  get globalSaveAction(): ManagerGlobalSaveAction {
    return this.workspace?.globalSaveAction ?? {
      label: 'Enregistrer la consigne',
      savingLabel: 'Enregistrement…',
      disabled: true,
      saving: false,
    };
  }

  enregistrerGlobalement(): void {
    this.workspace?.enregistrerGlobalement();
  }

  ngOnDestroy(): void {
    this.creationCoursPdfPreviewService.invaliderApercus();
    this.creationCoursPdfViewerService.liberer();
  }

  private avecIdentitesSource(modules: ModuleCours[]): ModuleCours[] {
    const identifiant = (id: string | undefined, code: string): string =>
      id
        ? `source:${id}`
        : `source:${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`}:${code}`;
    const copierLecon = (lecon: LeconCours): LeconCours => ({
      ...lecon,
      idSource: lecon.idSource ?? identifiant(lecon.id, lecon.code),
      ...(lecon.sousChapitres ? { sousChapitres: lecon.sousChapitres.map(copierLecon) } : {}),
    });
    return modules.map((module) => ({
      ...module,
      idSource: module.idSource ?? identifiant(module.id, module.code),
      lecons: module.lecons.map(copierLecon),
    }));
  }

  private lierIdentitesSource(modules: ModuleCours[], modulesSource: ModuleCours[]): ModuleCours[] {
    const lierLecons = (lecons: LeconCours[], sources: LeconCours[]): LeconCours[] =>
      lecons.map((lecon) => {
        const source = sources.find(
          (element) => (lecon.id && element.id === lecon.id) || element.code === lecon.code,
        );
        return {
          ...lecon,
          ...(lecon.idSource || !source?.idSource ? {} : { idSource: source.idSource }),
          ...(lecon.sousChapitres
            ? {
                sousChapitres: lierLecons(lecon.sousChapitres, source?.sousChapitres ?? []),
              }
            : {}),
        };
      });
    return modules.map((module) => {
      const source = modulesSource.find(
        (element) => (module.id && element.id === module.id) || element.code === module.code,
      );
      return {
        ...module,
        ...(module.idSource || !source?.idSource ? {} : { idSource: source.idSource }),
        lecons: lierLecons(module.lecons, source?.lecons ?? []),
      };
    });
  }

  constructor(
    private readonly arborescenceService: ArborescenceService,
    private readonly creationCoursCoordinator: CreationCoursCoordinatorService,
    private readonly creationCoursHelpers: CreationCoursHelpersService,
    private readonly creationCoursPdfPreviewService: CreationCoursPdfPreviewService,
    private readonly creationCoursPdfWorkflowService: CreationCoursPdfWorkflowService,
    private readonly creationCoursPdfViewerService: CreationCoursPdfViewerService,
    private readonly changeDetectorRef: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    if (this.metadonnees) {
      this.titre = this.metadonnees.titre;
      this.description = this.metadonnees.description;
      this.objectifs = this.metadonnees.objectifs;
      this.modeCreation = this.metadonnees.modeCreation;
    }

    if (this.courseId) {
      this.chargerCoursExistant(this.courseId);
    }

    if (!this.courseId && this.modeCreation === 'manuelle') {
      this.modeWorkspaceInitial = 'editeur';
    }

    this.processus = this.classificationIds.processus;
    this.ligneProduction = this.classificationIds.ligne;
    this.plan = this.classificationIds.plan;
    this.fonction = this.classificationIds.fonction;
  }

  private chargerCoursExistant(courseId: string): void {
    this.creationCoursCoordinator.chargerCours(courseId, this.creationCoursHelpers).subscribe({
      next: ({ cours: course, modulesGestion, modules, documentSource, documents }) => {
        this.coursEnregistreId = course.id;
        this.titre = course.titre;
        this.description = course.description ?? '';
        this.objectifs = course.objectifs ?? '';
        this.publicCible = course.public_cible ?? '';
        this.niveau = course.niveau ?? this.niveau;
        this.ton = course.ton ?? this.ton;
        this.processus = course.processus_id;
        this.classificationPlpf = {
          ...this.classificationPlpf,
          processus: course.processus_label ?? this.classificationPlpf.processus,
        };
        this.ligneProduction = course.ligne_id ?? '';
        this.plan = course.plan_id ?? '';
        this.fonction = course.fonction_id ?? '';
        this.pdfUrl = course.pdf_url ?? '';
        this.documentSelection = documentSource;
        this.documentApercu = documentSource;
        if (documents.length) {
          this.modeDocumentsMultiples =
            documents.length > 1 ||
            documents.some(({ documentId }) => !!documentId && !documentId.startsWith('legacy:'));
          this.documentsSelectionnes = documents.map(({ fichier }) => fichier);
          for (const { fichier, modules: documentModules, documentId } of documents) {
            const cle = this.cleDocument(fichier);
            this.enregistrerModulesSourceDocument(fichier, documentModules);
            this.documentsTeleverses.add(cle);
            if (documentId) this.documentIdsParFichier.set(cle, documentId);
          }
          const documentPdf =
            documents.find(({ fichier }) =>
              fichier.type.toLowerCase() === 'application/pdf' ||
              fichier.name.toLowerCase().endsWith('.pdf'),
            ) ??
            documents[0];
          this.documentSelection = documentPdf.fichier;
          this.documentApercu = documentPdf.fichier;
          this.pdfApercuDocument =
            documentPdf.fichier.type.toLowerCase() === 'application/pdf' ||
            documentPdf.fichier.name.toLowerCase().endsWith('.pdf')
            ? documentPdf.fichier
            : null;
          this.modules = this.copierModulesPourTableDesMatieres(
            this.modulesSourceParDocument.get(this.cleDocument(documentPdf.fichier)) ?? [],
          );
          this.sourcesDocuments = documents.map(({ fichier, documentId }) => ({
            fichier,
            modules: this.copierModulesPourTableDesMatieres(
              this.modulesSourceParDocument.get(this.cleDocument(fichier)) ?? [],
            ),
            ...(documentId ? { documentId } : {}),
          }));
          this.modeWorkspaceInitial =
            documentPdf.fichier.type.toLowerCase() === 'application/pdf' ||
            documentPdf.fichier.name.toLowerCase().endsWith('.pdf')
            ? 'pdf'
            : documentPdf.fichier.name.toLowerCase().endsWith('.pptx')
              ? 'pptx'
              : documentPdf.fichier.name.toLowerCase().endsWith('.xlsx')
                ? 'xlsx'
                : 'docx';
        }
        this.peutRemplacerArborescence = modules.length === 0;
        const documentPrincipalId = documents.find(
          ({ fichier }) => fichier === this.documentSelection,
        )?.documentId;
        this.pdfLocalEnregistre = documentPrincipalId === 'legacy:pdf';
        this.docxLocalEnregistre =
          documentSource?.name.toLowerCase().endsWith('.docx') === true ||
          documentPrincipalId === 'legacy:docx';
        this.pptxLocalEnregistre =
          documentSource?.name.toLowerCase().endsWith('.pptx') === true ||
          documentPrincipalId === 'legacy:pptx';
        this.xlsxLocalEnregistre =
          documentSource?.name.toLowerCase().endsWith('.xlsx') === true ||
          documentPrincipalId === 'legacy:xlsx';
        this.modules = this.avecIdentitesSource(modules);
        if (documents.length && this.documentSelection) {
          const documentCourant = documents.find(
            ({ fichier }) => fichier === this.documentSelection,
          );
          this.modules = this.avecIdentitesSource(
            this.modulesSourceParDocument.get(
              this.cleDocument(documentCourant?.fichier ?? this.documentSelection),
            ) ?? [],
          );
        }
        this.modulesGestion = this.lierIdentitesSource(modulesGestion, this.modules);
        this.modulesTableDesMatieres = this.copierModulesPourTableDesMatieres(this.modules);
        this.modulesTableDesMatieres = this.lierIdentitesSource(
          this.modulesTableDesMatieres,
          this.modules,
        );
        this.plagesSourceFigees = false;
        this.selectionCode = this.arborescenceService.premiereLecon(this.modules);
        if (
          documents.length &&
          (this.documentSelection?.type.toLowerCase() === 'application/pdf' ||
            this.documentSelection?.name.toLowerCase().endsWith('.pdf'))
        ) {
          this.modeEditionModulesPdf = false;
          this.modeEditionDocx = false;
          this.modeWorkspaceInitial = 'pdf';
        } else if (documents.length) {
          this.modeEditionModulesPdf = false;
          this.modeEditionDocx = false;
        } else if (course.docx_url) {
          this.modeEditionModulesPdf = false;
          this.modeEditionDocx = true;
          this.modeWorkspaceInitial = 'editeur';
          const leconAvecContenu = modulesGestion
            .flatMap((module) => leconsTerminales(module.lecons))
            .find((lecon) => !!lecon.contenu.trim());
          this.selectionCode =
            leconAvecContenu?.code ?? this.arborescenceService.premiereLecon(modulesGestion);
        } else if (course.pptx_url) {
          this.modeEditionModulesPdf = false;
          this.modeEditionDocx = false;
          this.modeWorkspaceInitial = 'pptx';
          if (documentSource) void this.chargerContenuPptx(documentSource);
        } else if (course.xlsx_url) {
          this.modeEditionModulesPdf = false;
          this.modeEditionDocx = false;
          this.modeWorkspaceInitial = 'xlsx';
        } else if (this.identifiantCoursPdf(this.pdfUrl)) {
          this.modeEditionModulesPdf = true;
          this.modeEditionDocx = false;
          this.modeWorkspaceInitial = 'editeur';
          const premierModule = this.modulesGestion[0] ?? this.modules[0];
          const leconAvecContenu = this.modulesGestion
            .flatMap((module) => leconsTerminales(module.lecons))
            .find((lecon) => !!lecon.contenu.trim());
          this.selectionCode = leconAvecContenu?.code ?? premierModule?.code ?? '';
        } else if (/\.(pptx|xlsx)(?:$|[?#])/i.test(this.pdfUrl)) {
          this.modeEditionDocx = false;
          this.modeWorkspaceInitial = 'source';
        } else if (this.pdfUrl) {
          this.modeEditionDocx = false;
          this.modeWorkspaceInitial = 'pdf';
          this.ouvrirPdfCours();
        } else {
          this.modeEditionDocx = false;
          this.modeWorkspaceInitial = 'editeur';
        }
      },
      error: (error) => {
        console.error('Erreur lors du chargement du cours existant:', error);
        this.erreurSauvegarde = this.messageErreur(
          error,
          'Impossible de charger la consigne sélectionnée.',
        );
      },
    });
  }

  get processusEstProduction(): boolean {
    return this.classificationPlpf.processus.trim().toLocaleLowerCase('fr') === 'production';
  }

  get processusEstAdministration(): boolean {
    return this.classificationPlpf.processus.trim().toLocaleLowerCase('fr') === 'administration';
  }

  modules: ModuleCours[] = [];
  modulesGestion: ModuleCours[] = [];
  modulesTableDesMatieres: ModuleCours[] = [];
  plagesSourceFigees = false;

  recevoirChangementArborescence(changement: ChangementArborescence): void {
    this.modules = this.lierIdentitesSource(changement.modules, this.modules);
    if (changement.selectionCode !== undefined) {
      this.selectionCode = changement.selectionCode;
    }
    this.arborescenceValidee = false;
    this.erreurSauvegarde = '';
  }

  retournerAImportDocument(): void {
    this.fichierSourceExtrait = null;
  }

  recevoirDocumentApercu(fichier: File | null): void {
    this.documentApercu = fichier;
    this.creationCoursPdfPreviewService.invaliderApercus();
  }

  recevoirApercuPdfDocument(fichier: File): void {
    this.creationCoursPdfViewerService.liberer();
    this.pdfApercuDocument = fichier;
    this.pdfSource = null;
    this.pdfPage = 1;
  }

  recevoirApercuPptxDocument(contenu: ArrayBuffer): void {
    this.contenuPptxDocument = contenu;
  }

  get peutOuvrirPdf(): boolean {
    if (this.identifiantCoursPdf(this.pdfUrl)) return true;
    try {
      const parsed = new URL(this.pdfUrl.trim());
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  ouvrirPdfCours(page?: number, mode: 'pages' | 'document' = 'document'): void {
    this.pdfApercuDocument = null;
    this.contenuPptxDocument = null;
    this.pdfSource = null;
    this.pdfPage = page ?? 1;
    const url = this.pdfUrl.trim();
    const identifiantCoursPdf = this.identifiantCoursPdf(url);
    if (!this.peutOuvrirPdf) {
      this.erreurPdf = 'Saisissez un lien PDF commençant par http:// ou https://.';
      return;
    }
    if (identifiantCoursPdf) {
      this.creationCoursPdfViewerService.chargerPdfSourceCours(identifiantCoursPdf).subscribe({
        next: (pdf) => {
          if (!pdf) return;
          this.pdfSource = pdf;
          this.pdfNavigationVersion++;
          this.erreurPdf = '';
        },
        error: (error) => {
          this.erreurPdf = error.error?.detail ?? 'Impossible de charger le PDF des consignes.';
        },
      });
      return;
    }

    this.pdfUrl = url;
    this.creationCoursPdfViewerService.liberer();
    this.pdfSource = url;
    this.pdfNavigationVersion++;
    this.erreurPdf = '';
  }

  private identifiantCoursPdf(url: string): string | null {
    return url.trim().match(/(?:^|\/)api\/courses\/([0-9a-f-]{36})\/pdf(?:[?#].*)?$/i)?.[1] ?? null;
  }

  selectionnerDocument(file: File | null): void {
    this.activerDocumentSelectionne(file, true);
  }

  selectionnerDocumentDepuisApercu(file: File): void {
    this.activerDocumentSelectionne(file, false);
    const nom = file.name.toLowerCase();
    const type = file.type.toLowerCase();
    if (nom.endsWith('.pdf') || type === 'application/pdf') {
      this.modeWorkspaceInitial = 'pdf';
    } else if (
      nom.endsWith('.pptx') ||
      type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    ) {
      this.modeWorkspaceInitial = 'pptx';
    } else if (
      nom.endsWith('.xlsx') ||
      type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ) {
      this.modeWorkspaceInitial = 'xlsx';
    } else if (
      nom.endsWith('.docx') ||
      type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ) {
      this.modeWorkspaceInitial = 'docx';
    }
  }

  private activerDocumentSelectionne(file: File | null, retournerAImport: boolean): void {
    if (!file) return;
    const cleDocument = this.cleDocument(file);
    if (!this.documentsSelectionnes.some((document) => this.cleDocument(document) === cleDocument)) {
      this.documentsSelectionnes = [...this.documentsSelectionnes, file];
      if (this.documentsSelectionnes.length > 1) this.modeDocumentsMultiples = true;
    }
    if (this.documentSelection && this.documentSelection !== file) {
      this.enregistrerModulesSourceDocument(this.documentSelection, this.modules);
    }
    if (this.documentSelection === file) return;

    const tableDesMatieresDejaConnue = this.modulesSourceParDocument.has(cleDocument);
    this.documentSelection = file;
    this.creationCoursPdfViewerService.liberer();
    this.modules = this.copierModulesPourTableDesMatieres(
      this.modulesSourceParDocument.get(cleDocument) ?? [],
    );
    this.actualiserSourcesDocuments();
    this.modulesTableDesMatieres = [];
    this.plagesSourceFigees = false;
    this.peutRemplacerArborescence = !tableDesMatieresDejaConnue;
    this.modeEditionDocx = false;
    this.modeEditionModulesPdf = false;
    if (retournerAImport) this.modeWorkspaceInitial = 'source';
    this.creationCoursPdfPreviewService.invaliderApercus();
    this.pdfLocalEnregistre = false;
    this.docxLocalEnregistre = false;
    this.pptxLocalEnregistre = false;
    this.xlsxLocalEnregistre = false;
    this.documentApercu = null;
    this.pdfApercuDocument = null;
    this.pdfSource = null;
    this.pdfPage = 1;
    this.contenuPptxDocument = null;
    this.erreurSauvegarde = '';
    this.changeDetectorRef.markForCheck();
  }

  supprimerDocumentImporte(file: File): void {
    if (this.sauvegardeEnCours || this.documentSuppressionEnCours) return;
    const cleDocument = this.cleDocument(file);
    if (!this.documentsSelectionnes.some((document) => this.cleDocument(document) === cleDocument)) {
      return;
    }

    const documentId = this.documentIdsParFichier.get(cleDocument);
    if (documentId?.startsWith('legacy:')) {
      this.erreurSauvegarde =
        'Le document principal reste associé au cours et ne peut pas être retiré de cette liste.';
      return;
    }
    if (this.coursEnregistreId && documentId) {
      this.documentSuppressionEnCours = file;
      this.erreurSauvegarde = '';
      this.creationCoursCoordinator
        .supprimerDocumentCours(this.coursEnregistreId, documentId)
        .subscribe({
          next: () => this.retirerDocumentImporteLocalement(file),
          error: (error) => {
            this.documentSuppressionEnCours = null;
            this.erreurSauvegarde =
              error.error?.detail ?? 'Impossible de supprimer ce document des consignes.';
            this.changeDetectorRef.markForCheck();
          },
        });
      return;
    }

    this.retirerDocumentImporteLocalement(file);
  }

  private retirerDocumentImporteLocalement(file: File): void {
    const cleDocument = this.cleDocument(file);
    this.documentsSelectionnes = this.documentsSelectionnes.filter(
      (document) => this.cleDocument(document) !== cleDocument,
    );
    this.documentsTeleverses.delete(cleDocument);
    this.documentIdsParFichier.delete(cleDocument);
    this.modulesSourceParDocument.delete(cleDocument);

    if (this.documentSelection === file) {
      this.documentSelection = null;
      this.modules = [];
      this.modulesGestion = [];
      this.modulesTableDesMatieres = [];
      this.documentApercu = null;
      this.pdfApercuDocument = null;
      this.contenuPptxDocument = null;
      this.fichierSourceExtrait = null;
      this.rognagesPdf = [];
      this.pdfSource = null;
      this.pdfPage = 1;
      this.modeEditionModulesPdf = false;
      this.modeEditionDocx = false;
      this.modeWorkspaceInitial = 'source';
      this.selectionCode = '';
      const documentSuivant = this.documentsSelectionnes[0];
      if (documentSuivant) {
        this.activerDocumentSelectionne(documentSuivant, true);
      } else {
        this.pdfUrl = '';
        this.actualiserSourcesDocuments();
      }
    } else {
      this.actualiserSourcesDocuments();
    }

    this.documentSuppressionEnCours = null;
    this.erreurSauvegarde = '';
    this.changeDetectorRef.markForCheck();
  }

  importerPlanPdfDansArborescence(modulesExtraits: ModuleCours[]): void {
    if (!modulesExtraits.length) return;
    this.plagesSourceFigees = false;
    this.modules = this.avecIdentitesSource(
      this.documentsSelectionnes.length > 1
        ? this.retirerContenuDesModules(modulesExtraits)
        : modulesExtraits,
    );
    this.modulesTableDesMatieres = this.copierModulesPourTableDesMatieres(this.modules);
    if (this.documentsSelectionnes.length <= 1) this.modulesGestion = [];
    this.selectionCode = this.arborescenceService.premiereLecon(this.modules);
    this.arborescenceValidee = false;
    this.erreurSauvegarde = '';
    this.peutRemplacerArborescence = false;
    this.modeEditionModulesPdf = false;
    this.modeEditionDocx = false;
    if (this.modeWorkspaceInitial === 'editeur' || this.modeWorkspaceInitial === 'ia') {
      this.modeWorkspaceInitial = 'source';
    }
    this.actualiserSourcesDocuments();
  }

  private copierModulesPourTableDesMatieres(modules: ModuleCours[]): ModuleCours[] {
    return modules.map((module) => ({
      ...module,
      lecons: module.lecons.map((lecon) => this.copierLeconPourTableDesMatieres(lecon)),
    }));
  }

  private copierLeconPourTableDesMatieres(lecon: LeconCours): LeconCours {
    return {
      ...lecon,
      ...(lecon.sousChapitres
        ? {
            sousChapitres: lecon.sousChapitres.map((sousChapitre) =>
              this.copierLeconPourTableDesMatieres(sousChapitre),
            ),
          }
        : {}),
    };
  }

  private retirerContenuDesModules(modules: ModuleCours[]): ModuleCours[] {
    const retirerContenuLecon = (lecon: LeconCours): LeconCours => ({
      ...lecon,
      contenu: '',
      ...(lecon.sousChapitres
        ? { sousChapitres: lecon.sousChapitres.map(retirerContenuLecon) }
        : {}),
    });

    return modules.map((module) => ({
      ...module,
      contenu: '',
      lecons: module.lecons.map(retirerContenuLecon),
    }));
  }

  private enregistrerModulesSourceDocument(file: File, modules: ModuleCours[]): void {
    const modulesCopies = this.copierModulesPourTableDesMatieres(modules);
    this.modulesSourceParDocument.set(
      this.cleDocument(file),
      this.documentsSelectionnes.length > 1
        ? this.retirerContenuDesModules(modulesCopies)
        : modulesCopies,
    );
  }

  get documentSelectionEstPdf(): boolean {
    return (
      this.documentSelection?.type.toLowerCase() === 'application/pdf' ||
      this.documentSelection?.name.toLowerCase().endsWith('.pdf') === true
    );
  }

  get documentSelectionEstDocx(): boolean {
    return this.documentPourApercu?.name.toLowerCase().endsWith('.docx') === true;
  }

  get documentSelectionPeutExtraire(): boolean {
    return this.documentSelectionEstPdf || this.documentSelectionEstDocx;
  }

  get peutRognerPdf(): boolean {
    return this.documentSelectionEstPdf || this.identifiantCoursPdf(this.pdfUrl) !== null;
  }

  get peutImporterContenusDocx(): boolean {
    return this.documentSelectionEstDocx;
  }

  get documentPourApercu(): File | null {
    return this.documentApercu ?? this.documentSelection;
  }

  get leconSelectionnee(): LeconCours | undefined {
    const modules =
      this.modeEditionDocx || (this.modeCreationManuelle && this.modulesGestion.length)
        ? this.modulesGestion
        : this.modules;
    if (this.modeCreationManuelle) {
      const module = modules.find(
        (item) => item.code === this.selectionCode && item.lecons.length === 0,
      );
      if (module) {
        return {
          code: module.code,
          titre: module.titre,
          contenu: module.contenu ?? '',
          complete: !!module.contenu?.trim(),
        };
      }
      const lecon = this.arborescenceService
        .aplatirLecons(modules.flatMap((item) => item.lecons))
        .find((item) => item.code === this.selectionCode);
      return lecon && !lecon.sousChapitres?.length ? lecon : undefined;
    }
    return modules
      .flatMap((module) => leconsTerminales(module.lecons))
      .find((lecon) => lecon.code === this.selectionCode);
  }

  get modeCreationManuelle(): boolean {
    return (
      this.modeCreation === 'manuelle' &&
      !this.documentSelection &&
      this.documentsSelectionnes.length === 0 &&
      !this.pdfUrl.trim()
    );
  }
  selectionnerLeconDepuisApercu(code: string): void {
    this.selectionCode = code;
  }

  mettreAJourModules(modules: ModuleCours[]): void {
    this.modulesGestion = this.lierIdentitesSource(modules, this.modulesGestion);
    const codesDisponibles = new Set([
      ...modules.map((module) => module.code),
      ...this.arborescenceService
        .aplatirLecons(modules.flatMap((module) => module.lecons))
        .map((lecon) => lecon.code),
    ]);
    this.rognagesPdf = this.rognagesPdf.filter((rognage) =>
      codesDisponibles.has(rognage.cibleCode),
    );
    if (modules.some((module) => module.code === this.selectionCode)) {
      this.arborescenceValidee = false;
      this.erreurSauvegarde = '';
      return;
    }
    const leconSelectionnee = this.arborescenceService
      .aplatirLecons(this.modulesGestion.flatMap((module) => module.lecons))
      .find((lecon) => lecon.code === this.selectionCode);
    if (!leconSelectionnee) {
      this.selectionCode = this.arborescenceService.premiereLecon(this.modulesGestion);
    } else {
      const feuilles = leconsTerminales([leconSelectionnee]);
      if (feuilles[0]?.code !== leconSelectionnee.code) {
        this.selectionCode =
          feuilles.find((lecon) => !!lecon.contenu.trim())?.code ??
          feuilles[0]?.code ??
          this.selectionCode;
      }
    }
    this.arborescenceValidee = false;
    this.erreurSauvegarde = '';
  }
  validerArborescence(): void {
    this.arborescenceValidee = true;
    if (this.documentSelection) {
      this.peutRemplacerArborescence = false;
    }
    this.erreurSauvegarde = '';
  }

  async preparerRognagePdf(): Promise<void> {
    const pdfInterne = /^\/api\/courses\/[0-9a-f-]{36}\/pdf$/i.test(this.pdfUrl);
    if (!this.documentSelectionEstPdf && !pdfInterne) return;

    this.erreurSauvegarde = '';
    this.chargementExtrait = true;
    try {
      const fichierLocal = this.documentSelectionEstPdf ? this.documentPourApercu : null;
      const fichier =
        this.fichierSourceExtrait ??
        (await this.creationCoursPdfPreviewService.obtenirFichierPdf(fichierLocal, this.pdfUrl));
      if (!fichier) {
        throw new Error('Importez le PDF avant de lancer le rognage.');
      }
      const modulesCibles = this.modulesGestion.length ? this.modulesGestion : this.modules;
      if (!this.arborescenceService.contientElement(modulesCibles, this.selectionCode)) {
        this.selectionCode = this.arborescenceService.premiereLecon(modulesCibles);
      }
      this.fichierSourceExtrait = fichier;
    } catch (error) {
      this.erreurSauvegarde =
        error instanceof Error ? error.message : 'Impossible de charger le PDF pour le rognage.';
    } finally {
      this.chargementExtrait = false;
      this.changeDetectorRef.markForCheck();
    }
  }
  mettreAJourContenu(contenu: string): void {
    const modules =
      this.modeCreationManuelle && this.modulesGestion.length ? this.modulesGestion : this.modules;
    const module = modules.find(
      (item) => item.code === this.selectionCode && item.lecons.length === 0,
    );
    if (module) {
      module.contenu = contenu;
      return;
    }
    const lecon = this.leconSelectionnee;
    if (lecon) {
      lecon.contenu = contenu;
      lecon.complete = !!contenu.trim();
    }
  }

  recevoirModulesPdf(changement: { modules: ModuleCours[]; modulesGestion: ModuleCours[] }): void {
    this.modules = this.lierIdentitesSource(changement.modules, this.modules);
    this.modulesGestion = this.lierIdentitesSource(changement.modulesGestion, this.modulesGestion);
    this.actualiserSourcesDocuments();
  }
  genererLecon(): void {
    this.mettreAJourContenu(
      '<p>Contenu généré à partir des sources sélectionnées.</p><p>Relisez et ajustez cette leçon avant validation N1.</p>',
    );
    const lecon = this.leconSelectionnee;
    if (lecon) lecon.complete = true;
  }
  sauvegarderCours(confirmerSuppression = false, apresSauvegarde?: () => void): void {
    if (apresSauvegarde) this.actionApresSauvegarde = apresSauvegarde;
    const modeDocumentsMultiples =
      this.modeDocumentsMultiples || this.documentsSelectionnes.length > 1;
    const documentSourcePrincipal = modeDocumentsMultiples
      ? this.documentsSelectionnes[0]
      : undefined;
    const documentPrincipalEstSelectionne =
      !!documentSourcePrincipal &&
      !!this.documentSelection &&
      this.cleDocument(documentSourcePrincipal) === this.cleDocument(this.documentSelection);
    const modulesSourceCours = documentSourcePrincipal
      ? documentPrincipalEstSelectionne
        ? this.modules
        : (this.modulesSourceParDocument.get(this.cleDocument(documentSourcePrincipal)) ??
          this.modules)
      : this.modules;
    const contexte: CreationCoursSauvegardeContext = {
      processus: this.processus,
      ligneProduction: this.ligneProduction,
      plan: this.plan,
      fonction: this.fonction,
      titre: this.titre,
      description: this.description,
      objectifs: this.objectifs,
      publicCible: this.publicCible,
      niveau: this.niveau,
      ton: this.ton,
      pdfUrl:
        this.pdfEnregistrementDirect && !this.pdfLocalEnregistre && !modeDocumentsMultiples
          ? ''
          : this.pdfUrl,
      modules: modulesSourceCours,
      modulesGestion:
        (this.pdfEnregistrementDirect || this.documentEnregistrementDirect) &&
        !modeDocumentsMultiples
          ? this.modules
          : this.modulesGestion,
      modeDocumentsMultiples,
      modeCreationManuelle: this.modeCreationManuelle,
      documentSelectionPeutExtraire: this.documentSelectionPeutExtraire,
      documentSelectionEstPdf: this.documentSelectionEstPdf,
      pdfEnregistrementDirect: this.pdfEnregistrementDirect,
      documentEnregistrementDirect: this.documentEnregistrementDirect,
      documentSourceOffice: this.documentSourceOffice,
      processusEstProduction: this.processusEstProduction,
      processusEstAdministration: this.processusEstAdministration,
    };
    const validationErreur = this.creationCoursCoordinator.verifierAvantSauvegarde(contexte);

    if (validationErreur) {
      this.pdfEnregistrementDirect = false;
      this.documentEnregistrementDirect = false;
      this.actionApresSauvegarde = undefined;
      this.erreurSauvegarde = validationErreur;
      return;
    }

    const structure = contexte.modulesGestion.length ? contexte.modulesGestion : contexte.modules;
    const elementsVides =
      this.documentSourceOffice ||
      !this.documentSelectionEstPdf ||
      this.pdfEnregistrementDirect ||
      this.documentEnregistrementDirect
      ? []
      : this.creationCoursCoordinator.analyserStructure(structure).elementsSupprimes;
    if (elementsVides.length && !confirmerSuppression) {
      this.elementsSansContenu = elementsVides;
      this.afficherConfirmationSuppression = true;
      return;
    }

    this.afficherConfirmationSuppression = false;
    this.sauvegardeEnCours = true;
    this.erreurSauvegarde = '';
    if (this.documentSelection) {
      this.enregistrerModulesSourceDocument(this.documentSelection, this.modules);
    }
    this.actualiserSourcesDocuments();
    this.modeDocumentsMultiples = modeDocumentsMultiples;
    const documentsASauvegarder = modeDocumentsMultiples
      ? this.documentsSelectionnes
      .filter((document) => !this.documentsTeleverses.has(this.cleDocument(document)))
      .map((file) => ({
        file,
        sourceModules: this.modulesSourceVersPayload(
          this.modulesSourceParDocument.get(this.cleDocument(file)) ?? [],
        ),
      }))
      : [];

    this.creationCoursCoordinator
      .sauvegarderCours(
        contexte,
        this.creationCoursHelpers,
        this.coursEnregistreId,
        this.documentSelection,
        this.pdfLocalEnregistre,
        this.docxLocalEnregistre,
        this.pptxLocalEnregistre,
        this.xlsxLocalEnregistre,
        documentsASauvegarder,
        modeDocumentsMultiples,
      )
      .subscribe({
        next: (resultat) => {
          if (!modeDocumentsMultiples && resultat.documentTeleverse && this.documentSelection) {
            const cle = this.cleDocument(this.documentSelection);
            this.documentsTeleverses.add(cle);
            this.documentIdsParFichier.set(cle, `legacy:${resultat.documentTeleverse}`);
          }
          documentsASauvegarder.forEach(({ file }) =>
            this.documentsTeleverses.add(this.cleDocument(file)),
          );
          for (const { fichier, documentId } of resultat.documentsTeleverses ?? []) {
            this.documentIdsParFichier.set(this.cleDocument(fichier), documentId);
          }
          this.actualiserSourcesDocuments();
          const pdfEnregistrementDirect = this.pdfEnregistrementDirect;
          this.pdfEnregistrementDirect = false;
          this.documentEnregistrementDirect = false;
          this.coursEnregistreId = resultat.cours.id;
          if (resultat.documentTeleverse === 'docx') {
            this.pdfUrl = resultat.cours.pdf_url ?? '';
            this.docxLocalEnregistre = true;
            this.modeEditionModulesPdf = false;
          } else if (resultat.documentTeleverse === 'pdf') {
            this.pdfUrl = resultat.cours.pdf_url ?? '';
            this.pdfLocalEnregistre = true;
            this.modeEditionModulesPdf = !pdfEnregistrementDirect;
            this.modeEditionDocx = false;
          } else if (resultat.documentTeleverse === 'pptx' && this.documentSelection) {
            this.pptxLocalEnregistre = true;
            this.modeEditionModulesPdf = false;
            this.modeEditionDocx = false;
            this.modeWorkspaceInitial = 'pptx';
            void this.chargerContenuPptx(this.documentSelection);
          } else if (resultat.documentTeleverse === 'xlsx') {
            this.xlsxLocalEnregistre = true;
            this.modeEditionModulesPdf = false;
            this.modeEditionDocx = false;
            this.documentApercu = this.documentSelection;
            this.modeWorkspaceInitial = 'xlsx';
          }
          if (pdfEnregistrementDirect) {
            this.modeEditionModulesPdf = false;
            this.modeEditionDocx = false;
            this.modeWorkspaceInitial = 'pdf';
          }
          this.terminerSauvegardeCours(resultat);
          if (pdfEnregistrementDirect) {
            this.ouvrirPdfCours();
          } else if (resultat.documentTeleverse === 'pdf') {
            this.ouvrirPremierModuleDansEditeur();
          }

          const action = this.actionApresSauvegarde;
          this.actionApresSauvegarde = undefined;
          action?.();
          this.banqueQuestionsDemandee.emit(resultat.cours.id);
        },
        error: (error: unknown) => {
          this.pdfEnregistrementDirect = false;
          this.documentEnregistrementDirect = false;
          console.error('Erreur lors de la sauvegarde du cours:', error);
          this.actionApresSauvegarde = undefined;
          if (error instanceof CreationCoursCoordinatorError && error.courseId) {
            this.coursEnregistreId = error.courseId;
          }
          this.sauvegardeEnCours = false;
          this.erreurSauvegarde = this.messageErreur(
            error,
            'Erreur lors de la sauvegarde des consignes. Veuillez réessayer.',
          );
        },
      });
  }

  sauvegarderPdfDirectement(): void {
    this.pdfEnregistrementDirect = true;
    this.sauvegarderCours();
  }

  sauvegarderDepuisApercu(): void {
    this.documentEnregistrementDirect = true;
    if (this.documentSelectionEstPdf) {
      this.pdfEnregistrementDirect = true;
    }
    this.sauvegarderCours();
  }

  get documentSourceOffice(): boolean {
    const source = this.documentSelection?.name ?? this.pdfUrl;
    return /\.(pptx|xlsx)(?:$|[?#])/i.test(source);
  }

  private async chargerContenuPptx(document: File): Promise<void> {
    try {
      const contenu = await document.arrayBuffer();
      if (this.documentSelection !== document) return;
      this.contenuPptxDocument = contenu;
      this.changeDetectorRef.markForCheck();
    } catch (error) {
      console.error('Erreur lors du chargement de l’aperçu PowerPoint :', error);
      this.erreurSauvegarde = 'Impossible de préparer l’aperçu PowerPoint.';
      this.changeDetectorRef.markForCheck();
    }
  }

  private cleDocument(file: File): string {
    return `${file.name}\u0000${file.size}\u0000${file.lastModified}`;
  }

  private actualiserSourcesDocuments(): void {
    if (this.documentSelection) {
      this.enregistrerModulesSourceDocument(this.documentSelection, this.modules);
    }
    this.sourcesDocuments = this.documentsSelectionnes.map((fichier) => ({
      fichier,
      modules: this.copierModulesPourTableDesMatieres(
        this.modulesSourceParDocument.get(this.cleDocument(fichier)) ?? [],
      ),
      ...(this.documentIdsParFichier.has(this.cleDocument(fichier))
        ? { documentId: this.documentIdsParFichier.get(this.cleDocument(fichier)) }
        : {}),
    }));
  }

  private modulesSourceVersPayload(modules: ModuleCours[]): CourseModuleCreate[] {
    return modules.map((module, index) => ({
      id: module.id,
      titre: module.titre.trim(),
      ordre: index + 1,
      page_pdf: module.pagePdf ?? null,
      page_pdf_fin: module.pagePdfFin ?? null,
      contenu_texte: module.contenu ?? null,
      lecons: module.lecons.map((lecon) => this.creationCoursHelpers.versPayloadLecon(lecon)),
    }));
  }

  confirmerSuppressionEtSauvegarder(): void {
    this.afficherConfirmationSuppression = false;
    this.sauvegarderCours(true);
  }

  annulerConfirmationSuppression(): void {
    this.afficherConfirmationSuppression = false;
    this.actionApresSauvegarde = undefined;
  }

  private terminerSauvegardeCours({ cours, modules, modulesGestion }: CoursCoordonne): void {
    const selectionCode = this.selectionCode;
    const modulesSourceSelectionnes =
      this.modeDocumentsMultiples && this.documentSelection
        ? this.modulesSourceParDocument.get(this.cleDocument(this.documentSelection)) ?? modules
        : modules;
    this.modules = this.lierIdentitesSource(
      this.lierIdentitesSource(modulesSourceSelectionnes, this.modules),
      this.modulesTableDesMatieres,
    );
    this.modulesGestion = this.lierIdentitesSource(
      this.lierIdentitesSource(modulesGestion, this.modulesGestion),
      this.modulesTableDesMatieres,
    );
    this.coursEnregistreId = cours.id;
    const modulesSelectionnes =
      this.modeEditionDocx || (this.modeCreationManuelle && this.modulesGestion.length)
        ? this.modulesGestion
        : this.modules;
    const selectionValide = modulesSelectionnes
      .flatMap((module) => leconsTerminales(module.lecons))
      .some((lecon) => lecon.code === selectionCode);
    this.selectionCode = selectionValide
      ? selectionCode
      : this.arborescenceService.premiereLecon(modulesSelectionnes);
    this.sauvegardeEnCours = false;
    if (!this.modeEditionModulesPdf) this.afficherApercuVersion++;
  }

  private messageErreur(error: unknown, fallback: string): string {
    if (error instanceof CreationCoursCoordinatorError) {
      const detail = this.detailErreur(error.causeErreur);
      if (detail) return detail;
      if (error.documentType === 'docx') {
        return 'Les consignes sont enregistrées, mais le fichier DOCX n’a pas pu être sauvegardé.';
      }
      if (error.documentType === 'pdf') {
        return 'Les consignes sont enregistrées, mais le PDF n’a pas pu être sauvegardé.';
      }
      return fallback;
    }
    return this.detailErreur(error) ?? fallback;
  }

  private detailErreur(error: unknown): string | null {
    if (!error || typeof error !== 'object' || !('error' in error)) return null;
    const apiError = error.error;
    if (!apiError || typeof apiError !== 'object' || !('detail' in apiError)) return null;
    return typeof apiError.detail === 'string' ? apiError.detail : null;
  }

  private ouvrirPremierModuleDansEditeur(): void {
    if (this.modeEditionDocx) {
      const lecons = this.modulesGestion.flatMap((module) => leconsTerminales(module.lecons));
      const selection = lecons.find((lecon) => lecon.code === this.selectionCode);
      if (selection?.contenu.trim()) return;
      this.selectionCode =
        lecons.find((lecon) => !!lecon.contenu.trim())?.code ?? lecons[0]?.code ?? '';
      return;
    }

    const modules = this.modulesGestion.length ? this.modulesGestion : this.modules;
    const leconSelectionneeAvecContenu = this.arborescenceService
      .aplatirLecons(modules.flatMap((module) => module.lecons))
      .some((lecon) => lecon.code === this.selectionCode && lecon.contenu.trim());
    if (leconSelectionneeAvecContenu) return;

    const premierModule =
      modules.find((module) => module.code === this.selectionCode) ?? modules[0];
    if (premierModule) {
      this.selectionCode = premierModule.code;
    }
  }

  get elementRognageSelectionne(): { code: string; titre: string } | null {
    const modules = this.modulesGestion.length ? this.modulesGestion : this.modules;
    const module = modules.find((item) => item.code === this.selectionCode);
    if (module) return { code: module.code, titre: module.titre };
    const lecon = this.arborescenceService
      .aplatirLecons(modules.flatMap((item) => item.lecons))
      .find((item) => item.code === this.selectionCode);
    return lecon ? { code: lecon.code, titre: lecon.titre } : null;
  }

  get rognagesSelectionnes(): RognagePdfValide[] {
    return this.rognagesPdf.filter((rognage) => rognage.cibleCode === this.selectionCode);
  }

  get ciblesRognage(): { code: string; titre: string; idSource?: string }[] {
    return this.modulesGestion.flatMap((module) => [
      { code: module.code, titre: module.titre, idSource: module.idSource },
      ...this.arborescenceService
        .aplatirLecons(module.lecons)
        .map((lecon) => ({ code: lecon.code, titre: lecon.titre, idSource: lecon.idSource })),
    ]);
  }

  recevoirPlagesSource(modulesFiges: ModuleCours[]): void {
    this.modulesTableDesMatieres = modulesFiges;
    this.modules = this.fusionnerPlagesParIdSource(this.modules, modulesFiges);
    if (this.modulesGestion.length) {
      this.modulesGestion = this.fusionnerPlagesParIdSource(this.modulesGestion, modulesFiges);
    }
    this.plagesSourceFigees = true;
  }

  private fusionnerPlagesParIdSource(
    modules: ModuleCours[],
    modulesSource: ModuleCours[],
  ): ModuleCours[] {
    const indexer = (
      noeuds: ModuleCours[],
    ): Map<string, { pagePdf?: number; pagePdfFin?: number }> => {
      const index = new Map<string, { pagePdf?: number; pagePdfFin?: number }>();
      const ajouterLecons = (lecons: LeconCours[]): void => {
        for (const lecon of lecons) {
          if (lecon.idSource) index.set(lecon.idSource, lecon);
          ajouterLecons(lecon.sousChapitres ?? []);
        }
      };
      for (const module of noeuds) {
        if (module.idSource) index.set(module.idSource, module);
        ajouterLecons(module.lecons);
      }
      return index;
    };
    const plages = indexer(modulesSource);
    const fusionnerLecons = (lecons: LeconCours[]): LeconCours[] =>
      lecons.map((lecon) => {
        const plage = lecon.idSource ? plages.get(lecon.idSource) : undefined;
        return {
          ...lecon,
          ...(plage ? { pagePdf: plage.pagePdf, pagePdfFin: plage.pagePdfFin } : {}),
          sousChapitres: fusionnerLecons(lecon.sousChapitres ?? []),
        };
      });
    return modules.map((module) => {
      const plage = module.idSource ? plages.get(module.idSource) : undefined;
      return {
        ...module,
        ...(plage ? { pagePdf: plage.pagePdf, pagePdfFin: plage.pagePdfFin } : {}),
        lecons: fusionnerLecons(module.lecons),
      };
    });
  }

  mettreAJourPlagePagesPdf(plage: {
    cibleCode: string;
    idSource?: string;
    pageDebut: number;
    pageFin: number;
  }): void {
    const correspond = (noeud: { code: string; idSource?: string }): boolean =>
      plage.idSource ? noeud.idSource === plage.idSource : noeud.code === plage.cibleCode;
    const mettreAJour = (modules: ModuleCours[]): ModuleCours[] =>
      modules.map((module) => ({
        ...module,
        ...(correspond(module)
          ? { pagePdf: plage.pageDebut || undefined, pagePdfFin: plage.pageFin || undefined }
          : {}),
        lecons: this.mettreAJourPlageLecons(module.lecons, plage, correspond),
      }));

    this.modules = mettreAJour(this.modules);
    this.modulesGestion = mettreAJour(this.modulesGestion);
    this.modulesTableDesMatieres = mettreAJour(this.modulesTableDesMatieres);
  }

  private mettreAJourPlageLecons(
    lecons: LeconCours[],
    plage: { cibleCode: string; pageDebut: number; pageFin: number },
    correspond: (noeud: { code: string; idSource?: string }) => boolean,
  ): LeconCours[] {
    return lecons.map((lecon) => ({
      ...lecon,
      ...(correspond(lecon)
        ? { pagePdf: plage.pageDebut || undefined, pagePdfFin: plage.pageFin || undefined }
        : {}),
      sousChapitres: this.mettreAJourPlageLecons(lecon.sousChapitres ?? [], plage, correspond),
    }));
  }

  ajouterRognagePdf(rognage: RognagePdfValide): void {
    this.rognagesPdf = [...this.rognagesPdf, rognage].sort(
      (premier, second) => (premier.ordre ?? 0) - (second.ordre ?? 0),
    );
  }

  reordonnerRognagesPdf(ids: string[]): void {
    const cibleCode = this.rognagesPdf.find((rognage) => rognage.id === ids[0])?.cibleCode;
    if (!cibleCode || ids.length === 0 || new Set(ids).size !== ids.length) return;

    const rognagesCible = this.rognagesPdf.filter((rognage) => rognage.cibleCode === cibleCode);
    if (
      ids.length !== rognagesCible.length ||
      ids.some((id) => !rognagesCible.some((rognage) => rognage.id === id))
    ) {
      return;
    }

    const ordreParId = new Map(ids.map((id, index) => [id, index + 1]));
    this.rognagesPdf = this.rognagesPdf
      .map((rognage) => {
        const ordre = ordreParId.get(rognage.id);
        return ordre === undefined ? rognage : { ...rognage, ordre };
      })
      .sort((premier, second) => (premier.ordre ?? 0) - (second.ordre ?? 0));

    const rognagesIntegres = this.rognagesPdf.filter((rognage) => rognage.integre);
    if (!rognagesIntegres.length) return;

    const reconstruireContenu = (modules: ModuleCours[]): ModuleCours[] => {
      const completeParCode = new Map<string, boolean>();
      const memoriserCompletes = (lecons: LeconCours[]): void => {
        for (const lecon of lecons) {
          completeParCode.set(lecon.code, lecon.complete);
          memoriserCompletes(lecon.sousChapitres ?? []);
        }
      };
      for (const module of modules) memoriserCompletes(module.lecons);

      const modulesSansRognages = rognagesIntegres.reduce(
        (structure, rognage) =>
          this.creationCoursPdfWorkflowService.retirerRognage(structure, rognage),
        modules,
      );
      const modulesAvecRognages = this.creationCoursPdfWorkflowService.finaliserRognages(
        modulesSansRognages,
        rognagesIntegres,
      ).modules;
      const restaurerCompletes = (lecons: LeconCours[]): LeconCours[] =>
        lecons.map((lecon) => {
          const complete = completeParCode.get(lecon.code);
          return {
            ...lecon,
            ...(complete === undefined ? {} : { complete }),
            sousChapitres: restaurerCompletes(lecon.sousChapitres ?? []),
          };
        });
      return modulesAvecRognages.map((module) => ({
        ...module,
        lecons: restaurerCompletes(module.lecons),
      }));
    };
    this.modules = reconstruireContenu(this.modules);
    this.modulesGestion = reconstruireContenu(this.modulesGestion);
  }

  ajouterPagePdfCommeContenu(selection: {
    page: number;
    cibleCode: string;
    contenuHtml?: string;
  }): void {
    const cible = this.ciblesRognage.find((element) => element.code === selection.cibleCode);
    if (!cible || selection.page < 1) return;

    if (this.documentSelectionEstDocx) {
      const html = DOMPurify.sanitize(selection.contenuHtml ?? '', {
        ALLOWED_TAGS: [
          'a',
          'br',
          'caption',
          'div',
          'em',
          'figcaption',
          'figure',
          'h1',
          'h2',
          'h3',
          'h4',
          'h5',
          'h6',
          'img',
          'li',
          'ol',
          'p',
          'span',
          'strong',
          'sub',
          'sup',
          'table',
          'tbody',
          'td',
          'th',
          'thead',
          'tr',
          'u',
          'ul',
        ],
        ALLOWED_ATTR: [
          'alt',
          'colspan',
          'height',
          'href',
          'rowspan',
          'src',
          'style',
          'title',
          'width',
        ],
      });
      if (
        !html.trim() ||
        (!DOMPurify.sanitize(html, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] }).trim() &&
          !/<(img|table|figure)\b/i.test(html))
      ) {
        this.erreurSauvegarde = `Impossible d’importer la page ${selection.page} : aucun contenu exploitable n’a été trouvé.`;
        return;
      }
      if (
        this.rognagesPdf.some(
          (page) =>
            page.type === 'page' && page.cibleCode === cible.code && page.page === selection.page,
        )
      ) {
        this.messageExtractionPdf = `La page ${selection.page} est déjà associée à « ${cible.titre} ».`;
        return;
      }
      this.ajouterRognagePdf({
        id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
        type: 'page',
        ordre: this.creationCoursPdfWorkflowService.prochainOrdreContenu(),
        cibleCode: cible.code,
        cibleTitre: cible.titre,
        page: selection.page,
        contenuHtml: html,
      });
      this.messageExtractionPdf = `Page ${selection.page} ajoutée au contenu de « ${cible.titre} ».`;
      this.erreurSauvegarde = '';
      return;
    }

    this.ajouterRognagePdf({
      id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
      type: 'page',
      ordre: this.creationCoursPdfWorkflowService.prochainOrdreContenu(),
      cibleCode: cible.code,
      cibleTitre: cible.titre,
      page: selection.page,
    });
    this.messageExtractionPdf = `Page ${selection.page} ajoutée à « ${cible.titre} ». Son texte, ses tableaux et ses figures seront extraits à l’enregistrement.`;
    this.erreurSauvegarde = '';
  }

  private async extrairePagesAvantEnregistrement(
    fichier: File,
    contenus: RognagePdfValide[],
  ): Promise<RognagePdfValide[]> {
    const pagesAExtraire = contenus.filter(
      (contenu) => contenu.type === 'page' && !contenu.contenuHtml?.trim(),
    );
    if (!pagesAExtraire.length) return contenus;

    const { pages } = await firstValueFrom(
      this.creationCoursCoordinator.extrairePagesPdfCommeContenu(
        fichier,
        pagesAExtraire.map((contenu) => contenu.page),
      ),
    );
    const htmlParPage = new Map(pages.map((page) => [page.numero, page.html]));

    return contenus.map((contenu) => {
      if (contenu.type !== 'page' || contenu.contenuHtml?.trim()) return contenu;
      const html = htmlParPage.get(contenu.page);
      if (html === undefined) {
        throw new Error(`L’extraction de la page ${contenu.page} est introuvable.`);
      }
      const contenuHtml = DOMPurify.sanitize(html, {
        ALLOWED_TAGS: [
          'h2',
          'h3',
          'h4',
          'p',
          'br',
          'strong',
          'em',
          'ul',
          'ol',
          'li',
          'pre',
          'code',
          'table',
          'thead',
          'tbody',
          'tr',
          'th',
          'td',
          'figure',
          'img',
          'figcaption',
        ],
        ALLOWED_ATTR: ['src', 'alt'],
      });
      if (
        !contenuHtml.trim() ||
        !DOMPurify.sanitize(html, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] }).trim()
      ) {
        throw new Error(`La page ${contenu.page} ne contient aucun texte sélectionnable.`);
      }
      return { ...contenu, contenuHtml };
    });
  }

  supprimerRognagePdf(id: string): void {
    const rognage = this.rognagesPdf.find((item) => item.id === id);
    if (rognage?.integre) {
      this.modules = this.creationCoursPdfWorkflowService.retirerRognage(this.modules, rognage);
      this.modulesGestion = this.creationCoursPdfWorkflowService.retirerRognage(
        this.modulesGestion,
        rognage,
      );
    }
    this.rognagesPdf = this.rognagesPdf.filter((item) => item.id !== id);
  }

  async finaliserRognagesPdf(): Promise<void> {
    const fichierSource = this.fichierSourceExtrait;
    const documentDocx = this.documentSelectionEstDocx;
    if ((!documentDocx && !fichierSource) || this.chargementExtrait || this.sauvegardeEnCours)
      return;

    this.chargementExtrait = true;
    this.erreurSauvegarde = '';
    try {
      const contenusEnAttente = this.rognagesPdf.filter((rognage) => !rognage.integre);
      if (
        documentDocx &&
        contenusEnAttente.some((contenu) => contenu.type === 'page' && !contenu.contenuHtml?.trim())
      ) {
        throw new Error('Une page DOCX importée ne contient pas de contenu exploitable.');
      }
      const contenusAvecPagesExtraites = documentDocx
        ? contenusEnAttente
        : await this.extrairePagesAvantEnregistrement(fichierSource!, contenusEnAttente);
      const pagesExtraitesParId = new Map(
        contenusAvecPagesExtraites
          .filter((contenu) => contenu.type === 'page')
          .map((contenu) => [contenu.id, contenu]),
      );
      this.rognagesPdf = this.rognagesPdf.map(
        (contenu) => pagesExtraitesParId.get(contenu.id) ?? contenu,
      );
      const resultat = this.creationCoursPdfWorkflowService.finaliserRognages(
        this.modulesGestion.length ? this.modulesGestion : this.modules,
        contenusAvecPagesExtraites,
      );
      const modulesAvecRognages = resultat.modules;
      this.modules = modulesAvecRognages;
      this.modulesGestion = modulesAvecRognages;
      this.rognagesPdf = this.rognagesPdf.map((rognage) => ({ ...rognage, integre: true }));
      if (resultat.selectionCode) this.selectionCode = resultat.selectionCode;

      this.sauvegarderCours(false, () => this.versionOuvertureEditeur++);
    } catch (error) {
      this.erreurSauvegarde =
        error instanceof Error
          ? error.message
          : 'Impossible d’insérer les pages dans le contenu des consignes.';
    } finally {
      this.chargementExtrait = false;
      this.changeDetectorRef.markForCheck();
    }
  }
}
