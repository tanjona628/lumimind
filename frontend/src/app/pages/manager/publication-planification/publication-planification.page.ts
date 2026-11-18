import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, HostListener, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { forkJoin, Observable, finalize, switchMap, take, timeout } from 'rxjs';
import {
  ApiService,
  Course,
  EvaluationTestRecord,
  QuizAudienceSettings,
  Quiz,
  SurveyRecord,
} from '../../../services/api/api.services';
import { QuizAudienceSelectorComponent } from '../quiz/editor/quiz-audience-selector.component';

type PublicationType = 'cours' | 'sondage' | 'test' | 'quiz';
type PublicationResponse = Course | SurveyRecord | EvaluationTestRecord | Quiz;

interface ModulePlanification {
  id: string;
  titre: string;
  ordre: number;
  dateOuverture: string;
}

interface ClassificationPlpf {
  processusId: string;
  ligneId: string;
  planId: string;
  fonctionId: string;
  processus: string;
  ligne: string;
  plan: string;
  fonction: string;
}

interface FiltrePlpfOption {
  id: string;
  libelle: string;
}

interface PublicationItem {
  id: string;
  type: PublicationType;
  titre: string;
  statut: string;
  datePublication: string | null;
  publieLe: string | null;
  classification: string;
  plpf: ClassificationPlpf;
  cours?: Course;
  sondage?: SurveyRecord;
  test?: EvaluationTestRecord;
  quiz?: Quiz;
}

