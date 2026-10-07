import { Component, EventEmitter, HostListener, OnInit, Output, signal } from '@angular/core';
import { finalize, map, timeout } from 'rxjs';
import { ApiService, Course } from '../../../services/api/api.services';

import {
  CoursApercu,
  LIBELLES_STATUT,
  ModuleApercu,
} from './data/cours-apercu';

type CoursCatalogue = Omit<CoursApercu, 'statut'> & { statut: string };

@Component({
  selector: 'app-manager-cours',
  standalone: true,
  templateUrl: './cours.page.html',
})
export class CoursPage implements OnInit {
  @Output() creationDemandee = new EventEmitter<void>();
  @Output() coursContinue = new EventEmitter<string>();

  readonly cours = signal<CoursCatalogue[]>([]);
  readonly chargement = signal(true);
  readonly erreurChargement = signal('');

  filtreActif = 'Tous';
  recherche = '';
  selectedCourse: CoursCatalogue | null = null;
  coursASupprimer: CoursCatalogue | null = null;
  suppressionEnCours = false;
  erreurAction = '';

  constructor(private readonly api: ApiService) {}

  ngOnInit(): void {
    this.chargerCours();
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
      next: (courses) => this.cours.set(courses),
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
      categorie: course.processus_id,
      duree: `${modules.length} module${modules.length === 1 ? '' : 's'} · ${nombreLecons} leçon${nombreLecons === 1 ? '' : 's'}`,
      objectifs: course.objectifs ? [course.objectifs] : [],
      modules,
      image: '',
    };
  }

  get filtres(): string[] {
    return ['Tous', ...new Set(this.cours().map((cours) => this.libelleStatut(cours.statut)))];
  }

  get coursFiltres(): CoursCatalogue[] {
    const terme = this.recherche.trim().toLocaleLowerCase('fr');
    return this.cours().filter((cours) => {
      const statutCorrespond =
        this.filtreActif === 'Tous' || this.libelleStatut(cours.statut) === this.filtreActif;
      const texte = `${cours.titre} ${cours.description} ${cours.objectifs?.join(' ') ?? ''}`;
      return statutCorrespond && texte.toLocaleLowerCase('fr').includes(terme);
    });
  }

  setFiltre(filtre: string): void {
    this.filtreActif = filtre;
    this.selectedCourse = null;
  }

  rechercherCours(texte: string): void {
    this.recherche = texte.trim();
  }

  ouvrirCours(cours: CoursCatalogue): void {
    this.selectedCourse = cours;
    this.erreurAction = '';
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
    this.api.deleteCourse(cours.id).subscribe({
      next: () => {
        this.cours.update((items) => items.filter((item) => item.id !== cours.id));
        this.selectedCourse = null;
        this.coursASupprimer = null;
        this.suppressionEnCours = false;
      },
      error: (error) => {
        this.erreurAction =
          error.error?.detail ?? 'Impossible de supprimer ce cours. Réessayez plus tard.';
        this.suppressionEnCours = false;
      },
    });
  }

  @HostListener('document:keydown.escape')
  fermerConfirmationAvecEchap(): void {
    this.annulerSuppression();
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
      SOUMIS_N2: 'Soumis N2',
      VALIDE_N2: 'Validé N2',
      REJETE_N2: 'Rejeté N2',
      PUBLIE: 'Publié',
      ARCHIVE: 'Archivé',
    };
    return statutsApi[statut] ?? LIBELLES_STATUT[statut as keyof typeof LIBELLES_STATUT] ?? statut;
  }
}
