import { Component, EventEmitter, HostListener, OnInit, Output, signal } from '@angular/core';
import { finalize, map, timeout } from 'rxjs';
import { ApiService, Course, ParametrageOption } from '../../../services/api/api.services';

import { PlpfSelectComponent } from '../components/plpf-select/plpf-select.component';
import {
  CoursApercu,
  LIBELLES_STATUT,
  ModuleApercu,
} from './data/cours-apercu';

type CoursCatalogue = Omit<CoursApercu, 'statut'> & {
  statut: string;
  numero_version: number;
  commentaire_correction: string | null;
  ligneId: string;
  planId: string;
  fonctionId: string;
  processusLabel: string;
  ligneLabel: string;
  planLabel: string;
  fonctionLabel: string;
  assignationMatricule: string;
  assignationNom: string;
};

type PlpfNiveau = 'processus' | 'ligne' | 'plan' | 'fonction';

/** Champs id/libellé de chaque niveau PLPF dans un cours du catalogue. */
const CHAMPS_PLPF: Record<PlpfNiveau, [keyof CoursCatalogue, keyof CoursCatalogue]> = {
  processus: ['categorie', 'processusLabel'],
  ligne: ['ligneId', 'ligneLabel'],
  plan: ['planId', 'planLabel'],
  fonction: ['fonctionId', 'fonctionLabel'],
};

@Component({
  selector: 'app-manager-cours',
  standalone: true,
  imports: [PlpfSelectComponent],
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
  filtreProcessus = '';
  filtreLigne = '';
  filtrePlan = '';
  filtreFonction = '';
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
      image: '',
    };
  }

  get filtres(): string[] {
    return ['Tous', ...new Set(this.cours().map((cours) => this.libelleStatut(cours.statut)))];
  }

  /** Options PLPF déduites des cours : les identifiants locaux sont cohérents avec ceux stockés. */
  get processusOptions(): ParametrageOption[] {
    return this.optionsPlpf(this.cours(), 'processus');
  }

  get lignesOptions(): ParametrageOption[] {
    return this.optionsPlpf(this.coursParPlpf('processus'), 'ligne');
  }

  get plansOptions(): ParametrageOption[] {
    return this.optionsPlpf(this.coursParPlpf('processus', 'ligne'), 'plan');
  }

  get fonctionsOptions(): ParametrageOption[] {
    return this.optionsPlpf(this.coursParPlpf('processus', 'ligne', 'plan'), 'fonction');
  }

  private get filtrePlpf(): Record<PlpfNiveau, string> {
    return {
      processus: this.filtreProcessus,
      ligne: this.filtreLigne,
      plan: this.filtrePlan,
      fonction: this.filtreFonction,
    };
  }

  private idPlpf(cours: CoursCatalogue, niveau: PlpfNiveau): string {
    const [idKey] = CHAMPS_PLPF[niveau];
    return String(cours[idKey] ?? '');
  }

  private coursParPlpf(...niveaux: PlpfNiveau[]): CoursCatalogue[] {
    return this.cours().filter((cours) =>
      niveaux.every((niveau) => this.filtrePlpf[niveau] === '' || this.idPlpf(cours, niveau) === this.filtrePlpf[niveau]),
    );
  }

  private optionsPlpf(cours: CoursCatalogue[], niveau: PlpfNiveau): ParametrageOption[] {
    const [idKey, labelKey] = CHAMPS_PLPF[niveau];
    const options = new Map<string, ParametrageOption>();
    for (const item of cours) {
      const id = String(item[idKey] ?? '');
      if (id) {
        const label = String(item[labelKey] ?? id);
        options.set(id, { id, label });
      }
    }
    return [...options.values()].sort((gauche, droite) =>
      gauche.label.localeCompare(droite.label, 'fr'),
    );
  }

  get coursFiltres(): CoursCatalogue[] {
    const terme = this.recherche.trim().toLocaleLowerCase('fr');
    return this.cours().filter((cours) => {
      const statutCorrespond =
        this.filtreActif === 'Tous' || this.libelleStatut(cours.statut) === this.filtreActif;
      const plpfCorrespond =
        (!this.filtreProcessus || cours.categorie === this.filtreProcessus) &&
        (!this.filtreLigne || cours.ligneId === this.filtreLigne) &&
        (!this.filtrePlan || cours.planId === this.filtrePlan) &&
        (!this.filtreFonction || cours.fonctionId === this.filtreFonction);
      const texte = `${cours.titre} ${cours.description} ${cours.objectifs?.join(' ') ?? ''} ${cours.processusLabel} ${cours.ligneLabel} ${cours.planLabel} ${cours.fonctionLabel}`;
      return statutCorrespond && plpfCorrespond && texte.toLocaleLowerCase('fr').includes(terme);
    });
  }

  setFiltre(filtre: string): void {
    this.filtreActif = filtre;
    this.selectedCourse = null;
  }

  onFiltreProcessusChange(processusId: string): void {
    this.filtreProcessus = processusId;
    this.filtreLigne = '';
    this.filtrePlan = '';
    this.filtreFonction = '';
    this.selectedCourse = null;
  }

  onFiltreLigneChange(ligneId: string): void {
    this.filtreLigne = ligneId;
    this.filtrePlan = '';
    this.filtreFonction = '';
    this.selectedCourse = null;
  }

  onFiltrePlanChange(planId: string): void {
    this.filtrePlan = planId;
    this.filtreFonction = '';
    this.selectedCourse = null;
  }

  onFiltreFonctionChange(fonctionId: string): void {
    this.filtreFonction = fonctionId;
    this.selectedCourse = null;
  }

  rechercherCours(texte: string): void {
    this.recherche = texte.trim();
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
      CORRECTION_REQUISE: 'Correction requise',
      SOUMIS_N2: 'Soumis N2',
      VALIDE_N2: 'Validé N2',
      REJETE_N2: 'Rejeté N2',
      PUBLIE: 'Publié',
      ARCHIVE: 'Archivé',
    };
    return statutsApi[statut] ?? LIBELLES_STATUT[statut as keyof typeof LIBELLES_STATUT] ?? statut;
  }
}
