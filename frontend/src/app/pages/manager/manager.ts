import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth/auth.service';
import { CourseMetadata } from '../../core/models/cours.model';
import { ApiService, ParametrageOption } from '../../services/api/api.services';
import { PlpfSelectComponent } from './components/plpf-select/plpf-select.component';
import { CreationMetadataDialogComponent } from './components/creation-metadata-dialog/creation-metadata-dialog.component';
import { ManagerHeaderComponent } from './components/header/header.component';
import { ManagerSidebarComponent } from './components/sidebar/sidebar.component';
import { CoursPage } from './cours/cours.page';
import { CreationCoursPage } from './creation-cours/creation-cours.page';
import { PlpfSelection } from './shared/plpf-selection.service';
import { GedPage } from './ged/ged.page';
import { QuizPage } from './quiz/quiz.page';
import { QuizGenerationPage } from './quiz-generation/quiz-generation.page';
import { SondagePage } from './sondage/sondage.page';
import { AdminComponent } from '../admin/admin.component';

@Component({
  selector: 'app-manager',
  standalone: true,
  imports: [
    FormsModule,
    CreationMetadataDialogComponent,
    ManagerHeaderComponent,
    ManagerSidebarComponent,
    PlpfSelectComponent,
    CoursPage,
    CreationCoursPage,
    GedPage,
    QuizPage,
    QuizGenerationPage,
    SondagePage,
    AdminComponent,
  ],
  templateUrl: './manager.html',
  styleUrl: './manager.scss',
})
export class ManagerComponent {
  //#region État de navigation
  sidebarOuvert = false;
  panneauOuvert = true;
  menusOuverts = new Set([
    'Contenus',
    'Validations (N1 / N2)',
    'Sessions & Diffusion',
    'Suivi & Rapports',
  ]);

  // Contenu actif affiché dans le dashboard manager.
  menuActif = 'Cours & Formations';
  creationCoursOuverte = false;
  generationQuizOuverte = false;
  popupCreationOuvert = false;
  popupMetadonneesOuvert = false;
  selectionPlpf: PlpfSelection | null = null;
  metadonneesCours: CourseMetadata | null = null;
  courseIdEnCours: string | null = null;
  processus = '';
  ligneProduction = '';
  plan = '';
  fonction = '';
  processusOptions: ParametrageOption[] = [];
  lignesProduction: ParametrageOption[] = [];
  plans: ParametrageOption[] = [];
  fonctions: ParametrageOption[] = [];
  chargementPlpf: 'processus' | 'ligne' | 'plan' | 'fonction' | null = null;

  private readonly menusManager = [
    { label: 'Banque Documentaire', icon: '▤' },
    {
      label: 'Contenus',
      icon: '✦',
      children: ['Cours & Formations', 'Sondages', 'Banque de Quiz'],
    },
    // {
    //   label: 'Validations (N1 / N2)',
    //   icon: '✓',
    //   children: ['En attente N1 (Contenu)', 'En attente N2 (Quiz)'],
    // },
    // {
    //   label: 'Sessions & Diffusion',
    //   icon: '◷',
    //   children: ['Planification & Publications', 'Inscriptions & Ciblage'],
    // },
    // {
    //   label: 'Suivi & Rapports',
    //   icon: '▥',
    //   children: ['Résultats des cours', 'Réponses aux sondages'],
    // },
  ];

  get menus(): Array<{ label: string; icon: string; children?: string[] }> {
    return this.authService.hasRole('admin')
      ? [...this.menusManager, { label: 'Validation', icon: '✓' }]
      : this.menusManager;
  }
  //#endregion
  constructor(
    public authService: AuthService,
    private readonly api: ApiService,
  ) {
    this.chargementPlpf = 'processus';
    this.api.getProcessus().subscribe({
      next: (options) => (this.processusOptions = options),
      complete: () => (this.chargementPlpf = null),
    });
  }

  selectionnerMenu(label: string): void {
    this.menuActif = label;
    this.creationCoursOuverte = false;
    this.generationQuizOuverte = false;
    this.popupCreationOuvert = false;
    this.popupMetadonneesOuvert = false;
    this.sidebarOuvert = false;
  }

