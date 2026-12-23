import { ChangeDetectorRef, Component, DestroyRef, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  finalize,
  map,
  of,
  Subject,
  switchMap,
  take,
} from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { CourseMetadata } from '../../core/models/cours.model';
import {
  ApiService,
  AssignableGroup,
  AssignableKeycloakUser,
  ManagerPlpfScope,
  ParametrageOption,
} from '../../services/api/api.services';
import { PlpfSelectComponent } from './components/plpf-select/plpf-select.component';
import { CreationMetadataDialogComponent } from './components/creation-metadata-dialog/creation-metadata-dialog.component';
import { CreationProgressComponent } from './components/creation-progress/creation-progress.component';
import { ManagerHeaderComponent } from './components/header/header.component';
import { ManagerSidebarComponent } from './components/sidebar/sidebar.component';
import { CoursPage } from './cours/cours.page';
import { CreationCoursPage } from './creation-cours/creation-cours.page';
import { PlpfSelection } from './shared/plpf-selection.service';
import { AssessmentCreationContext } from './shared/assessment-creation-context';
import { QuizPage } from './quiz/quiz.page';
import { SondagePage } from './sondage/sondage.page';
import { TestsPage } from './tests/tests.page';
import { AdminComponent } from '../admin/admin.component';
import { UserComponent } from '../apprenant/apprenant';
import { SurveyParticipantComponent } from '../apprenant/survey-participant.component';
import { ConfirmationDialogComponent } from '../../shared/confirmation-dialog.component';
import { LearningActivityComponent } from './learning-activity/learning-activity.component';
import { AdminUsersPageComponent } from './admin-users/admin-users.page';
import { ManagerGlobalSaveAction } from './shared/manager-global-save-action';
import { ReclamationsPageComponent } from '../reclamations/reclamations.page';
import { PlanActionPageComponent } from '../reclamations/plan-action.page';
import { TypesReclamationPageComponent } from '../reclamations/types-reclamation.page';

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
    SondagePage,
    TestsPage,
    AdminComponent,
    UserComponent,
    SurveyParticipantComponent,
    ConfirmationDialogComponent,
    LearningActivityComponent,
    AdminUsersPageComponent,
    ReclamationsPageComponent,
    PlanActionPageComponent,
    TypesReclamationPageComponent,
  ],
  templateUrl: './manager.html',
  styleUrl: './manager.scss',
})
export class ManagerComponent {
  @ViewChild(CreationCoursPage) private creationCoursPage?: CreationCoursPage;
  @ViewChild(CoursPage) private coursPage?: CoursPage;
  @ViewChild(SondagePage) private sondagePage?: SondagePage;

  //#region État de navigation
  homeNavigationRequest = 0;
  sidebarOuvert = false;
  panneauOuvert = true;
  menusOuverts = new Set([
    'Consignes & QCM',
    'Sondages',
    'Contenus',
    'Validations (N1 / N2)',
    'Sessions & Diffusion',
    'Suivi & Rapports',
  ]);

  // Contenu actif affiché dans le dashboard manager.
  menuActif = 'Créer des consignes';
  creationCoursOuverte = false;
  courseIdBanqueDemandee: string | null = null;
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

  get menus(): Array<{ label: string; icon: string; children?: string[] }> {
    const reclamationMenu = {
      label: 'Réclamations',
      icon: 'message-circle',
      children: this.reclamationChildren,
    };
    if (this.estAdministrateur) {
      return [
        { label: 'Consignes & QCM', icon: 'book-open', children: ['Mes consignes & QCM', 'Créer des consignes'] },
        { label: 'Sondages', icon: 'clipboard-list', children: ['Mes Sondages', 'Créer des sondages'] },
        { label: 'Tests', icon: 'list-checks' },
        { label: 'Utilisateurs', icon: 'archive' },
        reclamationMenu,
      ];
    }
    if (this.estResponsableReclamationSeul) {
      return [reclamationMenu];
    }
    return [
      { label: 'Consignes & QCM', icon: 'book-open', children: ['Mes consignes & QCM', 'Créer des consignes'] },
      { label: 'Sondages', icon: 'clipboard-list', children: ['Mes Sondages', 'Créer des sondages'] },
      { label: 'Tests', icon: 'list-checks' },
      reclamationMenu,
    ];
  }

  get reclamationChildren(): string[] {
    const children = ['Mes réclamations'];
    if (this.peutVoirPlanAction) {
      children.push("Plan d'action");
    }
    if (this.peutGererTypesReclamation) {
      children.push('Types de réclamation');
    }
    return children;
  }

