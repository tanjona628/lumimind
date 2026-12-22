import { ChangeDetectorRef, Component, HostListener, Input, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Observable, finalize, map, take, timeout } from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import {
  ApiService,
  Course,
  Quiz,
  QuizAttempt,
  QuizAttemptSession,
} from '../../services/api/api.services';
import { ManagerHeaderComponent } from '../manager/components/header/header.component';
import { ManagerSidebarComponent } from '../manager/components/sidebar/sidebar.component';
import { ConfirmationDialogComponent } from '../../shared/confirmation-dialog.component';
import { CourseQuizzesComponent } from './course-quizzes/course-quizzes.component';
import { SurveyParticipantComponent } from './survey-participant.component';
import { QuizPreviewComponent } from '../manager/quiz/quiz-preview.component';
import type { QuizAttemptSubmission } from '../manager/quiz/quiz-preview.component';
import { CoursCatalogueFacade } from '../manager/cours/cours-catalogue.facade';
import { ReclamationsPageComponent } from '../reclamations/reclamations.page';

interface ProcessusCoursTable {
  processusId: string;
  processusLabel: string;
  cours: Course[];
  isOpen: boolean;
  filtreLigne: string;
  filtrePlan: string;
  filtreFonction: string;
}

type ChampPlpf = 'ligne' | 'plan' | 'fonction';

interface OptionPlpf {
  value: string;
  label: string;
}

@Component({
  selector: 'app-user',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ManagerHeaderComponent,
    ManagerSidebarComponent,
    ConfirmationDialogComponent,
    CourseQuizzesComponent,
    SurveyParticipantComponent,
    ReclamationsPageComponent,
    QuizPreviewComponent,
  ],
  templateUrl: './apprenant.html',
  styleUrl: './apprenant.css',
})
export class UserComponent implements OnInit {
  @Input() afficherNavigation = true;

  get menus(): Array<{ label: string; icon: string }> {
    return [
      {
        label: this.estManagerOuAdministrateur ? 'Mes consignes & QCM' : 'Consignes & QCM',
        icon: 'book-open',
      },
      { label: 'Sondages', icon: 'clipboard-list' },
      { label: 'Tests', icon: 'list-checks' },
      { label: 'Réclamations', icon: 'message-circle' },
    ];
  }

  get menuActifSidebar(): string {
    return this.menuActif === 'Cours_QCM' && this.estManagerOuAdministrateur
      ? 'Mes consignes & QCM'
      : this.menuActif;
  }

  get estManagerOuAdministrateur(): boolean {
    return (
      this.authService.hasRole('manager') ||
      this.authService.hasRole('admin') ||
      this.authService.hasRole('superadmin')
    );
  }

  get userRoleLabel(): string {
    if (this.authService.hasRole('admin') || this.authService.hasRole('superadmin')) {
      return 'Administrateur / apprenant';
    }
    if (this.authService.hasRole('manager')) return 'Manager / apprenant';
    return 'Apprenant';
  }

  menuActif = 'Cours_QCM';
  sidebarOuvert = false;
  panneauOuvert = true;
  cours: Course[] = [];
  groupesCours: ProcessusCoursTable[] = [];
  coursSelectionne: Course | null = null;
  courseQuizId: string | null = null;
  quizSelectionne: Quiz | null = null;
  quizFormulaireActif = false;
  reponsesSoumises: Record<string, unknown> = {};
  tentative: QuizAttempt | null = null;
  tentativeEnCours = false;
  sessionQuiz: QuizAttemptSession | null = null;
  chargementSessionQuiz = false;
  erreurQuiz = '';
  chargement = true;
  erreur = '';
  chargementQcms = false;
  erreurChargementQcms = '';
  nombreQcmsParCours = new Map<string, number>();
  recherche = '';
  confirmationDeconnexionOuverte = false;
  private requeteCours = 0;

