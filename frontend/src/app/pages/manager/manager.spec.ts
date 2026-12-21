import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiService, ParametrageOption } from '../../services/api/api.services';
import { AuthService } from '../../core/auth/auth.service';
import { CoursPage } from './cours/cours.page';
import { ManagerHeaderComponent } from './components/header/header.component';
import { ManagerComponent } from './manager';

describe('Manager', () => {
  let component: ManagerComponent;
  let fixture: ComponentFixture<ManagerComponent>;
  let retourMenu: { menuActif?: string } | null;

  beforeEach(async () => {
    retourMenu = null;
    await TestBed.configureTestingModule({
      imports: [ManagerComponent],
      providers: [
        {
          provide: AuthService,
          useValue: {
            getDisplayName: () => '',
            getFirstName: () => '',
            getMatricule: () => '',
            hasRole: vi.fn(() => false),
            logout: vi.fn(),
          },
        },
        {
          provide: ApiService,
          useValue: {
            getProcessus: vi.fn(() => of([])),
            getAssignableCourseUsers: (_search: string) => of([]),
            getAssignableGroups: () => of([]),
            getAssignableGroupUsers: () => of([]),
            getQuizzes: () => of([]),
            getSurveys: () => of([]),
            getCourses: () => of([]),
            getAssignedCourses: () => of([]),
            getMyManagerScopes: () => of([]),
            getLignesProduction: () => of([]),
            getPlans: () => of([]),
            getFonctions: () => of([]),
            getPublishedSurveys: () => of([]),
          },
        },
        {
          provide: Router,
          useValue: {
            navigate: vi.fn(),
            url: '/manager',
            getCurrentNavigation: () =>
              retourMenu ? { extras: { state: retourMenu } } : null,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ManagerComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('keeps quiz progress in the manager header while the course quiz view is open', () => {
    Object.defineProperty(component, 'coursPage', {
      configurable: true,
      value: {
        quizsDuCoursOuverts: true,
        quizPage: {
          etapesProgressionQuiz: [
            'Créer des consignes',
            'Banque de questions',
            'Créer un QCM',
            'Sélection des questions',
            'Planification',
          ],
          etapeProgressionQuiz: 2,
        },
      },
    });

    fixture.detectChanges();

    const header = fixture.debugElement.query(By.directive(ManagerHeaderComponent))
      .componentInstance as ManagerHeaderComponent;
    expect(header.afficherAvancementCreation).toBe(true);
    expect(header.etapeAvancementCreation).toBe(2);
    expect(header.intituleAvancementCreation).toBe('du QCM');
    expect(header.etapesAvancementCreation?.[1]).toBe('Banque de questions');
    expect(fixture.nativeElement.textContent).toContain('Banque de questions');
  });

  it('places the survey save action in the manager header and delegates it to the editor', () => {
    const enregistrer = vi.fn();
    const action = {
      label: 'Enregistrer',
      savingLabel: 'Enregistrement…',
      disabled: false,
      saving: false,
    };
    Object.defineProperty(component, 'sondagePage', {
      configurable: true,
      value: {
        globalSaveAction: action,
        enregistrerGlobalement: enregistrer,
      },
    });
    component.menuActif = 'Sondages';

    expect(component.globalSaveAction).toEqual(action);
    component.enregistrerDepuisHeader();
    expect(enregistrer).toHaveBeenCalledOnce();
  });

  it('restores the learner consignes submenu after returning from the reader', () => {
    fixture.destroy();
    retourMenu = { menuActif: 'Mes consignes & QCM' };
    fixture = TestBed.createComponent(ManagerComponent);
    component = fixture.componentInstance;

    expect(component.menuActif).toBe('Mes consignes & QCM');
    expect(component.menusOuverts.has('Consignes & QCM')).toBe(true);

    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.submenu')).not.toBeNull();
  });

  it('restores the assigned survey submenu after returning from a questionnaire', () => {
    fixture.destroy();
    retourMenu = { menuActif: 'Mes Sondages' };
    fixture = TestBed.createComponent(ManagerComponent);
    component = fixture.componentInstance;

    expect(component.menuActif).toBe('Mes Sondages');
    expect(component.menusOuverts.has('Sondages')).toBe(true);
  });

  it('loads process options only when a creation flow is opened and reuses them', () => {
    const api = TestBed.inject(ApiService);
    expect(api.getProcessus).not.toHaveBeenCalled();

    component.commencerCreationCours();
    expect(api.getProcessus).toHaveBeenCalledOnce();

    component.commencerCreationAssessment('test');
    expect(api.getProcessus).toHaveBeenCalledOnce();
  });

  it('updates the process selector when its asynchronous request completes', () => {
    const api = TestBed.inject(ApiService);
    const response = new Subject<ParametrageOption[]>();
    vi.mocked(api.getProcessus).mockReturnValue(response);
    const markForCheck = vi.spyOn(fixture.changeDetectorRef, 'markForCheck');

    component.commencerCreationCours();
    expect(component.chargementPlpf).toBe('processus');

    response.next([{ id: 'processus-1', label: 'Administration' }]);
    response.complete();

    expect(component.processusOptions).toEqual([
      { id: 'processus-1', label: 'Administration' },
    ]);
    expect(component.chargementPlpf).toBeNull();
    expect(markForCheck).toHaveBeenCalled();
  });

  it('should open the PLPF popup when creating a course', () => {
    component.commencerCreationCours();
    fixture.detectChanges();

    expect(component.popupCreationOuvert).toBe(true);
    expect(component.creationCoursOuverte).toBe(false);
    expect(fixture.nativeElement.textContent).not.toContain('Assigner la consigne');
  });

  it('keeps only the requested sections in the manager sidebar', () => {
    expect(component.menus.map((menu) => menu.label)).toEqual([
      'Consignes & QCM',
      'Sondages',
      'Tests',
    ]);
    expect(component.menus[0].children).toEqual(['Mes consignes & QCM', 'Créer des consignes']);
    expect(component.menus[1].children).toEqual(['Mes Sondages', 'Créer des sondages']);
  });

  it('opens the assigned survey list from its submenu', async () => {
    component.selectionnerMenu('Mes Sondages');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.menuActif).toBe('Mes Sondages');
    expect(component.menusOuverts.has('Sondages')).toBe(true);
    expect(component.popupCreationOuvert).toBe(false);
    expect(fixture.nativeElement.querySelector('app-survey-participant')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('app-manager-sondage')).toBeNull();
  });

  it('opens survey management without automatically starting the creation flow', async () => {
    component.selectionnerMenu('Créer des sondages');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.menuActif).toBe('Créer des sondages');
    expect(component.menusOuverts.has('Sondages')).toBe(true);
    expect(component.creationAssessment).toBeNull();
    expect(component.popupCreationOuvert).toBe(false);
    expect(fixture.nativeElement.querySelector('app-manager-sondage')).not.toBeNull();
  });

  it('collapses the active course submenu and allows reopening it', () => {
    component.selectionnerMenu('Créer des consignes');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.submenu')).not.toBeNull();

    component.toggleMenu('Consignes & QCM');
    fixture.detectChanges();

    expect(component.menuActif).toBe('Créer des consignes');
    expect(component.menusOuverts.has('Consignes & QCM')).toBe(false);
    expect(fixture.nativeElement.querySelector('.submenu')).toBeNull();

    component.toggleMenu('Consignes & QCM');
    fixture.detectChanges();

    expect(component.menusOuverts.has('Consignes & QCM')).toBe(true);
    expect(fixture.nativeElement.querySelector('.submenu')).not.toBeNull();
  });

  it('returns from course tracking to the course catalog from the header', async () => {
    const historyBack = vi.spyOn(window.history, 'back');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const coursPage = fixture.debugElement.query(By.directive(CoursPage))?.componentInstance as
      | CoursPage
      | undefined;
    expect(coursPage).toBeDefined();
    coursPage!.selectedCourse = { id: 'course-1', titre: 'Cours test' } as CoursPage['selectedCourse'];
    coursPage!.ouvrirSuiviCours();
    fixture.detectChanges();
    expect(coursPage!.suiviCoursOuvert).toBe(true);

    const accueil = fixture.nativeElement.querySelector(
      'app-manager-header button[aria-label="Retour"]',
    ) as HTMLButtonElement;
    accueil.click();
    fixture.detectChanges();

    expect(component.menuActif).toBe('Créer des consignes');
    expect(coursPage!.selectedCourse).toBeNull();
    expect(coursPage!.suiviCoursOuvert).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Consignes & QCM');
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    expect(historyBack).not.toHaveBeenCalled();
    historyBack.mockRestore();
  });

  it('keeps the admin sidebar open when switching between learner and course content', async () => {
    vi.mocked(component.authService.hasRole).mockImplementation((role) => role === 'admin');

    expect(component.menus.map((menu) => menu.label)).toEqual([
      'Consignes & QCM',
      'Sondages',
      'Tests',
      'Utilisateurs',
    ]);
    expect(component.menus[0].children).toEqual(['Mes consignes & QCM', 'Créer des consignes']);
    expect(component.menus[1].children).toEqual(['Mes Sondages', 'Créer des sondages']);
    expect(component.userRoleLabel).toBe('Administrateur / apprenant');

    component.sidebarOuvert = true;
    component.selectionnerMenu('Mes consignes & QCM');
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    expect(component.menuActif).toBe('Mes consignes & QCM');
    expect(component.sidebarOuvert).toBe(true);
    expect(component.menusOuverts.has('Consignes & QCM')).toBe(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Votre espace apprenant');
    expect(fixture.nativeElement.querySelectorAll('app-manager-sidebar')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('.submenu')).not.toBeNull();

    component.selectionnerMenu('Créer des consignes');
    expect(component.menuActif).toBe('Créer des consignes');
    expect(component.sidebarOuvert).toBe(true);
    expect(component.menusOuverts.has('Consignes & QCM')).toBe(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.submenu')).not.toBeNull();
  });

  it('keeps the manager sidebar available when switching to learner courses and back', async () => {
    vi.mocked(component.authService.hasRole).mockImplementation((role) => role === 'manager');
    component.sidebarOuvert = true;

    component.selectionnerMenu('Mes consignes & QCM');
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    expect(component.menuActif).toBe('Mes consignes & QCM');
    expect(component.sidebarOuvert).toBe(true);

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Votre espace apprenant');
    expect(fixture.nativeElement.querySelectorAll('app-manager-sidebar')).toHaveLength(1);

    component.selectionnerMenu('Créer des consignes');
    fixture.detectChanges();

    expect(component.menuActif).toBe('Créer des consignes');
    expect(component.sidebarOuvert).toBe(true);
    expect(fixture.nativeElement.querySelector('.submenu')).not.toBeNull();
  });

  it('navigates through course creation steps and displays the process in uppercase', () => {
    component.commencerCreationCours();
    component.processusOptions = [{ id: 'quality', label: 'Qualité' }];
    component.onProcessusChange('quality');
    component.naviguerDepuisClassification(2);
    fixture.detectChanges();

    expect(component.popupMetadonneesOuvert).toBe(true);
    expect(component.classificationPlpf.processus).toBe('QUALITÉ');
    expect(fixture.nativeElement.textContent).not.toContain('Lien GED');
    expect(fixture.nativeElement.textContent).toContain('Suivant');

    component.naviguerDepuisMetadonnees({
      etape: 3,
      metadonnees: {
        titre: 'Cours de test',
        description: '',
        objectifs: '',
        modeCreation: 'pdf',
      },
    });
    expect(component.popupAssignationOuvert).toBe(false);
    expect(component.creationCoursOuverte).toBe(true);

    component.naviguerVersEtapeCreation(2);
    expect(component.creationCoursOuverte).toBe(false);
    expect(component.popupMetadonneesOuvert).toBe(true);
  });

  it('displays the administration sub-process in uppercase', () => {
    component.processusOptions = [{ id: 'admin', label: 'Administration' }];
    component.onProcessusChange('admin');
    component.lignesProduction = [{ id: 'sub-process', label: 'Gestion des achats' }];
    component.onLigneChange('sub-process');

    expect(component.classificationPlpf.ligne).toBe('GESTION DES ACHATS');
  });

  it('routes survey creation through PLPF and metadata without requiring recipients', () => {
    component.commencerCreationAssessment('sondage');
    component.processusOptions = [{ id: 'quality', label: 'Qualité' }];
    component.onProcessusChange('quality');
    component.soumettreClassification();
    component.validerMetadonnees({
      titre: 'Retour qualité',
      description: 'Questionnaire de suivi',
      objectifs: '',
      modeCreation: 'manuelle',
    });

    expect(component.popupAssignationOuvert).toBe(false);
    expect(component.contexteCreationSondage).toMatchObject({
      titre: 'Retour qualité',
      description: 'Questionnaire de suivi',
      plpf: { processus_id: 'quality' },
    });
    expect(component.creationAssessment).toBeNull();
  });

  it('routes test creation from metadata directly to the existing test form', () => {
    component.commencerCreationAssessment('test');
    component.processusOptions = [{ id: 'quality', label: 'Qualité' }];
    component.onProcessusChange('quality');
    component.soumettreClassification();
    component.validerMetadonnees({
      titre: 'Test qualité',
      description: 'Évaluation',
      objectifs: '',
      modeCreation: 'manuelle',
    });

    expect(component.popupAssignationOuvert).toBe(false);
    expect(component.contexteCreationTest).toMatchObject({
      titre: 'Test qualité',
      description: 'Évaluation',
      plpf: { processus_id: 'quality' },
      assignation: undefined,
    });
  });

  it('confirms logout with the application dialog', () => {
    const logout = vi.mocked(component.authService.logout);

    component.logout();
    fixture.detectChanges();

    expect(component.confirmationDeconnexionOuverte).toBe(true);
    expect(logout).not.toHaveBeenCalled();

    component.confirmerDeconnexion();

    expect(component.confirmationDeconnexionOuverte).toBe(false);
    expect(logout).toHaveBeenCalledOnce();
  });

  it('requires only a locally managed line for Administration', () => {
    component.processusOptions = [{ id: 'admin-process', label: 'Administration' }];
    component.onProcessusChange('admin-process');
    component.lignesProduction = [
      { id: 'admin-line', label: 'Approvisionnement' },
      { id: 'admin-line-2', label: 'Comptabilité' },
      { id: 'admin-line-3', label: 'Facturation' },
    ];
    fixture.detectChanges();

    const submit = fixture.nativeElement.querySelector(
      '[aria-labelledby="creation-plpf-title"] button:last-child',
    ) as HTMLButtonElement;
    expect(fixture.nativeElement.textContent).toContain('Ligne');
    expect(fixture.nativeElement.textContent).not.toContain('Plan');
    expect(submit.disabled).toBe(true);

    component.onLigneChange('admin-line');
    fixture.detectChanges();
    expect(submit.disabled).toBe(false);

    component.soumettreClassification();
    expect(component.selectionPlpf?.ligne_id).toBe('admin-line');
    expect(component.selectionPlpf?.plan_id).toBe('');
    expect(component.selectionPlpf?.fonction_id).toBe('');
  });

  it('requires a line and plan, but not a function, for Production', () => {
    component.commencerCreationCours();
    component.processusOptions = [{ id: 'production', label: 'Production' }];
    component.onProcessusChange('production');
    component.lignesProduction = [{ id: 'production-line', label: 'Ligne A' }];
    component.onLigneChange('production-line');
    component.plans = [{ id: 'production-plan', label: 'Plan A' }];
    component.onPlanChange('production-plan');
    fixture.detectChanges();

    const submit = fixture.nativeElement.querySelector(
      '[aria-labelledby="creation-plpf-title"] button:last-child',
    ) as HTMLButtonElement;
    expect(fixture.nativeElement.textContent).toContain('Fonction (facultative)');
    expect(submit.disabled).toBe(false);

    component.soumettreClassification();
    expect(component.selectionPlpf?.ligne_id).toBe('production-line');
    expect(component.selectionPlpf?.plan_id).toBe('production-plan');
    expect(component.selectionPlpf?.fonction_id).toBe('');
  });

  it('opens course creation directly after course metadata', () => {
    component.validerMetadonnees({
      titre: 'Formation initiale',
      description: '',
      objectifs: '',
      modeCreation: 'manuelle',
    });
    fixture.detectChanges();

    expect(component.popupAssignationOuvert).toBe(false);
    expect(component.creationCoursOuverte).toBe(true);
    expect(fixture.nativeElement.textContent).not.toContain('Assigner la consigne');
  });

  it('keeps multiple selected assignees when search results change', () => {
    const firstUser = { id: 'user-1', matricule: 'EMP-001', nom: 'Élodie Martin' };
    const secondUser = { id: 'user-2', matricule: 'EMP-002', nom: 'Paul Durand' };
    component.utilisateursAssignables = [firstUser, secondUser];
    component.basculerAssignation(firstUser);
    component.basculerAssignation(secondUser);
    component.utilisateursAssignables = [
      { id: 'user-3', matricule: 'EMP-003', nom: 'Sam Lee' },
    ];

    expect(component.utilisateursAssignablesFiltres.map((user) => user.id)).toEqual(['user-3']);
    expect(component.assignationCoursIds).toEqual(['user-1', 'user-2']);
    expect(component.utilisateursSelectionnes.map((user) => user.nom)).toEqual([
      'Élodie Martin',
      'Paul Durand',
    ]);
  });

  it('keeps multiple selected groups for course assignment', () => {
    component.basculerSelectionGroupe('group-1');
    component.basculerSelectionGroupe('group-2');

    expect(component.groupesAssignationIds).toEqual(['group-1', 'group-2']);

    component.basculerSelectionGroupe('group-1');
    expect(component.groupesAssignationIds).toEqual(['group-2']);
  });

  it('closes the group list when the pointer leaves its zone', () => {
    component.groupesDropdownOuvert = true;

    component.fermerListeGroupes();

    expect(component.groupesDropdownOuvert).toBe(false);
  });

  it('opens and closes the group list from its trigger', () => {
    component.basculerListeGroupes();
    expect(component.groupesDropdownOuvert).toBe(true);

    component.basculerListeGroupes();
    expect(component.groupesDropdownOuvert).toBe(false);
  });

  it('requires an assignment before creating a survey', () => {
    component.popupAssignationOuvert = true;
    component.creationAssessment = 'sondage';

    component.validerAssignation();

    expect(component.popupAssignationOuvert).toBe(true);
    expect(component.creationCoursOuverte).toBe(false);
    expect(component.erreurAssignation).toContain('Assignez au moins un utilisateur');
  });

  it('adds users outside the selected group without removing the group assignment', () => {
    const groupMember = { id: 'member-1', matricule: 'EMP-001', nom: 'Group member' };
    const additionalUser = { id: 'user-2', matricule: 'EMP-002', nom: 'Additional user' };
    component.groupesAssignationIds = ['group-1'];
    component.groupeAssignationId = 'group-1';
    component.utilisateursInitiaux = [groupMember];
    component.utilisateursAssignables = [additionalUser];

    component.basculerAssignation(additionalUser);

    expect(component.estUtilisateurAssigne(groupMember)).toBe(true);
    expect(component.estUtilisateurAssigne(additionalUser)).toBe(true);
    expect(component.assignationCoursIds).toEqual(['user-2']);
    expect(component.assignationExclueIds).toEqual([]);
    expect(component.resumeSelectionAssignation).toBe(' (1 groupe, 1 personne)');
  });

  it('selects every Keycloak user and keeps future search results selected', () => {
    const firstUser = { id: 'user-1', matricule: 'EMP-001', nom: 'Élodie Martin' };
    const userFromSearch = { id: 'user-101', matricule: 'EMP-101', nom: 'Sam Lee' };

    component.basculerSelectionTousUtilisateurs();
    component.utilisateursAssignables = [userFromSearch];

    expect(component.tousUtilisateursCoches).toBe(true);
    expect(component.estUtilisateurAssigne(userFromSearch)).toBe(true);

    component.basculerAssignation(userFromSearch);
    expect(component.estUtilisateurAssigne(userFromSearch)).toBe(false);
    expect(component.assignationExclueIds).toEqual(['user-101']);

    component.utilisateursAssignables = [firstUser];
    expect(component.estUtilisateurAssigne(firstUser)).toBe(true);

    component.basculerSelectionTousUtilisateurs();
    expect(component.utilisateursExclusDeTous).toEqual([]);
    expect(component.tousUtilisateursCoches).toBe(true);

    component.basculerSelectionTousUtilisateurs();
    expect(component.tousUtilisateursSelectionnes).toBe(false);
  });

  it('renders visible and searched users as checked after selecting all Keycloak users', () => {
    component.popupAssignationOuvert = true;
    component.utilisateursAssignables = [
      { id: 'user-1', matricule: 'EMP-001', nom: 'Élodie Martin' },
    ];
    component.basculerSelectionTousUtilisateurs();
    fixture.detectChanges();

    let checkboxes = Array.from(
      fixture.nativeElement.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    );
    expect(checkboxes.length).toBe(2);
    expect(checkboxes.every((checkbox) => checkbox.checked)).toBe(true);

    component.utilisateursAssignables = [
      { id: 'user-101', matricule: 'EMP-101', nom: 'Sam Lee' },
    ];
    fixture.detectChanges();

    checkboxes = Array.from(
      fixture.nativeElement.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    );
    expect(checkboxes.every((checkbox) => checkbox.checked)).toBe(true);
  });

  it('should open an existing course in the editor', () => {
    component.ouvrirCours('course-123');

    expect(component.creationCoursOuverte).toBe(true);
    expect(component.courseIdEnCours).toBe('course-123');
  });

  it('should close every popup when a menu entry is selected', () => {
    component.commencerCreationCours();
    component.selectionnerMenu('Sondages');

    expect(component.popupCreationOuvert).toBe(false);
    expect(component.popupMetadonneesOuvert).toBe(false);
    expect(component.popupAssignationOuvert).toBe(false);
    expect(component.creationCoursOuverte).toBe(false);
  });
});
