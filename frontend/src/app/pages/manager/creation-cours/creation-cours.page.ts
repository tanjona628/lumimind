import { ChangeDetectorRef, Component, Input, OnDestroy, OnInit } from '@angular/core';
import { SafeResourceUrl } from '@angular/platform-browser';
import { firstValueFrom } from 'rxjs';
import DOMPurify from 'dompurify';
import { CourseMetadata } from '../../../core/models/cours.model';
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

@Component({
  selector: 'app-creation-cours',
  standalone: true,
  imports: [CreationCoursWorkspaceComponent],
  providers: [CreationCoursPdfPreviewService, CreationCoursPdfViewerService],
  templateUrl: './creation-cours.page.html',
  styleUrl: './creation-cours.page.css',
})
export class CreationCoursPage implements OnInit, OnDestroy {
  @Input() classificationPlpf = { processus: '', ligne: '', plan: '', fonction: '' };
  @Input() classificationIds = { processus: '', ligne: '', plan: '', fonction: '' };
  @Input() assignationIdsInitial: string[] = [];
  @Input() assignationGroupIdsInitial: string[] = [];
  @Input() assignerTousUtilisateursInitial = false;
  @Input() assignationExclueIdsInitial: string[] = [];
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
  private pdfLocalEnregistre = false;
  private docxLocalEnregistre = false;
  private pptxLocalEnregistre = false;
  private xlsxLocalEnregistre = false;
  peutRemplacerArborescence = true;
  documentApercu: File | null = null;
  pdfApercuGed: File | null = null;
  contenuPptxGed: ArrayBuffer | null = null;
  pdfUrl = '';
  pdfUrlSecurisee: SafeResourceUrl | null = null;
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
  assignationIds: string[] = [];
  assignationGroupIds: string[] = [];
  assignerTousUtilisateurs = false;
  assignationExclueIds: string[] = [];
  sauvegardeEnCours = false;
  versionOuvertureEditeur = 0;
  afficherConfirmationSuppression = false;
  elementsSansContenu: string[] = [];
  coursEnregistreId: string | null = null;
  erreurSauvegarde = '';
  arborescenceValidee = false;
  private actionApresSauvegarde?: () => void;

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
    this.assignationIds = [...this.assignationIdsInitial];
    this.assignationGroupIds = [...this.assignationGroupIdsInitial];
    this.assignerTousUtilisateurs = this.assignerTousUtilisateursInitial;
    this.assignationExclueIds = [...this.assignationExclueIdsInitial];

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
      next: ({ cours: course, modulesGestion, modules, documentSource }) => {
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
        this.peutRemplacerArborescence = modules.length === 0;
        this.docxLocalEnregistre = documentSource?.name.toLowerCase().endsWith('.docx') === true;
        this.pptxLocalEnregistre = documentSource?.name.toLowerCase().endsWith('.pptx') === true;
        this.xlsxLocalEnregistre = documentSource?.name.toLowerCase().endsWith('.xlsx') === true;
        this.assignationIds =
          course.assignation_ids ??
          course.assignations?.map((assignee) => assignee.id) ??
          (course.assignation_id ? [course.assignation_id] : []);
        this.assignationGroupIds = course.assignation_groupe_ids ?? [];
        this.assignerTousUtilisateurs = course.assigner_tous_utilisateurs ?? false;
        this.assignationExclueIds = course.assignation_exclue_ids ?? [];
        this.modules = this.avecIdentitesSource(modules);
        this.modulesGestion = this.lierIdentitesSource(modulesGestion, this.modules);
        this.modulesTableDesMatieres = this.copierModulesPourTableDesMatieres(this.modules);
        this.modulesTableDesMatieres = this.lierIdentitesSource(
          this.modulesTableDesMatieres,
          this.modules,
        );
        this.plagesSourceFigees = false;
        this.selectionCode = this.arborescenceService.premiereLecon(this.modules);
        if (course.docx_url) {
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
        } else if (/^\/api\/courses\/[0-9a-f-]{36}\/pdf$/i.test(this.pdfUrl)) {
          this.modeEditionModulesPdf = true;
          this.modeEditionDocx = false;
          this.modeWorkspaceInitial = 'editeur';
          const premierModule = this.modulesGestion[0] ?? this.modules[0];
          const leconAvecContenu = this.modulesGestion
            .flatMap((module) => leconsTerminales(module.lecons))
            .find((lecon) => !!lecon.contenu.trim());
          this.selectionCode = leconAvecContenu?.code ?? premierModule?.code ?? '';
        } else if (/\.(pptx|xlsx)(?:$|[?#])/i.test(this.pdfUrl)) {
          this.modeCreation = 'ged';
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
          'Impossible de charger le cours sélectionné.',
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

  recevoirApercuPdfGed(fichier: File): void {
    this.pdfApercuGed = fichier;
  }

  recevoirApercuPptxGed(contenu: ArrayBuffer): void {
    this.contenuPptxGed = contenu;
  }

  recevoirPdfUrl(pdfUrl: string): void {
    if (this.pdfUrl !== pdfUrl) {
      this.pdfUrl = pdfUrl;
      this.pdfApercuGed = null;
      this.contenuPptxGed = null;
      this.creationCoursPdfPreviewService.invaliderApercus();
    }
  }

  get peutOuvrirPdf(): boolean {
    if (/^\/api\/courses\/[0-9a-f-]{36}\/pdf$/i.test(this.pdfUrl.trim())) {
      return true;
    }
    try {
      const parsed = new URL(this.pdfUrl.trim());
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  ouvrirPdfCours(page?: number, mode: 'pages' | 'document' = 'document'): void {
    this.pdfApercuGed = null;
    this.contenuPptxGed = null;
    const url = this.pdfUrl.trim();
    if (!this.peutOuvrirPdf) {
      this.erreurPdf = 'Saisissez un lien PDF commençant par http:// ou https://.';
      return;
    }
    const internalPdfMatch = url.match(/^\/api\/courses\/([0-9a-f-]{36})\/pdf$/i);
    if (internalPdfMatch) {
      this.creationCoursPdfViewerService.chargerPdfCours(internalPdfMatch[1], page).subscribe({
        next: (pdf) => {
          if (!pdf) return;
          this.pdfUrlSecurisee = pdf;
          this.pdfNavigationVersion++;
          this.erreurPdf = '';
        },
        error: (error) => {
          this.erreurPdf = error.error?.detail ?? 'Impossible de charger le PDF du cours.';
        },
      });
      return;
    }

    this.pdfUrl = url;
    this.pdfUrlSecurisee = this.creationCoursPdfViewerService.urlExterne(url, page);
    this.pdfNavigationVersion++;
    this.erreurPdf = '';
  }

  selectionnerDocument(file: File | null): void {
    if (!file) {
      return;
    }

    this.documentSelection = file;
    this.modulesTableDesMatieres = [];
    this.plagesSourceFigees = false;
    this.peutRemplacerArborescence = true;
    this.modeEditionDocx = false;
    this.modeEditionModulesPdf = false;
    this.modeWorkspaceInitial = 'source';
    this.creationCoursPdfPreviewService.invaliderApercus();
    this.pdfLocalEnregistre = false;
    this.docxLocalEnregistre = false;
    this.pptxLocalEnregistre = false;
    this.xlsxLocalEnregistre = false;
    this.documentApercu = null;
    this.pdfApercuGed = null;
    this.contenuPptxGed = null;
    this.erreurSauvegarde = '';
    this.changeDetectorRef.markForCheck();
  }

  importerPlanPdfDansArborescence(modulesExtraits: ModuleCours[]): void {
    if (!modulesExtraits.length) return;
    this.plagesSourceFigees = false;
    this.modules = this.avecIdentitesSource(modulesExtraits);
    this.modulesTableDesMatieres = this.copierModulesPourTableDesMatieres(this.modules);
    this.modulesGestion = [];
    this.selectionCode = this.arborescenceService.premiereLecon(this.modules);
    this.arborescenceValidee = false;
    this.erreurSauvegarde = '';
    this.peutRemplacerArborescence = false;
    this.modeEditionModulesPdf = false;
    this.modeEditionDocx = false;
    this.modeWorkspaceInitial = 'source';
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
    return (
      this.documentSelectionEstPdf || /^\/api\/courses\/[0-9a-f-]{36}\/pdf$/i.test(this.pdfUrl)
    );
  }

  get peutImporterContenusDocx(): boolean {
    return this.documentSelectionEstDocx;
  }

  get documentPourApercu(): File | null {
    return this.documentApercu ?? this.documentSelection;
  }

  get leconSelectionnee(): LeconCours | undefined {
    const modules = this.modeEditionDocx ? this.modulesGestion : this.modules;
    return modules
      .flatMap((module) => leconsTerminales(module.lecons))
      .find((lecon) => lecon.code === this.selectionCode);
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
    const lecon = this.leconSelectionnee;
    if (lecon) {
      lecon.contenu = contenu;
      lecon.complete = !!contenu.trim();
    }
  }

  recevoirModulesPdf(changement: { modules: ModuleCours[]; modulesGestion: ModuleCours[] }): void {
    this.modules = this.lierIdentitesSource(changement.modules, this.modules);
    this.modulesGestion = this.lierIdentitesSource(changement.modulesGestion, this.modulesGestion);
  }
  genererLecon(): void {
    const lecon = this.leconSelectionnee;
    if (lecon) {
      lecon.contenu =
        '<p>Contenu généré à partir des sources sélectionnées.</p><p>Relisez et ajustez cette leçon avant validation N1.</p>';
      lecon.complete = true;
    }
  }
  sauvegarderCours(confirmerSuppression = false, apresSauvegarde?: () => void): void {
    if (apresSauvegarde) this.actionApresSauvegarde = apresSauvegarde;
    const contexte: CreationCoursSauvegardeContext = {
      processus: this.processus,
      ligneProduction: this.ligneProduction,
      plan: this.plan,
      fonction: this.fonction,
      assignationIds: this.assignationIds,
      assignationGroupIds: this.assignationGroupIds,
      assignerTousUtilisateurs: this.assignerTousUtilisateurs,
      assignationExclueIds: this.assignationExclueIds,
      titre: this.titre,
      description: this.description,
      objectifs: this.objectifs,
      publicCible: this.publicCible,
      niveau: this.niveau,
      ton: this.ton,
      pdfUrl: this.pdfUrl,
      modules: this.modules,
      modulesGestion: this.modulesGestion,
      documentSelectionPeutExtraire: this.documentSelectionPeutExtraire,
      documentSourceOffice: this.documentSourceOffice,
      modeLienGed: this.modeCreation === 'ged',
      processusEstProduction: this.processusEstProduction,
      processusEstAdministration: this.processusEstAdministration,
    };
    const validationErreur = this.creationCoursCoordinator.verifierAvantSauvegarde(contexte);

    if (validationErreur) {
      this.actionApresSauvegarde = undefined;
      this.erreurSauvegarde = validationErreur;
      return;
    }

    const structure = contexte.modulesGestion.length ? contexte.modulesGestion : contexte.modules;
    const elementsVides = this.documentSourceOffice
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
      )
      .subscribe({
        next: (resultat) => {
          this.coursEnregistreId = resultat.cours.id;
          if (resultat.documentTeleverse === 'docx') {
            this.pdfUrl = resultat.cours.pdf_url ?? '';
            this.docxLocalEnregistre = true;
            this.modeEditionModulesPdf = false;
            this.modeEditionDocx = true;
            this.modeWorkspaceInitial = 'editeur';
          } else if (resultat.documentTeleverse === 'pdf') {
            this.pdfUrl = resultat.cours.pdf_url ?? '';
            this.pdfLocalEnregistre = true;
            this.modeEditionModulesPdf = true;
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
          this.terminerSauvegardeCours(resultat);
          if (resultat.documentTeleverse === 'pdf' || resultat.documentTeleverse === 'docx') {
            this.ouvrirPremierModuleDansEditeur();
          }

          const action = this.actionApresSauvegarde;
          this.actionApresSauvegarde = undefined;
          action?.();
        },
        error: (error: unknown) => {
          console.error('Erreur lors de la sauvegarde du cours:', error);
          this.actionApresSauvegarde = undefined;
          if (error instanceof CreationCoursCoordinatorError && error.courseId) {
            this.coursEnregistreId = error.courseId;
          }
          this.sauvegardeEnCours = false;
          this.erreurSauvegarde = this.messageErreur(
            error,
            'Erreur lors de la sauvegarde du cours. Veuillez réessayer.',
          );
        },
      });
  }

  get documentSourceOffice(): boolean {
    const source = this.documentSelection?.name ?? this.pdfUrl;
    return /\.(pptx|xlsx)(?:$|[?#])/i.test(source);
  }

  private async chargerContenuPptx(document: File): Promise<void> {
    try {
      const contenu = await document.arrayBuffer();
      if (this.documentSelection !== document) return;
      this.contenuPptxGed = contenu;
      this.changeDetectorRef.markForCheck();
    } catch (error) {
      console.error('Erreur lors du chargement de l’aperçu PowerPoint :', error);
      this.erreurSauvegarde = 'Impossible de préparer l’aperçu PowerPoint.';
      this.changeDetectorRef.markForCheck();
    }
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
    this.modules = this.lierIdentitesSource(
      this.lierIdentitesSource(modules, this.modules),
      this.modulesTableDesMatieres,
    );
    this.modulesGestion = this.lierIdentitesSource(
      this.lierIdentitesSource(modulesGestion, this.modulesGestion),
      this.modulesTableDesMatieres,
    );
    this.coursEnregistreId = cours.id;
    const modulesSelectionnes = this.modeEditionDocx ? this.modulesGestion : this.modules;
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
        return 'Le cours est enregistré, mais le fichier DOCX n’a pas pu être sauvegardé.';
      }
      if (error.documentType === 'pdf') {
        return 'Le cours est enregistré, mais le PDF n’a pas pu être sauvegardé.';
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
          : 'Impossible d’insérer les pages dans le contenu du cours.';
    } finally {
      this.chargementExtrait = false;
      this.changeDetectorRef.markForCheck();
    }
  }
}
