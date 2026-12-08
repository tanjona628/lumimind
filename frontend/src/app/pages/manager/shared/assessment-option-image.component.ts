import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
} from '@angular/core';
import { Subscription } from 'rxjs';

import { ApiService } from '../../../services/api/api.services';

@Component({
  selector: 'app-assessment-option-image',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (imageSource) {
      <img class="max-h-full max-w-full rounded-[8px] object-contain"
        [class.h-full]="remplirConteneur" [class.w-full]="remplirConteneur"
        [src]="imageSource" [alt]="alt" />
    } @else if (loading) {
      <span class="text-caption text-[#68746b]">Chargement de l’image…</span>
    } @else if (loadError) {
      <span class="text-caption text-red-700" role="alert">Impossible de charger cette image.</span>
    }
  `,
})
export class AssessmentOptionImageComponent implements OnChanges, OnDestroy {
  @Input() imageUrl: string | null | undefined;
  @Input() alt = '';
  @Input() remplirConteneur = false;

  imageSource = '';
  loading = false;
  loadError = false;

  private imageRequest?: Subscription;

  constructor(
    private readonly api: ApiService,
    private readonly changeDetectorRef: ChangeDetectorRef,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['imageUrl']) return;

    this.imageRequest?.unsubscribe();
    this.libererImage();
    this.loading = false;
    this.loadError = false;
    if (!this.imageUrl || typeof window === 'undefined') return;

    this.loading = true;
    try {
      this.imageRequest = this.api.getQuizOptionImage(this.imageUrl).subscribe({
        next: (image) => {
          this.imageSource = URL.createObjectURL(image);
          this.loading = false;
          this.changeDetectorRef.markForCheck();
        },
        error: (error: unknown) => this.afficherErreur(error),
      });
    } catch (error: unknown) {
      this.afficherErreur(error);
    }
  }

  ngOnDestroy(): void {
    this.imageRequest?.unsubscribe();
    this.libererImage();
  }

  private afficherErreur(error: unknown): void {
    console.error('Impossible de charger une image de réponse.', error);
    this.loading = false;
    this.loadError = true;
    this.changeDetectorRef.markForCheck();
  }

  private libererImage(): void {
    if (this.imageSource) URL.revokeObjectURL(this.imageSource);
    this.imageSource = '';
  }
}
