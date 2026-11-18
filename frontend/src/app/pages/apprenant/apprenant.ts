import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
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
  QuizQuestion,
} from '../../services/api/api.services';
import { ManagerHeaderComponent } from '../manager/components/header/header.component';
import { ManagerSidebarComponent } from '../manager/components/sidebar/sidebar.component';
import { ConfirmationDialogComponent } from '../../shared/confirmation-dialog.component';

@Component({
  selector: 'app-user',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ManagerHeaderComponent,
    ManagerSidebarComponent,
    ConfirmationDialogComponent,
  ],
  templateUrl: './apprenant.html',
  styleUrl: './apprenant.css',
})
export class UserComponent implements OnInit {
  readonly menus = [
    { label: 'Cours & Formations', icon: 'book-open' },
    { label: 'Quiz', icon: 'list-checks' },
    { label: 'Sondages', icon: 'clipboard-list' },
    { label: 'Tests', icon: 'list-checks' },
  ];
  menuActif = 'Cours & Formations';
  sidebarOuvert = false;
  panneauOuvert = true;
  cours: Course[] = [];
  coursSelectionne: Course | null = null;
  quizs: Quiz[] = [];
  quizSelectionne: Quiz | null = null;
  reponses: Record<string, string | string[] | Record<string, string>> = {};
  tentative: QuizAttempt | null = null;
  quizEnChargement = false;
  tentativeEnCours = false;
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

  get descriptionMenu(): string {
    switch (this.menuActif) {
      case 'Sondages':
        return 'Retrouvez les questionnaires qui vous sont proposés.';
      case 'Quiz':
        return 'Réalisez les quiz qui vous sont attribués. Chaque résultat est calculé sur 20 points.';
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
    this.menuActif = menu;
    this.coursSelectionne = null;
    this.quizSelectionne = null;
    this.sidebarOuvert = false;
    if (menu === 'Quiz') this.chargerQuizs();
  }

  ouvrirCours(cours: Course): void {
    void this.router.navigate(['/apprenant', 'cours', cours.id]);
  }

  fermerCours(): void {
    this.coursSelectionne = null;
  }

  chargerQuizs(): void {
    this.quizEnChargement = true;
    this.erreurQuiz = '';
    this.api
      .getPublishedQuizzes()
      .pipe(
        take(1),
        finalize(() => {
          this.quizEnChargement = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (quizs) => {
          this.quizs = quizs;
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.erreurQuiz =
            error.error?.detail ?? 'Impossible de charger les quiz qui vous sont attribués.';
          this.cdr.markForCheck();
        },
      });
  }

  ouvrirQuiz(quiz: Quiz): void {
    this.quizSelectionne = quiz;
    this.reponses = {};
    this.tentative = null;
    this.erreurQuiz = '';
  }

  fermerQuiz(): void {
    this.quizSelectionne = null;
    this.reponses = {};
    this.tentative = null;
    this.erreurQuiz = '';
  }

  repondreChoix(questionId: string, optionId: string): void {
    this.reponses[questionId] = optionId;
  }

  repondreChoixMultiples(questionId: string, optionId: string, checked: boolean): void {
    const selected = new Set(
      Array.isArray(this.reponses[questionId]) ? (this.reponses[questionId] as string[]) : [],
    );
    if (checked) selected.add(optionId);
    else selected.delete(optionId);
    this.reponses[questionId] = [...selected];
  }

  choixMultipleSelectionne(questionId: string, optionId: string): boolean {
    const value = this.reponses[questionId];
    return Array.isArray(value) && value.includes(optionId);
  }

  reponseMatrice(questionId: string, rowId: string): string {
    const value = this.reponses[questionId];
    return value && !Array.isArray(value) && typeof value === 'object' ? (value[rowId] ?? '') : '';
  }

  repondreMatrice(questionId: string, rowId: string, columnId: string): void {
    const current = this.reponses[questionId];
    const matrix =
      current && !Array.isArray(current) && typeof current === 'object' ? { ...current } : {};
    if (columnId) matrix[rowId] = columnId;
    else delete matrix[rowId];
    this.reponses[questionId] = matrix;
  }

  questions(quiz: Quiz): QuizQuestion[] {
    return quiz.questions ?? [];
  }

  questionId(question: QuizQuestion, index: number): string {
    return question.id ?? `legacy-question-${index + 1}`;
  }
  peutOuvrirQuiz(quiz: Quiz): boolean {
    return this.quizDisponible(quiz);
  }

  libelleActionQuiz(quiz: Quiz): string {
    return (quiz.settings?.attemptsUsed ?? 0) > 0 ? 'Retenter' : 'Commencer';
  }

  quizDisponible(quiz: Quiz): boolean {
    const now = Date.now();
    const start = quiz.settings?.availableFrom;
    const end = quiz.settings?.availableUntil;
    return (!start || Date.parse(start) <= now) && (!end || Date.parse(end) >= now);
  }

  soumettreQuiz(): void {
    const quiz = this.quizSelectionne;
    if (!quiz || this.tentativeEnCours) return;
    this.tentativeEnCours = true;
    this.erreurQuiz = '';
    const answers: Record<string, unknown> = { ...this.reponses };
    for (const [index, question] of this.questions(quiz).entries()) {
      if (question.type !== 'RANKING') continue;
      const questionId = this.questionId(question, index);
      const value = answers[questionId];
      if (typeof value === 'string') {
        answers[questionId] = value
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean);
      }
    }
    this.api
      .submitQuizAttempt(quiz.id, answers)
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
          this.quizSelectionne = {
            ...quiz,
            settings: {
              ...quiz.settings,
              attemptsUsed: (quiz.settings?.attemptsUsed ?? 0) + 1,
              lastAttempt: result,
            },
          };
          this.quizs = this.quizs.map((item) =>
            item.id === quiz.id ? this.quizSelectionne! : item,
          );
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.erreurQuiz =
            error.error?.detail ??
            (error.name === 'TimeoutError'
              ? 'Le délai d’enregistrement est dépassé. La tentative a peut-être été enregistrée ; rechargez vos quiz avant de réessayer.'
              : 'Impossible d’enregistrer vos réponses.');
          this.cdr.markForCheck();
        },
      });
  }

  libelleTypeQuestion(question: QuizQuestion): string {
    return question.type ?? question.type_question;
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
    this.menuActif = 'Cours & Formations';
    this.coursSelectionne = null;
  }
}
