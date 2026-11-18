import { ChangeDetectorRef, Component, EventEmitter, OnInit, Output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize, take, timeout } from 'rxjs';

import { QuizPage } from '../quiz/quiz.page';
import { AssignableCourseAdministrator } from '../../../services/api/api.services';
import { CoursCatalogue, CoursCatalogueFacade, ProcessusTable } from './cours-catalogue.facade';
import { LIBELLES_STATUT } from './data/cours-apercu';

@Component({
  selector: 'app-manager-cours',
  standalone: true,
  imports: [CommonModule, FormsModule, QuizPage],
  templateUrl: './cours.page.html',
})
export class CoursPage implements OnInit {
  @Output() creationDemandee = new EventEmitter<void>();
  @Output() coursContinue = new EventEmitter<string>();

  readonly cours = signal<CoursCatalogue[]>([]);
  readonly chargement = signal(true);
  readonly erreurChargement = signal('');

  selectedCourse: CoursCatalogue | null = null;
  quizsDuCoursOuverts = false;
  modeQuestionsCours: 'banque' | 'quiz' = 'banque';
  demarrerCreationQuizInitiale = false;
  popupCreationQuizOuvert = false;
  titreQuizInitial = '';
  titreIntroductionQuizInitial = '';
  quizsCoursEnChargement = false;
  erreurChargementQuizsCours = '';
  private quizCountByCourse = new Map<string, number>();
  private questionCountByCourse = new Map<string, number>();
  private associatedQuizCountByCourse = new Map<string, number>();
  coursASupprimer: CoursCatalogue | null = null;
  suppressionEnCours = false;
  erreurAction = '';
  administrateursAssignables: AssignableCourseAdministrator[] = [];
  administrateurDelegueId = '';
  delegationEnCours = false;
  erreurDelegation = '';
  messageDelegation = '';

  processusTables = signal<ProcessusTable[]>([]);

  constructor(
    private readonly catalogue: CoursCatalogueFacade,
    private readonly changeDetectorRef: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.chargerCours();
    this.chargerQuizsCours();
    this.catalogue.getAssignableCourseAdministrators().pipe(take(1)).subscribe({
      next: (admins) => (this.administrateursAssignables = admins),
      error: (error) => {
        this.erreurDelegation =
          error.error?.detail ?? 'Impossible de charger la liste des administrateurs.';
      },
    });
  }

  chargerQuizsCours(): void {
    this.quizsCoursEnChargement = true;
    this.erreurChargementQuizsCours = '';
    this.catalogue
      .getQuizStatistics()
      .pipe(
        timeout({ first: 20_000 }),
        take(1),
        finalize(() => (this.quizsCoursEnChargement = false)),
      )
      .subscribe({
        next: (statistics) => {
          this.quizCountByCourse = statistics.quizCountByCourse;
          this.questionCountByCourse = statistics.questionCountByCourse;
          this.associatedQuizCountByCourse = statistics.associatedQuizCountByCourse;
        },
        error: (error) => {
          this.erreurChargementQuizsCours =
            (error.name === 'TimeoutError' && 'Le chargement des quiz prend trop de temps.') ||
            error.error?.detail ||
            'Impossible de charger les quiz associés aux cours.';
        },
      });
  }

  nombreQuiz(coursId: string): number {
    return this.quizCountByCourse.get(coursId) ?? 0;
  }

  nombreElementsAssocies(coursId: string): number {
    return this.associatedQuizCountByCourse.get(coursId) ?? 0;
  }

  nombreQuestionsCours(coursId: string): number {
    return this.questionCountByCourse.get(coursId) ?? 0;
  }

  ouvrirBanqueQuestionsCours(): void {
    this.ouvrirGestionQuestionsCours('banque');
  }

  ouvrirCreationQuizCours(): void {
    this.ouvrirGestionQuestionsCours('quiz');
  }

  private ouvrirGestionQuestionsCours(mode: 'banque' | 'quiz'): void {
    if (!this.selectedCourse) return;
    this.titreQuizInitial = this.nomQuizPourCours(this.selectedCourse.titre);
    this.titreIntroductionQuizInitial = '';
    this.popupCreationQuizOuvert = false;
    this.quizsDuCoursOuverts = true;
    this.modeQuestionsCours = mode;
    this.demarrerCreationQuizInitiale = false;
  }

