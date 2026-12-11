import { ChangeDetectorRef, Component, inject, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { from, map, finalize, switchMap, take, Subscription, Observable } from 'rxjs';

import { EvaluationService } from './services/evaluation.service';
import { ValidationService } from './services/validation.service';
import { ValidationItem } from './models/admin.models';
import { CourseModule, Lesson, QuizQuestion } from '../../services/api/api.services';
import { ModuleApercu } from './models/admin.models';
import { CoursApiService } from '../../core/api/cours-api.service';
import { XlsxViewerComponent } from '../manager/creation-cours/components/xlsx-viewer/xlsx-viewer.component';
import { PptxViewerHostComponent } from '../../shared/pptx-viewer-host.component';
import { PptxViewerLoaderService } from '../../shared/pptx-viewer-loader.service';
import { DatePickerComponent } from '../../shared/date-picker.component';

type CourseSourceDocument =
  { format: 'xlsx'; content: File } | { format: 'pptx'; content: ArrayBuffer };

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    PptxViewerHostComponent,
    XlsxViewerComponent,
    DatePickerComponent,
  ],
  templateUrl: './admin.component.html',
  styleUrl: './admin.component.scss',
})
export class AdminComponent implements OnInit, OnDestroy {
  public readonly validationService = inject(ValidationService);
  public readonly evaluationService = inject(EvaluationService);

  readonly sousMenus = ['Cours', 'QCM', 'Tests & Sondages'] as const;
  sousMenuActif: 'Cours' | 'QCM' | 'Tests & Sondages' = 'Cours';

  coursApercu: ValidationItem | null = null;
  evaluationApercu: ValidationItem | null = null;
  pdfUrlApercu: SafeResourceUrl | null = null;
  leconActiveId: string | null = null;
  documentXlsxApercu: File | null = null;
  documentPptxApercu: ArrayBuffer | null = null;
  documentSourceEnChargement = false;
  erreurDocumentSource = '';
  vueDocumentSource = false;
  correctionItemId: string | null = null;
  commentaireCorrection = '';
  private readonly sanitizer = inject(DomSanitizer);
  private readonly coursApi = inject(CoursApiService);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly pptxViewerLoader = inject(PptxViewerLoaderService);
  private documentSourceRequest: Subscription | null = null;
  private documentSourceVersion = 0;

  ngOnInit(): void {
    this.validationService.chargerItems();
  }

  // ── Accès délégués via signals ──────────────────────────────────────────────

  readonly chargement = this.validationService.chargement;
  readonly erreur = this.validationService.erreur;
  readonly actionEnCours = this.validationService.actionEnCours;
  readonly validations = this.validationService.validations;

  get questionsEvaluation(): QuizQuestion[] {
    return this.evaluationService.questionsEvaluation;
  }
  get questionActive(): QuizQuestion | null {
    return this.evaluationService.questionActive;
  }
  get positionQuestionActive(): number {
    return this.evaluationService.positionQuestionActive;
  }
  get resultatQuiz() {
    return this.evaluationService.resultat;
  }
  get indexQuestionCorrection(): number {
    return this.evaluationService.indexQuestionCorrection;
  }
  get correctionTerminee(): boolean {
    return this.evaluationService.correctionTerminee;
  }
  get questionCorrection() {
    return this.evaluationService.questionCorrection;
  }
  get nombreQuestionsCorrection(): number {
    return this.evaluationService.nombreQuestionsCorrection;
  }

  filtrerItems(): ValidationItem[] {
    return this.validationService.filtrerItems(this.sousMenuActif);
  }

  get formatDocumentSource(): 'xlsx' | 'pptx' | null {
    const cours = this.coursApercu?.cours;
    if (cours?.xlsx_url) return 'xlsx';
    if (cours?.pptx_url) return 'pptx';
    return null;
  }

  // ── Cours aperçu ────────────────────────────────────────────────────────────

  ouvrirApercuCours(item: ValidationItem): void {
    if (!item.cours) return;
    this.invaliderChargementDocumentSource();
    this.coursApercu = item;
    this.pdfUrlApercu = item.cours.pdf_url
      ? this.sanitizer.bypassSecurityTrustResourceUrl(item.cours.pdf_url)
      : null;
    this.leconActiveId = this.modulesApercu.flatMap((m) => m.lecons)[0]?.id ?? null;
    this.vueDocumentSource = !!this.formatDocumentSource;
    if (this.vueDocumentSource) this.chargerDocumentSource();
  }

  fermerApercuCours(): void {
    this.invaliderChargementDocumentSource();
    this.coursApercu = null;
    this.pdfUrlApercu = null;
    this.leconActiveId = null;
    this.vueDocumentSource = false;
  }

