import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  EventEmitter,
  HostBinding,
  HostListener,
  Input,
  OnChanges,
  OnInit,
  Output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { forkJoin, Observable, finalize, switchMap, take, timeout } from 'rxjs';
import { DatePickerComponent } from '../../../shared/date-picker.component';
import {
  ApiService,
  Course,
  CourseScheduleUpdate,
  EvaluationTestRecord,
  QuizAudienceSettings,
  Quiz,
  SurveyRecord,
} from '../../../services/api/api.services';
import { QuizAudienceSelectorComponent } from '../quiz/editor/quiz-audience-selector.component';

type PublicationType = 'cours' | 'sondage' | 'test' | 'quiz';
type PublicationResponse = Course | SurveyRecord | EvaluationTestRecord | Quiz;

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
  imports: [CommonModule, FormsModule, DatePickerComponent, QuizAudienceSelectorComponent],
  host: {
    '[class.modal-only-host]': 'modalSeulement',
  },
  templateUrl: './publication-planification.page.html',
  styleUrl: './publication-planification.page.css',
})
export class PublicationPlanificationPage implements OnInit, OnChanges {
  @Input() quizIdDemandee: string | null = null;
  @Input() courseIdDemandee: string | null = null;
  @Input() modalSeulement = false;
  @Output() quizDemandeTraitee = new EventEmitter<string>();
  @Output() quizPlanificationFermee = new EventEmitter<void>();
  @Output() coursePlanificationFermee = new EventEmitter<void>();
  contenus: PublicationItem[] = [];
  contenuSelectionne: PublicationItem | null = null;
  filtreType: PublicationType | 'tous' = 'tous';
  filtreProcessusId = '';
  filtreLigneId = '';
  filtrePlanId = '';
  filtreFonctionId = '';
  fenetreOuverte = false;
  quizAudienceSettings: QuizAudienceSettings = this.audienceParDefaut();
  datePublication = '';
  dateFinAcces = '';
  dateFinPublication = '';
  chargement = true;
  sauvegardeEnCours = false;
  erreur = '';
  message = '';
  quizPublieConfirmation: { titre: string } | null = null;
  private contenusCharges = false;
  private quizIdPlanificationTraite: string | null = null;
  private courseIdPlanificationTraite: string | null = null;
  private readonly coursParQuizId = new Map<string, string>();

  @HostBinding('class.modal-only-host')
  get modalOnlyHost(): boolean {
    return this.modalSeulement;
  }

  constructor(
    private readonly api: ApiService,
    private readonly changeDetectorRef: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.chargerContenus();
  }

  ngOnChanges(): void {
    this.ouvrirQuizDemande();
    this.ouvrirCoursDemande();
  }

  get publicationPossible(): boolean {
    return (
      this.contenuSelectionne?.statut === 'VALIDE_N1' ||
      this.contenuSelectionne?.statut === 'PLANIFIE'
    );
  }

  get peutEnregistrerPlanning(): boolean {
    const contenu = this.contenuSelectionne;
    if (!contenu || this.sauvegardeEnCours) return false;

    const annulationPlanificationSondage =
      contenu.type === 'sondage' &&
      !this.datePublication &&
      Boolean(contenu.datePublication);
    const statutAutorise =
      this.publicationPossible ||
      (contenu.type === 'quiz' && contenu.statut === 'PUBLIE') ||
      annulationPlanificationSondage;
    if (!statutAutorise) return false;

    if (contenu.type === 'quiz' || contenu.type === 'cours') {
      return Boolean(this.datePublication) && this.audienceSelectionnee;
    }
    return Boolean(this.datePublication) || annulationPlanificationSondage;
  }

