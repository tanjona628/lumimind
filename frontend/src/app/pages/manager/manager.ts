import { ChangeDetectorRef, Component, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  finalize,
  map,
  of,
  Subject,
  switchMap,
} from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { CourseMetadata } from '../../core/models/cours.model';
import {
  ApiService,
  AssignableGroup,
  AssignableKeycloakUser,
  ParametrageOption,
} from '../../services/api/api.services';
import { PlpfSelectComponent } from './components/plpf-select/plpf-select.component';
import { CreationMetadataDialogComponent } from './components/creation-metadata-dialog/creation-metadata-dialog.component';
import { CreationProgressComponent } from './components/creation-progress/creation-progress.component';
import { ManagerHeaderComponent } from './components/header/header.component';
import { ManagerSidebarComponent } from './components/sidebar/sidebar.component';
import { CoursPage } from './cours/cours.page';
import { CreationCoursPage } from './creation-cours/creation-cours.page';
import { PublicationPlanificationPage } from './publication-planification/publication-planification.page';
import { PlpfSelection } from './shared/plpf-selection.service';
import { AssessmentCreationContext } from './shared/assessment-creation-context';
import { QuizPage } from './quiz/quiz.page';
import { SondagePage } from './sondage/sondage.page';
import { TestsPage } from './tests/tests.page';
import { AdminComponent } from '../admin/admin.component';
import { ConfirmationDialogComponent } from '../../shared/confirmation-dialog.component';
import { LearningActivityComponent } from './learning-activity/learning-activity.component';

