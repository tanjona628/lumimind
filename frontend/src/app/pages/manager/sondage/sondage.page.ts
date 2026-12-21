import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EditorModule, TINYMCE_SCRIPT_SRC } from '@tinymce/tinymce-angular';
import { EMPTY, finalize, of, switchMap, take } from 'rxjs';
import {
  AssessmentQuestionDraft,
  AssignableKeycloakUser,
  QuizAudienceSettings,
  SurveyDraftPayload,
  SurveyEditorSettings,
  SurveyGroupDraft,
  SurveyMatriculeImportResult,
} from '../../../services/api/api.services';
import { AssessmentQuestionEditorService } from '../shared/assessment-question-editor.service';
import { AssessmentCreationContext } from '../shared/assessment-creation-context';
import { SondageBuilderComponent } from './sondage-builder.component';
import { SondageFacade, SurveyListItem } from './sondage.facade';
import { ManagerGlobalSaveAction } from '../shared/manager-global-save-action';
import { DatePickerComponent } from '../../../shared/date-picker.component';
import { QuizAudienceSelectorComponent } from '../quiz/editor/quiz-audience-selector.component';
import {
  typeSondageAvecOptions,
  typeSondageMatrice,
  typeSondageMultiChamp,
} from './question-type-preview/sondage-question-types';
import { createSurveyResponseWorkbook, surveyExportFilename } from './survey-response-export';

interface GroupeSondagesTableau {
  category: string;
  sondages: SurveyListItem[];
  isOpen: boolean;
}