  get peutVoirPlanAction(): boolean {
    return this.estAdministrateur || this.authService.hasRole('reclamation_responsable');
  }

  get peutGererTypesReclamation(): boolean {
    return this.estAdministrateur;
  }

  get estAdministrateur(): boolean {
    return this.authService.hasRole('admin') || this.authService.hasRole('superadmin');
  }

  get estResponsableReclamationSeul(): boolean {
    return (
      this.authService.hasRole('reclamation_responsable') &&
      !this.estAdministrateur &&
      !this.authService.hasRole('manager')
    );
  }

  get peutAfficherEspaceApprenant(): boolean {
    return this.estAdministrateur || this.authService.hasRole('manager');
  }

  private get menuGestionCours(): string {
    return 'Créer des consignes';
  }
  //#endregion
  constructor(
    public authService: AuthService,
    private readonly api: ApiService,
    destroyRef: DestroyRef,
    private readonly changeDetectorRef: ChangeDetectorRef,
    private readonly router: Router,
  ) {
    this.menuActif = this.estResponsableReclamationSeul
      ? 'Mes réclamations'
      : 'Créer des consignes';
    const menuActifRetour = this.router.getCurrentNavigation?.()?.extras.state?.['menuActif'];
    if (
      !this.estResponsableReclamationSeul &&
      (menuActifRetour === 'Mes consignes & QCM' || menuActifRetour === 'Mes Sondages')
    ) {
      this.selectionnerMenu(menuActifRetour);
    }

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
  private processusCharge = false;
  private processusEnChargement = false;
  private perimetresManager: ManagerPlpfScope[] = [];
  private perimetresManagerCharges = false;
  private perimetresManagerEnChargement = false;

  private get gestionnaireLimiteAuPerimetre(): boolean {
    return this.authService.hasRole('manager') && !this.estAdministrateur;
  }

  get etapesCreationAssessment(): string[] | null {
    if (this.creationAssessment === 'sondage') {
      return ['Processus', 'Titre et description', 'Création du sondage'];
    }
    if (this.creationAssessment === 'test') {
      return ['Processus', 'Titre et description', 'Création du test'];
    }
    return null;
  }

  get afficherAvancementCreation(): boolean {
    if (this.coursPage?.quizsDuCoursOuverts) return true;
    return (
      !this.creationAssessment &&
      (this.popupCreationOuvert || this.popupMetadonneesOuvert || this.creationCoursOuverte)
    );
  }

  get etapesAvancementCreation(): string[] | null {
    return this.coursPage?.quizsDuCoursOuverts
      ? this.coursPage.quizPage?.etapesProgressionQuiz ?? null
      : this.etapesCreationAssessment;
  }

  get intituleAvancementCreation(): string {
    return this.coursPage?.quizsDuCoursOuverts ? 'du QCM' : 'de la consigne';
  }

  get globalSaveAction(): ManagerGlobalSaveAction | null {
    if (this.creationCoursOuverte) {
      return this.creationCoursPage?.globalSaveAction ?? {
        label: 'Enregistrer la consigne',
        savingLabel: 'Enregistrement…',
        disabled: true,
        saving: false,
      };
    }
    if (this.menuActif === 'Sondages' || this.menuActif === 'Mes Sondages' || this.menuActif === 'Créer des sondages') {
      return this.sondagePage?.globalSaveAction ?? null;
    }
    return this.coursPage?.globalSaveAction ?? null;
  }

  enregistrerDepuisHeader(): void {
    if (this.creationCoursOuverte) {
      this.creationCoursPage?.enregistrerGlobalement();
      return;
    }
    if (this.menuActif === 'Sondages' || this.menuActif === 'Mes Sondages' || this.menuActif === 'Créer des sondages') {
      this.sondagePage?.enregistrerGlobalement();
      return;
    }
    this.coursPage?.enregistrerGlobalement();
  }

  get etapeAvancementCreation(): number {
    if (this.coursPage?.quizsDuCoursOuverts) {
      return this.coursPage.quizPage?.etapeProgressionQuiz ?? 1;
    }
    if (this.popupCreationOuvert) return 1;
    if (this.popupMetadonneesOuvert) return 2;
    return 3;
  }

  selectionnerMenu(label: string): void {
    this.menuActif = label;
    const parentMenu = this.menus.find((menu) => menu.children?.includes(label));
    if (parentMenu) {
      this.menusOuverts.add(parentMenu.label);
    }
    this.creationCoursOuverte = false;
    this.creationAssessment = null;
    this.contexteCreationSondage = null;
    this.contexteCreationTest = null;
    this.popupCreationOuvert = false;
    this.popupMetadonneesOuvert = false;
    this.popupAssignationOuvert = false;
    this.groupesDropdownOuvert = false;
    if (
      !this.peutAfficherEspaceApprenant ||
      (label !== 'Mes consignes & QCM' && label !== 'Créer des consignes')
    ) {
      this.sidebarOuvert = false;
    }
  }

  commencerCreationCours(): void {
    this.chargerProcessus();
    this.menuActif = this.menuGestionCours;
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
    this.chargerProcessus();
    this.menuActif = destination === 'sondage' ? 'Créer des sondages' : 'Tests';
    if (destination === 'sondage') {
      this.menusOuverts.add('Sondages');
    }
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
    if (
      this.groupeAssignationId === groupId &&
      (this.utilisateursInitiaux.length > 0 || this.chargementPageAssignation)
    ) {
      return;
    }

    this.groupeAssignationId = groupId;
    this.utilisateursAssignables = [];
    this.utilisateursInitiaux = [];
    this.utilisateursSuivantsDisponibles = false;
    this.utilisateursGroupeSuivantsDisponibles = true;
    this.rechercheAssignation = '';
    this.rechercherAssignation('');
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
    this.menuActif = this.menuGestionCours;
    this.courseIdEnCours = courseId;
    this.creationCoursOuverte = true;
    this.popupCreationOuvert = false;
    this.popupMetadonneesOuvert = false;
    this.popupAssignationOuvert = false;
    this.groupesDropdownOuvert = false;
    this.sidebarOuvert = false;
  }

  ouvrirBanqueQuestionsApresEnregistrement(courseId: string): void {
    this.menuActif = this.menuGestionCours;
    this.creationCoursOuverte = false;
    this.courseIdEnCours = null;
    this.popupCreationOuvert = false;
    this.popupMetadonneesOuvert = false;
    this.popupAssignationOuvert = false;
    this.sidebarOuvert = false;
    this.courseIdBanqueDemandee = courseId;
  }

  consommerDemandeBanqueQuestions(courseId: string): void {
    if (this.courseIdBanqueDemandee === courseId) {
      this.courseIdBanqueDemandee = null;
    }
  }

  fermerPopupCreation(): void {
    this.popupCreationOuvert = false;
  }

  annulerCreationCours(): void {
    this.popupCreationOuvert = false;
    this.popupMetadonneesOuvert = false;
    this.popupAssignationOuvert = false;
    this.creationCoursOuverte = false;
    this.metadonneesCours = null;
    this.selectionPlpf = null;
    this.courseIdEnCours = null;
    this.effacerAssignations();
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
    if (this.classificationValide) {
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

  naviguerDepuisMetadonnees(destination: { etape: number; metadonnees?: CourseMetadata }): void {
    if (destination.etape === 1) {
      this.revenirAuPlpf();
    } else if (destination.etape === 3 && destination.metadonnees) {
      this.validerMetadonnees(destination.metadonnees);
    }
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
    if (this.creationAssessment === 'sondage' && this.selectionPlpf) {
      this.contexteCreationSondage = {
        destination: 'sondage',
        titre: metadonnees.titre,
        description: metadonnees.description,
        plpf: this.selectionPlpf,
      };
      this.creationAssessment = null;
      return;
    }
    this.creationCoursOuverte = true;
  }

  private preparerEtapeAssignation(): void {
    this.groupesDropdownOuvert = false;
    if (!this.groupesAssignables.length && !this.chargementGroupes) {
      this.chargerGroupesAssignables();
    }
    if (
      this.utilisateursInitiaux.length === 0 &&
      !this.chargementAssignation &&
      !this.chargementPageAssignation
    ) {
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
  }

  naviguerVersEtapeCreation(etape: number): void {
    if (this.courseIdEnCours || !this.creationCoursOuverte || !this.metadonneesCours) return;

    this.creationCoursOuverte = false;
    this.popupCreationOuvert = etape === 1;
    this.popupMetadonneesOuvert = etape === 2;
    this.creationCoursOuverte = etape === 3;
  }

  naviguerDepuisClassification(etape: number): void {
    if (etape === 2) this.soumettreClassification();
  }

  naviguerDepuisAssignation(etape: number): void {
    if (etape === 1) {
      this.popupAssignationOuvert = false;
      this.popupCreationOuvert = true;
    } else if (etape === 2) {
      this.revenirAuxMetadonnees();
    } else if (etape === 4) {
      this.validerAssignation();
    }
  }

  basculerListeGroupes(): void {
    this.groupesDropdownOuvert = !this.groupesDropdownOuvert;
  }

  fermerListeGroupes(): void {
    this.groupesDropdownOuvert = false;
  }
  //#endregion

  //#region Chargement de la classification PLPF
  private chargerProcessus(): void {
    if (this.processusCharge || this.processusEnChargement) return;

    if (this.gestionnaireLimiteAuPerimetre && !this.perimetresManagerCharges) {
      if (this.perimetresManagerEnChargement) return;
      this.perimetresManagerEnChargement = true;
      this.api
        .getMyManagerScopes()
        .pipe(take(1))
        .subscribe({
          next: (scopes) => {
            this.perimetresManager = scopes;
            this.perimetresManagerCharges = true;
            this.perimetresManagerEnChargement = false;
            this.chargerProcessus();
          },
          error: (error) => {
            this.perimetresManagerEnChargement = false;
            this.erreurPlpf =
              error.error?.detail ?? 'Impossible de charger votre périmètre PLPF.';
            this.changeDetectorRef.markForCheck();
          },
        });
      return;
    }

    this.processusEnChargement = true;
    this.chargementPlpf = 'processus';
    this.api.getProcessus().subscribe({
      next: (options) => {
        const processusAutorises = new Set(
          this.perimetresManager.map((scope) => scope.processus_id),
        );
        this.processusOptions = this.gestionnaireLimiteAuPerimetre
          ? options.filter((option) => processusAutorises.has(String(option.id)))
          : options;
        this.processusCharge = true;
        this.erreurPlpf =
          this.gestionnaireLimiteAuPerimetre && !this.processusOptions.length
            ? 'Aucun processus PLPF ne correspond à votre périmètre manager.'
            : '';
        this.changeDetectorRef.markForCheck();
      },
      error: (error) => {
        this.erreurPlpf =
          error.error?.detail ?? 'Impossible de charger les processus depuis la GPAO.';
        this.processusEnChargement = false;
        this.chargementPlpf = null;
        this.changeDetectorRef.markForCheck();
      },
      complete: () => {
        this.processusEnChargement = false;
        this.chargementPlpf = null;
        this.changeDetectorRef.markForCheck();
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
    if (
      this.gestionnaireLimiteAuPerimetre &&
      !this.perimetresManager.some((scope) => scope.processus_id === this.processus)
    ) {
      this.erreurPlpf = 'Ce processus ne fait pas partie de votre périmètre manager.';
      return;
    }
    this.erreurPlpf = '';
    if (this.processus && (this.processusEstProduction || this.processusEstAdministration)) {
      this.chargementPlpf = 'ligne';
      this.api
        .getLignesProduction(this.processus)
        .subscribe({
          next: (options) => {
            if (!this.gestionnaireLimiteAuPerimetre) {
              this.lignesProduction = options;
              return;
            }
            const lignesAutorisees = new Set(
              this.perimetresManager
                .filter((scope) => scope.processus_id === this.processus)
                .map((scope) => scope.ligne_id)
                .filter((ligneId): ligneId is string => Boolean(ligneId)),
            );
            this.lignesProduction = options.filter((option) =>
              lignesAutorisees.has(String(option.id)),
            );
            if (!this.lignesProduction.length) {
              this.erreurPlpf = 'Aucune ligne de production autorisée dans votre périmètre.';
            }
          },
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

  get classificationValide(): boolean {
    return Boolean(
      this.processus &&
        this.selectionPerimetreManagerValide &&
        (this.processusEstProduction
          ? this.ligneProduction && this.plan
          : !this.processusEstAdministration || this.ligneProduction),
    );
  }

  private get selectionPerimetreManagerValide(): boolean {
    if (!this.gestionnaireLimiteAuPerimetre) return true;
    return this.perimetresManager.some((scope) => {
      if (scope.processus_id !== this.processus) return false;
      if (this.processusEstProduction || this.processusEstAdministration) {
        return Boolean(scope.ligne_id && scope.ligne_id === this.ligneProduction);
      }
      return !scope.ligne_id;
    });
  }

  get classificationPlpf() {
    return {
      processus: this.processusSelectionne?.label.toLocaleUpperCase('fr') ?? '',
      ligne: this.processusEstAdministration
        ? this.ligneSelectionnee?.label.toLocaleUpperCase('fr') ?? ''
        : this.ligneSelectionnee?.label ?? '',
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
    this.homeNavigationRequest += 1;
    this.selectionnerMenu(this.menuGestionCours);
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
    if (this.estAdministrateur) return 'Administrateur / apprenant';
    if (this.estResponsableReclamationSeul) return 'Responsable réclamation / apprenant';
    return 'Manager / apprenant';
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