@Component({
  selector: 'app-publication-planification',
  standalone: true,
  imports: [CommonModule, FormsModule, QuizAudienceSelectorComponent],
  templateUrl: './publication-planification.page.html',
  styleUrl: './publication-planification.page.css',
})
export class PublicationPlanificationPage implements OnInit {
  contenus: PublicationItem[] = [];
  contenuSelectionne: PublicationItem | null = null;
  filtreType: PublicationType | 'tous' = 'tous';
  filtreProcessusId = '';
  filtreLigneId = '';
  filtrePlanId = '';
  filtreFonctionId = '';
  fenetreOuverte = false;
  modules: ModulePlanification[] = [];
  quizAudienceSettings: QuizAudienceSettings = this.audienceParDefaut();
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
    return (
      this.contenuSelectionne?.statut === 'VALIDE_N1' ||
      this.contenuSelectionne?.statut === 'PLANIFIE'
    );
  }

  get contenusFiltres(): PublicationItem[] {
    return this.contenus.filter(
      (item) =>
        (this.filtreType === 'tous' || item.type === this.filtreType) &&
        (!this.filtreProcessusId || item.plpf.processusId === this.filtreProcessusId) &&
        (!this.filtreLigneId || item.plpf.ligneId === this.filtreLigneId) &&
        (!this.filtrePlanId || item.plpf.planId === this.filtrePlanId) &&
        (!this.filtreFonctionId || item.plpf.fonctionId === this.filtreFonctionId),
    );
  }

  get processusOptions(): FiltrePlpfOption[] {
    return this.optionsPlpf('processusId', 'processus');
  }

  get ligneOptions(): FiltrePlpfOption[] {
    return this.optionsPlpf('ligneId', 'ligne');
  }

  get planOptions(): FiltrePlpfOption[] {
    return this.optionsPlpf('planId', 'plan');
  }

  get fonctionOptions(): FiltrePlpfOption[] {
    return this.optionsPlpf('fonctionId', 'fonction');
  }

  reinitialiserFiltres(): void {
    this.filtreType = 'tous';
    this.filtreProcessusId = '';
    this.filtreLigneId = '';
    this.filtrePlanId = '';
    this.filtreFonctionId = '';
  }

  chargerContenus(): void {
    this.chargement = true;
    this.erreur = '';
    forkJoin({
      cours: this.api.getMyCourses(),
      sondages: this.api.getMySurveys(),
      tests: this.api.getMyTests(),
      quizzes: this.api.getMyQuizzes(),
    })
      .pipe(
        take(1),
        timeout({ first: 20_000 }),
        finalize(() => {
          this.chargement = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: ({ cours, sondages, tests, quizzes }) => {
          const coursParId = new Map(cours.map((course) => [course.id, course]));
          this.contenus = [
            ...cours.map((course) => this.depuisCours(course)),
            ...sondages.map((survey) =>
              this.depuisSondage(
                survey,
                survey.cours_id ? coursParId.get(survey.cours_id) : undefined,
              ),
            ),
            ...tests.map((test) => this.depuisTest(test)),
            ...quizzes.map((quiz) =>
              this.depuisQuiz(quiz, quiz.cours_id ? coursParId.get(quiz.cours_id) : undefined),
            ),
          ];
          if (this.contenuSelectionne) {
            const actualise = this.contenus.find(
              (item) =>
                item.id === this.contenuSelectionne?.id &&
                item.type === this.contenuSelectionne?.type,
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
          this.erreur =
            error.name === 'TimeoutError'
              ? 'Le chargement des contenus prend trop de temps. Vérifiez que l’API est disponible, puis réessayez.'
              : (error.error?.detail ?? 'Impossible de charger les contenus de publication.');
        },
      });
  }

  selectionnerContenu(contenu: PublicationItem): void {
    this.contenuSelectionne = contenu;
    this.fenetreOuverte = true;
    this.message = '';
    this.erreur = '';
    this.datePublication = this.versDateLocale(contenu.datePublication);
    this.quizAudienceSettings = this.audienceDepuisQuiz(contenu.quiz);
    this.modules =
      contenu.type === 'cours'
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
    if (
      this.modules.some(
        (module) => module.dateOuverture && Number.isNaN(Date.parse(module.dateOuverture)),
      )
    ) {
      this.erreur = 'Une date d’ouverture de module est invalide.';
      return;
    }
    const publication = this.datePublication ? this.versIsoUtc(this.datePublication) : null;
    if (publication && Date.parse(publication) <= Date.now()) {
      this.erreur = 'Choisissez une date de publication ultérieure.';
      return;
    }
    if (
      publication &&
      this.modules.some(
        (module) =>
          module.dateOuverture &&
          Date.parse(this.versIsoUtc(module.dateOuverture)) < Date.parse(publication),
      )
    ) {
      this.erreur = 'Un module ne peut pas ouvrir avant la publication du cours.';
      return;
    }
    if (publication && !this.publicationPossible) {
      this.erreur = `Le ${this.nomContenu(contenu.type)} doit être validé avant de programmer sa publication.`;
      return;
    }
    if (contenu.type === 'quiz' && publication && !this.audienceSelectionnee) {
      this.erreur = 'Sélectionnez les personnes qui pourront faire le quiz avant de le programmer.';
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
    } else if (contenu.type === 'test') {
      request = this.api.updateTestSchedule(contenu.id, publication);
    } else {
      request = this.api.updateQuizSchedule(contenu.id, publication, this.quizAudienceSettings);
    }

    request
      .pipe(
        take(1),
        finalize(() => {
          this.sauvegardeEnCours = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: (content) => {
          this.mettreAJourContenu(contenu.type, content);
          this.message =
            content.statut === 'PLANIFIE'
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
    if (contenu.type === 'quiz' && !this.audienceSelectionnee) {
      this.erreur = 'Sélectionnez les personnes qui pourront faire le quiz avant de le publier.';
      return;
    }
    if (!window.confirm(`Publier maintenant « ${contenu.titre} » ?`)) return;

    this.publicationEnCours = true;
    this.erreur = '';
    this.message = '';
    let request: Observable<PublicationResponse>;
    if (contenu.type === 'cours') {
      request = this.api.publishCourse(contenu.id);
    } else if (contenu.type === 'sondage') {
      request = this.api.publishSurvey(contenu.id);
    } else if (contenu.type === 'test') {
      request = this.api.publishTest(contenu.id);
    } else {
      request = this.api
        .updateQuizSchedule(contenu.id, null, this.quizAudienceSettings)
        .pipe(switchMap(() => this.api.publishQuiz(contenu.id)));
    }
    request
      .pipe(
        take(1),
        finalize(() => {
          this.publicationEnCours = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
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
    if (type === 'quiz') return 'quiz';
    return 'cours';
  }

  libelleType(type: PublicationType): string {
    if (type === 'sondage') return 'Sondage';
    if (type === 'test') return 'Test';
    if (type === 'quiz') return 'Quiz';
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
    const plpf = this.classificationCours(course);
    return {
      id: course.id,
      type: 'cours',
      titre: course.titre,
      statut: course.statut,
      datePublication: course.date_publication_prevue ?? null,
      publieLe: course.publie_le ?? null,
      classification: this.libelleClassification(plpf),
      plpf,
      cours: course,
    };
  }

  private depuisSondage(survey: SurveyRecord, cours?: Course): PublicationItem {
    const classification = survey.settings.managerCreation?.classification.libelles;
    const classificationIds = survey.settings.managerCreation?.classification;
    const plpf = classificationIds
      ? this.fusionnerClassificationPlpf(
          {
            processusId: classificationIds.processusId,
            ligneId: classificationIds.ligneId,
            planId: classificationIds.planId,
            fonctionId: classificationIds.fonctionId,
            processus: classificationIds.libelles.processus,
            ligne: classificationIds.libelles.ligne,
            plan: classificationIds.libelles.plan,
            fonction: classificationIds.libelles.fonction,
          },
          cours ? this.classificationCours(cours) : this.classificationVide(),
        )
      : cours
        ? this.classificationCours(cours)
        : this.classificationVide();
    return {
      id: survey.id,
      type: 'sondage',
      titre: survey.settings.title,
      statut: survey.statut,
      datePublication: survey.date_publication_prevue ?? null,
      publieLe: survey.publie_le ?? null,
      classification: classification
        ? Object.values(classification).filter(Boolean).join(' · ') ||
          this.libelleClassification(plpf)
        : this.libelleClassification(plpf),
      plpf,
      sondage: survey,
    };
  }

  private depuisTest(test: EvaluationTestRecord): PublicationItem {
    const plpf: ClassificationPlpf = {
      processusId: test.processus_id,
      ligneId: test.ligne_id ?? '',
      planId: test.plan_id ?? '',
      fonctionId: test.fonction_id ?? '',
      processus: test.processus_label,
      ligne: test.ligne_label ?? '',
      plan: test.plan_label ?? '',
      fonction: test.fonction_label ?? '',
    };
    return {
      id: test.id,
      type: 'test',
      titre: test.titre,
      statut: test.statut,
      datePublication: test.date_publication_prevue ?? null,
      publieLe: test.publie_le ?? null,
      classification: this.libelleClassification(plpf),
      plpf,
      test,
    };
  }

  private depuisQuiz(quiz: Quiz, cours?: Course): PublicationItem {
    const plpf = cours ? this.classificationCours(cours) : this.classificationVide();
    return {
      id: quiz.id,
      type: 'quiz',
      titre: quiz.titre,
      statut: quiz.statut,
      datePublication: quiz.date_publication_prevue ?? null,
      publieLe: quiz.publie_le ?? null,
      classification:
        this.libelleClassification(plpf) !== '—'
          ? this.libelleClassification(plpf)
          : quiz.cours_id
            ? 'Associé à un cours'
            : 'Quiz indépendant',
      plpf,
      quiz,
    };
  }

  private classificationCours(course: Course): ClassificationPlpf {
    return {
      processusId: course.processus_id,
      ligneId: course.ligne_id ?? '',
      planId: course.plan_id ?? '',
      fonctionId: course.fonction_id ?? '',
      processus: course.processus_label ?? '',
      ligne: course.ligne_label ?? '',
      plan: course.plan_label ?? '',
      fonction: course.fonction_label ?? '',
    };
  }

  private classificationVide(): ClassificationPlpf {
    return {
      processusId: '',
      ligneId: '',
      planId: '',
      fonctionId: '',
      processus: '',
      ligne: '',
      plan: '',
      fonction: '',
    };
  }

  private fusionnerClassificationPlpf(
    classification: ClassificationPlpf,
    fallback: ClassificationPlpf,
  ): ClassificationPlpf {
    return {
      processusId: classification.processusId || fallback.processusId,
      ligneId: classification.ligneId || fallback.ligneId,
      planId: classification.planId || fallback.planId,
      fonctionId: classification.fonctionId || fallback.fonctionId,
      processus: classification.processus || fallback.processus,
      ligne: classification.ligne || fallback.ligne,
      plan: classification.plan || fallback.plan,
      fonction: classification.fonction || fallback.fonction,
    };
  }

  private libelleClassification(classification: ClassificationPlpf): string {
    return (
      [classification.processus, classification.ligne, classification.plan, classification.fonction]
        .filter(Boolean)
        .join(' · ') || '—'
    );
  }

  private optionsPlpf(
    cleId: 'processusId' | 'ligneId' | 'planId' | 'fonctionId',
    cleLibelle: 'processus' | 'ligne' | 'plan' | 'fonction',
  ): FiltrePlpfOption[] {
    const options = new Map<string, string>();
    for (const item of this.contenus) {
      const id = item.plpf[cleId];
      const libelle = item.plpf[cleLibelle];
      if (id && libelle && !options.has(id)) options.set(id, libelle);
    }
    return [...options]
      .map(([id, libelle]) => ({ id, libelle }))
      .sort((a, b) => a.libelle.localeCompare(b.libelle, 'fr'));
  }

  private audienceParDefaut(): QuizAudienceSettings {
    return {
      assignedUserIds: [],
      assignedGroupIds: [],
      allUsers: false,
      excludedUserIds: [],
    };
  }

  private audienceDepuisQuiz(quiz?: Quiz): QuizAudienceSettings {
    const settings = quiz?.settings;
    return {
      assignedUserIds: [...(settings?.assignedUserIds ?? [])],
      assignedGroupIds: [...(settings?.assignedGroupIds ?? [])],
      allUsers: settings?.allUsers ?? false,
      excludedUserIds: [...(settings?.excludedUserIds ?? [])],
    };
  }

  private get audienceSelectionnee(): boolean {
    return (
      this.quizAudienceSettings.allUsers ||
      this.quizAudienceSettings.assignedUserIds.length > 0 ||
      this.quizAudienceSettings.assignedGroupIds.length > 0
    );
  }

  private mettreAJourContenu(type: PublicationType, content: PublicationResponse): void {
    let updated: PublicationItem;
    if (type === 'cours') {
      updated = this.depuisCours(content as Course);
    } else if (type === 'sondage') {
      updated = this.depuisSondage(content as SurveyRecord);
    } else if (type === 'test') {
      updated = this.depuisTest(content as EvaluationTestRecord);
    } else {
      updated = this.depuisQuiz(content as Quiz);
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