  ouvrirQuizsCours(cours?: CoursCatalogue): void {
    if (cours) {
      this.selectedCourse = cours;
    }
    if (this.selectedCourse) {
      this.titreQuizInitial = this.nomQuizPourCours(this.selectedCourse.titre);
    }
    this.titreIntroductionQuizInitial = '';
    this.popupCreationQuizOuvert = true;
  }

  private nomQuizPourCours(titreCours: string): string {
    const nomCours = titreCours
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('fr')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return `quiz-${nomCours || 'cours'}`;
  }

  annulerCreationQuiz(): void {
    this.popupCreationQuizOuvert = false;
  }

  confirmerCreationQuiz(): void {
    const titre = this.titreQuizInitial.trim();
    if (!titre) return;
    this.popupCreationQuizOuvert = false;
    this.quizsDuCoursOuverts = true;
    this.demarrerCreationQuizInitiale = false;
  }

  fermerQuizsCours(): void {
    this.quizsDuCoursOuverts = false;
    this.popupCreationQuizOuvert = false;
    this.demarrerCreationQuizInitiale = false;
    this.modeQuestionsCours = 'banque';
    this.chargerQuizsCours();
  }

  chargerCours(): void {
    this.chargement.set(true);
    this.erreurChargement.set('');
    this.catalogue
      .getCourses()
      .pipe(
        timeout({ first: 20_000 }),
        finalize(() => this.chargement.set(false)),
      )
      .subscribe({
        next: (courses) => {
          this.cours.set(courses);
          this.buildProcessusTables(courses);
        },
        error: (error) => {
          this.erreurChargement.set(
            error.status === 401 || error.status === 403
              ? 'Votre session ne permet pas de consulter les cours. Connectez-vous avec un compte autorisé.'
              : error.name === 'TimeoutError'
                ? 'Le serveur met trop de temps à répondre. Réessayez.'
                : error.error?.detail ??
                  'Impossible de charger les cours depuis la base de données.',
          );
        },
      });
  }

  private buildProcessusTables(courses: CoursCatalogue[]): void {
    this.processusTables.set(this.catalogue.groupByProcessus(courses));
  }

  toggleProcessusTable(processusId: string): void {
    this.processusTables.update((tables) =>
      tables.map((t) =>
        t.processusId === processusId ? { ...t, isOpen: !t.isOpen } : t,
      ),
    );
  }

  ouvrirCours(cours: CoursCatalogue): void {
    this.selectedCourse = cours;
    this.administrateurDelegueId = cours.administrateurDelegueId ?? '';
    this.erreurAction = '';
    this.erreurDelegation = '';
    this.messageDelegation = '';
  }

