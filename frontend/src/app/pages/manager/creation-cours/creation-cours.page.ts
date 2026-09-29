import { Component, Input, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ArborescenceComponent } from './components/arborescence/arborescence.component';
import { EditeurComponent } from './components/editeur/editeur.component';
import { LeconCours, ModuleCours } from './creation-cours.models';
import { ApiService, ParametrageOption, CourseCreate, LessonCreate } from '../../../services/api/api.services';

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
  titre = 'Habilitation Sécurité Machine';
  objectifs =
    "Rendre l'opérateur capable d'identifier les risques machine et d'appliquer la procédure d'habilitation CE avant mise en route.";
  publicCible = 'Opérateurs de ligne - Production & Qualité';
  niveau = 'Intermédiaire';
  ton = 'Pédagogique';
  demandeIa = 'Construis une progression pratique avec des exemples terrain, une vérification des acquis à la fin de chaque module et un niveau adapté aux opérateurs débutants.';
  selectionCode = '1.1';
  arborescenceGeneree = false;
  documentSelection: File | null = null;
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

  constructor(private readonly api: ApiService) {
    this.chargementPlpf = 'processus';
    this.api.getProcessus().subscribe({
      next: (options) => (this.processusOptions = options),
      complete: () => (this.chargementPlpf = null),
    });
  }

  ngOnInit(): void {}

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
    this.editorOuvert = false;
    this.iaOuvert = false;
    console.log('Document sélectionné dans le projet :', file.name, file.type || 'Type non détecté');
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
    if (!this.processus || !this.ligneProduction || !this.plan || !this.fonction) {
      alert('Veuillez sélectionner tous les paramètres PLPF avant de sauvegarder.');
      return;
    }

    const courseData: CourseCreate = {
      processus_id: this.processus,
      ligne_id: this.ligneProduction,
      plan_id: this.plan,
      fonction_id: this.fonction,
      titre: this.titre,
      description: this.objectifs,
      objectifs: this.objectifs,
      public_cible: this.publicCible,
      niveau: this.niveau,
      ton: this.ton,
    };

    this.api.createCourse(courseData).subscribe({
      next: (course) => {
        console.log('Cours créé avec succès:', course);
        this.sauvegarderLecons(course.id);
      },
      error: (error) => {
        console.error('Erreur lors de la création du cours:', error);
        alert('Erreur lors de la création du cours. Veuillez réessayer.');
      },
    });
  }

  sauvegarderLecons(courseId: string): void {
    let leconIndex = 0;
    const totalLecons = this.nombreLecons;

    this.modules.forEach((module) => {
      module.lecons.forEach((lecon) => {
        if (lecon.complete && lecon.contenu) {
          leconIndex++;
          const lessonData: LessonCreate = {
            cours_id: courseId,
            titre: lecon.titre,
            ordre: leconIndex,
            contenu_texte: lecon.contenu,
            duree_estimee: 15, // Durée estimée par défaut en minutes
          };

          this.api.addLesson(courseId, lessonData).subscribe({
            next: (lesson) => {
              console.log(`Leçon ${lecon.titre} créée avec succès:`, lesson);
              if (leconIndex === totalLecons) {
                alert('Cours et leçons sauvegardés avec succès!');
              }
            },
            error: (error) => {
              console.error(`Erreur lors de la création de la leçon ${lecon.titre}:`, error);
            },
          });
        }
      });
    });
  }
}
