import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AssessmentDraftPayload,
  AssessmentQuestionDraft,
  AssessmentQuestionType,
  ApiService,
  SurveyRecord,
  SurveyEditorSettings,
} from '../../../services/api/api.services';
import { AssessmentCreationContext } from '../shared/assessment-creation-context';
import { CreationProgressComponent } from '../components/creation-progress/creation-progress.component';

interface SurveyListItem {
  id: string;
  payload: AssessmentDraftPayload<SurveyEditorSettings>;
  status: 'Brouillon' | 'En attente' | 'Correction requise' | 'Actif' | 'Archivé';
  commentaireCorrection: string | null;
  updatedAt: string;
}

@Component({
  selector: 'app-manager-sondage',
  standalone: true,
  imports: [CommonModule, FormsModule, CreationProgressComponent],
  templateUrl: './sondage.page.html',
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }

      .chip {
        transition: all 180ms ease;
      }

      .chip.is-active {
        background: linear-gradient(180deg, rgba(175, 236, 200, 0.48), rgba(175, 236, 200, 0.2));
        border-color: rgba(117, 180, 134, 0.9);
        color: #1e1e1e;
      }
    `,
  ],
})
export class SondagePage implements OnChanges {
  @Input() creationInitiale: AssessmentCreationContext | null = null;
  @Output() creationDemandee = new EventEmitter<void>();
  recherche = '';
  filtreActif = 'Tous';
  editeurOuvert = false;
  ongletEditeur: 'questions' | 'parametres' = 'questions';
  afficherApercuJson = false;
  erreur = '';
  erreurChargement = '';
  message = '';
  commentaireCorrectionSondage = '';
  chargement = false;
  actionEnCours: string | null = null;
  sondageIdEnCours: string | null = null;
  sondages: SurveyListItem[] = [];
  sondageSettings: SurveyEditorSettings = this.nouveauxParametres();
  questions: AssessmentQuestionDraft[] = [];

  readonly filtres = ['Tous', 'Brouillon', 'En attente', 'Correction requise', 'Actif', 'Archivé'];
  readonly typesQuestion: Array<{ value: AssessmentQuestionType; label: string }> = [
    { value: 'SINGLE_CHOICE', label: 'Choix unique' },
    { value: 'MULTIPLE_CHOICE', label: 'Choix multiples' },
    { value: 'SHORT_TEXT', label: 'Texte court' },
    { value: 'LONG_TEXT', label: 'Texte long' },
    { value: 'RATING', label: 'Échelle de notation' },
    { value: 'NPS', label: 'Recommandation (NPS)' },
    { value: 'DROPDOWN', label: 'Liste déroulante' },
    { value: 'DATE', label: 'Date' },
    { value: 'RANKING', label: 'Classement' },
    { value: 'MATRIX', label: 'Matrice' },
  ];

  private readonly changeDetector = inject(ChangeDetectorRef);

  constructor(private readonly api: ApiService) {
    this.chargerSondages();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['creationInitiale'] && this.creationInitiale) {
      this.initialiserNouveauSondage(this.creationInitiale);
    }
  }

  // État de l'aperçu détaillé
  sondageSelectionne: SurveyListItem | null = null;

  private nouveauxParametres(): SurveyEditorSettings {
    return {
      title: '',
      description: '',
      category: '',
      language: 'fr',
      access: 'LINK',
      responseMode: 'ANONYMOUS',
      oneResponsePerParticipant: true,
      allowResponseEditing: false,
      randomizeQuestions: false,
      showProgressBar: true,
      responseLimit: null,
      availableFrom: '',
      availableUntil: '',
      welcomeMessage: '',
      completionMessage: 'Merci pour votre participation.',
    };
  }

  private questionVide(type: AssessmentQuestionType = 'SINGLE_CHOICE'): AssessmentQuestionDraft {
    const id = `question-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const options =
      type === 'SINGLE_CHOICE' ||
      type === 'MULTIPLE_CHOICE' ||
      type === 'DROPDOWN' ||
      type === 'RANKING'
        ? [
            { id: `${id}-a`, label: '', score: 0 },
            { id: `${id}-b`, label: '', score: 0 },
          ]
        : [];
    return {
      id,
      type,
      title: '',
      description: '',
      required: false,
      points: 0,
      options,
      matrixRows:
        type === 'MATRIX'
          ? [
              { id: `${id}-row-a`, label: '' },
              { id: `${id}-row-b`, label: '' },
            ]
          : [],
      matrixColumns:
        type === 'MATRIX'
          ? [
              { id: `${id}-column-a`, label: '' },
              { id: `${id}-column-b`, label: '' },
            ]
          : [],
      correctOptionIds: [],
      correctAnswer: '',
      feedbackCorrect: '',
      feedbackIncorrect: '',
      minimum: type === 'RATING' ? 1 : type === 'NPS' ? 0 : undefined,
      maximum: type === 'RATING' ? 5 : type === 'NPS' ? 10 : undefined,
      showIfQuestionId: '',
      showIfValue: '',
    };
  }

  private afficherSondage(survey: SurveyRecord): SurveyListItem {
    const status =
      survey.statut === 'PUBLIE'
        ? 'Actif'
        : survey.statut === 'ARCHIVE'
          ? 'Archivé'
          : survey.statut === 'SOUMIS_N1'
            ? 'En attente'
            : survey.statut === 'CORRECTION_REQUISE'
              ? 'Correction requise'
            : 'Brouillon';
    return {
      id: survey.id,
      payload: {
        schemaVersion: survey.schemaVersion,
        standard: survey.standard,
        kind: survey.kind,
        settings: {
          ...survey.settings,
        },
        questions: survey.questions,
      },
      status,
      commentaireCorrection: survey.commentaire_correction,
      updatedAt: survey.mis_a_jour_le
        ? new Date(survey.mis_a_jour_le).toLocaleString('fr-FR')
        : new Date(survey.cree_le).toLocaleString('fr-FR'),
    };
  }

  chargerSondages(): void {
    this.chargement = true;
    this.erreurChargement = '';
    this.api.getSurveys().subscribe({
      next: (surveys) => {
        this.sondages = surveys.map((survey) => this.afficherSondage(survey));
        this.changeDetector.markForCheck();
      },
      error: (error) => {
        this.erreurChargement =
          error.error?.detail ?? 'Impossible de charger les sondages enregistrés.';
        this.chargement = false;
        this.changeDetector.markForCheck();
      },
      complete: () => {
        this.chargement = false;
        this.changeDetector.markForCheck();
      },
    });
  }

  nouveauSondage(): void {
    this.creationDemandee.emit();
  }

  private initialiserNouveauSondage(context: AssessmentCreationContext): void {
    this.editeurOuvert = true;
    this.ongletEditeur = 'questions';
    this.afficherApercuJson = false;
    this.erreur = '';
    this.message = '';
    this.sondageIdEnCours = null;
    this.sondageSettings = this.nouveauxParametres();
    this.sondageSettings.title = context.titre;
    this.sondageSettings.description = context.description;
    this.questions = [this.questionVide()];
    this.commentaireCorrectionSondage = '';
  }

  chargerExempleSondage(): void {
    this.sondageSettings = {
      ...this.nouveauxParametres(),
      title: 'Retour sur la formation sécurité machine',
      description:
        'Questionnaire anonyme pour améliorer les prochaines sessions. Durée estimée : 2 minutes.',
      category: 'Formation / Sécurité',
      access: 'LINK',
      responseMode: 'ANONYMOUS',
      oneResponsePerParticipant: true,
      showProgressBar: true,
      completionMessage: 'Merci, votre retour contribuera à améliorer la formation.',
    };
    const rating = this.questionVide('RATING');
    rating.title = 'Dans quelle mesure la formation vous a-t-elle aidé à identifier les risques ?';
    rating.description = '1 = pas du tout, 5 = énormément';
    rating.minimum = 1;
    rating.maximum = 5;
    rating.required = true;
    const choice = this.questionVide('SINGLE_CHOICE');
    choice.title = 'Quel sujet souhaitez-vous approfondir ?';
    choice.options = [
      { id: `${choice.id}-a`, label: 'Consignation des énergies' },
      { id: `${choice.id}-b`, label: 'Équipements de protection' },
      { id: `${choice.id}-c`, label: 'Signalement des situations dangereuses' },
      { id: `${choice.id}-d`, label: 'Aucun sujet particulier' },
    ];
    const nps = this.questionVide('NPS');
    nps.title = 'Recommanderiez-vous cette formation à un collègue ?';
    nps.minimum = 0;
    nps.maximum = 10;
    nps.required = true;
    const comment = this.questionVide('LONG_TEXT');
    comment.title = 'Quel changement concret proposeriez-vous pour la prochaine session ?';
    comment.required = false;
    this.questions = [rating, choice, nps, comment];
    this.erreur = '';
  }

  ajouterQuestion(type: AssessmentQuestionType = 'SINGLE_CHOICE'): void {
    this.questions.push(this.questionVide(type));
  }

  supprimerQuestion(index: number): void {
    this.questions.splice(index, 1);
  }

  deplacerQuestion(index: number, direction: -1 | 1): void {
    const destination = index + direction;
    if (destination < 0 || destination >= this.questions.length) return;
    [this.questions[index], this.questions[destination]] = [
      this.questions[destination],
      this.questions[index],
    ];
  }

  changerTypeQuestion(question: AssessmentQuestionDraft): void {
    const replacement = this.questionVide(question.type);
    question.options = replacement.options;
    question.matrixRows = replacement.matrixRows;
    question.matrixColumns = replacement.matrixColumns;
    question.minimum = replacement.minimum;
    question.maximum = replacement.maximum;
  }

  ajouterOption(question: AssessmentQuestionDraft): void {
    question.options.push({
      id: `${question.id}-option-${Date.now()}`,
      label: '',
    });
  }

  ajouterElementMatrice(question: AssessmentQuestionDraft, axis: 'row' | 'column'): void {
    const items = axis === 'row' ? question.matrixRows : question.matrixColumns;
    items.push({ id: `${question.id}-${axis}-${Date.now()}`, label: '' });
  }

  supprimerElementMatrice(
    question: AssessmentQuestionDraft,
    axis: 'row' | 'column',
    index: number,
  ): void {
    const items = axis === 'row' ? question.matrixRows : question.matrixColumns;
    items.splice(index, 1);
  }

  deplacerOption(question: AssessmentQuestionDraft, index: number, direction: -1 | 1): void {
    const destination = index + direction;
    if (destination < 0 || destination >= question.options.length) return;
    [question.options[index], question.options[destination]] = [
      question.options[destination],
      question.options[index],
    ];
  }

  supprimerOption(question: AssessmentQuestionDraft, index: number): void {
    question.options.splice(index, 1);
  }

  get payloadSondage(): AssessmentDraftPayload<SurveyEditorSettings> {
    const managerCreation = this.creationInitiale
      ? {
          classification: {
            processusId: this.creationInitiale.plpf.processus_id,
            ligneId: this.creationInitiale.plpf.ligne_id,
            planId: this.creationInitiale.plpf.plan_id,
            fonctionId: this.creationInitiale.plpf.fonction_id,
            libelles: { ...this.creationInitiale.plpf.libelles },
          },
          assignation: this.creationInitiale.assignation
            ? {
                ...this.creationInitiale.assignation,
                userIds: [...this.creationInitiale.assignation.userIds],
                groupIds: [...this.creationInitiale.assignation.groupIds],
                excludedUserIds: [...this.creationInitiale.assignation.excludedUserIds],
              }
            : undefined,
        }
      : this.sondageSettings.managerCreation;
    return {
      schemaVersion: '1.0',
      standard: 'LUMIMIND_ASSESSMENT_V1',
      kind: 'SURVEY',
      settings: { ...this.sondageSettings, managerCreation },
      questions: this.questions.map((question) => ({
        ...question,
        options: question.options.map((option) => ({ ...option })),
        matrixRows: question.matrixRows.map((option) => ({ ...option })),
        matrixColumns: question.matrixColumns.map((option) => ({ ...option })),
        correctOptionIds: [],
      })),
    };
  }

  preparerBrouillon(): void {
    this.message = '';
    if (!this.sondageSettings.title.trim() || this.questions.length === 0) {
      this.erreur = 'Renseignez un titre et ajoutez au moins une question.';
      return;
    }
    if (this.questions.some((question) => !question.title.trim())) {
      this.erreur = 'Chaque question doit avoir un énoncé.';
      return;
    }
    if (
      this.sondageSettings.availableFrom &&
      this.sondageSettings.availableUntil &&
      this.sondageSettings.availableFrom > this.sondageSettings.availableUntil
    ) {
      this.erreur = 'La date de fin doit être postérieure à la date de début.';
      return;
    }
    if (
      this.questions.some(
        (question, index) =>
          question.showIfQuestionId &&
          (!this.questions.slice(0, index).some((previous) => previous.id === question.showIfQuestionId) ||
            !question.showIfValue.trim()),
      )
    ) {
      this.erreur = 'Chaque règle conditionnelle doit cibler une question précédente et une réponse.';
      this.ongletEditeur = 'questions';
      return;
    }
    if (
      this.questions.some((question) => {
        if (question.type === 'MATRIX') {
          return (
            question.matrixRows.length < 2 ||
            question.matrixColumns.length < 2 ||
            [...question.matrixRows, ...question.matrixColumns].some((item) => !item.label.trim())
          );
        }
        return (
          ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'DROPDOWN', 'RANKING'].includes(question.type) &&
          (question.options.length < 2 || question.options.some((option) => !option.label.trim()))
        );
      })
    ) {
      this.erreur = 'Complétez au moins deux choix pour chaque question à options.';
      this.ongletEditeur = 'questions';
      return;
    }
    this.chargement = true;
    this.erreur = '';
    const request = this.sondageIdEnCours
      ? this.api.updateSurvey(this.sondageIdEnCours, this.payloadSondage)
      : this.api.createSurvey(this.payloadSondage);
    request.subscribe({
      next: (survey) => {
        const updated = this.afficherSondage(survey);
        this.sondages = [
          updated,
          ...this.sondages.filter((item) => item.id !== updated.id),
        ];
        this.chargement = false;
        this.editeurOuvert = false;
        this.afficherApercuJson = false;
        this.sondageIdEnCours = null;
        this.message = 'Le sondage a été enregistré en brouillon.';
      },
      error: (error) => {
        this.chargement = false;
        this.erreur = error.error?.detail ?? 'Impossible d’enregistrer le brouillon du sondage.';
      },
    });
  }

  ouvrirSondage(sondage: SurveyListItem): void {
    if (sondage.status !== 'Brouillon' && sondage.status !== 'Correction requise') return;
    this.sondageSettings = { ...sondage.payload.settings };
    this.questions = sondage.payload.questions.map((question) => ({
      ...question,
      options: question.options.map((option) => ({ ...option })),
      correctOptionIds: [...question.correctOptionIds],
    }));
    this.editeurOuvert = true;
    this.sondageIdEnCours = sondage.id;
    this.commentaireCorrectionSondage = sondage.commentaireCorrection ?? '';
    this.ongletEditeur = 'questions';
    this.afficherApercuJson = false;
    this.erreur = '';
  }

  publierSondage(sondage: SurveyListItem): void {
    this.api.publishSurvey(sondage.id).subscribe({
      next: (survey) => {
        const updated = this.afficherSondage(survey);
        this.sondages = this.sondages.map((item) => (item.id === updated.id ? updated : item));
        this.message = 'Le sondage a été publié.';
      },
      error: (error) => {
        this.erreurChargement = error.error?.detail ?? 'Impossible de publier le sondage.';
      },
    });
  }

  soumettreSondagePourValidation(sondage: SurveyListItem): void {
    this.actionEnCours = sondage.id;
    this.api.submitSurveyForValidation(sondage.id).subscribe({
      next: (survey) => {
        const updated = this.afficherSondage(survey);
        this.sondages = this.sondages.map((item) => (item.id === updated.id ? updated : item));
        this.message = 'Le sondage a été soumis à la validation.';
        this.commentaireCorrectionSondage = '';
        this.actionEnCours = null;
      },
      error: (error) => {
        this.erreurChargement =
          error.error?.detail ?? 'Impossible de soumettre le sondage à la validation.';
        this.actionEnCours = null;
      },
    });
  }

  supprimerSondage(sondage: SurveyListItem): void {
    this.api.deleteSurvey(sondage.id).subscribe({
      next: () => {
        this.sondages = this.sondages.filter((item) => item.id !== sondage.id);
        this.message = 'Le brouillon a été supprimé.';
      },
      error: (error) => {
        this.erreurChargement = error.error?.detail ?? 'Impossible de supprimer le brouillon.';
      },
    });
  }

  telechargerPayload(): void {
    const blob = new Blob([JSON.stringify(this.payloadSondage, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sondage-lumimind.json';
    link.click();
    URL.revokeObjectURL(url);
  }

  get sondagesFiltres(): SurveyListItem[] {
    const terme = this.recherche.trim().toLocaleLowerCase('fr');
    return this.sondages.filter((sondage) => {
      const matchStatus = this.filtreActif === 'Tous' || sondage.status === this.filtreActif;
      const searchText = `${sondage.payload.settings.title} ${sondage.payload.settings.category} ${sondage.payload.settings.description}`;
      return matchStatus && (!terme || searchText.toLocaleLowerCase('fr').includes(terme));
    });
  }

  getStatutClass(statut: SurveyListItem['status']): string {
    switch (statut) {
      case 'Actif':
        return 'bg-[#DFF7E5] text-[#1E1E1E]';
      case 'Brouillon':
        return 'bg-[#FFF1D6] text-[#6E4B00]';
      case 'Correction requise':
        return 'bg-[#FFF1D6] text-[#6E4B00]';
      case 'En attente':
        return 'bg-[#CFF4D5] text-[#1E1E1E]';
      default:
        return 'bg-[#EEF3EF] text-[#3E4D47]';
    }
  }

  ouvrirSondageApercu(sondage: SurveyListItem): void {
    this.sondageSelectionne = sondage;
  }

  fermerSondageApercu(): void {
    this.sondageSelectionne = null;
  }

  libelleTypeQuestion(type: string): string {
    const libelles: Record<string, string> = {
      SINGLE_CHOICE: 'Choix unique',
      MULTIPLE_CHOICE: 'Choix multiples',
      TRUE_FALSE: 'Vrai / faux',
      SHORT_TEXT: 'Réponse courte',
      LONG_TEXT: 'Réponse développée',
      NUMERIC: 'Réponse numérique',
      RATING: 'Échelle de notation',
      NPS: 'Recommandation (NPS)',
      DATE: 'Date',
      DROPDOWN: 'Liste déroulante',
      RANKING: 'Classement',
      MATRIX: 'Matrice',
    };
    return libelles[type] ?? type;
  }

  libelleReponse(reponse: string | string[] | null | undefined): string {
    if (Array.isArray(reponse)) return reponse.join(', ');
    return reponse || 'Non renseignée';
  }

}