  commencerCreationCours(): void {
    this.menuActif = 'Cours & Formations';
    this.selectionPlpf = null;
    this.metadonneesCours = null;
    this.courseIdEnCours = null;
    this.popupMetadonneesOuvert = false;
    this.popupCreationOuvert = true;
    this.sidebarOuvert = false;
  }

  ouvrirCours(courseId: string): void {
    this.menuActif = 'Cours & Formations';
    this.courseIdEnCours = courseId;
    this.creationCoursOuverte = true;
    this.popupCreationOuvert = false;
    this.popupMetadonneesOuvert = false;
    this.sidebarOuvert = false;
  }

  commencerGenerationQuiz(): void {
    this.menuActif = 'Banque de Quiz';
    this.generationQuizOuverte = true;
    this.creationCoursOuverte = false;
    this.sidebarOuvert = false;
  }

  fermerPopupCreation(): void {
    this.popupCreationOuvert = false;
  }

  onProcessusChange(processusId: string): void {
    this.processus = processusId;
    this.choisirProcessus();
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

  soumettreClassification(): void {
    if (
      this.processus &&
      (!this.processusEstProduction || (this.ligneProduction && this.plan && this.fonction))
    ) {
      this.selectionPlpf = {
        processus_id: this.processus,
        ligne_id: this.ligneProduction,
        plan_id: this.plan,
        fonction_id: this.fonction,
        processusProduction: this.processusEstProduction,
        libelles: this.classificationPlpf,
      };
      this.popupCreationOuvert = false;
      this.popupMetadonneesOuvert = true;
    }
  }

  revenirAuPlpf(): void {
    this.popupMetadonneesOuvert = false;
    this.popupCreationOuvert = true;
  }

  validerMetadonnees(metadonnees: CourseMetadata): void {
    this.metadonneesCours = metadonnees;
    this.popupMetadonneesOuvert = false;
    this.creationCoursOuverte = true;
  }
  //#endregion

  //#region Chargement de la classification PLPF
  choisirProcessus(): void {
    this.ligneProduction = '';
    this.plan = '';
    this.fonction = '';
    this.lignesProduction = [];
    this.plans = [];
    this.fonctions = [];
    if (this.processus && this.processusEstProduction) {
      this.chargementPlpf = 'ligne';
      this.api
        .getLignesProduction(this.processus)
        .subscribe({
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
      this.api
        .getPlans(this.ligneProduction)
        .subscribe({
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
      this.api
        .getFonctions(this.plan)
        .subscribe({
          next: (options) => (this.fonctions = options),
          complete: () => (this.chargementPlpf = null),
        });
    }
  }

  //#endregion

  //#region Valeurs de classification
  get processusEstProduction(): boolean {
    return this.processusSelectionne?.label.trim().toLocaleLowerCase('fr') === 'production';
  }

  get classificationPlpf() {
    return {
      processus: this.processusSelectionne?.label ?? '',
      ligne: this.ligneSelectionnee?.label ?? '',
      plan: this.planSelectionne?.label ?? '',
      fonction: this.fonctionSelectionnee?.label ?? '',
    };
  }

  get classificationIds() {
    return {
      processus: this.processus,
      ligne: this.ligneProduction,
      plan: this.plan,
      fonction: this.fonction,
    };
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
  //#endregion

  //#region Navigation latérale
  toggleMenu(label: string): void {
    if (this.menusOuverts.has(label)) {
      this.menusOuverts.delete(label);
    } else {
      this.menusOuverts.add(label);
    }
  }

  toggleSidebar(): void {
    this.sidebarOuvert = !this.sidebarOuvert;
  }

  togglePanneau(): void {
    this.panneauOuvert = !this.panneauOuvert;
    this.sidebarOuvert = this.panneauOuvert;
  }

  retour(): void {
    if (window.history.length > 1) {
      window.history.back();
      return;
    }

    this.selectionnerMenu('Cours & Formations');
  }
  //#endregion

  //#region Session utilisateur
  get userDisplayName(): string {
    return this.authService.getDisplayName();
  }

  get userFirstName(): string {
    return this.authService.getFirstName();
  }

  get userMatricule(): string {
    return this.authService.getMatricule();
  }

  get userRoleLabel(): string {
    return this.authService.hasRole('admin') ? 'Administrateur' : 'Manager';
  }

  logout(): void {
    this.authService.logout();
  }
  //#endregion
}