@Component({
  selector: 'app-manager',
  standalone: true,
  imports: [
    FormsModule,
    CreationMetadataDialogComponent,
    CreationProgressComponent,
    ManagerHeaderComponent,
    ManagerSidebarComponent,
    PlpfSelectComponent,
    CoursPage,
    CreationCoursPage,
    PublicationPlanificationPage,
    // QuizPage,
    SondagePage,
    TestsPage,
    AdminComponent,
    ConfirmationDialogComponent,
    LearningActivityComponent,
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
  creationAssessment: 'sondage' | 'test' | null = null;
  contexteCreationSondage: AssessmentCreationContext | null = null;
  contexteCreationTest: AssessmentCreationContext | null = null;
  popupCreationOuvert = false;
  popupMetadonneesOuvert = false;
  popupAssignationOuvert = false;
  confirmationDeconnexionOuverte = false;
  groupesDropdownOuvert = false;
  selectionPlpf: PlpfSelection | null = null;
  utilisateursAssignables: AssignableKeycloakUser[] = [];
  utilisateursInitiaux: AssignableKeycloakUser[] = [];
  assignationCoursIds: string[] = [];
  utilisateursSelectionnes: AssignableKeycloakUser[] = [];
  groupesAssignables: AssignableGroup[] = [];
  groupesAssignationIds: string[] = [];
  groupeAssignationId = '';
  chargementGroupes = false;
  utilisateursGroupeSuivantsDisponibles = false;
  tousUtilisateursSelectionnes = false;
  utilisateursExclusDeTous: AssignableKeycloakUser[] = [];
  rechercheAssignation = '';
  chargementAssignation = false;
  chargementPageAssignation = false;
  utilisateursSuivantsDisponibles = true;
  erreurAssignation = '';
  private readonly rechercheAssignation$ = new Subject<string>();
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
    { label: 'Cours & Formations', icon: 'book-open' },
    { label: 'Publication & planification', icon: 'calendar-days' },
    { label: 'Sondages', icon: 'clipboard-list' },
    { label: 'Tests', icon: 'list-checks' },
    { label: 'Suivi & Rapports', icon: 'layers' },
  ];

  get menus(): Array<{ label: string; icon: string; children?: string[] }> {
    return this.authService.hasRole('admin')
      ? [...this.menusManager, { label: 'Validation', icon: 'shield-check' }]
      : this.menusManager;
  }
  //#endregion
  constructor(
    public authService: AuthService,
    private readonly api: ApiService,
    destroyRef: DestroyRef,
    private readonly changeDetectorRef: ChangeDetectorRef,
  ) {
    this.chargementPlpf = 'processus';
    this.api.getProcessus().subscribe({
      next: (options) => {
        this.processusOptions = options;
        this.erreurPlpf = '';
      },
      error: (error) => {
        this.erreurPlpf =
          error.error?.detail ?? 'Impossible de charger les processus depuis la GPAO.';
        this.chargementPlpf = null;
      },
      complete: () => (this.chargementPlpf = null),
    });

    this.rechercheAssignation$
      .pipe(
        map((search) => search.trim()),
        debounceTime(300),
        distinctUntilChanged(),
        switchMap((search) => {
          this.erreurAssignation = '';
          if (search.length < 2) {
            this.utilisateursAssignables = [...this.utilisateursInitiaux];
            this.chargementAssignation = false;
            return of(this.utilisateursAssignables);
          }

          this.chargementAssignation = true;
          return this.api.getAssignableCourseUsers(search).pipe(
            catchError((error) => {
              this.erreurAssignation =
                error.error?.detail ?? 'Impossible de rechercher les utilisateurs GPAO.';
              return of([] as AssignableKeycloakUser[]);
            }),
            finalize(() => (this.chargementAssignation = false)),
          );
        }),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe((users) => {
        this.utilisateursAssignables = users;
        this.changeDetectorRef.markForCheck();
      });
  }
  erreurPlpf = '';

  get etapesCreationAssessment(): string[] | null {
    if (this.creationAssessment === 'sondage') {
      return ['Processus', 'Titre et description', 'Utilisateurs', 'Création du sondage'];
    }
    if (this.creationAssessment === 'test') {
      return ['Processus', 'Titre et description', 'Création du test'];
    }
    return null;
  }

  selectionnerMenu(label: string): void {
    this.menuActif = label;
    this.creationCoursOuverte = false;
    this.creationAssessment = null;
    this.contexteCreationSondage = null;
    this.contexteCreationTest = null;
    this.popupCreationOuvert = false;
    this.popupMetadonneesOuvert = false;
    this.popupAssignationOuvert = false;
    this.groupesDropdownOuvert = false;
    this.sidebarOuvert = false;
  }

  commencerCreationCours(): void {
    this.menuActif = 'Cours & Formations';
    this.creationAssessment = null;
    this.contexteCreationSondage = null;
    this.contexteCreationTest = null;
    this.selectionPlpf = null;
    this.metadonneesCours = null;
    this.courseIdEnCours = null;
    this.popupMetadonneesOuvert = false;
    this.popupCreationOuvert = true;
    this.sidebarOuvert = false;
    this.assignationCoursIds = [];
    this.utilisateursSelectionnes = [];
    this.groupesAssignables = [];
    this.groupesAssignationIds = [];
    this.groupeAssignationId = '';
    this.chargementGroupes = false;
    this.utilisateursGroupeSuivantsDisponibles = false;
    this.tousUtilisateursSelectionnes = false;
    this.utilisateursExclusDeTous = [];
    this.rechercheAssignation = '';
    this.assignationCoursIds = [];
    this.utilisateursSelectionnes = [];
    this.utilisateursAssignables = [];
    this.utilisateursInitiaux = [];
    this.utilisateursSuivantsDisponibles = true;
    this.chargementPageAssignation = false;
    this.erreurAssignation = '';
  }

  commencerCreationAssessment(destination: 'sondage' | 'test'): void {
    this.menuActif = destination === 'sondage' ? 'Sondages' : 'Tests';
    this.creationAssessment = destination;
    this.contexteCreationSondage = null;
    this.contexteCreationTest = null;
    this.processus = '';
    this.ligneProduction = '';
    this.plan = '';
    this.fonction = '';
    this.lignesProduction = [];
    this.plans = [];
    this.fonctions = [];
    this.selectionPlpf = null;
    this.metadonneesCours = null;
    this.popupCreationOuvert = true;
    this.popupMetadonneesOuvert = false;
    this.popupAssignationOuvert = false;
    this.sidebarOuvert = false;
    this.effacerAssignations();
    this.groupesAssignables = [];
    this.utilisateursAssignables = [];
    this.utilisateursInitiaux = [];
    this.rechercheAssignation = '';
    this.erreurAssignation = '';
  }

  get utilisateursAssignablesFiltres(): AssignableKeycloakUser[] {
    return this.utilisateursAssignables;
  }

  get groupesAssignablesSelectionnes(): AssignableGroup[] {
    return this.groupesAssignables.filter((group) =>
      this.groupesAssignationIds.includes(group.id),
    );
  }

  get resumeSelectionAssignation(): string {
    if (this.tousUtilisateursSelectionnes) {
      return ' (tous les utilisateurs)';
    }
    const parties = [
      this.groupesAssignationIds.length
        ? `${this.groupesAssignationIds.length} groupe${this.groupesAssignationIds.length === 1 ? '' : 's'}`
        : '',
      this.assignationCoursIds.length
        ? `${this.assignationCoursIds.length} personne${this.assignationCoursIds.length === 1 ? '' : 's'}`
        : '',
    ].filter(Boolean);
    return parties.length ? ` (${parties.join(', ')})` : '';
  }

  get assignationValide(): boolean {
    return this.tousUtilisateursSelectionnes ||
      this.groupesAssignationIds.length > 0 ||
      this.assignationCoursIds.length > 0;
  }

  get assignationExclueIds(): string[] {
    return this.utilisateursExclusDeTous.map((user) => user.id);
  }

  get selectionTousPartielle(): boolean {
    return this.tousUtilisateursSelectionnes && this.utilisateursExclusDeTous.length > 0;
  }

  get tousUtilisateursCoches(): boolean {
    return this.tousUtilisateursSelectionnes && this.utilisateursExclusDeTous.length === 0;
  }

  estUtilisateurAssigne(user: AssignableKeycloakUser): boolean {
    if (this.assignationExclueIds.includes(user.id)) {
      return false;
    }
    if (this.tousUtilisateursSelectionnes) {
      return true;
    }
    if (
      this.groupeAssignationId &&
      this.groupesAssignationIds.includes(this.groupeAssignationId) &&
      this.utilisateursInitiaux.some((member) => member.id === user.id)
    ) {
      return true;
    }
    return this.assignationCoursIds.includes(user.id);
  }

  basculerSelectionGroupe(groupId: string): void {
    if (this.tousUtilisateursSelectionnes) {
      this.tousUtilisateursSelectionnes = false;
      this.utilisateursExclusDeTous = [];
      this.assignationCoursIds = [];
      this.utilisateursSelectionnes = [];
    }
    const groupeDejaSelectionne = this.groupesAssignationIds.includes(groupId);
    this.groupesAssignationIds = groupeDejaSelectionne
      ? this.groupesAssignationIds.filter((id) => id !== groupId)
      : [...this.groupesAssignationIds, groupId];
    const groupeAFiltrer = groupeDejaSelectionne
      ? this.groupeAssignationId === groupId
        ? this.groupesAssignationIds[0] ?? ''
        : this.groupeAssignationId
      : groupId;
    if (groupeAFiltrer !== this.groupeAssignationId) {
      this.selectionnerGroupe(groupeAFiltrer);
    }
  }

  basculerSelectionTousUtilisateurs(): void {
    if (this.selectionTousPartielle) {
      this.utilisateursExclusDeTous = [];
      return;
    }
    if (this.tousUtilisateursSelectionnes) {
      this.tousUtilisateursSelectionnes = false;
      this.utilisateursExclusDeTous = [];
      this.groupesAssignationIds = [];
      this.assignationCoursIds = [];
      this.utilisateursSelectionnes = [];
      return;
    }

    this.tousUtilisateursSelectionnes = true;
    this.utilisateursExclusDeTous = [];
    this.groupesAssignationIds = [];
    this.assignationCoursIds = [];
    this.utilisateursSelectionnes = [];
  }

  rechercherAssignation(search: string): void {
    this.rechercheAssignation$.next(search);
  }

  chargerPlusUtilisateurs(): void {
    if (
      this.chargementPageAssignation ||
      !(this.groupeAssignationId
        ? this.utilisateursGroupeSuivantsDisponibles
        : this.utilisateursSuivantsDisponibles) ||
      this.rechercheAssignation.trim()
    ) {
      return;
    }

    this.chargementPageAssignation = true;
    this.erreurAssignation = '';
    const users$ = this.groupeAssignationId
      ? this.api.getAssignableGroupUsers(this.groupeAssignationId, '', this.utilisateursInitiaux.length)
      : this.api.getAssignableCourseUsers('', this.utilisateursInitiaux.length);
    users$
      .pipe(finalize(() => {
        this.chargementPageAssignation = false;
        this.changeDetectorRef.markForCheck();
      }))
      .subscribe({
        next: (users) => {
          this.utilisateursInitiaux = [...this.utilisateursInitiaux, ...users];
          if (this.groupeAssignationId) {
            this.utilisateursGroupeSuivantsDisponibles = users.length === 100;
          } else {
            this.utilisateursSuivantsDisponibles = users.length === 100;
          }
          if (this.rechercheAssignation.trim().length < 2) {
            this.utilisateursAssignables = [...this.utilisateursInitiaux];
          }
          this.changeDetectorRef.markForCheck();
        },
        error: (error) => {
          this.erreurAssignation =
            error.error?.detail ?? 'Impossible de charger les utilisateurs GPAO.';
          this.changeDetectorRef.markForCheck();
        },
      });
  }

  chargerGroupesAssignables(): void {
    this.chargementGroupes = true;
    this.api.getAssignableGroups().pipe(finalize(() => {
      this.chargementGroupes = false;
      this.changeDetectorRef.markForCheck();
    })).subscribe({
      next: (groups) => {
        this.groupesAssignables = groups;
        this.changeDetectorRef.markForCheck();
      },
      error: (error) => {
        this.erreurAssignation = error.error?.detail ?? 'Impossible de charger les groupes GPAO.';
      },
    });
  }

  selectionnerGroupe(groupId: string): void {
    this.groupeAssignationId = groupId;
    this.utilisateursAssignables = [];
    this.utilisateursInitiaux = [];
    this.utilisateursSuivantsDisponibles = false;
    this.utilisateursGroupeSuivantsDisponibles = true;
    this.rechercheAssignation = '';
    this.erreurAssignation = '';
    if (groupId) {
      this.chargerPlusUtilisateurs();
    } else {
      this.utilisateursSuivantsDisponibles = true;
      this.chargerPlusUtilisateurs();
    }
  }

  retirerGroupe(groupId: string): void {
    this.groupesAssignationIds = this.groupesAssignationIds.filter((id) => id !== groupId);
    if (this.groupeAssignationId === groupId) {
      this.selectionnerGroupe(this.groupesAssignationIds[0] ?? '');
    }
  }

  basculerAssignation(user: AssignableKeycloakUser): void {
    if (
      !this.tousUtilisateursSelectionnes &&
      this.utilisateursExclusDeTous.some((excluded) => excluded.id === user.id)
    ) {
      this.utilisateursExclusDeTous = this.utilisateursExclusDeTous.filter(
        (excluded) => excluded.id !== user.id,
      );
      return;
    }
    const membreDuGroupeAffiche =
      this.groupeAssignationId &&
      this.groupesAssignationIds.includes(this.groupeAssignationId) &&
      this.utilisateursInitiaux.some((member) => member.id === user.id);
    if (this.tousUtilisateursSelectionnes || membreDuGroupeAffiche) {
      if (this.estUtilisateurAssigne(user)) {
        this.utilisateursExclusDeTous = [
          ...this.utilisateursExclusDeTous.filter((excluded) => excluded.id !== user.id),
          user,
        ];
      } else {
        this.utilisateursExclusDeTous = this.utilisateursExclusDeTous.filter(
          (excluded) => excluded.id !== user.id,
        );
      }
      return;
    }

    if (this.assignationCoursIds.includes(user.id)) {
      this.retirerAssignation(user.id);
      return;
    }

    this.assignationCoursIds = [...this.assignationCoursIds, user.id];
    this.utilisateursSelectionnes = [...this.utilisateursSelectionnes, user];
  }

  retirerAssignation(userId: string): void {
    if (this.tousUtilisateursSelectionnes) {
      this.utilisateursExclusDeTous = this.utilisateursExclusDeTous.filter(
        (user) => user.id !== userId,
      );
      return;
    }
    if (this.utilisateursExclusDeTous.some((user) => user.id === userId)) {
      this.utilisateursExclusDeTous = this.utilisateursExclusDeTous.filter(
        (user) => user.id !== userId,
      );
      return;
    }
    this.assignationCoursIds = this.assignationCoursIds.filter((id) => id !== userId);
    this.utilisateursSelectionnes = this.utilisateursSelectionnes.filter(
      (user) => user.id !== userId,
    );
  }

  effacerAssignations(): void {
    this.tousUtilisateursSelectionnes = false;
    this.utilisateursExclusDeTous = [];
    this.groupesAssignationIds = [];
    this.assignationCoursIds = [];
    this.utilisateursSelectionnes = [];
  }

  ouvrirCours(courseId: string): void {
    this.menuActif = 'Cours & Formations';
    this.courseIdEnCours = courseId;
    this.creationCoursOuverte = true;
    this.popupCreationOuvert = false;
    this.popupMetadonneesOuvert = false;
    this.popupAssignationOuvert = false;
    this.groupesDropdownOuvert = false;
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
      (this.processusEstProduction
        ? Boolean(this.ligneProduction && this.plan && this.fonction)
        : !this.processusEstAdministration || Boolean(this.ligneProduction))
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
      if (this.creationAssessment) {
        this.metadonneesCours = {
          titre: '',
          description: '',
          objectifs: '',
          modeCreation: 'manuelle',
        };
      }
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
    if (this.creationAssessment === 'test' && this.selectionPlpf) {
      this.contexteCreationTest = {
        destination: 'test',
        titre: metadonnees.titre,
        description: metadonnees.description,
        plpf: this.selectionPlpf,
      };
      this.creationAssessment = null;
      return;
    }
    this.popupAssignationOuvert = true;
    this.groupesDropdownOuvert = false;
    this.chargerGroupesAssignables();
    if (this.utilisateursInitiaux.length === 0) {
      this.chargerPlusUtilisateurs();
    }
  }

  revenirAuxMetadonnees(): void {
    this.popupAssignationOuvert = false;
    this.groupesDropdownOuvert = false;
    this.popupMetadonneesOuvert = true;
  }

  validerAssignation(): void {
    if (!this.assignationValide) {
      this.erreurAssignation = 'Assignez au moins un utilisateur ou un groupe avant de continuer.';
      return;
    }

    this.erreurAssignation = '';
    this.popupAssignationOuvert = false;
    this.groupesDropdownOuvert = false;
    if (this.creationAssessment === 'sondage' && this.selectionPlpf) {
      this.contexteCreationSondage = {
        destination: 'sondage',
        titre: this.metadonneesCours?.titre ?? '',
        description: this.metadonneesCours?.description ?? '',
        plpf: this.selectionPlpf,
        assignation: {
          userIds: [...this.assignationCoursIds],
          groupIds: [...this.groupesAssignationIds],
          allUsers: this.tousUtilisateursSelectionnes,
          excludedUserIds: this.assignationExclueIds,
        },
      };
      this.creationAssessment = null;
      return;
    }
    this.creationCoursOuverte = true;
  }

  basculerListeGroupes(): void {
    this.groupesDropdownOuvert = !this.groupesDropdownOuvert;
  }

  fermerListeGroupes(): void {
    this.groupesDropdownOuvert = false;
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
    if (this.processus && (this.processusEstProduction || this.processusEstAdministration)) {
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
    if (this.ligneProduction && this.processusEstProduction) {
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

  get processusEstAdministration(): boolean {
    return this.processusSelectionne?.label.trim().toLocaleLowerCase('fr') === 'administration';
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
    this.confirmationDeconnexionOuverte = true;
  }

  confirmerDeconnexion(): void {
    this.confirmationDeconnexionOuverte = false;
    this.authService.logout();
  }

  annulerDeconnexion(): void {
    this.confirmationDeconnexionOuverte = false;
  }
}
