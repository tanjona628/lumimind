import { ChangeDetectorRef, Component, Input, OnDestroy, OnInit } from '@angular/core';
import { SafeResourceUrl } from '@angular/platform-browser';
import { CourseMetadata } from '../../../core/models/cours.model';
import { ChangementArborescence } from './components/arborescence/arborescence.component';
import { CreationCoursWorkspaceComponent, VueWorkspaceCours } from './components/creation-cours-workspace/creation-cours-workspace.component';
import {
  LeconCours,
  ModuleCours,
  RognagePdfValide,
  TexteExtraitPdf,
  leconsTerminales,
} from './creation-cours.models';
import { ArborescenceService } from './services/arborescence.service';
import { CreationCoursHelpersService } from './services/creation-cours-helpers.service';
import {
  CoursCoordonne,
  CreationCoursCoordinatorError,
  CreationCoursCoordinatorService,
} from './services/creation-cours-coordinator.service';
import { CreationCoursPdfPreviewService } from './services/creation-cours-pdf-preview.service';
import { CreationCoursPdfViewerService } from './services/creation-cours-pdf-viewer.service';
import { CreationCoursPdfWorkflowService } from './services/creation-cours-pdf-workflow.service';
import { CreationCoursSauvegardeContext } from './services/creation-cours-persistence.service';

