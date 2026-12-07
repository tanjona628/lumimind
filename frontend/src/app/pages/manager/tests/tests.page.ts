import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize, timeout } from 'rxjs';

import {
  ApiService,
  AssessmentQuestionDraft,
  AssessmentQuestionType,
  EvaluationTestRecord,
} from '../../../services/api/api.services';
import { AssessmentCreationContext } from '../shared/assessment-creation-context';
import { CreationProgressComponent } from '../components/creation-progress/creation-progress.component';

@Component({
  selector: 'app-manager-tests',
  standalone: true,
  imports: [CommonModule, FormsModule, CreationProgressComponent],
  templateUrl: './tests.page.html',
})
export class TestsPage implements OnChanges, OnInit {
  @Input() creationInitiale: AssessmentCreationContext | null = null;
  @Output() creationDemandee = new EventEmitter<void>();
  private readonly api = inject(ApiService);
  private readonly changeDetector = inject(ChangeDetectorRef);

  tests: EvaluationTestRecord[] = [];
  testSelectionne: EvaluationTestRecord | null = null;
  actionTestEnCours: string | null = null;
  questions: AssessmentQuestionDraft[] = [];
  titre = '';
  description = '';
  typeTest: 'COGNITIF' | 'EMBAUCHE' = 'COGNITIF';
  dureeMinutes: number | null = 30;
  creationOuverte = false;
  chargementTests = true;
  sauvegardeEnCours = false;
  erreur = '';
  erreurChargement = '';
  message = '';

  readonly typesQuestion: Array<{ value: AssessmentQuestionType; label: string }> = [
    { value: 'SINGLE_CHOICE', label: 'Choix unique' },
    { value: 'MULTIPLE_CHOICE', label: 'Choix multiples' },
    { value: 'TRUE_FALSE', label: 'Vrai / faux' },
    { value: 'SHORT_TEXT', label: 'Réponse courte' },
    { value: 'NUMERIC', label: 'Réponse numérique' },
  ];

