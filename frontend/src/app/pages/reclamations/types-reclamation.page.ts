import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize, take, timeout } from 'rxjs';

import { ApiService, TypeReclamation } from '../../services/api/api.services';

@Component({
  selector: 'app-types-reclamation',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './types-reclamation.page.html',
})
export class TypesReclamationPageComponent implements OnInit {
  types: TypeReclamation[] = [];
  nouveauType = '';
  chargement = true;
  enregistrement = false;
  erreur = '';
  succes = '';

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
      .getReclamationTypes()
      .pipe(
        timeout({ first: 15_000 }),
        take(1),
        finalize(() => {
          this.chargement = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: (types) => {
          this.types = types;
          this.changeDetectorRef.markForCheck();
        },
        error: () => {
          this.erreur = 'Impossible de charger les types de réclamation.';
          this.changeDetectorRef.markForCheck();
        },
      });
  }

  ajouterType(): void {
    const libelle = this.nouveauType.trim();
    if (libelle.length < 3) {
      this.erreur = 'Le type doit contenir au moins 3 caractères.';
      return;
    }
    if (libelle.length > 80) {
      this.erreur = 'Le type ne doit pas dépasser 80 caractères.';
      return;
    }

    this.erreur = '';
    this.succes = '';
    this.enregistrement = true;
    this.api
      .createReclamationType(libelle)
      .pipe(
        timeout({ first: 15_000 }),
        take(1),
        finalize(() => {
          this.enregistrement = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: (type) => {
          this.types = [...this.types, type].sort((a, b) =>
            a.libelle.localeCompare(b.libelle, 'fr'),
          );
          this.nouveauType = '';
          this.succes = 'Le type de réclamation a été ajouté.';
          this.changeDetectorRef.markForCheck();
        },
        error: (error: unknown) => {
          this.erreur = this.messageErreur(
            error,
            'Impossible d’ajouter le type de réclamation.',
          );
          this.changeDetectorRef.markForCheck();
        },
      });
  }

  private messageErreur(error: unknown, fallback: string): string {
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