@Component({
  selector: 'app-creation-cours',
  standalone: true,
  imports: [
    CreationCoursWorkspaceComponent,
  ],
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
  demandeIa = 'Construis une progression pratique avec des exemples terrain, une vérification des acquis à la fin de chaque module et un niveau adapté aux opérateurs débutants.';
  selectionCode = '';
  arborescenceGeneree = false;
  documentSelection: File | null = null;
  private pdfLocalEnregistre = false;
  private docxLocalEnregistre = false;
  peutRemplacerArborescence = true;
  documentApercu: File | null = null;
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
  afficherConfirmationSuppression = false;
  elementsSansContenu: string[] = [];
  coursEnregistreId: string | null = null;
  erreurSauvegarde = '';
  arborescenceValidee = false;

  ngOnDestroy(): void {
    this.creationCoursPdfPreviewService.invaliderApercus();
    this.creationCoursPdfViewerService.liberer();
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
        this.docxLocalEnregistre = documentSource !== null;
        this.assignationIds = course.assignation_ids ??
          course.assignations?.map((assignee) => assignee.id) ??
          (course.assignation_id ? [course.assignation_id] : []);
        this.assignationGroupIds = course.assignation_groupe_ids ?? [];
        this.assignerTousUtilisateurs = course.assigner_tous_utilisateurs ?? false;
        this.assignationExclueIds = course.assignation_exclue_ids ?? [];
        this.modulesGestion = modulesGestion;
        this.modules = modules;
        this.selectionCode = this.arborescenceService.premiereLecon(this.modules);
        if (course.docx_url) {
          this.modeEditionModulesPdf = false;
          this.modeEditionDocx = true;
          this.modeWorkspaceInitial = 'editeur';
          const leconAvecContenu = modulesGestion
            .flatMap((module) => leconsTerminales(module.lecons))
            .find((lecon) => !!lecon.contenu.trim());
          this.selectionCode = leconAvecContenu?.code
            ?? this.arborescenceService.premiereLecon(modulesGestion);
        } else if (/^\/api\/courses\/[0-9a-f-]{36}\/pdf$/i.test(this.pdfUrl)) {
          this.modeEditionModulesPdf = true;
          this.modeEditionDocx = false;
          this.modeWorkspaceInitial = 'editeur';
          const premierModule = this.modulesGestion[0] ?? this.modules[0];
          const leconAvecContenu = this.modulesGestion
            .flatMap((module) => leconsTerminales(module.lecons))
            .find((lecon) => !!lecon.contenu.trim());
          this.selectionCode = leconAvecContenu?.code ?? premierModule?.code ?? '';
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
        this.erreurSauvegarde = this.messageErreur(error, 'Impossible de charger le cours sélectionné.');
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


  recevoirChangementArborescence(changement: ChangementArborescence): void {
    this.modules = changement.modules;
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

  recevoirPdfUrl(pdfUrl: string): void {
    if (this.pdfUrl !== pdfUrl) {
      this.pdfUrl = pdfUrl;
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
    this.peutRemplacerArborescence = true;
    this.modeEditionDocx = false;
    this.modeEditionModulesPdf = false;
    this.modeWorkspaceInitial = 'source';
    this.creationCoursPdfPreviewService.invaliderApercus();
    this.pdfLocalEnregistre = false;
    this.docxLocalEnregistre = false;
    this.documentApercu = null;
    this.erreurSauvegarde = '';
    this.changeDetectorRef.markForCheck();
  }

  importerPlanPdfDansArborescence(modulesExtraits: ModuleCours[]): void {
    if (!modulesExtraits.length) return;
    this.modules = modulesExtraits;
    this.modulesGestion = [];
    this.selectionCode = this.arborescenceService.premiereLecon(this.modules);
    this.arborescenceValidee = false;
    this.erreurSauvegarde = '';
    this.peutRemplacerArborescence = false;
    this.modeEditionModulesPdf = false;
    this.modeEditionDocx = false;
    this.modeWorkspaceInitial = 'source';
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

  get documentSelectionPeutExtraire(): boolean {
    return this.documentSelectionEstPdf || this.documentSelectionEstDocx;
  }

  get peutRognerPdf(): boolean {
    return this.documentSelectionEstPdf || /^\/api\/courses\/[0-9a-f-]{36}\/pdf$/i.test(this.pdfUrl);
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
    this.modulesGestion = modules;
    const codesDisponibles = new Set([
      ...modules.map((module) => module.code),
      ...this.arborescenceService.aplatirLecons(
        modules.flatMap((module) => module.lecons),
      ).map((lecon) => lecon.code),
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
        this.selectionCode = feuilles.find((lecon) => !!lecon.contenu.trim())?.code
          ?? feuilles[0]?.code
          ?? this.selectionCode;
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
      const fichier = this.fichierSourceExtrait ?? await this.creationCoursPdfPreviewService.obtenirFichierPdf(
        fichierLocal,
        this.pdfUrl,
      );
      if (!fichier) {
        throw new Error('Importez le PDF avant de lancer le rognage.');
      }
      const modulesCibles = this.modulesGestion.length ? this.modulesGestion : this.modules;
      if (!this.arborescenceService.contientElement(modulesCibles, this.selectionCode)) {
        this.selectionCode = this.arborescenceService.premiereLecon(modulesCibles);
      }
      this.fichierSourceExtrait = fichier;
    } catch (error) {
      this.erreurSauvegarde = error instanceof Error
        ? error.message
        : 'Impossible de charger le PDF pour le rognage.';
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
    this.modules = changement.modules;
    this.modulesGestion = changement.modulesGestion;
  }
  genererLecon(): void {
    const lecon = this.leconSelectionnee;
    if (lecon) {
      lecon.contenu = '<p>Contenu généré à partir des sources sélectionnées.</p><p>Relisez et ajustez cette leçon avant validation N1.</p>';
      lecon.complete = true;
    }
  }
  sauvegarderCours(confirmerSuppression = false): void {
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
      processusEstProduction: this.processusEstProduction,
      processusEstAdministration: this.processusEstAdministration,
    };
    const validationErreur = this.creationCoursCoordinator.verifierAvantSauvegarde(contexte);

    if (validationErreur) {
      this.erreurSauvegarde = validationErreur;
      return;
    }

    const structure = contexte.modulesGestion.length ? contexte.modulesGestion : contexte.modules;
    const elementsVides = this.creationCoursCoordinator.analyserStructure(structure).elementsSupprimes;
    if (elementsVides.length && !confirmerSuppression) {
      this.elementsSansContenu = elementsVides;
      this.afficherConfirmationSuppression = true;
      return;
    }

    this.afficherConfirmationSuppression = false;
    this.sauvegardeEnCours = true;
    this.erreurSauvegarde = '';

    this.creationCoursCoordinator.sauvegarderCours(
      contexte,
      this.creationCoursHelpers,
      this.coursEnregistreId,
      this.documentSelection,
      this.pdfLocalEnregistre,
      this.docxLocalEnregistre,
    ).subscribe({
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
        }
        this.terminerSauvegardeCours(resultat);
        if (resultat.documentTeleverse) {
          this.ouvrirPremierModuleDansEditeur();
        }
      },
      error: (error: unknown) => {
        console.error('Erreur lors de la sauvegarde du cours:', error);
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

  confirmerSuppressionEtSauvegarder(): void {
    this.afficherConfirmationSuppression = false;
    this.sauvegarderCours(true);
  }

  private terminerSauvegardeCours({ cours, modules, modulesGestion }: CoursCoordonne): void {
    const selectionCode = this.selectionCode;
    this.modulesGestion = modulesGestion;
    this.modules = modules;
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
      this.selectionCode = lecons.find((lecon) => !!lecon.contenu.trim())?.code
        ?? lecons[0]?.code
        ?? '';
      return;
    }

    const modules = this.modulesGestion.length ? this.modulesGestion : this.modules;
    const leconSelectionneeAvecContenu = this.arborescenceService
      .aplatirLecons(modules.flatMap((module) => module.lecons))
      .some((lecon) => lecon.code === this.selectionCode && lecon.contenu.trim());
    if (leconSelectionneeAvecContenu) return;

    const premierModule = modules.find((module) => module.code === this.selectionCode) ?? modules[0];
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

  get ciblesRognage(): { code: string; titre: string }[] {
    return this.modulesGestion.flatMap((module) => [
      { code: module.code, titre: module.titre },
      ...this.arborescenceService.aplatirLecons(module.lecons)
        .map((lecon) => ({ code: lecon.code, titre: lecon.titre })),
    ]);
  }

  mettreAJourPlagePagesPdf(plage: {
    cibleCode: string;
    pageDebut: number;
    pageFin: number;
  }): void {
    const mettreAJour = (modules: ModuleCours[]): ModuleCours[] =>
      modules.map((module) => ({
        ...module,
        ...(module.code === plage.cibleCode
          ? { pagePdf: plage.pageDebut || undefined, pagePdfFin: plage.pageFin || undefined }
          : {}),
        lecons: this.mettreAJourPlageLecons(module.lecons, plage),
      }));

    if (this.modulesGestion.length) {
      this.modulesGestion = mettreAJour(this.modulesGestion);
    } else {
      this.modules = mettreAJour(this.modules);
    }
  }

  private mettreAJourPlageLecons(
    lecons: LeconCours[],
    plage: { cibleCode: string; pageDebut: number; pageFin: number },
  ): LeconCours[] {
    return lecons.map((lecon) => ({
      ...lecon,
      ...(lecon.code === plage.cibleCode
        ? { pagePdf: plage.pageDebut || undefined, pagePdfFin: plage.pageFin || undefined }
        : {}),
      sousChapitres: this.mettreAJourPlageLecons(lecon.sousChapitres ?? [], plage),
    }));
  }

  ajouterRognagePdf(rognage: RognagePdfValide): void {
    this.rognagesPdf = [...this.rognagesPdf, rognage];
    this.selectionCode = rognage.cibleCode;
  }

  integrerTexteExtraitPdf(extrait: TexteExtraitPdf): void {
    try {
      this.modulesGestion = this.creationCoursPdfWorkflowService.ajouterTexteExtrait(
        this.modulesGestion.length ? this.modulesGestion : this.modules,
        extrait,
      );
      this.selectionCode = extrait.cibleCode;
      const pagesIgnorees = extrait.pageFin - extrait.pageDebut + 1 - extrait.pages.length;
      this.messageExtractionPdf = `Texte extrait de ${extrait.pages.length} page(s) et ajouté à « ${
        this.elementRognageSelectionne?.titre ?? 'la structure validée'
      } ».${pagesIgnorees > 0 ? ` ${pagesIgnorees} page(s) sans texte sélectionnable ignorée(s).` : ''} Enregistrez le cours pour conserver le contenu.`;
      this.erreurSauvegarde = '';
    } catch (error) {
      this.erreurSauvegarde = error instanceof Error
        ? error.message
        : 'Impossible d’ajouter le texte extrait à la structure validée.';
    }
  }

  supprimerRognagePdf(id: string): void {
    this.rognagesPdf = this.rognagesPdf.filter((rognage) => rognage.id !== id || rognage.integre);
  }

  async finaliserRognagesPdf(): Promise<void> {
    const fichierSource = this.fichierSourceExtrait;
    if (!fichierSource || this.chargementExtrait || this.sauvegardeEnCours) return;

    this.chargementExtrait = true;
    this.erreurSauvegarde = '';
    try {
      const resultat = this.creationCoursPdfWorkflowService.finaliserRognages(
        this.modulesGestion.length ? this.modulesGestion : this.modules,
        this.rognagesPdf.filter((rognage) => !rognage.integre),
      );
      const modulesAvecRognages = resultat.modules;
      this.modules = modulesAvecRognages;
      this.modulesGestion = modulesAvecRognages;
      this.rognagesPdf = this.rognagesPdf.map((rognage) => ({ ...rognage, integre: true }));
      if (resultat.selectionCode) this.selectionCode = resultat.selectionCode;

      this.modeEditionModulesPdf = true;
      this.sauvegarderCours();
    } catch (error) {
      this.erreurSauvegarde = error instanceof Error
        ? error.message
        : 'Impossible d’insérer les rognages dans le contenu du cours.';
    } finally {
      this.chargementExtrait = false;
      this.changeDetectorRef.markForCheck();
    }
  }

}