  constructor(
    public readonly authService: AuthService,
    private readonly api: ApiService,
    private readonly coursCatalogue: CoursCatalogueFacade,
    private readonly cdr: ChangeDetectorRef,
    private readonly router: Router,
  ) {}

  ngOnInit(): void {
    const menuActif = this.router.getCurrentNavigation()?.extras.state?.['menuActif'];
    if (menuActif === 'Sondages') this.menuActif = menuActif;
    this.chargerCours();
  }

  @HostListener('window:focus')
  actualiserAuRetourDansLaFenetre(): void {
    if (!this.chargement && this.menuActif === 'Cours_QCM') {
      this.chargerCours();
    }
  }

  get descriptionMenu(): string {
    switch (this.menuActif) {
      case 'Sondages':
        return 'Retrouvez les questionnaires qui vous sont proposés.';
      case 'Tests':
        return 'Consultez les évaluations qui vous sont destinées.';
      case 'Réclamations':
        return 'Déposez une réclamation et suivez sa prise en charge.';
      default:
        return 'Retrouvez ici les consignes publiées qui vous sont attribuées, ainsi que leur programme et leurs supports.';
    }
  }

  get coursFiltres(): Course[] {
    const terme = this.recherche.trim().toLocaleLowerCase('fr');
    if (!terme) return this.cours;

    return this.cours.filter((cours) =>
      [
        cours.titre,
        cours.description,
        cours.processus_label,
        cours.ligne_label,
        cours.plan_label,
        cours.fonction_label,
      ].some((valeur) => valeur?.toLocaleLowerCase('fr').includes(terme)),
    );
  }

  lignesDisponibles(groupe: ProcessusCoursTable): OptionPlpf[] {
    return this.optionsPlpf(groupe.cours, 'ligne');
  }

  plansDisponibles(groupe: ProcessusCoursTable): OptionPlpf[] {
    const cours = groupe.cours.filter(
      (item) =>
        !groupe.filtreLigne ||
        this.valeurFiltrePlpf(item, 'ligne') === groupe.filtreLigne,
    );
    return this.optionsPlpf(cours, 'plan');
  }

  fonctionsDisponibles(groupe: ProcessusCoursTable): OptionPlpf[] {
    const cours = groupe.cours.filter(
      (item) =>
        (!groupe.filtreLigne ||
          this.valeurFiltrePlpf(item, 'ligne') === groupe.filtreLigne) &&
        (!groupe.filtrePlan ||
          this.valeurFiltrePlpf(item, 'plan') === groupe.filtrePlan),
    );
    return this.optionsPlpf(cours, 'fonction');
  }

  filtresPlpfActifs(groupe: ProcessusCoursTable): boolean {
    return !!(groupe.filtreLigne || groupe.filtrePlan || groupe.filtreFonction);
  }

  coursFiltresPourGroupe(groupe: ProcessusCoursTable): Course[] {
    return groupe.cours.filter(
      (cours) =>
        (!groupe.filtreLigne ||
          this.valeurFiltrePlpf(cours, 'ligne') === groupe.filtreLigne) &&
        (!groupe.filtrePlan ||
          this.valeurFiltrePlpf(cours, 'plan') === groupe.filtrePlan) &&
        (!groupe.filtreFonction ||
          this.valeurFiltrePlpf(cours, 'fonction') === groupe.filtreFonction),
    );
  }

  get groupesCoursFiltres(): ProcessusCoursTable[] {
    const coursIdsFiltres = new Set(this.coursFiltres.map((cours) => cours.id));
    return this.groupesCours
      .map((groupe) => ({
        ...groupe,
        cours: groupe.cours.filter((cours) => coursIdsFiltres.has(cours.id)),
      }))
      .filter((groupe) => groupe.cours.length > 0);
  }

