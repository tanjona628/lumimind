import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, HostListener, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { forkJoin, Observable, finalize, take, timeout } from 'rxjs';
import {
  ApiService,
  Course,
  EvaluationTestRecord,
  SurveyRecord,
} from '../../../services/api/api.services';

type PublicationType = 'cours' | 'sondage' | 'test';
type PublicationResponse = Course | SurveyRecord | EvaluationTestRecord;

interface ModulePlanification {
  id: string;
  titre: string;
  ordre: number;
  dateOuverture: string;
}

interface PublicationItem {
  id: string;
  type: PublicationType;
  titre: string;
  statut: string;
  datePublication: string | null;
  publieLe: string | null;
  classification: string;
  cours?: Course;
  sondage?: SurveyRecord;
  test?: EvaluationTestRecord;
}

@Component({
  selector: 'app-publication-planification',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './publication-planification.page.html',
  styleUrl: './publication-planification.page.css',
})
export class PublicationPlanificationPage implements OnInit {
  contenus: PublicationItem[] = [];
  contenuSelectionne: PublicationItem | null = null;
  fenetreOuverte = false;
  modules: ModulePlanification[] = [];
  datePublication = '';
  chargement = true;
  sauvegardeEnCours = false;
  publicationEnCours = false;
  erreur = '';
  message = '';

  constructor(
    private readonly api: ApiService,
    private readonly changeDetectorRef: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.chargerContenus();
  }

  get publicationPossible(): boolean {
    return this.contenuSelectionne?.statut === 'VALIDE_N1'
      || this.contenuSelectionne?.statut === 'PLANIFIE';
  }

  chargerContenus(): void {
    this.chargement = true;
    this.erreur = '';
    forkJoin({
      cours: this.api.getMyCourses(),
      sondages: this.api.getMySurveys(),
      tests: this.api.getMyTests(),
    }).pipe(
      take(1),
      timeout({ first: 20_000 }),
      finalize(() => {
        this.chargement = false;
        this.changeDetectorRef.markForCheck();
      }),
    ).subscribe({
      next: ({ cours, sondages, tests }) => {
        this.contenus = [
          ...cours.map((course) => this.depuisCours(course)),
          ...sondages.map((survey) => this.depuisSondage(survey)),
          ...tests.map((test) => this.depuisTest(test)),
        ];
        if (this.contenuSelectionne) {
          const actualise = this.contenus.find((item) =>
            item.id === this.contenuSelectionne?.id && item.type === this.contenuSelectionne?.type,
          );
          if (actualise) {
            const fenetreDejaOuverte = this.fenetreOuverte;
            this.selectionnerContenu(actualise);
            this.fenetreOuverte = fenetreDejaOuverte;
          } else {
            this.contenuSelectionne = null;
            this.modules = [];
            this.datePublication = '';
            this.fenetreOuverte = false;
          }
        }
      },
      error: (error) => {
        this.erreur = error.name === 'TimeoutError'
          ? 'Le chargement des contenus prend trop de temps. Vérifiez que l’API est disponible, puis réessayez.'
          : error.error?.detail ?? 'Impossible de charger les contenus de publication.';
      },
    });
  }

  selectionnerContenu(contenu: PublicationItem): void {
    this.contenuSelectionne = contenu;
    this.fenetreOuverte = true;
    this.message = '';
    this.erreur = '';
    this.datePublication = this.versDateLocale(contenu.datePublication);
    this.modules = contenu.type === 'cours'
      ? (contenu.cours?.modules ?? []).map((module) => ({
          id: module.id,
          titre: module.titre,
          ordre: module.ordre,
          dateOuverture: this.versDateLocale(module.date_ouverture ?? null),
        }))
      : [];
  }

  fermerFenetre(): void {
    if (this.sauvegardeEnCours || this.publicationEnCours) return;
    this.fenetreOuverte = false;
  }

  @HostListener('document:keydown.escape')
  fermerAvecEchap(): void {
    this.fermerFenetre();
  }

  enregistrerPlanning(): void {
    const contenu = this.contenuSelectionne;
    if (!contenu || this.sauvegardeEnCours) return;
    if (this.datePublication && Number.isNaN(Date.parse(this.datePublication))) {
      this.erreur = 'La date de publication choisie est invalide.';
      return;
    }
    if (this.modules.some((module) =>
      module.dateOuverture && Number.isNaN(Date.parse(module.dateOuverture)),
    )) {
      this.erreur = 'Une date d’ouverture de module est invalide.';
      return;
    }
    const publication = this.datePublication ? this.versIsoUtc(this.datePublication) : null;
    if (publication && Date.parse(publication) <= Date.now()) {
      this.erreur = 'Choisissez une date de publication ultérieure.';
      return;
    }
    if (publication && this.modules.some((module) =>
      module.dateOuverture && Date.parse(this.versIsoUtc(module.dateOuverture)) < Date.parse(publication),
    )) {
      this.erreur = 'Un module ne peut pas ouvrir avant la publication du cours.';
      return;
    }
    if (publication && !this.publicationPossible) {
      this.erreur = `Le ${this.nomContenu(contenu.type)} doit être validé avant de programmer sa publication.`;
      return;
    }

    this.sauvegardeEnCours = true;
    this.erreur = '';
    this.message = '';
    let request: Observable<PublicationResponse>;
    if (contenu.type === 'cours') {
      request = this.api.updateCourseSchedule(contenu.id, {
        date_publication_prevue: publication,
        modules: this.modules.map((module) => ({
          id: module.id,
          date_ouverture: module.dateOuverture ? this.versIsoUtc(module.dateOuverture) : null,
        })),
      });
    } else if (contenu.type === 'sondage') {
      request = this.api.updateSurveySchedule(contenu.id, publication);
    } else {
      request = this.api.updateTestSchedule(contenu.id, publication);
    }

    request.pipe(
      take(1),
      finalize(() => {
        this.sauvegardeEnCours = false;
        this.changeDetectorRef.markForCheck();
      }),
    ).subscribe({
      next: (content) => {
        this.mettreAJourContenu(contenu.type, content);
        this.message = content.statut === 'PLANIFIE'
          ? 'Publication programmée. Le contenu sera publié automatiquement à la date choisie.'
          : 'Le programme de publication a été enregistré.';
      },
      error: (error) => {
        this.erreur = error.error?.detail ?? 'Impossible d’enregistrer le planning.';
      },
    });
  }

