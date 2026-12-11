import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AssessmentQuestionDraft,
  SurveyDraftPayload,
  SurveyEditorSettings,
  SurveyGroupDraft,
} from '../../../services/api/api.services';
import { AssessmentQuestionEditorService } from '../shared/assessment-question-editor.service';
import { AssessmentCreationContext } from '../shared/assessment-creation-context';
import { SondageBuilderComponent } from './sondage-builder.component';
import { SondageFacade, SurveyListItem } from './sondage.facade';

@Component({
  selector: 'app-manager-sondage',
  standalone: true,
  imports: [CommonModule, FormsModule, SondageBuilderComponent],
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
  ongletEditeur: 'questions' | 'apercu' | 'parametres' = 'questions';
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
  groupes: SurveyGroupDraft[] = [];

  get questions(): AssessmentQuestionDraft[] {
    return this.groupes.flatMap((groupe) => groupe.questions);
  }

  readonly filtres = ['Tous', 'Brouillon', 'En attente', 'Correction requise', 'Actif', 'Archivé'];
  private readonly changeDetector = inject(ChangeDetectorRef);

  constructor(
    private readonly sondageFacade: SondageFacade,
    private readonly questionEditor: AssessmentQuestionEditorService,
  ) {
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

  private nouvelIdGroupe(): string {
    return `group-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  private copierQuestion(question: AssessmentQuestionDraft): AssessmentQuestionDraft {
    return {
      ...question,
      options: (question.options ?? []).map((option) => ({ ...option })),
      formFields: (question.formFields ?? []).map((field) => ({ ...field })),
      matrixRows: (question.matrixRows ?? []).map((row) => ({ ...row })),
      matrixColumns: (question.matrixColumns ?? []).map((column) => ({ ...column })),
      correctOptionIds: [...(question.correctOptionIds ?? [])],
      correctMatrix: question.correctMatrix ? { ...question.correctMatrix } : undefined,
    };
  }

  chargerSondages(): void {
    this.chargement = true;
    this.erreurChargement = '';
    this.sondageFacade.getSurveys().subscribe({
      next: (surveys) => {
        this.sondages = surveys;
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
    this.groupes = [
      {
        id: this.nouvelIdGroupe(),
        titre: 'Section 1',
        description: '',
        ordre: 0,
        questions: [this.questionEditor.createQuestion('SINGLE_CHOICE', 'SURVEY')],
      },
    ];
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
    const rating = this.questionEditor.createQuestion('RATING', 'SURVEY');
    rating.title = 'Dans quelle mesure la formation vous a-t-elle aidé à identifier les risques ?';
    rating.description = '1 = pas du tout, 5 = énormément';
    rating.minimum = 1;
    rating.maximum = 5;
    rating.required = true;
    const choice = this.questionEditor.createQuestion('SINGLE_CHOICE', 'SURVEY');
    choice.title = 'Quel sujet souhaitez-vous approfondir ?';
    choice.options = [
      { id: `${choice.id}-a`, label: 'Consignation des énergies' },
      { id: `${choice.id}-b`, label: 'Équipements de protection' },
      { id: `${choice.id}-c`, label: 'Signalement des situations dangereuses' },
      { id: `${choice.id}-d`, label: 'Aucun sujet particulier' },
    ];
    const nps = this.questionEditor.createQuestion('NPS', 'SURVEY');
    nps.title = 'Recommanderiez-vous cette formation à un collègue ?';
    nps.minimum = 0;
    nps.maximum = 10;
    nps.required = true;
    const comment = this.questionEditor.createQuestion('LONG_TEXT', 'SURVEY');
    comment.title = 'Quel changement concret proposeriez-vous pour la prochaine session ?';
    comment.required = false;
    this.groupes = [
      {
        id: this.nouvelIdGroupe(),
        titre: 'Participation',
        description: '',
        ordre: 0,
        questions: [rating, choice],
      },
      {
        id: this.nouvelIdGroupe(),
        titre: 'Votre avis',
        description: '',
        ordre: 1,
        questions: [nps, comment],
      },
    ];
    this.erreur = '';
  }

  get payloadSondage(): SurveyDraftPayload<SurveyEditorSettings> {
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
        formFields: question.formFields.map((field) => ({ ...field })),
        matrixColumns: question.matrixColumns.map((option) => ({ ...option })),
        correctOptionIds: [],
      })),
      groups: this.groupes.map((groupe, index) => ({
        ...groupe,
        ordre: index,
        questions: groupe.questions.map((question) => ({
          ...question,
          options: question.options.map((option) => ({ ...option })),
          matrixRows: question.matrixRows.map((option) => ({ ...option })),
          formFields: question.formFields.map((field) => ({ ...field })),
          matrixColumns: question.matrixColumns.map((option) => ({ ...option })),
          correctOptionIds: [],
        })),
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
    const request = this.sondageFacade.save(this.sondageIdEnCours, this.payloadSondage);
    request.subscribe({
      next: (updated) => {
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
    this.groupes = sondage.payload.groups?.length
      ? sondage.payload.groups.map((groupe, index) => ({
          ...groupe,
          ordre: index,
          questions: groupe.questions.map((question) => this.copierQuestion(question)),
        }))
      : [
          {
            id: this.nouvelIdGroupe(),
            titre: 'Section 1',
            description: '',
            ordre: 0,
            questions: sondage.payload.questions.map((question) => this.copierQuestion(question)),
          },
        ];
    this.editeurOuvert = true;
    this.sondageIdEnCours = sondage.id;
    this.commentaireCorrectionSondage = sondage.commentaireCorrection ?? '';
    this.ongletEditeur = 'questions';
    this.afficherApercuJson = false;
    this.erreur = '';
  }

  publierSondage(sondage: SurveyListItem): void {
    this.sondageFacade.publish(sondage.id).subscribe({
      next: (updated) => {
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
    this.sondageFacade.submitForValidation(sondage.id).subscribe({
      next: (updated) => {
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
    this.sondageFacade.delete(sondage.id).subscribe({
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
