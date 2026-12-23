import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize, take, timeout } from 'rxjs';

import { ApiService, Reclamation } from '../../services/api/api.services';

type ActionType = 'Quick Kaizen' | 'FAC/FNC' | 'Ticket Action';

interface ActionForm {
  sujet: string;
  processus: string;
  action: boolean;
  type: ActionType | '';
  ticketAction: string;
}

@Component({
  selector: 'app-plan-action',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './plan-action.page.html',
})
export class PlanActionPageComponent implements OnInit {
  reclamations: Reclamation[] = [];
  chargement = true;
  erreur = '';

  modaleOuverte = false;
  reclamationSelectionnee: Reclamation | null = null;
  form: ActionForm = {
    sujet: '',
    processus: '',
    action: false,
    type: '',
    ticketAction: '',
  };
  enregistrement = false;

  actionTypes: ActionType[] = ['Quick Kaizen', 'FAC/FNC'];

  constructor(
    private readonly api: ApiService,
    private readonly changeDetectorRef: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.charger();
  }

  charger(): void {
    this.chargement = true;
    this.erreur = '';
    this.api
      .getReclamations('responsable')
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
          this.changeDetectorRef.markForCheck();
        },
        error: () => {
          this.erreur = 'Impossible de charger les réclamations.';
          this.changeDetectorRef.markForCheck();
        },
      });
  }

  libelleStatut(statut: string): string {
    return (
      {
        NOUVELLE: 'Nouvelle',
        EN_COURS: 'En cours',
        RESOLUE: 'Résolue',
        REJETEE: 'Rejetée',
      } as Record<string, string>
    )[statut] ?? statut;
  }

  ouvrirAction(reclamation: Reclamation): void {
    this.reclamationSelectionnee = reclamation;
    this.form = {
      sujet: reclamation.titre,
      processus: reclamation.processus_label,
      action: false,
      type: '',
      ticketAction: '',
    };
    this.modaleOuverte = true;
    this.changeDetectorRef.markForCheck();
  }

  fermerAction(): void {
    this.modaleOuverte = false;
    this.reclamationSelectionnee = null;
    this.changeDetectorRef.markForCheck();
  }

  soumettreAction(): void {
    if (!this.form.type) {
      this.changeDetectorRef.markForCheck();
      return;
    }
    this.enregistrement = true;
    setTimeout(() => {
      this.enregistrement = false;
      this.fermerAction();
      this.changeDetectorRef.markForCheck();
    }, 800);
  }

  ticketActionOnlyDigits(value: string): void {
    this.form.ticketAction = value.replace(/\D/g, '');
  }
}