  ngOnInit(): void {
    this.chargerTests();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['creationInitiale'] && this.creationInitiale) {
      this.initialiserNouveauTest(this.creationInitiale);
    }
  }

  private questionVide(type: AssessmentQuestionType = 'SINGLE_CHOICE'): AssessmentQuestionDraft {
    const id = `test-question-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const options =
      type === 'TRUE_FALSE'
        ? [
            { id: `${id}-true`, label: 'Vrai', score: 1 },
            { id: `${id}-false`, label: 'Faux', score: 0 },
          ]
        : type === 'SINGLE_CHOICE' || type === 'MULTIPLE_CHOICE'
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
      required: true,
      points: 1,
      options,
      imageUrl: null,
      formFields: [],
      matrixRows: [],
      matrixColumns: [],
      correctOptionIds: [],
      correctAnswer: '',
      feedbackCorrect: '',
      feedbackIncorrect: '',
      showIfQuestionId: '',
      showIfValue: '',
    };
  }

  chargerTests(): void {
    this.chargementTests = true;
    this.erreurChargement = '';
    this.changeDetector.markForCheck();
    this.api.getTests().pipe(
      timeout({ first: 15_000 }),
      finalize(() => {
        this.chargementTests = false;
        this.changeDetector.markForCheck();
      }),
    ).subscribe({
      next: (tests) => {
        this.tests = tests;
        this.changeDetector.markForCheck();
      },
      error: (error) => {
        this.erreurChargement =
          error.name === 'TimeoutError'
            ? 'Le chargement des tests prend trop de temps.'
            : error.error?.detail ?? 'Impossible de charger les tests.';
        this.changeDetector.markForCheck();
      },
    });
  }

  nouveauTest(): void {
    this.creationDemandee.emit();
  }

  private initialiserNouveauTest(context: AssessmentCreationContext): void {
    this.testSelectionne = null;
    this.titre = context.titre;
    this.description = context.description;
    this.typeTest = 'COGNITIF';
    this.dureeMinutes = 30;
    this.questions = [this.questionVide()];
    this.erreur = '';
    this.message = '';
    this.creationOuverte = true;
    this.changeDetector.markForCheck();
  }

  consulterTest(test: EvaluationTestRecord): void {
    this.creationOuverte = false;
    this.testSelectionne = test;
    this.changeDetector.markForCheck();
  }

  fermerConsultation(): void {
    this.testSelectionne = null;
    this.changeDetector.markForCheck();
  }

  soumettreTestPourValidation(test: EvaluationTestRecord): void {
    this.actionTestEnCours = test.id;
    this.erreurChargement = '';
    this.api.submitTestForValidation(test.id).subscribe({
      next: (updated) => {
        this.tests = this.tests.map((item) => item.id === updated.id ? updated : item);
        if (this.testSelectionne?.id === updated.id) this.testSelectionne = updated;
        this.actionTestEnCours = null;
        this.message = 'Le test a été soumis à la validation.';
        this.changeDetector.markForCheck();
      },
      error: (error) => {
        this.erreurChargement = error.error?.detail ?? 'Impossible de soumettre le test à la validation.';
        this.actionTestEnCours = null;
        this.changeDetector.markForCheck();
      },
    });
  }

  supprimerTest(test: EvaluationTestRecord): void {
    this.actionTestEnCours = test.id;
    this.erreurChargement = '';
    this.api.deleteTest(test.id).subscribe({
      next: () => {
        this.tests = this.tests.filter((item) => item.id !== test.id);
        if (this.testSelectionne?.id === test.id) this.testSelectionne = null;
        this.actionTestEnCours = null;
        this.message = 'Le brouillon du test a été supprimé.';
        this.changeDetector.markForCheck();
      },
      error: (error) => {
        this.erreurChargement = error.error?.detail ?? 'Impossible de supprimer le brouillon.';
        this.actionTestEnCours = null;
        this.changeDetector.markForCheck();
      },
    });
  }

  chargerExempleTest(): void {
    this.titre = 'Test cognitif - raisonnement et attention';
    this.description =
      'Répondez aux questions de raisonnement numérique, logique et verbal. Une seule réponse est attendue, sauf indication contraire.';
    this.typeTest = 'COGNITIF';
    this.dureeMinutes = 25;

    const sequence = this.questionVide('SINGLE_CHOICE');
    sequence.title = 'Quelle valeur complète la suite : 2, 6, 12, 20, 30, ?';
    sequence.options = [
      { id: `${sequence.id}-a`, label: '36', score: 0 },
      { id: `${sequence.id}-b`, label: '40', score: 0 },
      { id: `${sequence.id}-c`, label: '42', score: 1 },
      { id: `${sequence.id}-d`, label: '44', score: 0 },
    ];
    sequence.correctOptionIds = [`${sequence.id}-c`];

    const discount = this.questionVide('NUMERIC');
    discount.title = 'Un produit coûte 80 €. Quel est son prix après une remise de 15 % ?';
    discount.correctAnswer = '68';

    const logic = this.questionVide('TRUE_FALSE');
    logic.title =
      'Tous les responsables sont salariés. Certains salariés travaillent à distance. Peut-on conclure que certains responsables travaillent à distance ?';
    logic.correctOptionIds = [`${logic.id}-false`];

    const verbal = this.questionVide('SHORT_TEXT');
    verbal.title = 'Quel est le contraire du mot « opaque » ?';
    verbal.correctAnswer = 'transparent';

    const symmetry = this.questionVide('MULTIPLE_CHOICE');
    symmetry.title = 'Sélectionnez toutes les figures ayant au moins un axe de symétrie.';
    symmetry.options = [
      { id: `${symmetry.id}-a`, label: 'Carré', score: 1 },
      { id: `${symmetry.id}-b`, label: 'Triangle équilatéral', score: 1 },
      { id: `${symmetry.id}-c`, label: 'Triangle scalène', score: 0 },
      { id: `${symmetry.id}-d`, label: 'Rectangle', score: 1 },
    ];
    symmetry.correctOptionIds = [`${symmetry.id}-a`, `${symmetry.id}-b`, `${symmetry.id}-d`];

    this.questions = [sequence, discount, logic, verbal, symmetry];
    this.erreur = '';
    this.message = '';
  }

  changerTypeQuestion(question: AssessmentQuestionDraft): void {
    const replacement = this.questionVide(question.type);
    question.options = replacement.options;
    question.correctOptionIds = [];
    question.correctAnswer = '';
  }

  ajouterQuestion(type: string = 'SINGLE_CHOICE'): void {
    const questionType =
      this.typesQuestion.find((option) => option.value === type)?.value ?? 'SINGLE_CHOICE';
    this.questions.push(this.questionVide(questionType));
  }

  supprimerQuestion(index: number): void {
    if (this.questions.length > 1) this.questions.splice(index, 1);
  }

  ajouterOption(question: AssessmentQuestionDraft): void {
    question.options.push({
      id: `${question.id}-option-${Date.now()}`,
      label: '',
      score: 0,
    });
  }

  supprimerOption(question: AssessmentQuestionDraft, index: number): void {
    const [removed] = question.options.splice(index, 1);
    question.correctOptionIds = question.correctOptionIds.filter((id) => id !== removed.id);
  }

  basculerBonneReponse(question: AssessmentQuestionDraft, optionId: string): void {
    if (question.type !== 'MULTIPLE_CHOICE') {
      question.correctOptionIds = [optionId];
      return;
    }
    question.correctOptionIds = question.correctOptionIds.includes(optionId)
      ? question.correctOptionIds.filter((id) => id !== optionId)
      : [...question.correctOptionIds, optionId];
  }

  enregistrerTest(): void {
    this.erreur = '';
    this.message = '';
    if (!this.titre.trim()) {
      this.erreur = 'Saisissez le titre du test.';
      return;
    }
    if (!this.creationInitiale?.plpf.processus_id) {
      this.erreur = 'La classification PLPF est manquante. Recommencez la création du test.';
      return;
    }
    const plpf = this.creationInitiale.plpf;
    if (!this.questions.length || this.questions.some((question) => !question.title.trim())) {
      this.erreur = 'Ajoutez au moins une question et renseignez chaque énoncé.';
      return;
    }
    if (
      this.questions.some((question) => {
        if (['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE'].includes(question.type)) {
          return (
            question.options.length < 2 ||
            question.options.some((option) => !option.label.trim()) ||
            question.correctOptionIds.length === 0
          );
        }
        return ['SHORT_TEXT', 'NUMERIC'].includes(question.type) && !question.correctAnswer.trim();
      })
    ) {
      this.erreur = 'Complétez les choix et les réponses attendues de chaque question.';
      return;
    }

    this.sauvegardeEnCours = true;
    this.api
      .createTest({
        titre: this.titre.trim(),
        description: this.description.trim(),
        type_test: this.typeTest,
        duree_minutes: this.dureeMinutes,
        processus_id: plpf.processus_id,
        ligne_id: plpf.ligne_id || null,
        plan_id: plpf.plan_id || null,
        fonction_id: plpf.fonction_id || null,
        questions: this.questions,
      })
      .subscribe({
        next: (test) => {
          this.tests = [test, ...this.tests];
          this.sauvegardeEnCours = false;
          this.creationOuverte = false;
          this.message = 'Le brouillon du test a été créé.';
          this.changeDetector.markForCheck();
        },
        error: (error) => {
          this.sauvegardeEnCours = false;
          this.erreur = error.error?.detail ?? 'Impossible d’enregistrer le test.';
          this.changeDetector.markForCheck();
        },
      });
  }
}
