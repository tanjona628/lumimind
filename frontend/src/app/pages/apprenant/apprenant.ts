import { ChangeDetectorRef, Component, HostListener, Input, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize, take, timeout } from 'rxjs';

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
import { QuizPreviewComponent } from '../manager/quiz/quiz-preview.component';
import type { QuizAttemptSubmission } from '../manager/quiz/quiz-preview.component';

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
  recherche = '';
  confirmationDeconnexionOuverte = false;

  constructor(
    public readonly authService: AuthService,
    private readonly api: ApiService,
    private readonly cdr: ChangeDetectorRef,
    private readonly router: Router,
  ) {}

  ngOnInit(): void {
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
      default:
        return 'Retrouvez ici les formations publiées qui vous sont attribuées, ainsi que leur programme et leurs supports.';
    }
  }

  get coursFiltres(): Course[] {
    const terme = this.recherche.trim().toLocaleLowerCase('fr');
    if (!terme) {
      return this.cours;
    }

    return this.cours.filter((cours) =>
      [cours.titre, cours.description, cours.processus_label].some((valeur) =>
        valeur?.toLocaleLowerCase('fr').includes(terme),
      ),
    );
  }

  chargerCours(): void {
    this.chargement = true;
    this.erreur = '';
    this.api
      .getAssignedCourses()
      .pipe(
        take(1),
        finalize(() => {
          this.chargement = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (cours) => {
          this.cours = cours;
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.erreur =
            error.error?.detail ?? 'Une erreur est survenue pendant le chargement des formations.';
          this.cdr.markForCheck();
        },
      });
  }

  selectionnerMenu(menu: string): void {
    const menuInterne = menu === 'Mes consignes & QCM' ? 'Cours_QCM' : menu;
    if (!this.menus.some((item) => item.label === menu)) return;
    this.menuActif = menuInterne;
    this.coursSelectionne = null;
    this.fermerQuiz();
    this.sidebarOuvert = false;
  }

  ouvrirCours(cours: Course): void {
    void this.router.navigate(['/apprenant', 'cours', cours.id]);
  }

  fermerCours(): void {
    this.coursSelectionne = null;
  }

  ouvrirQuizCours(cours: Course): void {
    this.courseQuizId = cours.id;
    this.quizSelectionne = null;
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
