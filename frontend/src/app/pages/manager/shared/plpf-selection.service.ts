import { Injectable } from '@angular/core';
import { finalize } from 'rxjs';

import { ParametrageApiService } from '../../../core/api/parametrage-api.service';
import { PROCESSUS_PRODUCTION, ParametrageOption } from '../../../core/models/parametrage.model';

export type PlpfLevel = 'processus' | 'ligne' | 'plan' | 'fonction';

/** Libellés humainement lisibles des 4 niveaux PLPF. */
export interface PlpfLibelles {
  processus: string;
  ligne: string;
  plan: string;
  fonction: string;
}

/**
 * Copie autonome d'une classification PLPF.
 *
 * Elle permet de faire franchir la frontière d'un composant (le service est
 * re-fourni à chaque ouverture) sans partager d'instance.
 */
export interface PlpfSelection {
  processus_id: string;
  ligne_id: string;
  plan_id: string;
  fonction_id: string;
  processusProduction: boolean;
  libelles: PlpfLibelles;
}

/**
 * Cascade PLPF partagée (processus → ligne → plan → fonction).
 *
 * Elle porte la logique dupliquée dans le modal de création, la page GED et
 * l'éditeur de cours : chargement à la demande, remise à zéro des niveaux
 * enfants, et notion de processus PRODUCTION qui conditionne les sous-niveaux.
 */
@Injectable({ providedIn: 'root' })
export class PlpfSelectionService {
  processusId = '';
  ligneId = '';
  planId = '';
  fonctionId = '';

  processusOptions: ParametrageOption[] = [];
  lignesOptions: ParametrageOption[] = [];
  plansOptions: ParametrageOption[] = [];
  fonctionsOptions: ParametrageOption[] = [];

  chargement: PlpfLevel | null = null;

  constructor(private readonly api: ParametrageApiService) {}

  get processusSelectionne(): ParametrageOption | undefined {
    return this.trouver(this.processusOptions, this.processusId);
  }

  get ligneSelectionnee(): ParametrageOption | undefined {
    return this.trouver(this.lignesOptions, this.ligneId);
  }

  get planSelectionne(): ParametrageOption | undefined {
    return this.trouver(this.plansOptions, this.planId);
  }

  get fonctionSelectionnee(): ParametrageOption | undefined {
    return this.trouver(this.fonctionsOptions, this.fonctionId);
  }

  /** Hors PRODUCTION, les sous-niveaux PLPF ne sont pas exigés. */
  get processusProduction(): boolean {
    return (
      this.processusSelectionne?.label.trim().toLocaleUpperCase('fr-FR') === PROCESSUS_PRODUCTION
    );
  }

  get libelles(): PlpfLibelles {
    return {
      processus: this.processusSelectionne?.label ?? '',
      ligne: this.ligneSelectionnee?.label ?? '',
      plan: this.planSelectionne?.label ?? '',
      fonction: this.fonctionSelectionnee?.label ?? '',
    };
  }

  /** Vrai si la classification est exploitable pour rattacher un document ou un cours. */
  get complete(): boolean {
    if (!this.processusId) {
      return false;
    }
    if (!this.processusProduction) {
      return true;
    }
    return Boolean(this.ligneId && this.planId && this.fonctionId);
  }

  get completeClassification(): boolean {
    return Boolean(this.processusId && this.ligneId && this.planId && this.fonctionId);
  }

  chargerProcessus(onErreur: (message: string) => void): void {
    this.chargement = 'processus';
    this.api.getProcessus().pipe(finalize(() => (this.chargement = null))).subscribe({
      next: (options) => (this.processusOptions = options),
      error: () => onErreur('Impossible de charger les processus GPAO.'),
    });
  }

  choisirProcessus(
    processusId: string,
    onErreur: (message: string) => void,
    exigerCascadeComplete = false,
  ): void {
    this.processusId = processusId;
    this.ligneId = '';
    this.planId = '';
    this.fonctionId = '';
    this.lignesOptions = [];
    this.plansOptions = [];
    this.fonctionsOptions = [];

    if (this.processusProduction || exigerCascadeComplete) {
      this.chargement = 'ligne';
      this.api.getLignesProduction(processusId).pipe(finalize(() => (this.chargement = null))).subscribe({
        next: (options) => (this.lignesOptions = options),
        error: () => onErreur('Impossible de charger les lignes.'),
      });
    }
  }

  choisirLigne(ligneId: string, onErreur: (message: string) => void): void {
    this.ligneId = ligneId;
    this.planId = '';
    this.fonctionId = '';
    this.plansOptions = [];
    this.fonctionsOptions = [];

    if (ligneId) {
      this.chargement = 'plan';
      this.api.getPlans(ligneId).pipe(finalize(() => (this.chargement = null))).subscribe({
        next: (options) => (this.plansOptions = options),
        error: () => onErreur('Impossible de charger les plans.'),
      });
    }
  }

  choisirPlan(planId: string, onErreur: (message: string) => void): void {
    this.planId = planId;
    this.fonctionId = '';
    this.fonctionsOptions = [];

    if (planId) {
      this.chargement = 'fonction';
      this.api.getFonctions(planId).pipe(finalize(() => (this.chargement = null))).subscribe({
        next: (options) => (this.fonctionsOptions = options),
        error: () => onErreur('Impossible de charger les fonctions.'),
      });
    }
  }

  choisirFonction(fonctionId: string): void {
    this.fonctionId = fonctionId;
  }

  /** Copie de la classification courante, avec ses libellés, prête à être transmise. */
  snapshot(): PlpfSelection {
    return {
      processus_id: this.processusId,
      ligne_id: this.ligneId,
      plan_id: this.planId,
      fonction_id: this.fonctionId,
      processusProduction: this.processusProduction,
      libelles: this.libelles,
    };
  }

  private trouver(options: ParametrageOption[], id: string): ParametrageOption | undefined {
    return options.find((option) => String(option.id) === id);
  }
}
