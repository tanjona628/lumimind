import { Component, Input, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ArborescenceComponent } from './components/arborescence/arborescence.component';
import { EditeurComponent } from './components/editeur/editeur.component';
import { LeconCours, ModuleCours } from './creation-cours.models';
import { ApiService, ParametrageOption, Course, CourseCreate, GedDocument, LessonCreate } from '../../../services/api/api.services';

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
    `,
  ],
})
export class CreationCoursPage implements OnInit {
  @Input() classificationPlpf = { processus: '', ligne: '', plan: '', fonction: '' };
  @Input() classificationIds = { processus: '', ligne: '', plan: '', fonction: '' };
  titre = 'Habilitation Sécurité Machine';
  description = '';
  objectifs =
    "Rendre l'opérateur capable d'identifier les risques machine et d'appliquer la procédure d'habilitation CE avant mise en route.";
  publicCible = 'Opérateurs de ligne - Production & Qualité';
  niveau = 'Intermédiaire';
  ton = 'Pédagogique';
  demandeIa = 'Construis une progression pratique avec des exemples terrain, une vérification des acquis à la fin de chaque module et un niveau adapté aux opérateurs débutants.';
  selectionCode = '1.1';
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
  erreurSauvegarde = '';
  arborescenceValidee = false;

  constructor(private readonly api: ApiService) {
    this.chargementPlpf = 'processus';
    this.api.getProcessus().subscribe({
      next: (options) => (this.processusOptions = options),
      complete: () => (this.chargementPlpf = null),
    });
    this.api.getDocumentsGed().subscribe({ next: (documents) => (this.documentsInternes = documents) });
    this.api.getCourses().subscribe({ next: (courses) => (this.coursExistants = courses) });
  }

  ngOnInit(): void {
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

  modules: ModuleCours[] = [
    {
      code: '01',
      titre: 'Comprendre les risques machine',
      lecons: [
        {
          code: '1.1',
          titre: 'Identifier les zones dangereuses',
          complete: true,
          contenu:
            'Une zone dangereuse est toute portion de la ligne de production où un opérateur s’expose à un risque mécanique, électrique ou thermique.\n\nAvant toute intervention, vérifier le balisage et l’arrêt effectif des organes mobiles.',
        },
        {
          code: '1.2',
          titre: 'Typologie des accidents recensés',
          complete: true,
          contenu:
            'Les accidents recensés se répartissent en trois catégories principales : happement, projection et contact électrique.',
        },
      ],
    },
    {
      code: '02',
      titre: 'Procédures d’habilitation CE',
      lecons: [
        {
          code: '2.1',
          titre: 'Vérifications avant mise en route',
          complete: true,
          contenu:
            'Contrôler les protecteurs, les arrêts d’urgence et l’absence d’intervention en cours.',
        },
        { code: '2.2', titre: 'Rôles et responsabilités', complete: false, contenu: '' },
      ],
    },
    {
      code: '03',
      titre: 'Cas pratiques et mise en situation',
      lecons: [
        { code: '3.1', titre: 'Étude de cas - arrêt d’urgence', complete: false, contenu: '' },
        { code: '3.2', titre: 'Synthèse avant évaluation', complete: false, contenu: '' },
      ],
    },
  ];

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
    };

    this.api.createCourse(courseData).subscribe({
      next: (course) => {
        this.sauvegarderLecons(course.id);
      },
      error: (error) => {
        console.error('Erreur lors de la création du cours:', error);
        this.sauvegardeEnCours = false;
        this.erreurSauvegarde = error.error?.detail ?? 'Erreur lors de la création du cours. Veuillez réessayer.';
      },
    });
  }

  sauvegarderLecons(courseId: string): void {
    const lecons = this.modules.flatMap((module) => module.lecons).filter((lecon) => lecon.complete && lecon.contenu.trim());
    const requetes = lecons.map((lecon, index) => {
      const lessonData: LessonCreate = {
        cours_id: courseId,
        titre: lecon.titre,
        ordre: index + 1,
        contenu_texte: lecon.contenu,
        duree_estimee: 15,
      };
      return this.api.addLesson(courseId, lessonData);
    });

    (requetes.length ? forkJoin(requetes) : forkJoin([])).subscribe({
      next: () => {
        this.sauvegardeEnCours = false;
        alert('Cours et sections sauvegardés avec succès.');
      },
      error: (error) => {
        this.sauvegardeEnCours = false;
        this.erreurSauvegarde = error.error?.detail ?? 'Le cours a été créé, mais une section n’a pas pu être sauvegardée.';
      },
    });
  }
}