  get dateLocaleActuelle(): string {
    return this.versDateSeuleLocale(new Date());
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
          this.coursParQuizId.clear();
          for (const quiz of quizzes) {
            if (quiz.cours_id) this.coursParQuizId.set(quiz.id, quiz.cours_id);
          }
          this.contenus = [
            ...cours.map((course) => this.depuisCours(course)),
            ...sondages.map((survey) =>
              this.depuisSondage(
                survey,
                survey.cours_id ? coursParId.get(survey.cours_id) : undefined,
              ),
            ),
            ...tests.map((test) => this.depuisTest(test)),
            ...quizzes
              .filter((quiz) => !quiz.cours_id)
              .map((quiz) =>
                this.depuisQuiz(quiz),
            ),
          ];
          this.contenusCharges = true;
          this.ouvrirQuizDemande();
          this.ouvrirCoursDemande();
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

  private ouvrirQuizDemande(): void {
    const quizId = this.quizIdDemandee;
    if (!quizId) {
      this.quizIdPlanificationTraite = null;
      return;
    }
    if (!this.contenusCharges || this.quizIdPlanificationTraite === quizId) return;

    const quiz = this.contenus.find((item) => item.type === 'quiz' && item.id === quizId);
    if (quiz) {
      this.selectionnerContenu(quiz);
    } else {
      const coursId = this.coursParQuizId.get(quizId);
      const cours = this.contenus.find((item) => item.type === 'cours' && item.id === coursId);
      if (cours) this.selectionnerContenu(cours);
      else this.erreur = 'Le QCM demandé est introuvable dans vos contenus de publication.';
    }
    this.quizIdPlanificationTraite = quizId;
    this.quizDemandeTraitee.emit(quizId);
  }

  private ouvrirCoursDemande(): void {
    const courseId = this.courseIdDemandee;
    if (!courseId) {
      this.courseIdPlanificationTraite = null;
      return;
    }
    if (!this.contenusCharges || this.courseIdPlanificationTraite === courseId) return;

    const course = this.contenus.find((item) => item.type === 'cours' && item.id === courseId);
    if (course) {
      this.selectionnerContenu(course);
    } else {
      this.erreur = 'La consigne demandée est introuvable dans vos contenus de publication.';
    }
    this.courseIdPlanificationTraite = courseId;
  }

  selectionnerContenu(contenu: PublicationItem): void {
    this.contenuSelectionne = contenu;
    this.fenetreOuverte = true;
    this.message = '';
    this.erreur = '';
    this.datePublication = this.versDateSeuleLocale(contenu.datePublication);
    this.dateFinAcces =
      contenu.type === 'cours'
        ? this.versDateSeuleLocale(contenu.cours?.date_fin_acces ?? null)
        : '';
    this.dateFinPublication =
      contenu.type === 'quiz'
        ? this.versDateFinPublicationLocale(contenu.quiz?.date_fin_publication ?? null)
        : '';
    this.quizAudienceSettings =
      contenu.type === 'cours'
        ? this.audienceDepuisCours(contenu.cours)
        : this.audienceDepuisQuiz(contenu.quiz);
  }

  fermerFenetre(): void {
    if (this.sauvegardeEnCours) return;
    this.fenetreOuverte = false;
    if (this.modalSeulement) {
      if (this.contenuSelectionne?.type === 'cours') this.coursePlanificationFermee.emit();
      else this.quizPlanificationFermee.emit();
    }
  }

  fermerConfirmationPublicationQuiz(): void {
    this.quizPublieConfirmation = null;
  }

  @HostListener('document:keydown.escape')
  fermerAvecEchap(): void {
    this.fermerFenetre();
  }

  enregistrerPlanning(): void {
    const contenu = this.contenuSelectionne;
    if (!contenu || this.sauvegardeEnCours) return;
    const annulationPlanificationSondage =
      contenu.type === 'sondage' &&
      !this.datePublication &&
      Boolean(contenu.datePublication);
    if (
      !this.datePublication &&
      !annulationPlanificationSondage
    ) {
      this.erreur = 'Choisissez une date de début avant de programmer la publication.';
      return;
    }
    if (
      (contenu.type === 'quiz' || contenu.type === 'cours') &&
      !this.audienceSelectionnee
    ) {
      this.erreur =
        contenu.type === 'cours'
          ? 'Assignez des personnes aux consignes avant de programmer leur publication.'
          : 'Sélectionnez les personnes qui pourront faire le QCM avant de le programmer.';
      return;
    }
    if (this.datePublication && Number.isNaN(Date.parse(this.datePublication))) {
      this.erreur = 'La date de publication choisie est invalide.';
      return;
    }
    if (this.datePublication && this.datePublication < this.versDateSeuleLocale(new Date())) {
      this.erreur = 'La date de début doit être aujourd’hui ou une date future.';
      return;
    }
    if (
      contenu.type === 'cours' &&
      this.dateFinAcces &&
      (this.dateFinAcces < (this.datePublication || this.dateLocaleActuelle) ||
        !this.versIsoFinUtc(this.dateFinAcces))
    ) {
      this.erreur = 'La date de fin doit être égale ou postérieure à la date de début.';
      return;
    }
    if (
      contenu.type === 'quiz' &&
      this.dateFinPublication &&
      (this.dateFinPublication < (this.datePublication || this.dateLocaleActuelle) ||
        !this.versIsoFinUtc(this.dateFinPublication))
    ) {
      this.erreur =
        'La date de fin de publication doit être égale ou postérieure à la date de début.';
      return;
    }
    const publication = this.datePublication ? this.versIsoUtc(this.datePublication) : null;
    const finAcces =
      contenu.type === 'cours' && this.dateFinAcces
        ? this.versIsoFinUtc(this.dateFinAcces)
        : null;
    const finPublication =
      contenu.type === 'quiz' && this.dateFinPublication
        ? this.versIsoFinUtc(this.dateFinPublication)
        : null;
    const publierQuizAujourdHui =
      contenu.type === 'quiz' &&
      contenu.statut !== 'PUBLIE' &&
      this.datePublication === this.dateLocaleActuelle;
    if (publication && !this.publicationPossible) {
      this.erreur = `Le ${this.nomContenu(contenu.type)} doit être validé avant de programmer sa publication.`;
      return;
    }
    this.sauvegardeEnCours = true;
    this.erreur = '';
    this.message = '';
    let request: Observable<PublicationResponse>;
    if (contenu.type === 'cours') {
      const schedule: CourseScheduleUpdate = {
        date_publication_prevue: publication,
        date_fin_acces: finAcces,
        modules: (contenu.cours?.modules ?? []).map((module) => ({
          id: module.id,
          date_ouverture: module.date_ouverture ?? null,
        })),
        assignation_ids: this.quizAudienceSettings.assignedUserIds,
        assignation_groupe_ids: this.quizAudienceSettings.assignedGroupIds,
        assigner_tous_utilisateurs: this.quizAudienceSettings.allUsers,
        assignation_exclue_ids: this.quizAudienceSettings.excludedUserIds,
      };
      request = this.api.updateCourseSchedule(contenu.id, schedule);
    } else if (contenu.type === 'sondage') {
      request = this.api.updateSurveySchedule(contenu.id, {
        date_publication_prevue: publication,
        date_fin_publication: contenu.sondage?.settings.availableUntil || null,
        welcomeMessage: contenu.sondage?.settings.welcomeMessage ?? '',
        completionMessage: contenu.sondage?.settings.completionMessage ?? '',
        responseMode: contenu.sondage?.settings.responseMode ?? 'ANONYMOUS',
        allowSurveyEditingAfterPublication:
          contenu.sondage?.settings.allowSurveyEditingAfterPublication ?? false,
        ...this.quizAudienceSettings,
      });
    } else if (contenu.type === 'test') {
      request = this.api.updateTestSchedule(contenu.id, publication);
    } else {
      const enregistrerPlanification = this.api.updateQuizSchedule(
        contenu.id,
        publierQuizAujourdHui ? null : publication,
        this.quizAudienceSettings,
        finPublication,
      );
      request = publierQuizAujourdHui
        ? enregistrerPlanification.pipe(switchMap(() => this.api.publishQuiz(contenu.id)))
        : enregistrerPlanification;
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
          const nouveauQuizPublie =
            contenu.type === 'quiz' &&
            contenu.statut !== 'PUBLIE' &&
            content.statut === 'PUBLIE';
          this.mettreAJourContenu(contenu.type, content);
          if (nouveauQuizPublie) {
            this.quizPublieConfirmation = { titre: contenu.titre };
            this.fenetreOuverte = false;
            this.message = '';
          } else {
            this.message =
              content.statut === 'PLANIFIE'
                ? 'Publication programmée. Le contenu sera publié automatiquement à la date choisie.'
                : 'Le programme de publication a été enregistré.';
          }
        },
        error: (error) => {
          this.erreur = error.error?.detail ?? 'Impossible d’enregistrer le planning.';
        },
      });
  }

  nomContenu(type: PublicationType): string {
    if (type === 'sondage') return 'sondage';
    if (type === 'test') return 'test';
    if (type === 'quiz') return 'QCM';
    return 'cours';
  }

  libelleType(type: PublicationType): string {
    if (type === 'sondage') return 'Sondage';
    if (type === 'test') return 'Test';
    if (type === 'quiz') return 'QCM';
    return 'Cours';
  }

  statutContenu(statut: string): string {
    const libelles: Record<string, string> = {
      BROUILLON: 'Brouillon',
      SOUMIS_N1: 'En attente de validation',
      CORRECTION_REQUISE: 'Correction requise',
      VALIDE_N1: 'Validé',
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
    const quizEstUneBanque = quiz.settings?.questionBank === true;
    const statut = quiz.statut === 'BROUILLON' && !quizEstUneBanque ? 'VALIDE_N1' : quiz.statut;
    return {
      id: quiz.id,
      type: 'quiz',
      titre: quiz.titre,
      statut,
      datePublication: quiz.date_publication_prevue ?? null,
      publieLe: quiz.publie_le ?? null,
      classification:
        this.libelleClassification(plpf) !== '—'
          ? this.libelleClassification(plpf)
          : quiz.cours_id
            ? 'Associé à une consigne'
            : 'QCM indépendant',
      plpf,
      quiz: statut === quiz.statut ? quiz : { ...quiz, statut },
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

  private audienceDepuisCours(course?: Course): QuizAudienceSettings {
    const assignedUserIds =
      course?.assignation_utilisateur_ids?.length ||
      course?.assignation_groupe_ids?.length ||
      course?.assigner_tous_utilisateurs
        ? course.assignation_utilisateur_ids ?? []
        : course?.assignations?.length
          ? course.assignations.map((assignment) => assignment.id)
          : course?.assignation_ids?.length
            ? course.assignation_ids
            : course?.assignation_id
              ? [course.assignation_id]
              : course?.assignation_matricule
                ? [course.assignation_matricule]
                : [];
    return {
      assignedUserIds,
      assignedGroupIds: [...(course?.assignation_groupe_ids ?? [])],
      allUsers: course?.assigner_tous_utilisateurs ?? false,
      excludedUserIds: [...(course?.assignation_exclue_ids ?? [])],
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

  private versDateSeuleLocale(value: Date | string | null): string {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const annee = date.getFullYear();
    const mois = String(date.getMonth() + 1).padStart(2, '0');
    const jour = String(date.getDate()).padStart(2, '0');
    return `${annee}-${mois}-${jour}`;
  }

  private versIsoUtc(value: string): string {
    const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!dateParts) return new Date(value).toISOString();
    const date = new Date(Number(dateParts[1]), Number(dateParts[2]) - 1, Number(dateParts[3]));
    if (value === this.versDateSeuleLocale(new Date())) date.setTime(Date.now() + 60_000);
    return date.toISOString();
  }

  private versIsoFinUtc(value: string): string | null {
    const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!dateParts) return null;
    const date = new Date(
      Number(dateParts[1]),
      Number(dateParts[2]) - 1,
      Number(dateParts[3]),
    );
    if (this.versDateSeuleLocale(date) !== value) return null;
    date.setDate(date.getDate() + 1);
    date.setHours(6, 0, 0, 0);
    return date.toISOString();
  }

  private versDateFinPublicationLocale(value: Date | string | null): string {
    if (!value) return '';
    const date = value instanceof Date ? new Date(value) : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    if (
      date.getHours() === 6 &&
      date.getMinutes() === 0 &&
      date.getSeconds() === 0 &&
      date.getMilliseconds() === 0
    ) {
      date.setDate(date.getDate() - 1);
    }
    return this.versDateSeuleLocale(date);
  }
}
