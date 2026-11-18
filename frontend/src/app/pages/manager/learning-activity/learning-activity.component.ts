import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { finalize, take } from 'rxjs';

import {
  ApiService,
  LearningActivityDashboard,
} from '../../../services/api/api.services';

@Component({
  selector: 'app-manager-learning-activity',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './learning-activity.component.html',
})
export class LearningActivityComponent implements OnInit {
  dashboard: LearningActivityDashboard | null = null;
  chargement = false;
  erreur = '';

  constructor(
    private readonly api: ApiService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.charger();
  }

  charger(): void {
    this.chargement = true;
    this.erreur = '';
    this.api
      .getLearningActivityDashboard()
      .pipe(
        take(1),
        finalize(() => {
          this.chargement = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (dashboard) => {
          this.dashboard = dashboard;
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.erreur =
            error.error?.detail ?? 'Impossible de charger les statistiques de suivi.';
          this.cdr.markForCheck();
        },
      });
  }
}