  publierMaintenant(): void {
    const contenu = this.contenuSelectionne;
    if (!contenu || !this.publicationPossible || this.publicationEnCours) return;
    if (!window.confirm(`Publier maintenant « ${contenu.titre} » ?`)) return;

    this.publicationEnCours = true;
    this.erreur = '';
    this.message = '';
    let request: Observable<PublicationResponse>;
    if (contenu.type === 'cours') {
      request = this.api.publishCourse(contenu.id);
    } else if (contenu.type === 'sondage') {
      request = this.api.publishSurvey(contenu.id);
    } else {
      request = this.api.publishTest(contenu.id);
    }
    request.pipe(
      take(1),
      finalize(() => {
        this.publicationEnCours = false;
        this.changeDetectorRef.markForCheck();
      }),
    ).subscribe({
      next: (content) => {
        this.mettreAJourContenu(contenu.type, content);
        this.message = `Le ${this.nomContenu(contenu.type)} est publié.`;
      },
      error: (error) => {
        this.erreur = error.error?.detail ?? 'Impossible de publier le contenu.';
      },
    });
  }

  nomContenu(type: PublicationType): string {
    if (type === 'sondage') return 'sondage';
    if (type === 'test') return 'test';
    return 'cours';
  }

  libelleType(type: PublicationType): string {
    if (type === 'sondage') return 'Sondage';
    if (type === 'test') return 'Test';
    return 'Cours';
  }

  statutContenu(statut: string): string {
    const libelles: Record<string, string> = {
      BROUILLON: 'Brouillon',
      SOUMIS_N1: 'En attente de validation',
      CORRECTION_REQUISE: 'Correction requise',
      VALIDE_N1: 'Validé · prêt à publier',
      PLANIFIE: 'Publication programmée',
      PUBLIE: 'Publié',
      REJETE_N1: 'Refusé',
    };
    return libelles[statut] ?? statut;
  }

  private depuisCours(course: Course): PublicationItem {
    return {
      id: course.id,
      type: 'cours',
      titre: course.titre,
      statut: course.statut,
      datePublication: course.date_publication_prevue ?? null,
      publieLe: course.publie_le ?? null,
      classification: [
        course.processus_label,
        course.ligne_label,
        course.plan_label,
        course.fonction_label,
      ].filter(Boolean).join(' · ') || '—',
      cours: course,
    };
  }

  private depuisSondage(survey: SurveyRecord): PublicationItem {
    const classification = survey.settings.managerCreation?.classification.libelles;
    return {
      id: survey.id,
      type: 'sondage',
      titre: survey.settings.title,
      statut: survey.statut,
      datePublication: survey.date_publication_prevue ?? null,
      publieLe: survey.publie_le ?? null,
      classification: classification
        ? Object.values(classification).filter(Boolean).join(' · ') || '—'
        : '—',
      sondage: survey,
    };
  }

  private depuisTest(test: EvaluationTestRecord): PublicationItem {
    return {
      id: test.id,
      type: 'test',
      titre: test.titre,
      statut: test.statut,
      datePublication: test.date_publication_prevue ?? null,
      publieLe: test.publie_le ?? null,
      classification: [
        test.processus_label,
        test.ligne_label,
        test.plan_label,
        test.fonction_label,
      ].filter(Boolean).join(' · ') || '—',
      test,
    };
  }

  private mettreAJourContenu(type: PublicationType, content: PublicationResponse): void {
    let updated: PublicationItem;
    if (type === 'cours') {
      updated = this.depuisCours(content as Course);
    } else if (type === 'sondage') {
      updated = this.depuisSondage(content as SurveyRecord);
    } else {
      updated = this.depuisTest(content as EvaluationTestRecord);
    }
    this.contenus = this.contenus.map((item) =>
      item.id === updated.id && item.type === updated.type ? updated : item,
    );
    this.selectionnerContenu(updated);
  }

  private versDateLocale(value: string | null): string {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 16);
  }

  private versIsoUtc(value: string): string {
    return new Date(value).toISOString();
  }
}
