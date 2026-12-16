import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { PlpfSelectComponent } from '../../../components/plpf-select/plpf-select.component';
import { ApiService, ParametrageOption } from '../../../../../services/api/api.services';

@Component({
  selector: 'app-classification-cours',
  standalone: true,
  imports: [PlpfSelectComponent],
  template: `
    @if (estProduction || estAdministration) {
      <div class="mt-[18px] border-t border-line pt-[16px]">
        <p class="m-0 text-caption font-bold uppercase tracking-[0.08em] text-[#5d8f6d]">
          {{ estAdministration ? 'Ligne d’administration' : 'Classification PLPF' }}
        </p>
        <p class="mt-[5px] text-body-sm text-[#53615c]">
          Processus :
          <strong>{{ processusSelectionne?.label ?? processusFallback }}</strong>.
          @if (estProduction) {
            Complétez la ligne et le plan avant l’enregistrement. La fonction est facultative.
          } @else {
            Sélectionnez une ligne avant l’enregistrement.
          }
        </p>
        <div class="mt-[12px] grid gap-[10px]" [class.sm:grid-cols-3]="estProduction">
          <label class="text-caption font-bold uppercase tracking-[0.08em] text-[#44524c]">
            {{ estAdministration ? 'Ligne' : 'Ligne de production' }}
            <app-plpf-select
              class="mt-[6px]"
              [options]="lignes"
              [value]="ligne"
              placeholder="Sélectionner une ligne"
              searchPlaceholder="Rechercher une ligne..."
              [disabled]="!processus || chargement === 'ligne'"
              (valueChange)="choisirLigne($event)"
            />
          </label>
          @if (estProduction) {
            <label class="text-caption font-bold uppercase tracking-[0.08em] text-[#44524c]">
              Plan
              <app-plpf-select
                class="mt-[6px]"
                [options]="plans"
                [value]="plan"
                placeholder="Sélectionner un plan"
                searchPlaceholder="Rechercher un plan..."
                [disabled]="!ligne || chargement === 'plan'"
                (valueChange)="choisirPlan($event)"
              />
            </label>
            <label class="text-caption font-bold uppercase tracking-[0.08em] text-[#44524c]">
              Fonction (facultative)
              <app-plpf-select
                class="mt-[6px]"
                [options]="fonctions"
                [value]="fonction"
                placeholder="Sélectionner une fonction"
                searchPlaceholder="Rechercher une fonction..."
                [disabled]="!plan || chargement === 'fonction'"
                (valueChange)="choisirFonction($event)"
              />
            </label>
          }
        </div>
        @if (erreurChargement) {
          <p class="mt-[8px] text-caption text-red-700" role="alert">{{ erreurChargement }}</p>
        }
      </div>
    }
  `,
})
export class ClassificationCoursComponent implements OnChanges {
  @Input() estProduction = false;
  @Input() estAdministration = false;
  @Input() processusFallback = '';
  @Input() processus = '';
  @Input() ligne = '';
  @Input() plan = '';
  @Input() fonction = '';
  lignes: ParametrageOption[] = [];
  plans: ParametrageOption[] = [];
  fonctions: ParametrageOption[] = [];
  chargement: 'processus' | 'ligne' | 'plan' | 'fonction' | null = null;
  erreurChargement = '';

  @Output() ligneChange = new EventEmitter<string>();
  @Output() planChange = new EventEmitter<string>();
  @Output() fonctionChange = new EventEmitter<string>();

  processusOptions: ParametrageOption[] = [];
  private requeteLignes = 0;
  private requetePlans = 0;
  private requeteFonctions = 0;

  constructor(private readonly api: ApiService) {
    this.chargement = 'processus';
    this.api.getProcessus().subscribe({
      next: (options) => (this.processusOptions = options),
      complete: () => {
        if (this.chargement === 'processus') this.chargement = null;
      },
      error: () => {
        if (this.chargement === 'processus') {
          this.chargement = null;
          this.erreurChargement = 'Impossible de charger les processus de classification.';
        }
      },
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.estProduction && !this.estAdministration) return;
    if (changes['processus'] && this.processus) {
      this.chargerLignes(this.processus);
    } else if (this.estProduction && changes['ligne'] && this.ligne) {
      this.chargerPlans(this.ligne);
    } else if (changes['plan'] && this.plan) {
      this.chargerFonctions(this.plan);
    }
  }

  get processusSelectionne(): ParametrageOption | undefined {
    return this.processusOptions.find((option) => String(option.id) === this.processus);
  }

  choisirLigne(ligne: string): void {
    this.ligneChange.emit(ligne);
    this.planChange.emit('');
    this.fonctionChange.emit('');
    this.plans = [];
    this.fonctions = [];
  }

  choisirPlan(plan: string): void {
    this.planChange.emit(plan);
    this.fonctionChange.emit('');
    this.fonctions = [];
  }

  choisirFonction(fonction: string): void {
    this.fonctionChange.emit(fonction);
  }

  private chargerLignes(processusId: string): void {
    const requete = ++this.requeteLignes;
    this.requetePlans++;
    this.requeteFonctions++;
    this.chargement = 'ligne';
    this.erreurChargement = '';
    this.lignes = [];
    this.plans = [];
    this.fonctions = [];
    this.api.getLignesProduction(processusId).subscribe({
      next: (options) => {
        if (requete === this.requeteLignes) this.lignes = options;
      },
      error: () => {
        if (requete === this.requeteLignes) {
          this.chargement = null;
          this.erreurChargement = 'Impossible de charger les lignes de production.';
        }
      },
      complete: () => {
        if (requete === this.requeteLignes) {
          this.chargement = null;
          if (this.estProduction && this.ligne) this.chargerPlans(this.ligne);
        }
      },
    });
  }

  private chargerPlans(ligneId: string): void {
    const requete = ++this.requetePlans;
    this.requeteFonctions++;
    this.chargement = 'plan';
    this.erreurChargement = '';
    this.plans = [];
    this.fonctions = [];
    this.api.getPlans(ligneId).subscribe({
      next: (options) => {
        if (requete === this.requetePlans) this.plans = options;
      },
      error: () => {
        if (requete === this.requetePlans) {
          this.chargement = null;
          this.erreurChargement = 'Impossible de charger les plans de production.';
        }
      },
      complete: () => {
        if (requete === this.requetePlans) {
          this.chargement = null;
          if (this.plan) this.chargerFonctions(this.plan);
        }
      },
    });
  }

  private chargerFonctions(planId: string): void {
    const requete = ++this.requeteFonctions;
    this.chargement = 'fonction';
    this.erreurChargement = '';
    this.fonctions = [];
    this.api.getFonctions(planId).subscribe({
      next: (options) => {
        if (requete === this.requeteFonctions) this.fonctions = options;
      },
      error: () => {
        if (requete === this.requeteFonctions) {
          this.chargement = null;
          this.erreurChargement = 'Impossible de charger les fonctions de production.';
        }
      },
      complete: () => {
        if (requete !== this.requeteFonctions) return;
        this.chargement = null;
        if (
          this.fonction &&
          !this.fonctions.some((option) => String(option.id) === this.fonction)
        ) {
          this.fonctionChange.emit('');
        }
      },
    });
  }
}