  chargerCours(): void {
    const requete = ++this.requeteCours;
    this.chargement = true;
    this.chargementQcms = false;
    this.erreur = '';
    this.erreurChargementQcms = '';
    this.nombreQcmsParCours = new Map();
    this.api
      .getAssignedCourses()
      .pipe(
        take(1),
        timeout({ first: 20_000 }),
        finalize(() => {
          if (requete === this.requeteCours) {
            this.chargement = false;
            this.cdr.detectChanges();
          }
        }),
      )
      .subscribe({
        next: (cours) => {
          if (requete !== this.requeteCours) return;
          this.cours = cours;
          this.groupesCours = this.grouperCoursParProcessus(cours);
          this.chargerNombreQcms(requete);
          this.cdr.detectChanges();
        },
        error: (error) => {
          if (requete !== this.requeteCours) return;
          this.erreur = error.name === 'TimeoutError'
            ? 'Le chargement des formations prend trop de temps. Vérifiez votre connexion puis réessayez.'
            : error.error?.detail ??
              'Une erreur est survenue pendant le chargement des formations.';
          this.cdr.detectChanges();
        },
      });
  }

  toggleProcessusTable(processusId: string): void {
    this.groupesCours = this.groupesCours.map((groupe) =>
      groupe.processusId === processusId ? { ...groupe, isOpen: !groupe.isOpen } : groupe,
    );
  }

  changerFiltreLigne(processusId: string, value: string): void {
    this.groupesCours = this.groupesCours.map((groupe) =>
      groupe.processusId === processusId
        ? { ...groupe, filtreLigne: value, filtrePlan: '', filtreFonction: '' }
        : groupe,
    );
  }

  changerFiltrePlan(processusId: string, value: string): void {
    this.groupesCours = this.groupesCours.map((groupe) =>
      groupe.processusId === processusId
        ? { ...groupe, filtrePlan: value, filtreFonction: '' }
        : groupe,
    );
  }

  changerFiltreFonction(processusId: string, value: string): void {
    this.groupesCours = this.groupesCours.map((groupe) =>
      groupe.processusId === processusId ? { ...groupe, filtreFonction: value } : groupe,
    );
  }

  reinitialiserFiltres(processusId: string): void {
    this.groupesCours = this.groupesCours.map((groupe) =>
      groupe.processusId === processusId
        ? { ...groupe, filtreLigne: '', filtrePlan: '', filtreFonction: '' }
        : groupe,
    );
  }

  private grouperCoursParProcessus(cours: Course[]): ProcessusCoursTable[] {
    const groupes = new Map<string, ProcessusCoursTable>();
    for (const coursItem of cours) {
      const processusId = coursItem.processus_source_id ?? coursItem.processus_id ?? 'sans-processus';
      const groupe = groupes.get(processusId) ?? {
        processusId,
        processusLabel: coursItem.processus_label || 'Sans processus',
        cours: [],
        isOpen: false,
        filtreLigne: '',
        filtrePlan: '',
        filtreFonction: '',
      };
      groupe.cours.push(coursItem);
      groupes.set(processusId, groupe);
    }

    return [...groupes.values()]
      .map((groupe) => ({
        ...groupe,
        cours: groupe.cours.sort((a, b) => a.titre.localeCompare(b.titre, 'fr')),
      }))
      .sort((a, b) => a.processusLabel.localeCompare(b.processusLabel, 'fr'));
  }

  private chargerNombreQcms(requete: number): void {
    if (!this.cours.length) {
      this.chargementQcms = false;
      return;
    }

    this.chargementQcms = true;
    const nombresQcms$: Observable<Map<string, number>> = this.estManagerOuAdministrateur
      ? this.coursCatalogue
          .getQuizStatistics()
          .pipe(map((statistiques) => statistiques.quizCountByCourse))
      : this.api.getPublishedQuizzes().pipe(map((quizs) => this.compterQcmsPublies(quizs)));

    nombresQcms$
      .pipe(
        timeout({ first: 20_000 }),
        take(1),
        finalize(() => {
          if (requete === this.requeteCours) {
            this.chargementQcms = false;
            this.cdr.detectChanges();
          }
        }),
      )
      .subscribe({
        next: (nombreParCours) => {
          if (requete !== this.requeteCours) return;
          this.nombreQcmsParCours = nombreParCours;
          this.cdr.detectChanges();
        },
        error: (error) => {
          if (requete !== this.requeteCours) return;
          this.erreurChargementQcms =
            error.error?.detail ??
            (error.name === 'TimeoutError'
              ? 'Le chargement du nombre de QCM prend trop de temps.'
              : 'Impossible de charger le nombre de QCM disponibles.');
          this.cdr.detectChanges();
        },
      });
  }

