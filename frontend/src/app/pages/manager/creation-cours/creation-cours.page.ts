import { Component, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ArborescenceComponent } from './components/arborescence/arborescence.component';
import { CadrageComponent } from './components/cadrage/cadrage.component';
import { EditeurCoursComponent } from './components/editeur/editeur.component';
import { LeconCours, ModuleCours } from './creation-cours.models';
import { ApiService, ParametrageOption } from '../../../services/api/api.services';

@Component({
  selector: 'app-creation-cours',
  standalone: true,
  imports: [FormsModule, ArborescenceComponent, EditeurCoursComponent, CadrageComponent],
  templateUrl: './creation-cours.page.html',
})
export class CreationCoursPage {
  @Input() classificationPlpf = { processus: '', ligne: '', plan: '', fonction: '' };
  titre = 'Habilitation Sécurité Machine';
  objectifs =
    "Rendre l'opérateur capable d'identifier les risques machine et d'appliquer la procédure d'habilitation CE avant mise en route.";
  publicCible = 'Opérateurs de ligne - Production & Qualité';
  niveau = 'Intermédiaire';
  ton = 'Pédagogique';
  demandeIa = 'Construis une progression pratique avec des exemples terrain, une vérification des acquis à la fin de chaque module et un niveau adapté aux opérateurs débutants.';
  selectionCode = '1.1';
  generationEnCours = false;
  arborescenceGeneree = false;
  processus = '';
  ligneProduction = '';
  plan = '';
  fonction = '';
  processusOptions: ParametrageOption[] = [];
  lignesProduction: ParametrageOption[] = [];
  plans: ParametrageOption[] = [];
  fonctions: ParametrageOption[] = [];
  chargementPlpf: 'processus' | 'ligne' | 'plan' | 'fonction' | null = null;

  constructor(private readonly api: ApiService) {
    this.chargementPlpf = 'processus';
    this.api.getProcessus().subscribe({
      next: (options) => (this.processusOptions = options),
      complete: () => (this.chargementPlpf = null),
    });
  }

  choisirProcessus(): void {
    this.ligneProduction = '';
    this.plan = '';
    this.fonction = '';
    this.lignesProduction = [];
    this.plans = [];
    this.fonctions = [];
    if (this.processus) {
      this.chargementPlpf = 'ligne';
      this.api.getLignesProduction(this.processus).subscribe({
        next: (options) => (this.lignesProduction = options),
        complete: () => (this.chargementPlpf = null),
      });
    }
  }

  choisirLigne(): void {
    this.plan = '';
    this.fonction = '';
    this.plans = [];
    this.fonctions = [];
    if (this.ligneProduction) {
      this.chargementPlpf = 'plan';
      this.api.getPlans(this.ligneProduction).subscribe({
        next: (options) => (this.plans = options),
        complete: () => (this.chargementPlpf = null),
      });
    }
  }

  choisirPlan(): void {
    this.fonction = '';
    this.fonctions = [];
    if (this.plan) {
      this.chargementPlpf = 'fonction';
      this.api.getFonctions(this.plan).subscribe({
        next: (options) => (this.fonctions = options),
        complete: () => (this.chargementPlpf = null),
      });
    }
  }

  get processusSelectionne(): ParametrageOption | undefined {
    return this.processusOptions.find((option) => String(option.id) === this.processus);
  }

  get ligneSelectionnee(): ParametrageOption | undefined {
    return this.lignesProduction.find((option) => String(option.id) === this.ligneProduction);
  }

  get planSelectionne(): ParametrageOption | undefined {
    return this.plans.find((option) => String(option.id) === this.plan);
  }

  get fonctionSelectionnee(): ParametrageOption | undefined {
    return this.fonctions.find((option) => String(option.id) === this.fonction);
  }

  modules: ModuleCours[] = [
    {
      code: '01',
      titre: 'Comprendre les risques machine',
      lecons: [
        {
          code: '1.1',
          titre: 'Identifier les zones dangereuses',
          complete: true,
          contenu:
            'Une zone dangereuse est toute portion de la ligne de production où un opérateur s’expose à un risque mécanique, électrique ou thermique.\n\nAvant toute intervention, vérifier le balisage et l’arrêt effectif des organes mobiles.',
        },
        {
          code: '1.2',
          titre: 'Typologie des accidents recensés',
          complete: true,
          contenu:
            'Les accidents recensés se répartissent en trois catégories principales : happement, projection et contact électrique.',
        },
      ],
    },
    {
      code: '02',
      titre: 'Procédures d’habilitation CE',
      lecons: [
        {
          code: '2.1',
          titre: 'Vérifications avant mise en route',
          complete: true,
          contenu:
            'Contrôler les protecteurs, les arrêts d’urgence et l’absence d’intervention en cours.',
        },
        { code: '2.2', titre: 'Rôles et responsabilités', complete: false, contenu: '' },
      ],
    },
    {
      code: '03',
      titre: 'Cas pratiques et mise en situation',
      lecons: [
        { code: '3.1', titre: 'Étude de cas - arrêt d’urgence', complete: false, contenu: '' },
        { code: '3.2', titre: 'Synthèse avant évaluation', complete: false, contenu: '' },
      ],
    },
  ];

  get leconSelectionnee(): LeconCours | undefined {
    return this.modules
      .flatMap((module) => module.lecons)
      .find((lecon) => lecon.code === this.selectionCode);
  }
  get nombreLecons(): number {
    return this.modules.reduce((total, module) => total + module.lecons.length, 0);
  }
  get nombreLeconsCompletes(): number {
    return this.modules.reduce(
      (total, module) => total + module.lecons.filter((lecon) => lecon.complete).length,
      0,
    );
  }
  selectionnerLecon(code: string): void {
    this.selectionCode = code;
  }
  mettreAJourContenu(contenu: string): void {
    const lecon = this.leconSelectionnee;
    if (lecon) {
      lecon.contenu = contenu;
      lecon.complete = !!contenu.trim();
    }
  }
  genererLecon(): void {
    const lecon = this.leconSelectionnee;
    if (lecon) {
      lecon.contenu = '<p>Contenu généré à partir des sources sélectionnées.</p><p>Relisez et ajustez cette leçon avant validation N1.</p>';
      lecon.complete = true;
    }
  }
  genererArborescence(): void {
    if (!this.generationEnCours) {
      this.generationEnCours = true;
      setTimeout(() => {
        this.generationEnCours = false;
        this.arborescenceGeneree = true;
      }, 900);
    }
  }
}
