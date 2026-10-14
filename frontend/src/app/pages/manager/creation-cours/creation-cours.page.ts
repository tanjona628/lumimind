import { Component, HostListener, Input, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { CourseMetadata } from '../../../core/models/cours.model';
import { PlpfSelectComponent } from '../components/plpf-select/plpf-select.component';
import { ArborescenceComponent } from './components/arborescence/arborescence.component';
import { EditeurComponent } from './components/editeur/editeur.component';
import { LeconCours, ModuleCours } from './creation-cours.models';
import { ArborescenceService } from './services/arborescence.service';
import { CoursSavingService } from './services/cours-saving.service';
import {
  ApiService,
  CourseCreate,
  ParametrageOption,
} from '../../../services/api/api.services';

@Component({
  selector: 'app-creation-cours',
  standalone: true,
  imports: [FormsModule, ArborescenceComponent, EditeurComponent, PlpfSelectComponent],
  templateUrl: './creation-cours.page.html',
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        height: 100%;
      }

      .course-layout {
        grid-template-columns: minmax(0, 1fr);
      }

      .resize-handle {
        display: none;
      }

      @media (min-width: 1024px) {
        .course-layout {
          grid-template-columns: var(--arborescence-width, 300px) 8px minmax(0, 1fr);
        }

        .resize-handle {
          display: flex;
          align-items: stretch;
          justify-content: center;
          width: 8px;
          padding: 0;
          border: 0;
          border-radius: 0;
          background: transparent;
          cursor: col-resize;
          touch-action: none;
        }

        .resize-handle span {
          width: 2px;
          background: #dfe9e1;
        }

        .resize-handle:hover span,
        .resize-handle:focus-visible span {
          background: #2e6d4d;
        }
      }
    `,
  ],
})
export class CreationCoursPage implements OnInit {
  @ViewChild(EditeurComponent) private editeurCours?: EditeurComponent;
  @Input() classificationPlpf = { processus: '', ligne: '', plan: '', fonction: '' };
  @Input() classificationIds = { processus: '', ligne: '', plan: '', fonction: '' };
  @Input() assignationIdsInitial: string[] = [];
  @Input() metadonnees: CourseMetadata | null = null;
  @Input() courseId: string | null = null;
  titre = '';
  description = '';
  objectifs = '';
  publicCible = '';
  niveau = 'Intermédiaire';
  ton = 'Pédagogique';
  demandeIa = 'Construis une progression pratique avec des exemples terrain, une vérification des acquis à la fin de chaque module et un niveau adapté aux opérateurs débutants.';
  selectionCode = '';
  arborescenceGeneree = false;
  documentSelection: File | null = null;
  pdfUrl = '';
  pdfOuvert = false;
  pdfUrlSecurisee: SafeResourceUrl | null = null;
  erreurPdf = '';
  editorOuvert = false;
  iaOuvert = false;
  processus = '';
  ligneProduction = '';
  plan = '';
  fonction = '';
  processusOptions: ParametrageOption[] = [];
  lignesProduction: ParametrageOption[] = [];
  plans: ParametrageOption[] = [];
  fonctions: ParametrageOption[] = [];
  assignationIds: string[] = [];
  chargementPlpf: 'processus' | 'ligne' | 'plan' | 'fonction' | null = null;
  sauvegardeEnCours = false;
  coursEnregistreId: string | null = null;
  erreurSauvegarde = '';
  arborescenceValidee = false;
  largeurArborescence = 300;
  private redimensionnementActif = false;
  private positionInitiale = 0;
  private largeurInitiale = 300;

  constructor(
    private readonly api: ApiService,
    private readonly arborescenceService: ArborescenceService,
    private readonly coursSavingService: CoursSavingService,
    private readonly sanitizer: DomSanitizer,
  ) {
    this.chargementPlpf = 'processus';
    this.api.getProcessus().subscribe({
      next: (options) => (this.processusOptions = options),
      complete: () => (this.chargementPlpf = null),
    });
  }

  commencerRedimensionnement(event: PointerEvent): void {
    if (window.innerWidth < 1024) {
      return;
    }
    event.preventDefault();
    this.redimensionnementActif = true;
    this.positionInitiale = event.clientX;
    this.largeurInitiale = this.largeurArborescence;
  }

  redimensionnerAuClavier(event: KeyboardEvent): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }
    event.preventDefault();
    this.largeurArborescence = Math.min(
      560,
      Math.max(220, this.largeurArborescence + (event.key === 'ArrowRight' ? 16 : -16)),
    );
  }

  @HostListener('document:pointermove', ['$event'])
  suivreRedimensionnement(event: PointerEvent): void {
    if (!this.redimensionnementActif) {
      return;
    }
    this.largeurArborescence = Math.min(
      560,
      Math.max(220, this.largeurInitiale + event.clientX - this.positionInitiale),
    );
  }

  @HostListener('document:pointerup')
  terminerRedimensionnement(): void {
    this.redimensionnementActif = false;
  }

  ngOnInit(): void {
    this.assignationIds = [...this.assignationIdsInitial];

    if (this.metadonnees) {
      this.titre = this.metadonnees.titre;
      this.description = this.metadonnees.description;
      this.objectifs = this.metadonnees.objectifs;
      this.publicCible = this.metadonnees.public_cible;
    }

    if (this.courseId) {
      this.chargerCoursExistant(this.courseId);
    }

    this.processus = this.classificationIds.processus;
    this.ligneProduction = this.classificationIds.ligne;
    this.plan = this.classificationIds.plan;
    this.fonction = this.classificationIds.fonction;

    if (!this.processus || !this.processusEstProduction) {
      return;
    }

    this.chargementPlpf = 'ligne';
    this.api.getLignesProduction(this.processus).subscribe({
      next: (options) => {
        this.lignesProduction = options;
        if (this.ligneProduction) {
          this.chargerPlansSelectionnes();
        } else {
          this.chargementPlpf = null;
        }
      },
      error: () => (this.chargementPlpf = null),
    });
  }

  private chargerPlansSelectionnes(): void {
    this.chargementPlpf = 'plan';
    this.api.getPlans(this.ligneProduction).subscribe({
      next: (options) => {
        this.plans = options;
        if (this.plan) {
          this.chargerFonctionsSelectionnees();
        } else {
          this.chargementPlpf = null;
        }
      },
      error: () => (this.chargementPlpf = null),
    });
  }

  private chargerFonctionsSelectionnees(): void {
    this.chargementPlpf = 'fonction';
    this.api.getFonctions(this.plan).subscribe({
      next: (options) => (this.fonctions = options),
      error: () => (this.chargementPlpf = null),
      complete: () => (this.chargementPlpf = null),
    });
  }

  private chargerCoursExistant(courseId: string): void {
    this.api.getCourse(courseId).subscribe({
      next: (course) => {
        this.coursEnregistreId = course.id;
        this.titre = course.titre;
        this.description = course.description ?? '';
        this.objectifs = course.objectifs ?? '';
        this.publicCible = course.public_cible ?? '';
        this.niveau = course.niveau ?? this.niveau;
        this.ton = course.ton ?? this.ton;
        this.processus = course.processus_id;
        this.ligneProduction = course.ligne_id ?? '';
        this.plan = course.plan_id ?? '';
        this.fonction = course.fonction_id ?? '';
        this.pdfUrl = course.pdf_url ?? '';
        this.assignationIds = course.assignations?.map((assignee) => assignee.id) ??
          (course.assignation_id ? [course.assignation_id] : []);
        this.modules = (course.modules ?? []).map((module, moduleIndex) => ({
          code: String(moduleIndex + 1).padStart(2, '0'),
          titre: module.titre,
          lecons: module.lecons.map((lecon, leconIndex) => ({
            id: lecon.id,
            code: `${String(moduleIndex + 1).padStart(2, '0')}.${leconIndex + 1}`,
            titre: lecon.titre,
            complete: Boolean(lecon.contenu_texte?.trim()),
            contenu: lecon.contenu_texte ?? '',
          })),
        }));
        this.selectionCode = this.modules.flatMap((module) => module.lecons)[0]?.code ?? '';
        if (this.pdfUrl) {
          this.ouvrirPdfCours();
        } else {
          this.editorOuvert = true;
          this.pdfOuvert = false;
        }
        this.iaOuvert = false;
      },
      error: (error) => {
        console.error('Erreur lors du chargement du cours existant:', error);
        this.erreurSauvegarde = error.error?.detail ?? 'Impossible de charger le cours sélectionné.';
      },
    });
  }

  choisirProcessus(): void {
    this.ligneProduction = '';
    this.plan = '';
    this.fonction = '';
    this.lignesProduction = [];
    this.plans = [];
    this.fonctions = [];
    if (this.processus) {
      this.chargementPlpf = 'ligne';
      this.api.getLignesProduction(this.processus).subscribe({
        next: (options) => (this.lignesProduction = options),
        complete: () => (this.chargementPlpf = null),
      });
    }
  }

  onLigneChange(ligneId: string): void {
    this.ligneProduction = ligneId;
    this.choisirLigne();
  }

  onPlanChange(planId: string): void {
    this.plan = planId;
    this.choisirPlan();
  }

  onFonctionChange(fonctionId: string): void {
    this.fonction = fonctionId;
  }

  choisirLigne(): void {
    this.plan = '';
    this.fonction = '';
    this.plans = [];
    this.fonctions = [];
    if (this.ligneProduction) {
      this.chargementPlpf = 'plan';
      this.api.getPlans(this.ligneProduction).subscribe({
        next: (options) => (this.plans = options),
        complete: () => (this.chargementPlpf = null),
      });
    }
  }

  choisirPlan(): void {
    this.fonction = '';
    this.fonctions = [];
    if (this.plan) {
      this.chargementPlpf = 'fonction';
      this.api.getFonctions(this.plan).subscribe({
        next: (options) => (this.fonctions = options),
        complete: () => (this.chargementPlpf = null),
      });
    }
  }

  get processusSelectionne(): ParametrageOption | undefined {
    return this.processusOptions.find((option) => String(option.id) === this.processus);
  }

  get ligneSelectionnee(): ParametrageOption | undefined {
    return this.lignesProduction.find((option) => String(option.id) === this.ligneProduction);
  }

  get planSelectionne(): ParametrageOption | undefined {
    return this.plans.find((option) => String(option.id) === this.plan);
  }

  get fonctionSelectionnee(): ParametrageOption | undefined {
    return this.fonctions.find((option) => String(option.id) === this.fonction);
  }

  get processusEstProduction(): boolean {
    return this.classificationPlpf.processus.trim().toLocaleLowerCase('fr') === 'production';
  }

  modules: ModuleCours[] = [];

  ajouterModule(): void {
    const ordre = this.modules.length + 1;
    this.modules = this.arborescenceService.ajouterModule(this.modules, ordre);
    this.arborescenceValidee = false;
  }

  ajouterLecon(moduleCode: string): void {
    const module = this.modules.find((item) => item.code === moduleCode);
    if (!module) {
      return;
    }

    this.modules = this.arborescenceService.ajouterLecon(this.modules, moduleCode);
    this.selectionCode = this.arborescenceService.premiereLecon(this.modules, moduleCode);
    this.editorOuvert = true;
    this.iaOuvert = false;
    this.arborescenceValidee = false;
  }

  supprimerModule(moduleCode: string): void {
    this.modules = this.arborescenceService.supprimerModule(
      this.modules,
      moduleCode,
      this.selectionCode,
    );
    this.selectionCode = this.arborescenceService.premiereLecon(this.modules);
    this.arborescenceValidee = false;
    this.erreurSauvegarde = '';
  }

  supprimerLecon(selection: { moduleCode: string; leconCode: string }): void {
    const resultat = this.arborescenceService.supprimerLecon(
      this.modules,
      selection.moduleCode,
      selection.leconCode,
      this.selectionCode,
    );

    this.modules = resultat.modules;
    this.selectionCode = resultat.selectionCode;
    this.arborescenceValidee = false;
    this.erreurSauvegarde = '';
  }

  ouvrirEditeur(): void {
    this.editorOuvert = true;
    this.pdfOuvert = false;
    this.iaOuvert = false;
  }

  get peutOuvrirPdf(): boolean {
    try {
      const parsed = new URL(this.pdfUrl.trim());
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  ouvrirPdfCours(): void {
    const url = this.pdfUrl.trim();
    if (!this.peutOuvrirPdf) {
      this.erreurPdf = 'Saisissez un lien PDF commençant par http:// ou https://.';
      return;
    }

    this.pdfUrl = url;
    this.pdfUrlSecurisee = this.sanitizer.bypassSecurityTrustResourceUrl(url);
    this.erreurPdf = '';
    this.pdfOuvert = true;
    this.editorOuvert = false;
    this.iaOuvert = false;
  }

  ouvrirInterfaceIa(): void {
    this.iaOuvert = true;
    this.editorOuvert = false;
    this.pdfOuvert = false;
  }

  onDocumentSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (!file) {
      return;
    }

    this.documentSelection = file;
    this.editorOuvert = false;
    this.iaOuvert = false;
    console.log('Document sélectionné dans le projet :', file.name, file.type || 'Type non détecté');
  }

  get sourceSelectionnee(): boolean {
    return !!this.documentSelection;
  }

  get documentSelectionNom(): string {
    return this.documentSelection?.name ?? 'Aucun document';
  }

  get leconSelectionnee(): LeconCours | undefined {
    return this.modules
      .flatMap((module) => module.lecons)
      .find((lecon) => lecon.code === this.selectionCode);
  }
  get nombreLecons(): number {
    return this.modules.reduce((total, module) => total + module.lecons.length, 0);
  }

  get nombreLeconsCompletes(): number {
    return this.modules.reduce(
      (total, module) => total + module.lecons.filter((lecon) => lecon.complete).length,
      0,
    );
  }

  selectionnerLecon(code: string): void {
    this.selectionCode = code;
    this.editorOuvert = true;
    this.iaOuvert = false;
  }

  selectionnerLeconDepuisApercu(code: string): void {
    this.selectionCode = code;
  }
  mettreAJourTitre(element: { type: 'module' | 'lecon'; code: string; titre: string }): void {
    this.arborescenceValidee = false;
    this.modules = this.arborescenceService.mettreAJourTitre(this.modules, element);
  }

  validerArborescence(): void {
    this.arborescenceValidee = true;
    this.erreurSauvegarde = '';
  }
  mettreAJourContenu(contenu: string): void {
    const lecon = this.leconSelectionnee;
    if (lecon) {
      lecon.contenu = contenu;
      lecon.complete = !!contenu.trim();
    }
  }
  genererLecon(): void {
    const lecon = this.leconSelectionnee;
    if (lecon) {
      lecon.contenu = '<p>Contenu généré à partir des sources sélectionnées.</p><p>Relisez et ajustez cette leçon avant validation N1.</p>';
      lecon.complete = true;
    }
  }
  // Integration with backend course API
  sauvegarderCours(): void {
    if (!this.processus || (this.processusEstProduction && (!this.ligneProduction || !this.plan || !this.fonction))) {
      alert('Veuillez compléter les paramètres PLPF requis avant de sauvegarder.');
      return;
    }

    if (!this.titre.trim()) {
      this.erreurSauvegarde = 'Le titre du cours est obligatoire.';
      return;
    }

    if (
      (this.modules.length > 0 && this.modules.some(
        (module) =>
          !module.titre.trim() ||
          !module.lecons.length ||
          module.lecons.some((lecon) => !lecon.titre.trim() || !lecon.contenu.trim()),
      )) ||
      (this.modules.length === 0 && !this.pdfUrl.trim())
    ) {
      this.erreurSauvegarde =
        'Ajoutez un PDF ou complétez les leçons avant l’enregistrement.';
      return;
    }

    this.sauvegardeEnCours = true;
    this.erreurSauvegarde = '';

    const courseData: CourseCreate = {
      processus_id: this.processus,
      ligne_id: this.ligneProduction || null,
      plan_id: this.plan || null,
      fonction_id: this.fonction || null,
      assignation_ids: this.assignationIds,
      assignation_id: this.assignationIds[0] ?? null,
      titre: this.titre,
      description: this.description || this.objectifs,
      objectifs: this.objectifs,
      public_cible: this.publicCible,
      niveau: this.niveau,
      ton: this.ton,
      pdf_url: this.pdfUrl.trim() || null,
      modules: this.modules.map((module, moduleIndex) => ({
        titre: module.titre.trim(),
        ordre: moduleIndex + 1,
        lecons: module.lecons.map((lecon) => ({
          titre: lecon.titre.trim(),
          contenu_texte: lecon.contenu,
          duree_estimee: 15,
        })),
      })),
    };

    if (!this.coursEnregistreId) {
      this.coursSavingService.sauvegarder(courseData, this.modules).subscribe({
        next: ({ cours }) => {
          this.modules = (cours.modules ?? []).map((module) => {
            const codeModule = String(module.ordre).padStart(2, '0');
            return {
              code: codeModule,
              titre: module.titre,
              lecons: module.lecons.map((lecon) => ({
                id: lecon.id,
                code: `${codeModule}.${lecon.ordre}`,
                titre: lecon.titre,
                complete: Boolean(lecon.contenu_texte?.trim()),
                contenu: lecon.contenu_texte ?? '',
              })),
            };
          });
          this.coursEnregistreId = cours.id;
          this.selectionCode = this.modules.flatMap((module) => module.lecons)[0]?.code ?? '';
          this.sauvegardeEnCours = false;
          this.editeurCours?.afficherApercu();
        },
        error: (error) => {
          console.error('Erreur lors de la sauvegarde du cours:', error);
          this.sauvegardeEnCours = false;
          this.erreurSauvegarde = error.error?.detail ?? 'Erreur lors de la sauvegarde du cours. Veuillez réessayer.';
        },
      });
      return;
    }

    this.coursSavingService.sauvegarder(courseData, this.modules, this.coursEnregistreId).subscribe({
      next: ({ cours }) => {
        this.modules = (cours.modules ?? []).map((module) => {
          const codeModule = String(module.ordre).padStart(2, '0');
          return {
            code: codeModule,
            titre: module.titre,
            lecons: module.lecons.map((lecon) => ({
              id: lecon.id,
              code: `${codeModule}.${lecon.ordre}`,
              titre: lecon.titre,
              complete: Boolean(lecon.contenu_texte?.trim()),
              contenu: lecon.contenu_texte ?? '',
            })),
          };
        });
        this.coursEnregistreId = cours.id;
        this.selectionCode = this.modules.flatMap((module) => module.lecons)[0]?.code ?? '';
        this.sauvegardeEnCours = false;
        this.editeurCours?.afficherApercu();
      },
      error: (error) => {
        console.error('Erreur lors de la sauvegarde du cours:', error);
        this.sauvegardeEnCours = false;
        this.erreurSauvegarde = error.error?.detail ?? 'Erreur lors de la sauvegarde du cours. Veuillez réessayer.';
      },
    });
  }
}
