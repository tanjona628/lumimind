import { Component, HostListener, Input, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CourseMetadata } from '../../../core/models/cours.model';
import { ArborescenceComponent } from './components/arborescence/arborescence.component';
import { EditeurComponent } from './components/editeur/editeur.component';
import { LeconCours, ModuleCours } from './creation-cours.models';
import {
  ApiService,
  Course,
  CourseCreate,
  GedDocument,
  ParametrageOption,
} from '../../../services/api/api.services';

@Component({
  selector: 'app-creation-cours',
  standalone: true,
  imports: [FormsModule, ArborescenceComponent, EditeurComponent],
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
  sourceAjout: 'local' | 'ged' | 'cours' = 'local';
  documentsInternes: GedDocument[] = [];
  coursExistants: Course[] = [];
  documentInterneSelectionne: GedDocument | null = null;
  coursSourceSelectionne: Course | null = null;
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
  chargementPlpf: 'processus' | 'ligne' | 'plan' | 'fonction' | null = null;
  sauvegardeEnCours = false;
  coursEnregistreId: string | null = null;
  erreurSauvegarde = '';
  arborescenceValidee = false;
  largeurArborescence = 300;
  private redimensionnementActif = false;
  private positionInitiale = 0;
  private largeurInitiale = 300;

  constructor(private readonly api: ApiService) {
    this.chargementPlpf = 'processus';
    this.api.getProcessus().subscribe({
      next: (options) => (this.processusOptions = options),
      complete: () => (this.chargementPlpf = null),
    });
    this.api.getDocumentsGed().subscribe({ next: (documents) => (this.documentsInternes = documents) });
    this.api.getCourses().subscribe({ next: (courses) => (this.coursExistants = courses) });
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
        this.modules = (course.modules ?? []).map((module, moduleIndex) => ({
          code: String(moduleIndex + 1).padStart(2, '0'),
          titre: module.titre,
          lecons: module.lecons.map((lecon, leconIndex) => ({
            code: `${String(moduleIndex + 1).padStart(2, '0')}.${leconIndex + 1}`,
            titre: lecon.titre,
            complete: Boolean(lecon.contenu_texte?.trim()),
            contenu: lecon.contenu_texte ?? '',
          })),
        }));
        this.selectionCode = this.modules.flatMap((module) => module.lecons)[0]?.code ?? '';
        this.editorOuvert = true;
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
    const ordre = Math.max(0, ...this.modules.map((module) => Number(module.code) || 0)) + 1;
    this.modules = [
      ...this.modules,
      { code: String(ordre).padStart(2, '0'), titre: `Module ${ordre}`, lecons: [] },
    ];
    this.arborescenceValidee = false;
  }

  ajouterLecon(moduleCode: string): void {
    const module = this.modules.find((item) => item.code === moduleCode);
    if (!module) {
      return;
    }

    const ordre =
      Math.max(
        0,
        ...module.lecons.map((lecon) => Number(lecon.code.split('.').pop()) || 0),
      ) + 1;
    const lecon: LeconCours = {
      code: `${module.code}.${ordre}`,
      titre: `Leçon ${ordre}`,
      complete: false,
      contenu: '',
    };
    module.lecons = [...module.lecons, lecon];
    this.selectionCode = lecon.code;
    this.editorOuvert = true;
    this.iaOuvert = false;
    this.arborescenceValidee = false;
  }

  supprimerModule(moduleCode: string): void {
    const module = this.modules.find((item) => item.code === moduleCode);
    if (!module) {
      return;
    }

    this.modules = this.modules.filter((item) => item.code !== moduleCode);
    this.selectionCode = this.modules.flatMap((item) => item.lecons)[0]?.code ?? '';
    this.arborescenceValidee = false;
    this.erreurSauvegarde = '';
  }

  supprimerLecon(selection: { moduleCode: string; leconCode: string }): void {
    const module = this.modules.find((item) => item.code === selection.moduleCode);
    const lecon = module?.lecons.find((item) => item.code === selection.leconCode);
    if (!module || !lecon) {
      return;
    }

    module.lecons = module.lecons.filter((item) => item.code !== selection.leconCode);
    if (this.selectionCode === selection.leconCode) {
      this.selectionCode = module.lecons[0]?.code ?? '';
    }
    this.arborescenceValidee = false;
    this.erreurSauvegarde = '';
  }

  ouvrirEditeur(): void {
    this.editorOuvert = true;
    this.iaOuvert = false;
  }

  ouvrirInterfaceIa(): void {
    this.iaOuvert = true;
    this.editorOuvert = false;
  }

  onDocumentSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (!file) {
      return;
    }

    this.documentSelection = file;
    this.documentInterneSelectionne = null;
    this.coursSourceSelectionne = null;
    this.sourceAjout = 'local';
    this.editorOuvert = false;
    this.iaOuvert = false;
    console.log('Document sélectionné dans le projet :', file.name, file.type || 'Type non détecté');
  }

  choisirDocumentInterne(document: GedDocument): void {
    this.sourceAjout = 'ged';
    this.documentInterneSelectionne = document;
    this.coursSourceSelectionne = null;
    this.documentSelection = null;
    this.titre = document.titre;
    this.description = document.description;
  }

  choisirSource(source: 'local' | 'ged' | 'cours'): void {
    this.sourceAjout = source;
    this.documentSelection = null;
    this.documentInterneSelectionne = null;
    this.coursSourceSelectionne = null;
  }

  choisirCoursExistant(course: Course): void {
    this.sourceAjout = 'cours';
    this.coursSourceSelectionne = course;
    this.documentInterneSelectionne = null;
    this.documentSelection = null;
    this.titre = course.titre;
    this.description = course.description ?? '';
    this.publicCible = course.public_cible ?? this.publicCible;
    this.niveau = course.niveau ?? this.niveau;
  }

  get sourceSelectionnee(): boolean {
    return !!this.documentSelection || !!this.documentInterneSelectionne || !!this.coursSourceSelectionne;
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
    if (element.type === 'module') {
      const module = this.modules.find((item) => item.code === element.code);
      if (module) module.titre = element.titre;
      return;
    }

    const lecon = this.modules.flatMap((module) => module.lecons).find((item) => item.code === element.code);
    if (lecon) lecon.titre = element.titre;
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
      !this.modules.length ||
      this.modules.some(
        (module) =>
          !module.titre.trim() ||
          !module.lecons.length ||
          module.lecons.some((lecon) => !lecon.titre.trim() || !lecon.contenu.trim()),
      )
    ) {
      this.erreurSauvegarde =
        'Chaque module doit contenir au moins une leçon rédigée avant l’enregistrement.';
      return;
    }

    this.sauvegardeEnCours = true;
    this.erreurSauvegarde = '';

    const courseData: CourseCreate = {
      processus_id: this.processus,
      ligne_id: this.ligneProduction || null,
      plan_id: this.plan || null,
      fonction_id: this.fonction || null,
      titre: this.titre,
      description: this.description || this.objectifs,
      objectifs: this.objectifs,
      public_cible: this.publicCible,
      niveau: this.niveau,
      ton: this.ton,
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

    this.api.createCourse(courseData).subscribe({
      next: (course) => {
        this.modules = (course.modules ?? []).map((module) => {
          const codeModule = String(module.ordre).padStart(2, '0');
          return {
            code: codeModule,
            titre: module.titre,
            lecons: module.lecons.map((lecon) => ({
              code: `${codeModule}.${lecon.ordre}`,
              titre: lecon.titre,
              complete: Boolean(lecon.contenu_texte?.trim()),
              contenu: lecon.contenu_texte ?? '',
            })),
          };
        });
        this.coursEnregistreId = course.id;
        this.selectionCode = this.modules.flatMap((module) => module.lecons)[0]?.code ?? '';
        this.sauvegardeEnCours = false;
        this.editeurCours?.afficherApercu();
      },
      error: (error) => {
        console.error('Erreur lors de la création du cours:', error);
        this.sauvegardeEnCours = false;
        this.erreurSauvegarde = error.error?.detail ?? 'Erreur lors de la création du cours. Veuillez réessayer.';
      },
    });
  }
}