  private compterQcmsPublies(quizs: Quiz[]): Map<string, number> {
    const nombreParCours = new Map<string, number>();
    for (const quiz of quizs) {
      const estBanqueDeQuestions =
        quiz.settings?.questionBank === true ||
        (quiz.settings?.questionBank === undefined &&
          quiz.module_id !== null &&
          quiz.module_id !== undefined &&
          quiz.settings === undefined);
      if (estBanqueDeQuestions) continue;

      const coursId = quiz.cours_id ?? quiz.settings?.courseId;
      if (coursId) {
        nombreParCours.set(coursId, (nombreParCours.get(coursId) ?? 0) + 1);
      }
    }
    return nombreParCours;
  }

  nombreQcms(coursId: string): number {
    return this.nombreQcmsParCours.get(coursId) ?? 0;
  }

  nombreDocuments(cours: Course): number {
    return (
      cours.documents?.length ||
      [cours.pdf_url, cours.docx_url, cours.pptx_url, cours.xlsx_url].filter(Boolean).length
    );
  }

  private optionsPlpf(cours: Course[], champ: ChampPlpf): OptionPlpf[] {
    const options = new Map<string, string>();
    for (const coursItem of cours) {
      const option = this.optionPlpf(coursItem, champ);
      if (option) options.set(option.value, option.label);
    }

    return [...options.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  }

  private valeurFiltrePlpf(cours: Course, champ: ChampPlpf): string {
    return this.optionPlpf(cours, champ)?.value ?? '';
  }

  private optionPlpf(cours: Course, champ: ChampPlpf): OptionPlpf | null {
    let id: string | null | undefined;
    let label: string | undefined;
    switch (champ) {
      case 'ligne':
        id = cours.ligne_source_id ?? cours.ligne_id;
        label = cours.ligne_label;
        break;
      case 'plan':
        id = cours.plan_source_id ?? cours.plan_id;
        label = cours.plan_label;
        break;
      case 'fonction':
        id = cours.fonction_source_id ?? cours.fonction_id;
        label = cours.fonction_label;
        break;
    }

    const libelle = label?.trim() ?? '';
    if (!id && !libelle) return null;
    return { value: id || `libelle:${libelle}`, label: libelle || id || '' };
  }

  selectionnerMenu(menu: string): void {
    const menuInterne =
      menu === 'Consignes & QCM' || menu === 'Mes consignes & QCM' ? 'Cours_QCM' : menu;
    if (!this.menus.some((item) => item.label === menu)) return;
    this.menuActif = menuInterne;
    this.coursSelectionne = null;
    this.fermerQuiz();
    this.sidebarOuvert = false;
  }

  ouvrirCours(cours: Course): void {
    const espaceRetour = !this.afficherNavigation
      ? this.authService.hasRole('admin') || this.authService.hasRole('superadmin')
        ? 'admin'
        : this.authService.hasRole('manager')
          ? 'manager'
          : null
      : null;

    if (espaceRetour) {
      void this.router.navigate(['/apprenant', 'cours', cours.id], {
        queryParams: { retour: espaceRetour },
      });
      return;
    }

    void this.router.navigate(['/apprenant', 'cours', cours.id]);
  }

  fermerCours(): void {
    this.coursSelectionne = null;
  }

  ouvrirQuizCours(cours: Course): void {
    this.courseQuizId = cours.id;
    this.quizSelectionne = null;
    this.quizFormulaireActif = false;
    this.reponsesSoumises = {};
    this.tentative = null;
    this.sessionQuiz = null;
    this.chargementSessionQuiz = false;
    this.erreurQuiz = '';
  }

  selectionnerQuizCours(quiz: Quiz): void {
    this.courseQuizId = null;
    this.quizSelectionne = quiz;
    this.quizFormulaireActif = false;
    this.reponsesSoumises = {};
    this.tentative = null;
    this.sessionQuiz = null;
    this.chargementSessionQuiz = false;
    this.erreurQuiz = '';
    if ((quiz.duree_minutes ?? 0) > 0) {
      this.chargementSessionQuiz = true;
      this.api
        .startQuizAttempt(quiz.id)
        .pipe(
          take(1),
          finalize(() => {
            this.chargementSessionQuiz = false;
            this.cdr.markForCheck();
          }),
        )
        .subscribe({
          next: (session) => {
            if (this.quizSelectionne?.id === quiz.id) {
              this.sessionQuiz = session;
              this.cdr.markForCheck();
            }
          },
          error: (error) => {
            if (this.quizSelectionne?.id === quiz.id) {
              this.erreurQuiz =
                error.error?.detail ?? 'Impossible de démarrer la tentative.';
              this.cdr.markForCheck();
            }
          },
        });
    }
  }

  fermerQuiz(): void {
    this.courseQuizId = null;
    this.quizSelectionne = null;
    this.quizFormulaireActif = false;
    this.reponsesSoumises = {};
    this.tentative = null;
    this.sessionQuiz = null;
    this.chargementSessionQuiz = false;
    this.tentativeEnCours = false;
    this.erreurQuiz = '';
  }

  soumettreQuiz(soumission: QuizAttemptSubmission): void {
    const quiz = this.quizSelectionne;
    if (!quiz || this.tentativeEnCours) return;
    if ((quiz.duree_minutes ?? 0) > 0 && !this.sessionQuiz) {
      this.erreurQuiz = 'La tentative chronométrée n’a pas pu démarrer.';
      return;
    }
    this.tentativeEnCours = true;
    this.erreurQuiz = '';
    this.reponsesSoumises = soumission.answers;
    this.api
      .submitQuizAttempt(quiz.id, soumission.answers, soumission.skippedQuestionIds)
      .pipe(
        timeout({ first: 30_000 }),
        take(1),
        finalize(() => {
          this.tentativeEnCours = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (result) => {
          this.tentative = result;
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.erreurQuiz =
            error.error?.detail ??
            (error.name === 'TimeoutError'
              ? 'Le délai d’enregistrement est dépassé. La tentative a peut-être été enregistrée ; rechargez vos QCM avant de réessayer.'
              : 'Impossible d’enregistrer vos réponses.');
          this.cdr.markForCheck();
        },
      });
  }

  possedeDocument(cours: Course): boolean {
    return !!(cours.pdf_url || cours.docx_url || cours.pptx_url || cours.xlsx_url);
  }

  toggleSidebar(): void {
    this.sidebarOuvert = !this.sidebarOuvert;
  }

  togglePanneau(): void {
    if (window.innerWidth < 768) {
      this.sidebarOuvert = !this.sidebarOuvert;
      return;
    }

    this.panneauOuvert = !this.panneauOuvert;
  }

  demanderDeconnexion(): void {
    this.confirmationDeconnexionOuverte = true;
  }

  confirmerDeconnexion(): void {
    this.confirmationDeconnexionOuverte = false;
    this.authService.logout();
  }

  annulerDeconnexion(): void {
    this.confirmationDeconnexionOuverte = false;
  }

  retourAccueil(): void {
    this.menuActif = 'Cours_QCM';
    this.coursSelectionne = null;
    this.fermerQuiz();
  }
}