  enregistrerAdministrateurDelegue(): void {
    if (!this.selectedCourse || this.delegationEnCours) return;
    this.delegationEnCours = true;
    this.erreurDelegation = '';
    this.messageDelegation = '';
    this.catalogue
      .updateCourseAdministrator(this.selectedCourse.id, this.administrateurDelegueId || null)
      .pipe(
        take(1),
        finalize(() => {
          this.delegationEnCours = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: (course) => {
          const delegatedId = course.administrateur_delegue_id ?? null;
          this.selectedCourse = { ...this.selectedCourse!, administrateurDelegueId: delegatedId };
          this.cours.update((items) =>
            items.map((item) =>
              item.id === course.id
                ? { ...item, administrateurDelegueId: delegatedId }
                : item,
            ),
          );
          this.buildProcessusTables(this.cours());
          this.messageDelegation = delegatedId
            ? 'L’administrateur délégué a été enregistré pour ce cours.'
            : 'La délégation a été retirée.';
        },
        error: (error) => {
          this.erreurDelegation =
            error.error?.detail ?? 'Impossible d’enregistrer l’administrateur délégué.';
        },
      });
  }

  soumettrePourValidation(cours: CoursCatalogue): void {
    this.erreurAction = '';
    this.catalogue.submitForValidation(cours.id).subscribe({
      next: (course) => {
        this.cours.update((items) =>
          items.map((item) =>
            item.id === course.id
              ? {
                  ...item,
                  statut: course.statut,
                  numero_version: course.numero_version ?? item.numero_version,
                  commentaire_correction: course.commentaire_correction ?? null,
                }
              : item,
          ),
        );
        this.buildProcessusTables(this.cours());
        this.selectedCourse = null;
      },
      error: (error) => {
        this.erreurAction =
          error.error?.detail ?? 'Impossible de soumettre le cours à la validation.';
      },
    });
  }

  demanderSuppression(cours: CoursCatalogue): void {
    this.coursASupprimer = cours;
    this.erreurAction = '';
  }

  annulerSuppression(): void {
    if (this.suppressionEnCours) return;
    this.coursASupprimer = null;
    this.erreurAction = '';
  }

  confirmerSuppression(): void {
    const cours = this.coursASupprimer;
    if (!cours || this.suppressionEnCours) return;
    this.suppressionEnCours = true;
    this.erreurAction = '';
    this.catalogue.delete(cours.id).pipe(
      timeout({ first: 20_000 }),
      take(1),
      finalize(() => {
        this.suppressionEnCours = false;
        this.changeDetectorRef.markForCheck();
      }),
    ).subscribe({
      next: () => {
        this.cours.update((items) => items.filter((item) => item.id !== cours.id));
        this.buildProcessusTables(this.cours());
        this.selectedCourse = null;
        this.coursASupprimer = null;
        this.changeDetectorRef.markForCheck();
      },
      error: (error) => {
        this.erreurAction =
          error.name === 'TimeoutError'
            ? 'La suppression prend trop de temps. Vérifiez la connexion puis réessayez.'
            : error.error?.detail ??
              (error.status === 409
                ? 'Ce cours est encore utilisé par un quiz ou une autre donnée.'
                : 'Impossible de supprimer ce cours. Réessayez plus tard.');
        this.changeDetectorRef.markForCheck();
      },
    });
  }

  fermerDetail(): void {
    this.selectedCourse = null;
  }

  libelleStatut(statut: string): string {
    const statutsApi: Record<string, string> = {
      BROUILLON: 'Brouillon',
      SOUMIS_N1: 'Soumis N1',
      VALIDE_N1: 'Validé N1',
      REJETE_N1: 'Rejeté N1',
      MODIFICATION_DEMANDEE: 'Correction requise',
      CORRECTION_REQUISE: 'Correction requise',
      SOUMIS_N2: 'Soumis N2',
      VALIDE_N2: 'Validé N2',
      REJETE_N2: 'Rejeté N2',
      PLANIFIE: 'Publication programmée',
      PUBLIE: 'Publié',
      ARCHIVE: 'Archivé',
    };
    return statutsApi[statut] ?? LIBELLES_STATUT[statut as keyof typeof LIBELLES_STATUT] ?? statut;
  }

  getStatutClass(statut: string): string {
    switch (statut) {
      case 'PUBLIE':
        return 'bg-[#C9F0D2] text-[#1E1E1E]';
      case 'PLANIFIE':
        return 'bg-[#EAF1FF] text-[#315A98]';
      case 'VALIDE_N1':
      case 'VALIDE_N2':
        return 'bg-[#CFF4D5] text-[#1E1E1E]';
      case 'SOUMIS_N1':
      case 'SOUMIS_N2':
        return 'bg-[#FFF3CD] text-[#1E1E1E]';
      case 'CORRECTION_REQUISE':
      case 'MODIFICATION_DEMANDEE':
        return 'bg-[#FDE2E2] text-[#C0392B]';
      case 'REJETE_N1':
      case 'REJETE_N2':
        return 'bg-[#FDE2E2] text-[#C0392B]';
      case 'ARCHIVE':
        return 'bg-[#E8E8E8] text-[#1E1E1E]/60';
      default:
        return 'bg-[#EFF4F0] text-[#1E1E1E]';
    }
  }
}
