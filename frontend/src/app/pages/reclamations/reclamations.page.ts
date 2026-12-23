import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, Input, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EditorModule, TINYMCE_SCRIPT_SRC } from '@tinymce/tinymce-angular';
import { finalize, take, TimeoutError, timeout } from 'rxjs';

import { ApiService, Reclamation, ReclamationStatus } from '../../services/api/api.services';
import { ParametrageOption } from '../../core/models/parametrage.model';

const TYPES_RECLAMATION_DEFAUTS = [
  'Conditions de travail',
  'Retour de formation',
  'Relations professionnelles',
  'Organisation et information',
];

@Component({
  selector: 'app-reclamations',
  standalone: true,
  imports: [CommonModule, FormsModule, EditorModule],
  providers: [{ provide: TINYMCE_SCRIPT_SRC, useValue: 'tinymce/tinymce.min.js' }],
  templateUrl: './reclamations.page.html',
})
export class ReclamationsPageComponent implements OnInit {
  readonly descriptionEditorConfig = {
    height: 520,
    min_height: 440,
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

  @Input() gestion = false;
  @Input() afficherTitre = true;

  reclamations: Reclamation[] = [];
  typesReclamation: string[] = [...TYPES_RECLAMATION_DEFAUTS];
  processusOptions: ParametrageOption[] = [];
  typeReclamation = '';
  titre = '';
  description = '';
  processusId = '';
  rechercheProcessus = '';
  etapeModal: 'details' | 'destinataire' = 'details';
  modaleOuverte = false;
  chargementProcessus = false;
  reponses: Record<string, string> = {};
  statuts: Record<string, Exclude<ReclamationStatus, 'NOUVELLE'>> = {};
  chargement = true;
  enregistrement = false;
  reclamationEnCours: string | null = null;
  erreur = '';
  succes = '';

  constructor(
    private readonly api: ApiService,
    private readonly changeDetectorRef: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.chargerReclamations();
    this.chargerTypes();
  }

  chargerTypes(): void {
    this.api
      .getReclamationTypes()
      .pipe(
        timeout({ first: 15_000 }),
        take(1),
        finalize(() => this.changeDetectorRef.markForCheck()),
      )
      .subscribe({
        next: (types) => {
          this.typesReclamation = types
            .filter((type) => type.actif)
            .map((type) => type.libelle);
          this.changeDetectorRef.markForCheck();
        },
        error: () => {
          this.typesReclamation = [...TYPES_RECLAMATION_DEFAUTS];
          this.changeDetectorRef.markForCheck();
        },
      });
  }

  get processusFiltres(): ParametrageOption[] {
    const recherche = this.rechercheProcessus.trim().toLocaleLowerCase('fr');
    return recherche
      ? this.processusOptions.filter((processus) =>
          processus.label.toLocaleLowerCase('fr').includes(recherche),
        )
      : this.processusOptions;
  }

  ouvrirModale(): void {
    this.erreur = '';
    this.succes = '';
    this.modaleOuverte = true;
    this.etapeModal = 'details';
    this.processusId = '';
  }

  fermerModale(): void {
    if (this.enregistrement) return;
    this.modaleOuverte = false;
  }

  adresserA(): void {
    if (
      !this.typeReclamation ||
      this.titre.trim().length < 3 ||
      this.description.trim().length < 10
    ) {
      this.erreur = 'Sélectionnez un type et renseignez le sujet et la description.';
      return;
    }

    this.erreur = '';
    this.chargementProcessus = true;
    this.api
      .getProcessus()
      .pipe(
        timeout({ first: 15_000 }),
        take(1),
        finalize(() => {
          this.chargementProcessus = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: (processus) => {
          this.processusOptions = processus;
          this.processusId = '';
          this.rechercheProcessus = '';
          this.etapeModal = 'destinataire';
          if (!this.processusOptions.length) {
            this.erreur = 'Aucun processus actif ne peut recevoir cette réclamation.';
          }
          this.changeDetectorRef.markForCheck();
        },
        error: (error: unknown) => {
          this.erreur = this.messageErreur(error, 'Impossible de charger les processus.');
          this.changeDetectorRef.markForCheck();
        },
      });
  }

  chargerReclamations(): void {
    this.chargement = true;
    this.erreur = '';
    this.api
      .getReclamations(this.gestion ? 'gestion' : 'apprenant')
      .pipe(
        timeout({ first: 15_000 }),
        take(1),
        finalize(() => {
          this.chargement = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: (reclamations) => {
          this.reclamations = reclamations;
          for (const reclamation of reclamations) {
            this.statuts[reclamation.id] =
              reclamation.statut === 'NOUVELLE' ? 'EN_COURS' : reclamation.statut;
            this.reponses[reclamation.id] = reclamation.reponse ?? '';
          }
          this.changeDetectorRef.markForCheck();
        },
        error: (error: unknown) => {
          this.erreur = this.messageErreur(error, 'Impossible de charger les réclamations.');
          this.changeDetectorRef.markForCheck();
        },
      });
  }

  creerReclamation(): void {
    if (!this.typeReclamation || !this.processusId) {
      this.erreur = 'Choisissez un type et un processus destinataire.';
      return;
    }
    this.erreur = '';
    this.succes = '';
    this.enregistrement = true;
    this.api
      .createReclamation({
        processus_id: this.processusId,
        type_reclamation: this.typeReclamation,
        titre: this.titre.trim(),
        description: this.description.trim(),
      })
      .pipe(
        timeout({ first: 15_000 }),
        take(1),
        finalize(() => {
          this.enregistrement = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: () => {
          this.modaleOuverte = false;
          this.etapeModal = 'details';
          this.typeReclamation = '';
          this.titre = '';
          this.description = '';
          this.processusId = '';
          this.succes = 'Votre réclamation a été envoyée.';
          this.changeDetectorRef.markForCheck();
          this.chargerReclamations();
        },
        error: (error: unknown) => {
          this.erreur = this.messageErreur(error, 'Impossible d’envoyer la réclamation.');
          this.changeDetectorRef.markForCheck();
        },
      });
  }

  traiterReclamation(reclamation: Reclamation): void {
    const reponse = this.reponses[reclamation.id]?.trim() ?? '';
    if (!reponse) {
      this.erreur = 'Ajoutez une réponse avant de mettre à jour la réclamation.';
      return;
    }

    this.erreur = '';
    this.succes = '';
    this.reclamationEnCours = reclamation.id;
    this.api
      .updateReclamation(reclamation.id, {
        statut: this.statuts[reclamation.id],
        reponse,
      })
      .pipe(
        timeout({ first: 15_000 }),
        take(1),
        finalize(() => {
          this.reclamationEnCours = null;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: (miseAJour) => {
          this.reclamations = this.reclamations.map((item) =>
            item.id === miseAJour.id ? miseAJour : item,
          );
          this.succes = 'La réclamation a été mise à jour.';
          this.changeDetectorRef.markForCheck();
        },
        error: (error: unknown) => {
          this.erreur = this.messageErreur(error, 'Impossible de traiter la réclamation.');
          this.changeDetectorRef.markForCheck();
        },
      });
  }

  libelleStatut(statut: ReclamationStatus): string {
    return {
      NOUVELLE: 'Nouvelle',
      EN_COURS: 'En cours',
      RESOLUE: 'Résolue',
      REJETEE: 'Rejetée',
    }[statut];
  }

  private messageErreur(error: unknown, fallback: string): string {
    if (error instanceof TimeoutError) {
      return 'Le serveur met trop de temps à répondre. Réessayez dans quelques instants.';
    }
    if (
      error instanceof HttpErrorResponse &&
      typeof error.error === 'object' &&
      error.error !== null &&
      'detail' in error.error &&
      typeof error.error.detail === 'string'
    ) {
      return error.error.detail;
    }
    return fallback;
  }
}
