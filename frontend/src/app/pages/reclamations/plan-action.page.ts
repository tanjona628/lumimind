import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { finalize, take, timeout } from 'rxjs';

import { ApiService, Reclamation } from '../../services/api/api.services';

@Component({
  selector: 'app-plan-action',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './plan-action.page.html',
})
export class PlanActionPageComponent implements OnInit {
  reclamations: Reclamation[] = [];
  chargement = true;
  erreur = '';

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
}