import { ChangeDetectorRef, Component, EventEmitter, OnInit, Output, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize, map, take, timeout } from 'rxjs';
import { ApiService, Course, CourseModule, ParametrageOption } from '../../../services/api/api.services';

import { QuizPage } from '../quiz/quiz.page';
import {
  CoursApercu,
  LIBELLES_STATUT,
  ModuleApercu,
} from './data/cours-apercu';

type CoursCatalogue = Omit<CoursApercu, 'statut'> & {
  statut: string;
  numero_version?: number;
  commentaire_correction?: string | null;
  ligneId: string;
  planId: string;
  fonctionId: string;
  processusLabel: string;
  ligneLabel: string;
  planLabel: string;
  fonctionLabel: string;
  assignationMatricule?: string;
  assignationNom?: string;
  courseModules: CourseModule[];
};

type PlpfNiveau = 'processus' | 'ligne' | 'plan' | 'fonction';

const CHAMPS_PLPF: Record<PlpfNiveau, [keyof CoursCatalogue, keyof CoursCatalogue]> = {
  processus: ['categorie', 'processusLabel'],
  ligne: ['ligneId', 'ligneLabel'],
  plan: ['planId', 'planLabel'],
  fonction: ['fonctionId', 'fonctionLabel'],
};

interface ProcessusTable {
  processusId: string;
  processusLabel: string;
  cours: CoursCatalogue[];
  isOpen: boolean;
}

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
  popupCreationQuizOuvert = false;
  titreQuizInitial = '';
  titreIntroductionQuizInitial = '';
  quizsCoursEnChargement = false;
  erreurChargementQuizsCours = '';
  private quizCountByCourse = new Map<string, number>();
  coursASupprimer: CoursCatalogue | null = null;
  suppressionEnCours = false;
  erreurAction = '';

  processusTables = signal<ProcessusTable[]>([]);

  constructor(
    private readonly api: ApiService,
    private readonly changeDetectorRef: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.chargerCours();
    this.chargerQuizsCours();
  }

  chargerQuizsCours(): void {
    this.quizsCoursEnChargement = true;
    this.erreurChargementQuizsCours = '';
    this.api
      .getQuizzes()
      .pipe(
        timeout({ first: 20_000 }),
        take(1),
        finalize(() => (this.quizsCoursEnChargement = false)),
      )
      .subscribe({
        next: (quizs) => {
          this.quizCountByCourse = new Map();
          for (const quiz of quizs) {
            if (!quiz.cours_id) continue;
            this.quizCountByCourse.set(
              quiz.cours_id,
              (this.quizCountByCourse.get(quiz.cours_id) ?? 0) + 1,
            );
          }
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
  }

  fermerQuizsCours(): void {
    this.quizsDuCoursOuverts = false;
    this.popupCreationQuizOuvert = false;
    this.chargerQuizsCours();
  }

  chargerCours(): void {
    this.chargement.set(true);
    this.erreurChargement.set('');
    this.api
      .getCourses()
      .pipe(
        timeout({ first: 20_000 }),
        map((courses) => courses.map((course) => this.adapterCours(course))),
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
    const groupes = new Map<string, { label: string; cours: CoursCatalogue[] }>();
    for (const cours of courses) {
      const key = cours.categorie || 'sans-processus';
      const label = cours.processusLabel || 'Sans processus';
      const groupe = groupes.get(key) || { label, cours: [] };
      groupe.cours.push(cours);
      groupes.set(key, groupe);
    }
    const tables: ProcessusTable[] = [...groupes.entries()]
      .map(([processusId, { label, cours }]) => ({
        processusId,
        processusLabel: label,
        cours: cours.sort((a, b) => a.titre.localeCompare(b.titre, 'fr')),
        isOpen: true,
      }))
      .sort((a, b) => a.processusLabel.localeCompare(b.processusLabel, 'fr'));
    this.processusTables.set(tables);
  }

  private adapterCours(course: Course): CoursCatalogue {
    const modules: ModuleApercu[] = (course.modules ?? []).map((module) => ({
      titre: module.titre,
      duree: `${module.lecons.length} leçon${module.lecons.length === 1 ? '' : 's'}`,
      items: module.lecons.map((lecon) => lecon.titre),
    }));
    const nombreLecons = modules.reduce((total, module) => total + module.items.length, 0);

    return {
      id: course.id,
      titre: course.titre,
      description: course.description ?? '',
      statut: course.statut,
      numero_version: course.numero_version ?? 0,
      commentaire_correction: course.commentaire_correction ?? null,
      categorie: course.processus_source_id ?? course.processus_id,
      ligneId: course.ligne_source_id ?? course.ligne_id ?? '',
      planId: course.plan_source_id ?? course.plan_id ?? '',
      fonctionId: course.fonction_source_id ?? course.fonction_id ?? '',
      processusLabel: course.processus_label ?? '',
      ligneLabel: course.ligne_label ?? '',
      planLabel: course.plan_label ?? '',
      fonctionLabel: course.fonction_label ?? '',
      assignationMatricule:
        course.assignations?.map((assignee) => assignee.matricule).filter(Boolean).join(', ') ??
        course.assignation_matricule ?? '',
      assignationNom:
        course.assignations?.map((assignee) => assignee.nom).join(', ') ??
        course.assignation_nom ?? '',
      duree: `${modules.length} module${modules.length === 1 ? '' : 's'} · ${nombreLecons} leçon${nombreLecons === 1 ? '' : 's'}`,
      objectifs: course.objectifs ? [course.objectifs] : [],
      modules,
      courseModules: course.modules ?? [],
      image: '',
    };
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
    this.erreurAction = '';
  }

  soumettrePourValidation(cours: CoursCatalogue): void {
    this.erreurAction = '';
    this.api.submitCourseForValidation(cours.id).subscribe({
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
    this.api.deleteCourse(cours.id).pipe(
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
      PUBLIE: 'Publié',
      ARCHIVE: 'Archivé',
    };
    return statutsApi[statut] ?? LIBELLES_STATUT[statut as keyof typeof LIBELLES_STATUT] ?? statut;
  }

  getStatutClass(statut: string): string {
    switch (statut) {
      case 'PUBLIE':
        return 'bg-[#C9F0D2] text-[#1E1E1E]';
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