@Component({
  selector: 'app-manager-sondage',
  standalone: true,
  imports: [CommonModule, FormsModule, EditorModule, DatePickerComponent, QuizAudienceSelectorComponent, SondageBuilderComponent],
  providers: [{ provide: TINYMCE_SCRIPT_SRC, useValue: 'tinymce/tinymce.min.js' }],
  templateUrl: './sondage.page.html',
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }
    `,
  ],
})
export class SondagePage implements OnChanges {
  readonly messageBienvenueEditorConfig = {
    height: '100%',
    min_height: 120,
    menubar: false,
    plugins: 'lists link',
    toolbar:
      'undo redo | blocks | fontfamily fontsize | bold italic underline | forecolor backcolor | ' +
      'alignleft aligncenter alignright | bullist numlist | link | removeformat',
    toolbar_mode: 'sliding' as const,
    branding: false,
    statusbar: false,
    resize: false,
  };

  @Input() creationInitiale: AssessmentCreationContext | null = null;
  @Output() creationDemandee = new EventEmitter<void>();
  editeurOuvert = false;
  ongletEditeur: 'questions' | 'apercu' = 'questions';
  afficherApercuJson = false;
  erreur = '';
  erreurChargement = '';
  message = '';
  commentaireCorrectionSondage = '';
  chargement = false;
  actionEnCours: string | null = null;
  sondageIdEnCours: string | null = null;
  modificationSondagePublie = false;
  sondages: SurveyListItem[] = [];
  private readonly categoriesSondagesOuvertes = new Set<string>();
  sondageSettings: SurveyEditorSettings = this.nouveauxParametres();
  groupes: SurveyGroupDraft[] = [];
  sondageAPlanifier: SurveyListItem | null = null;
  modeModificationMessages = false;
  audienceSondage: QuizAudienceSettings = this.audienceParDefaut();
  datePublicationSondage = '';
  dateFinPublicationSondage = '';
  messageBienvenueSondage = '';
  messageRemerciementSondage = '';
  confidentialiteSondage: SurveyEditorSettings['responseMode'] = 'ANONYMOUS';
  autoriserModificationSondagePublie = false;
  sauvegardePlanificationEnCours = false;
  erreurPlanification = '';
  texteMatriculesSondage = '';
  modaleSaisieMatriculesOuverte = false;
  verificationMatriculesEnCours = false;
  resultatImportMatricules: SurveyMatriculeImportResult | null = null;
  erreurImportMatricules = '';
  modaleErreurImportMatriculesOuverte = false;
  utilisateursImportesSondage: AssignableKeycloakUser[] = [];

  get nombreErreursImportMatricules(): number {
    if (this.erreurImportMatricules) return 1;
    const result = this.resultatImportMatricules;
    if (!result) return 0;
    return result.absents.length + result.doublons_fichier.length + result.ambigus.length;
  }

  get importMatriculesEnErreur(): boolean {
    return this.nombreErreursImportMatricules > 0;
  }

  get questions(): AssessmentQuestionDraft[] {
    return this.groupes.flatMap((groupe) => groupe.questions);
  }

  get groupesSondagesTableau(): GroupeSondagesTableau[] {
    const groupes = new Map<string, SurveyListItem[]>();
    for (const sondage of this.sondages) {
      const category = sondage.payload.settings.category?.trim() || 'Sans catégorie';
      const sondages = groupes.get(category) ?? [];
      sondages.push(sondage);
      groupes.set(category, sondages);
    }

    return [...groupes.entries()]
      .map(([category, sondages]) => ({
        category,
        sondages: [...sondages].sort((a, b) =>
          a.payload.settings.title.localeCompare(b.payload.settings.title, 'fr'),
        ),
        isOpen: this.categoriesSondagesOuvertes.has(category),
      }))
      .sort((a, b) => a.category.localeCompare(b.category, 'fr'));
  }

  toggleCategorieSondages(category: string): void {
    if (this.categoriesSondagesOuvertes.has(category)) {
      this.categoriesSondagesOuvertes.delete(category);
    } else {
      this.categoriesSondagesOuvertes.add(category);
    }
  }

  get globalSaveAction(): ManagerGlobalSaveAction | null {
    if (!this.editeurOuvert || this.sondageSelectionne) return null;
    return {
      label: this.modificationSondagePublie ? 'Appliquer les modifications' : 'Enregistrer',
      savingLabel: 'Enregistrement…',
      disabled: this.chargement,
      saving: this.chargement,
    };
  }

  enregistrerGlobalement(): void {
    if (this.globalSaveAction?.disabled) return;
    this.preparerBrouillon();
  }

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
  nombreReponsesSondage: number | null = null;
  chargementNombreReponses = false;
  exportReponsesEnCours = false;
  erreurExportReponses = '';
  messageExportReponses = '';

  private nouveauxParametres(): SurveyEditorSettings {
    return {
      title: '',
      description: '',
      category: '',
      language: 'fr',
      access: 'LINK',
      responseMode: 'ANONYMOUS',
      oneResponsePerParticipant: true,
      allowSurveyEditingAfterPublication: false,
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
      subQuestions: (question.subQuestions ?? []).map((item) => ({ ...item })),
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
    this.modificationSondagePublie = false;
    this.sondageSettings = this.nouveauxParametres();
    this.sondageSettings.title = context.titre;
    this.sondageSettings.description = context.description;
    this.sondageSettings.category = context.plpf.libelles.processus;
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
      title: 'Exemple — retour sur la formation sécurité machine',
      description:
        'Questionnaire de démonstration pour tester les différents types de réponses et la logique conditionnelle.',
      category: 'Formation / Sécurité',
      access: 'LINK',
      responseMode: 'ANONYMOUS',
      oneResponsePerParticipant: true,
      allowSurveyEditingAfterPublication: true,
      showProgressBar: true,
      responseLimit: 100,
      welcomeMessage:
        '<p>Vos réponses nous aideront à <strong>améliorer les prochaines formations</strong>.</p>',
      completionMessage:
        '<p><strong>Merci pour votre participation !</strong> Vos suggestions seront prises en compte.</p>',
    };

    const participation = this.questionEditor.createQuestion('SINGLE_CHOICE', 'SURVEY');
    participation.title = 'Avez-vous participé à la formation sécurité machine ?';
    participation.options[0].label = 'Oui';
    participation.options[1].label = 'Non';
    participation.required = true;

    const rating = this.questionEditor.createQuestion('RATING', 'SURVEY');
    rating.title = 'Comment évaluez-vous la formation ?';
    rating.description = '1 = pas du tout satisfait, 5 = très satisfait';
    rating.minimum = 1;
    rating.maximum = 5;
    rating.required = true;
    rating.visibleIf = {
      logic: 'AND',
      rules: [{ source: participation.id, op: '==', value: participation.options[0].id }],
    };

    const topics = this.questionEditor.createQuestion('MULTIPLE_CHOICE', 'SURVEY');
    topics.title = 'Quels sujets souhaitez-vous approfondir ?';
    topics.options = [
      { id: `${topics.id}-topic-lockout`, label: 'Consignation des énergies' },
      { id: `${topics.id}-topic-equipment`, label: 'Équipements de protection' },
      { id: `${topics.id}-topic-practice`, label: 'Pratique en atelier' },
      { id: `${topics.id}-topic-reporting`, label: 'Signalement des risques' },
    ];
    topics.visibleIf = {
      logic: 'AND',
      rules: [{ source: participation.id, op: '==', value: participation.options[0].id }],
    };

    const comments = this.questionEditor.createQuestion('LONG_TEXT', 'SURVEY');
    comments.title = 'Que faudrait-il améliorer ?';
    comments.required = false;
    comments.visibleIf = {
      logic: 'OR',
      rules: [
        { source: rating.id, op: '<=', value: 2 },
        { source: topics.id, op: 'includes', value: `${topics.id}-topic-practice` },
      ],
    };

    const nps = this.questionEditor.createQuestion('NPS', 'SURVEY');
    nps.title = 'Recommanderiez-vous cette formation à un collègue ?';
    nps.minimum = 0;
    nps.maximum = 10;
    nps.required = true;
    nps.visibleIf = {
      logic: 'AND',
      rules: [{ source: participation.id, op: '==', value: participation.options[0].id }],
    };

    const nextStep = this.questionEditor.createQuestion('SHORT_TEXT', 'SURVEY');
    nextStep.title = 'Quelle prochaine étape ou formation vous serait utile ?';
    nextStep.required = false;

    this.groupes = [
      {
        id: this.nouvelIdGroupe(),
        titre: 'Votre expérience',
        description: '',
        ordre: 0,
        questions: [participation, rating, topics, comments, nps],
      },
      {
        id: this.nouvelIdGroupe(),
        titre: 'La suite',
        description: '',
        ordre: 1,
        visibleIf: {
          logic: 'OR',
          rules: [
            { source: participation.id, op: '==', value: participation.options[1].id },
            {
              logic: 'AND',
              rules: [
                { source: rating.id, op: '>=', value: 4 },
                { source: nps.id, op: '>=', value: 8 },
              ],
            },
          ],
        },
        questions: [nextStep],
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
        }
      : this.sondageSettings.managerCreation;
    const categoriePlpf = managerCreation?.classification?.libelles?.processus?.trim();
    return {
      schemaVersion: '1.0',
      standard: 'LUMIMIND_ASSESSMENT_V1',
      kind: 'SURVEY',
      settings: {
        ...this.sondageSettings,
        ...(categoriePlpf ? { category: categoriePlpf } : {}),
        managerCreation,
      },
      questions: this.questions.map((question) => ({
        ...question,
        options: question.options.map((option) => ({ ...option })),
        matrixRows: question.matrixRows.map((option) => ({ ...option })),
        formFields: question.formFields.map((field) => ({ ...field })),
        matrixColumns: question.matrixColumns.map((option) => ({ ...option })),
        subQuestions: (question.subQuestions ?? []).map((item) => ({ ...item })),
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
          subQuestions: (question.subQuestions ?? []).map((item) => ({ ...item })),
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
        if (typeSondageMatrice(question.type)) {
          const rowOnly = question.type === 'MATRIX_NUMBERS' || question.type === 'MATRIX_TEXTS';
          return (
            question.matrixRows.length < 2 ||
            question.matrixRows.some((item) => !item.label.trim()) ||
            (!rowOnly &&
              (question.matrixColumns.length < 2 ||
                question.matrixColumns.some((item) => !item.label.trim()))) ||
            (question.type === 'MATRIX_5_RADIO' && question.matrixColumns.length !== 5) ||
            (question.type === 'MATRIX_10_RADIO' && question.matrixColumns.length !== 10) ||
            (['MATRIX_INCREASE_NOCHANGE_DECREASE', 'MATRIX_YES_NO_NA'].includes(question.type) &&
              question.matrixColumns.length !== 3) ||
            (question.type === 'MATRIX_DOUBLE_SCALE' && question.matrixColumns.length !== 2)
          );
        }
        if (typeSondageAvecOptions(question.type)) {
          return (
            question.options.length < 2 ||
            question.options.some((option) => !option.label.trim()) ||
            (question.type === 'FIVE_RADIO' && question.options.length !== 5)
          );
        }
        if (typeSondageMultiChamp(question.type)) {
          return (
            (question.subQuestions?.length ?? 0) < 2 ||
            (question.subQuestions ?? []).some((item) => !item.label.trim())
          );
        }
        if (question.type === 'NUMERIC') {
          return (
            question.minimum === undefined ||
            question.maximum === undefined ||
            question.minimum >= question.maximum
          );
        }
        return false;
      })
    ) {
      this.erreur = 'Vérifiez les choix, champs et échelles de chaque question.';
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
        this.message = this.modificationSondagePublie
          ? 'Les modifications du sondage publié ont été appliquées.'
          : 'Le sondage a été enregistré et validé.';
        this.modificationSondagePublie = false;
        this.changeDetector.markForCheck();
      },
      error: (error) => {
        this.chargement = false;
        this.erreur = error.error?.detail ?? 'Impossible d’enregistrer le sondage.';
        this.changeDetector.markForCheck();
      },
    });
  }

  ouvrirSondage(sondage: SurveyListItem): void {
    if (
      sondage.status !== 'Brouillon' &&
      sondage.status !== 'Validé' &&
      sondage.status !== 'Correction requise' &&
      sondage.status !== 'Actif'
    ) {
      return;
    }
    if (
      sondage.status === 'Actif' &&
      sondage.payload.settings.allowSurveyEditingAfterPublication !== true
    ) {
      return;
    }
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
    this.modificationSondagePublie = sondage.status === 'Actif';
    this.commentaireCorrectionSondage = sondage.commentaireCorrection ?? '';
    this.ongletEditeur = 'questions';
    this.afficherApercuJson = false;
    this.message = '';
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

  supprimerSondage(sondage: SurveyListItem): void {
    if (this.actionEnCours) return;
    this.actionEnCours = sondage.id;
    this.message = '';
    this.erreurChargement = '';
    this.sondageFacade.delete(sondage.id).subscribe({
      next: () => {
        this.sondages = this.sondages.filter((item) => item.id !== sondage.id);
        this.message = 'Le brouillon a été supprimé.';
        this.actionEnCours = null;
      },
      error: (error) => {
        this.erreurChargement = error.error?.detail ?? 'Impossible de supprimer le brouillon.';
        this.actionEnCours = null;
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
    this.nombreReponsesSondage = null;
    this.erreurExportReponses = '';
    this.messageExportReponses = '';
    this.chargementNombreReponses = true;
    this.sondageFacade
      .getResponseCount(sondage.id)
      .pipe(
        take(1),
        finalize(() => {
          this.chargementNombreReponses = false;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
        next: (results) => {
          this.nombreReponsesSondage = results.responseCount;
          this.changeDetector.markForCheck();
        },
        error: (error) => {
          this.erreurExportReponses =
            error.error?.detail ?? 'Impossible de vérifier les réponses du sondage.';
          this.changeDetector.markForCheck();
        },
      });
  }

  exporterReponsesSondage(survey: SurveyListItem): void {
    if (this.exportReponsesEnCours) return;
    this.exportReponsesEnCours = true;
    this.erreurExportReponses = '';
    this.messageExportReponses = '';
    this.sondageFacade
      .getResponseCount(survey.id)
      .pipe(
        switchMap(({ responseCount }) => {
          if (responseCount === 0) {
            this.messageExportReponses = 'Aucune réponse soumise à exporter.';
            return EMPTY;
          }
          return this.sondageFacade.exportResponses(survey.id);
        }),
        take(1),
        finalize(() => {
          this.exportReponsesEnCours = false;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
        next: (data) => {
          const bytes = createSurveyResponseWorkbook(data);
          const buffer = new ArrayBuffer(bytes.byteLength);
          new Uint8Array(buffer).set(bytes);
          const blob = new Blob([buffer], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = surveyExportFilename(data.title);
          link.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        },
        error: (error) => {
          this.erreurExportReponses =
            error.error?.detail ?? 'Impossible d’exporter les réponses du sondage.';
          this.changeDetector.markForCheck();
        },
      });
  }

  demanderPlanification(sondage: SurveyListItem): void {
    if (sondage.status !== 'Validé' && sondage.status !== 'Programmée') return;
    this.sondageAPlanifier = sondage;
    this.modeModificationMessages = false;
    this.datePublicationSondage = this.versDateSeuleLocale(sondage.datePublicationPrevue);
    this.dateFinPublicationSondage = this.versDateSeuleLocale(
      sondage.payload.settings.availableUntil,
    );
    this.messageBienvenueSondage = sondage.payload.settings.welcomeMessage;
    this.messageRemerciementSondage = sondage.payload.settings.completionMessage;
    this.confidentialiteSondage = sondage.payload.settings.responseMode;
    this.autoriserModificationSondagePublie =
      sondage.payload.settings.allowSurveyEditingAfterPublication ?? false;
    const assignation = sondage.payload.settings.managerCreation?.assignation;
    this.audienceSondage = {
      assignedUserIds: [...(assignation?.userIds ?? [])],
      assignedGroupIds: [...(assignation?.groupIds ?? [])],
      allUsers: assignation?.allUsers ?? false,
      excludedUserIds: [...(assignation?.excludedUserIds ?? [])],
    };
    this.reinitialiserImportMatricules();
    this.erreurPlanification = '';
  }

  demanderModificationMessages(sondage: SurveyListItem): void {
    if (sondage.status !== 'Actif') return;
    this.sondageAPlanifier = sondage;
    this.modeModificationMessages = true;
    this.messageBienvenueSondage = sondage.payload.settings.welcomeMessage ?? '';
    this.messageRemerciementSondage = sondage.payload.settings.completionMessage ?? '';
    this.erreurPlanification = '';
  }

  fermerPlanificationSondage(): void {
    if (this.sauvegardePlanificationEnCours) return;
    this.sondageAPlanifier = null;
    this.modeModificationMessages = false;
    this.datePublicationSondage = '';
    this.dateFinPublicationSondage = '';
    this.messageBienvenueSondage = '';
    this.messageRemerciementSondage = '';
    this.confidentialiteSondage = 'ANONYMOUS';
    this.autoriserModificationSondagePublie = false;
    this.erreurPlanification = '';
    this.reinitialiserImportMatricules();
  }

  ouvrirModaleSaisieMatricules(): void {
    if (this.verificationMatriculesEnCours) return;
    this.resultatImportMatricules = null;
    this.erreurImportMatricules = '';
    this.modaleSaisieMatriculesOuverte = true;
  }

  fermerModaleSaisieMatricules(): void {
    if (this.verificationMatriculesEnCours) return;
    this.modaleSaisieMatriculesOuverte = false;
  }

  importerMatriculesSondage(): void {
    if (!this.modaleSaisieMatriculesOuverte || this.verificationMatriculesEnCours) return;
    const matricules = this.texteMatriculesSondage.trim();
    if (!matricules) {
      this.erreurImportMatricules = 'Saisissez au moins un matricule.';
      return;
    }
    const file = new File([matricules], 'matricules.txt', { type: 'text/plain' });
    if (file.size > 5 * 1024 * 1024) {
      this.erreurImportMatricules = 'La liste dépasse la taille maximale de 5 Mo.';
      return;
    }
    this.verificationMatriculesEnCours = true;
    this.erreurImportMatricules = '';
    this.resultatImportMatricules = null;
    this.sondageFacade
      .verifyMatricules(file)
      .pipe(
        take(1),
        finalize(() => {
          this.verificationMatriculesEnCours = false;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
        next: (result) => {
          this.resultatImportMatricules = result;
          const importedUsers = new Map<string, AssignableKeycloakUser>();
          for (const user of this.utilisateursImportesSondage) importedUsers.set(user.id, user);
          for (const user of result.matching_users) importedUsers.set(user.id, user);
          this.utilisateursImportesSondage = [...importedUsers.values()];
          const assignedIds = new Set(this.audienceSondage.assignedUserIds);
          for (const user of result.matching_users) assignedIds.add(user.id);
          this.audienceSondage.assignedUserIds = [...assignedIds];
          this.modaleSaisieMatriculesOuverte = false;
          this.changeDetector.markForCheck();
        },
        error: (error) => {
          this.erreurImportMatricules =
            error.error?.detail ?? 'Impossible de vérifier les matricules du fichier.';
          this.changeDetector.markForCheck();
        },
      });
  }

  ouvrirModaleErreurImportMatricules(): void {
    if (this.importMatriculesEnErreur) {
      this.modaleErreurImportMatriculesOuverte = true;
    }
  }

  fermerModaleErreurImportMatricules(): void {
    this.modaleErreurImportMatriculesOuverte = false;
  }

  private reinitialiserImportMatricules(): void {
    this.texteMatriculesSondage = '';
    this.modaleSaisieMatriculesOuverte = false;
    this.verificationMatriculesEnCours = false;
    this.resultatImportMatricules = null;
    this.erreurImportMatricules = '';
    this.modaleErreurImportMatriculesOuverte = false;
    this.utilisateursImportesSondage = [];
  }

  confirmerPlanificationSondage(): void {
    const survey = this.sondageAPlanifier;
    if (!survey || this.sauvegardePlanificationEnCours) return;
    if (this.modeModificationMessages) {
      this.enregistrerMessagesSondage(survey);
      return;
    }
    if (!this.datePublicationSondage) {
      this.erreurPlanification = 'Choisissez une date de publication.';
      return;
    }
    if (this.datePublicationSondage < this.dateLocaleActuelle) {
      this.erreurPlanification = 'La date de début doit être aujourd’hui ou une date future.';
      return;
    }
    if (
      !this.audienceSondage.allUsers &&
      !this.audienceSondage.assignedUserIds.length &&
      !this.audienceSondage.assignedGroupIds.length
    ) {
      this.erreurPlanification = 'Sélectionnez au moins un utilisateur ou un groupe.';
      return;
    }
    const dateFinPublication = this.dateFinPublicationSondage
      ? this.convertirDateFinPlanification(this.dateFinPublicationSondage)
      : null;
    const publicationImmediate = this.datePublicationSondage === this.dateLocaleActuelle;
    if (
      this.dateFinPublicationSondage &&
      (!dateFinPublication ||
        this.dateFinPublicationSondage < this.datePublicationSondage)
    ) {
      this.erreurPlanification =
        'La date de fin doit être égale ou postérieure à la date de publication.';
      return;
    }
    const publication = publicationImmediate
      ? null
      : this.convertirDatePlanification(this.datePublicationSondage);
    if (!publicationImmediate && !publication) {
      this.erreurPlanification = 'La date de publication choisie est invalide.';
      return;
    }

    this.sauvegardePlanificationEnCours = true;
    this.erreurPlanification = '';
    this.sondageFacade
      .updateSchedule(
        survey.id,
        publication,
        dateFinPublication,
        this.messageBienvenueSondage,
        this.messageRemerciementSondage,
        this.confidentialiteSondage,
        this.autoriserModificationSondagePublie,
        this.audienceSondage,
      )
      .pipe(
        switchMap((updated) =>
          publicationImmediate ? this.sondageFacade.publish(updated.id) : of(updated),
        ),
        take(1),
        finalize(() => {
          this.sauvegardePlanificationEnCours = false;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
        next: (updated) => {
          this.sondages = this.sondages.map((item) => (item.id === updated.id ? updated : item));
          this.message = publicationImmediate
            ? 'Le sondage est publié et disponible pour son audience.'
            : 'La publication du sondage a été programmée.';
          this.sondageAPlanifier = null;
          this.datePublicationSondage = '';
          this.dateFinPublicationSondage = '';
          this.messageBienvenueSondage = '';
          this.messageRemerciementSondage = '';
          this.confidentialiteSondage = 'ANONYMOUS';
          this.autoriserModificationSondagePublie = false;
          this.changeDetector.markForCheck();
        },
        error: (error) => {
          this.erreurPlanification =
            error.error?.detail ?? 'Impossible de programmer la publication du sondage.';
          this.changeDetector.markForCheck();
        },
      });
  }

  private enregistrerMessagesSondage(survey: SurveyListItem): void {
    this.sauvegardePlanificationEnCours = true;
    this.erreurPlanification = '';
    this.sondageFacade
      .updateMessages(
        survey.id,
        this.messageBienvenueSondage,
        this.messageRemerciementSondage,
      )
      .pipe(
        take(1),
        finalize(() => {
          this.sauvegardePlanificationEnCours = false;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
        next: (updated) => {
          this.sondages = this.sondages.map((item) => (item.id === updated.id ? updated : item));
          this.message = 'Les messages du sondage publié ont été enregistrés.';
          this.sondageAPlanifier = null;
          this.modeModificationMessages = false;
          this.messageBienvenueSondage = '';
          this.messageRemerciementSondage = '';
          this.changeDetector.markForCheck();
        },
        error: (error) => {
          this.erreurPlanification =
            error.error?.detail ?? 'Impossible d’enregistrer les messages du sondage.';
          this.changeDetector.markForCheck();
        },
      });
  }

  get dateLocaleActuelle(): string {
    return this.versDateSeuleLocale(new Date());
  }

  private versDateSeuleLocale(value: Date | string | null): string {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private convertirDatePlanification(value: string): string | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return null;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (this.versDateSeuleLocale(date) !== value) return null;
    return date.toISOString();
  }

  private convertirDateFinPlanification(value: string): string | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return null;
    const date = new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      23,
      59,
      59,
    );
    if (this.versDateSeuleLocale(date) !== value) return null;
    return date.toISOString();
  }

  private audienceParDefaut(): QuizAudienceSettings {
    return {
      assignedUserIds: [],
      assignedGroupIds: [],
      allUsers: false,
      excludedUserIds: [],
    };
  }

  fermerSondageApercu(): void {
    this.sondageSelectionne = null;
    this.nombreReponsesSondage = null;
    this.erreurExportReponses = '';
    this.messageExportReponses = '';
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
