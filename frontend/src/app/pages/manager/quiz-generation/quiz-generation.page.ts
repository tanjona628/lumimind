import { CommonModule } from '@angular/common';
import { Component, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import {
  ApiService,
  Course,
  GedDocument,
  Quiz,
  QuizGenerationRequest,
} from '../../../services/api/api.services';

@Component({
  selector: 'app-quiz-generation',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './quiz-generation.page.html',
  styles: [
    `
      :host {
        display: block;
        min-height: 100%;
      }
      .source-card {
        transition:
          border-color 160ms ease,
          box-shadow 160ms ease;
      }
      .source-card.selected {
        border-color: #2e6d4d;
        box-shadow: 0 0 0 3px rgba(46, 109, 77, 0.12);
      }
    `,
  ],
})
export class QuizGenerationPage implements OnDestroy {
  documents: GedDocument[] = [];
  cours: Course[] = [];
  typeSource: 'document' | 'cours' = 'document';
  recherche = '';
  documentIds: string[] = [];
  coursId = '';
  titre = '';
  nombreQuestions = 5;
  difficulte: QuizGenerationRequest['difficulte'] = 'DIFFICILE';
  typeQuestion: QuizGenerationRequest['type_question'] = 'VRAI_FAUX';
  langue = 'fr';
  ton: 'NEUTRE' | 'FORMEL' | 'PEDAGOGIQUE' = 'PEDAGOGIQUE';
  explications: 'AUCUNE' | 'COURTES' | 'DETAILLEES' = 'DETAILLEES';
  etape = 1;
  chargement = false;
  erreur = '';
  message = '';
  quizGenere: Quiz | null = null;
  chargementSources = true;
  fichierUpload?: File;
  zoneDepotActive = false;
  titreUpload = '';
  descriptionUpload = '';
  processusUpload = '';
  ligneUpload = '';
  planUpload = '';
  fonctionUpload = '';
  processusOptions: Array<{ id: string | number; label: string }> = [];
  lignesProduction: Array<{ id: string | number; label: string }> = [];
  plans: Array<{ id: string | number; label: string }> = [];
  fonctions: Array<{ id: string | number; label: string }> = [];
  documentApercu: GedDocument | null = null;
  apercuUrl: SafeResourceUrl | null = null;
  apercuUrlBrute = '';
  apercuNomFichier = '';
  apercuTypeMime = '';

  constructor(
    private readonly api: ApiService,
    private readonly sanitizer: DomSanitizer,
  ) {
    let sourcesChargees = 0;
    const terminerChargement = (): void => {
      sourcesChargees += 1;
      if (sourcesChargees === 2) this.chargementSources = false;
    };
    this.api.getDocumentsGed().subscribe({
      next: (documents) => (this.documents = documents),
      error: (error) => {
        this.erreur = error.error?.detail ?? 'Impossible de charger les documents internes.';
        terminerChargement();
      },
      complete: terminerChargement,
    });
    this.api.getMyCourses().subscribe({
      next: (cours) => (this.cours = cours),
      error: (error) => {
        this.erreur = error.error?.detail ?? 'Impossible de charger les cours du projet.';
        terminerChargement();
      },
      complete: terminerChargement,
    });
    this.api.getProcessus().subscribe({
      next: (options) => {
        this.processusOptions = options;
      },
      error: () => (this.erreur = 'Impossible de charger les processus.'),
    });
  }

  ngOnDestroy(): void {
    this.libererApercu();
  }

  get documentsSelectionnes(): GedDocument[] {
    return this.documents.filter((document) => this.documentIds.includes(document.id));
  }

  get generationDisponible(): boolean {
    return Boolean(this.documentIds.length || this.coursId);
  }

  get processusEstProduction(): boolean {
    const processus = this.processusOptions.find(
      (option) => String(option.id) === this.processusUpload,
    );
    return processus?.label.toLocaleLowerCase('fr').includes('production') ?? false;
  }

  get alertePlpfVisible(): boolean {
    return !this.processusUpload || (this.processusEstProduction && !this.planUpload);
  }

  get documentsFiltres(): GedDocument[] {
    const terme = this.recherche.trim().toLowerCase();
    return this.documents.filter(
      (document) =>
        !terme || `${document.titre} ${document.description}`.toLowerCase().includes(terme),
    );
  }

  get coursFiltres(): Course[] {
    const terme = this.recherche.trim().toLowerCase();
    return this.cours.filter(
      (course) =>
        !terme || `${course.titre} ${course.description ?? ''}`.toLowerCase().includes(terme),
    );
  }

  choisirSource(type: 'document' | 'cours'): void {
    this.typeSource = type;
    this.documentIds = [];
    this.coursId = '';
    this.recherche = '';
    this.message = '';
    this.fermerApercu();
  }

  selectionnerDocument(document: GedDocument): void {
    this.typeSource = 'document';
    this.coursId = '';
    if (this.documentIds.includes(document.id)) {
      this.documentIds = this.documentIds.filter((id) => id !== document.id);
      if (this.documentApercu?.id === document.id) this.fermerApercu();
    } else {
      this.documentIds = [...this.documentIds, document.id];
      if (!this.titre) this.titre = `Quiz - ${document.titre}`;
    }
    this.message = '';
  }

  selectionnerCours(course: Course): void {
    this.typeSource = 'cours';
    this.coursId = course.id;
    this.documentIds = [];
    this.fermerApercu();
    if (!this.titre) this.titre = `Quiz - ${course.titre}`;
    this.message = '';
  }

  allerAuxParametres(): void {
    if (!this.generationDisponible) {
      this.erreur = 'Sélectionnez au moins un document ou un cours avant de continuer.';
      return;
    }
    this.erreur = '';
    this.etape = 2;
  }

  revenirAuxSources(): void {
    this.erreur = '';
    this.etape = 1;
  }

  documentSelectionne(document: GedDocument): boolean {
    return this.documentIds.includes(document.id);
  }

  previsualiserDocument(document: GedDocument, event: Event): void {
    event.stopPropagation();
    this.libererApercu();
    this.documentApercu = document;
    this.erreur = '';
    const version =
      document.versions.find((item) => item.number === document.current_version) ??
      document.versions.at(-1);
    if (!version) {
      this.documentApercu = null;
      this.erreur = 'Aucune version disponible pour ce document.';
      return;
    }

    this.api.downloadGedVersion(document.id, version.id).subscribe({
      next: (blob) => {
        if (this.documentApercu?.id !== document.id) return;
        this.apercuNomFichier = version.filename;
        this.apercuTypeMime = version.mime_type;
        this.apercuUrlBrute = URL.createObjectURL(blob);
        this.apercuUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.apercuUrlBrute);
      },
      error: (error) => {
        if (this.documentApercu?.id !== document.id) return;
        this.documentApercu = null;
        this.erreur = error.error?.detail ?? 'Impossible de charger l’aperçu du document.';
      },
    });
  }

  fermerApercu(): void {
    this.documentApercu = null;
    this.libererApercu();
  }

  get apercuIntegrable(): boolean {
    return (
      this.apercuTypeMime === 'application/pdf' ||
      ['image/png', 'image/jpeg', 'image/webp'].includes(this.apercuTypeMime) ||
      ['text/plain', 'text/csv'].includes(this.apercuTypeMime)
    );
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.zoneDepotActive = true;
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.zoneDepotActive = false;
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.zoneDepotActive = false;
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (!files[0]) return;
    this.choisirFichier(files[0]);
    if (files.length > 1) {
      this.erreur = 'Importez les fichiers un par un pour renseigner leur classification GED.';
    }
  }

  choisirProcessusUpload(): void {
    this.ligneUpload = '';
    this.planUpload = '';
    this.fonctionUpload = '';
    this.lignesProduction = [];
    this.plans = [];
    this.fonctions = [];
    if (!this.processusUpload || !this.processusEstProduction) {
      return;
    }
    this.api.getLignesProduction(this.processusUpload).subscribe({
      next: (options) => (this.lignesProduction = options),
      error: () => (this.erreur = 'Impossible de charger les lignes.'),
    });
  }

  choisirLigneUpload(): void {
    this.planUpload = '';
    this.fonctionUpload = '';
    this.plans = [];
    this.fonctions = [];
    if (!this.ligneUpload) {
      return;
    }
    this.api.getPlans(this.ligneUpload).subscribe({
      next: (options) => (this.plans = options),
      error: () => (this.erreur = 'Impossible de charger les plans.'),
    });
  }

  choisirPlanUpload(): void {
    this.fonctionUpload = '';
    this.fonctions = [];
    if (!this.planUpload) {
      return;
    }
    this.api.getFonctions(this.planUpload).subscribe({
      next: (options) => (this.fonctions = options),
      error: () => (this.erreur = 'Impossible de charger les fonctions.'),
    });
  }

  onFichierUpload(event: Event): void {
    const input = event.target as HTMLInputElement;
    const fichier = input.files?.[0];
    input.value = '';
    if (!fichier) {
      return;
    }
    this.choisirFichier(fichier);
  }

  private choisirFichier(fichier: File): void {
    this.fichierUpload = fichier;
    this.titreUpload = fichier.name.replace(/\.[^/.]+$/, '');
    this.erreur = '';
  }

  importerDocument(): void {
    if (!this.fichierUpload) {
      this.erreur = 'Sélectionnez un document à importer.';
      return;
    }
    if (
      !this.titreUpload.trim() ||
      !this.processusUpload ||
      (this.processusEstProduction &&
        (!this.ligneUpload || !this.planUpload || !this.fonctionUpload))
    ) {
      this.erreur = 'Complétez le titre et la classification PLPF avant d’ajouter le document.';
      return;
    }

    const formData = new FormData();
    formData.append('file', this.fichierUpload);
    formData.append('titre', this.titreUpload.trim());
    formData.append('description', this.descriptionUpload.trim());
    formData.append('processus_id', this.processusUpload);
    formData.append('ligne_id', this.ligneUpload);
    formData.append('plan_id', this.planUpload);
    formData.append('fonction_id', this.fonctionUpload);
    formData.append('commentaire', 'Importé depuis la génération de quiz');

    this.chargement = true;
    this.erreur = '';
    this.message = '';

    this.api.uploadDocument(formData).subscribe({
      next: (document) => {
        this.documents = [document, ...this.documents];
        this.documentIds = [...new Set([...this.documentIds, document.id])];
        this.coursId = '';
        this.typeSource = 'document';
        if (!this.titre) {
          this.titre = `Quiz - ${document.titre}`;
        }
        this.fichierUpload = undefined;
        this.titreUpload = '';
        this.descriptionUpload = '';
        this.chargement = false;
        this.message = 'Document ajouté et prêt à être utilisé pour la génération.';
      },
      error: (error) => {
        this.chargement = false;
        this.erreur = error.error?.detail ?? 'Impossible d’ajouter le document.';
      },
    });
  }

  generer(): void {
    if (!this.generationDisponible) {
      this.erreur = 'Sélectionnez au moins un document ou un cours avant de lancer la génération.';
      return;
    }
    if (!Number.isInteger(this.nombreQuestions) || this.nombreQuestions < 1 || this.nombreQuestions > 50) {
      this.erreur = 'Le nombre de questions doit être compris entre 1 et 50.';
      return;
    }
    this.chargement = true;
    this.erreur = '';
    this.message = '';
    this.quizGenere = null;
    const request: QuizGenerationRequest = {
      document_ids: this.documentIds.length ? this.documentIds : undefined,
      document_id: this.documentIds[0],
      cours_id: this.coursId || undefined,
      titre: this.titre || 'Nouveau quiz',
      nombre_questions: this.nombreQuestions,
      difficulte: this.difficulte,
      type_question: this.typeQuestion,
      langue: this.langue,
      ton: this.ton,
      explications: this.explications,
    };
    this.api
      .generateQuiz(request)
      .subscribe({
        next: (quiz) => {
          this.chargement = false;
          this.quizGenere = quiz;
          this.message =
            'Le quiz a été généré et enregistré en brouillon. Vérifiez les questions avant publication.';
        },
        error: (error) => {
          this.chargement = false;
          this.erreur = error.error?.detail ?? 'Le moteur IA est indisponible.';
        },
      });
  }

  private libererApercu(): void {
    if (this.apercuUrlBrute) URL.revokeObjectURL(this.apercuUrlBrute);
    this.apercuUrlBrute = '';
    this.apercuUrl = null;
    this.apercuNomFichier = '';
    this.apercuTypeMime = '';
  }
}