  selectionnerLecon(lecon: Lesson): void {
    this.leconActiveId = lecon.id;
    this.vueDocumentSource = false;
  }

  naviguerLecon(decalage: number): void {
    const lecons = this.modulesApercu.flatMap((m) => m.lecons);
    const index = lecons.findIndex((l) => l.id === this.leconActiveId);
    const prochaine = lecons[index + decalage];
    if (prochaine) {
      this.leconActiveId = prochaine.id;
      this.vueDocumentSource = false;
    }
  }

  afficherDocumentSource(): void {
    if (!this.formatDocumentSource) return;
    this.vueDocumentSource = true;
    if (!this.documentXlsxApercu && !this.documentPptxApercu && !this.documentSourceEnChargement) {
      this.chargerDocumentSource();
    }
  }

  afficherParcoursCours(): void {
    this.vueDocumentSource = false;
  }

  chargerDocumentSource(): void {
    const cours = this.coursApercu?.cours;
    const format = this.formatDocumentSource;
    if (!cours || !format) return;

    this.invaliderChargementDocumentSource();
    const version = this.documentSourceVersion;
    this.documentSourceEnChargement = true;
    this.erreurDocumentSource = '';

    if (format === 'pptx') this.pptxViewerLoader.preload();

    let document$: Observable<CourseSourceDocument>;
    if (format === 'xlsx') {
      document$ = this.coursApi.getCourseXlsx(cours.id).pipe(
        map((blob): CourseSourceDocument => ({
          format: 'xlsx',
          content: new File([blob], `${cours.titre || cours.id}.xlsx`, {
            type: blob.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          }),
        })),
      );
    } else {
      document$ = this.coursApi.getCoursePptx(cours.id).pipe(
        switchMap((blob) =>
          from(blob.arrayBuffer()).pipe(
            map((content): CourseSourceDocument => ({
              format: 'pptx',
              content,
            })),
          ),
        ),
      );
    }

    this.documentSourceRequest = document$
      .pipe(
        take(1),
        finalize(() => {
          if (version !== this.documentSourceVersion) return;
          this.documentSourceEnChargement = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: (document) => {
          if (version !== this.documentSourceVersion) return;
          this.documentXlsxApercu = document.format === 'xlsx' ? document.content : null;
          this.documentPptxApercu = document.format === 'pptx' ? document.content : null;
          this.changeDetectorRef.markForCheck();
        },
        error: (error) => {
          if (version !== this.documentSourceVersion) return;
          this.erreurDocumentSource =
            error.error?.detail ??
            `Impossible de charger le document ${format.toUpperCase()} des consignes.`;
          this.changeDetectorRef.markForCheck();
        },
      });
  }

  ngOnDestroy(): void {
    this.invaliderChargementDocumentSource();
  }

  private invaliderChargementDocumentSource(): void {
    this.documentSourceVersion++;
    this.documentSourceRequest?.unsubscribe();
    this.documentSourceRequest = null;
    this.documentSourceEnChargement = false;
    this.documentXlsxApercu = null;
    this.documentPptxApercu = null;
  }

  get modulesApercu(): ModuleApercu[] {
    const cours = this.coursApercu?.cours;
    if (!cours) return [];
    const modules: CourseModule[] = cours.modules ?? [];
    if (modules.length) {
      return [...modules]
        .sort((a, b) => a.ordre - b.ordre)
        .map((module) => ({
          id: module.id,
          titre: module.titre,
          lecons: this.leconsTerminales([...module.lecons].sort((a, b) => a.ordre - b.ordre)),
        }));
    }
    return cours.lecons?.length
      ? [
          {
            id: cours.id,
            titre: 'Leçons des consignes',
            lecons: this.leconsTerminales([...cours.lecons].sort((a, b) => a.ordre - b.ordre)),
          },
        ]
      : [];
  }

  private leconsTerminales(lecons: Lesson[]): Lesson[] {
    return lecons.flatMap((lecon) =>
      lecon.sous_chapitres?.length
        ? this.leconsTerminales([...lecon.sous_chapitres].sort((a, b) => a.ordre - b.ordre))
        : [lecon],
    );
  }

  get leconApercue(): Lesson | null {
    const lecons = this.modulesApercu.flatMap((m) => m.lecons);
    return lecons.find((l) => l.id === this.leconActiveId) ?? lecons[0] ?? null;
  }

  get positionLeconApercue(): number {
    return this.modulesApercu
      .flatMap((m) => m.lecons)
      .findIndex((l) => l.id === this.leconApercue?.id);
  }

  get nombreLeconsApercue(): number {
    return this.modulesApercu.reduce((t, m) => t + m.lecons.length, 0);
  }

  get questionActiveId(): string | null {
    return this.evaluationService['questionActiveId'];
  }

  get itemType(): string | null {
    if (this.coursApercu) return 'cours';
    return this.evaluationApercu?.type ?? null;
  }

  get apercuItem(): ValidationItem | null {
    if (this.coursApercu) return this.coursApercu;
    return this.evaluationApercu;
  }

  // ── Quiz / Sondage aperçu ───────────────────────────────────────────────────

  ouvrirApercuQuiz(item: ValidationItem): void {
    if (!item.quiz) return;
    this.evaluationApercu = item;
    this.evaluationService.charger(item.quiz.questions);
  }

  ouvrirApercuSondage(item: ValidationItem): void {
    if (!item.sondage) return;
    this.evaluationApercu = item;
    this.evaluationService.charger(item.sondage.questions as unknown as QuizQuestion[]);
  }

  fermerApercuEvaluation(): void {
    this.evaluationService.reinitialiser();
    this.evaluationApercu = null;
  }

  // Délégués vers EvaluationService
  selectionnerQuestion = (q: QuizQuestion, i: number) =>
    this.evaluationService.selectionnerQuestion(q, i);
  naviguerQuestion = (d: number) => this.evaluationService.naviguerQuestion(d);
  optionsQuestion = (q: QuizQuestion) => this.evaluationService.optionsQuestion(q);
  typeQuestion = (q: QuizQuestion) => this.evaluationService.typeQuestion(q);
  titreQuestion = (q: QuizQuestion) => this.evaluationService.titreQuestion(q);
  idQuestion = (q: QuizQuestion) => this.evaluationService.idQuestion(q);
  selectionnerOption = (q: QuizQuestion, id: string) =>
    this.evaluationService.selectionnerOption(q, id);
  reponseClassement = (q: QuizQuestion) => this.evaluationService.reponseClassement(q);
  deplacerOptionClassement = (q: QuizQuestion, i: number, o: number) =>
    this.evaluationService.deplacerOptionClassement(q, i, o);
  optionSelectionnee = (q: QuizQuestion, id: string) =>
    this.evaluationService.optionSelectionnee(q, id);
  reponseTexte = (q: QuizQuestion) => this.evaluationService.reponseTexte(q);
  repondre = (q: QuizQuestion, v: string) => this.evaluationService.repondre(q, v);
  selectionnerCelluleMatrice = (q: QuizQuestion, r: string, c: string) =>
    this.evaluationService.selectionnerCelluleMatrice(q, r, c);
  celluleMatriceSelectionnee = (q: QuizQuestion, r: string, c: string) =>
    this.evaluationService.celluleMatriceSelectionnee(q, r, c);
  reponseEchelle = (q: QuizQuestion) => this.evaluationService.reponseEchelle(q);
  corrigerQuiz = () => this.evaluationService.corriger();
  passerQuestionCorrection = () => this.evaluationService.passerQuestionCorrection();
  fermerCorrectionQuiz = () => this.evaluationService.fermerCorrection();

  // ── Validation ──────────────────────────────────────────────────────────────

  validerItem(item: ValidationItem): void {
    this.validationService.validerItem(item, () => {
      if (this.coursApercu?.id === item.id) this.fermerApercuCours();
      if (
        this.evaluationService.questionsEvaluation.length &&
        this.evaluationService.questionsEvaluation[0]
      ) {
        // Si on a une évaluation ouverte et qu'elle correspond, on la ferme
        if (this.evaluationService.questionsEvaluation.length > 0) {
          this.fermerApercuEvaluation();
        }
      }
      // this.changeDetector.markForCheck();
    });
  }

  ouvrirDemandeCorrection(item: ValidationItem): void {
    this.correctionItemId = item.id;
    this.commentaireCorrection = '';
  }

  annulerDemandeCorrection(): void {
    this.correctionItemId = null;
    this.commentaireCorrection = '';
  }

  envoyerDemandeCorrection(item: ValidationItem): void {
    const commentaire = this.commentaireCorrection.trim();
    if (!commentaire || !['cours', 'sondage'].includes(item.type)) return;

    this.validationService.demanderCorrection(item, commentaire, () => {
      this.annulerDemandeCorrection();
      if (this.coursApercu?.id === item.id) this.fermerApercuCours();
      if (this.evaluationApercu?.id === item.id) this.fermerApercuEvaluation();
    });
  }
}
