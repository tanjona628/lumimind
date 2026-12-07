import { Injectable } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Observable, map } from 'rxjs';
import { ApiService } from '../../../../../../services/api/api.services';

@Injectable({ providedIn: 'root' })
export class CreationCoursPdfViewerService {
  private objectUrl: string | null = null;
  private requete = 0;

  constructor(
    private readonly api: ApiService,
    private readonly sanitizer: DomSanitizer,
  ) {}

  chargerPdfCours(courseId: string, page?: number): Observable<SafeResourceUrl | null> {
    const requete = ++this.requete;
    return this.api.getCoursePdf(courseId).pipe(
      map((pdf) => requete === this.requete ? this.creerUrlObjet(pdf, page) : null),
    );
  }

  chargerPdfSourceCours(courseId: string): Observable<Blob | null> {
    const requete = ++this.requete;
    this.revoquerUrlObjet();
    return this.api.getCoursePdf(courseId).pipe(
      map((pdf) => requete === this.requete ? pdf : null),
    );
  }

  urlExterne(url: string, page?: number): SafeResourceUrl {
    this.requete++;
    this.revoquerUrlObjet();
    const cible = page === undefined
      ? url
      : `${url}${url.includes('#') ? '&' : '#'}page=${page}`;
    return this.sanitizer.bypassSecurityTrustResourceUrl(cible);
  }

  urlFichier(file: File, page?: number): SafeResourceUrl {
    this.requete++;
    return this.creerUrlObjet(file, page);
  }

  liberer(): void {
    this.requete++;
    this.revoquerUrlObjet();
  }

  private creerUrlObjet(blob: Blob, page?: number): SafeResourceUrl {
    this.revoquerUrlObjet();
    this.objectUrl = URL.createObjectURL(blob);
    const cible = page === undefined ? this.objectUrl : `${this.objectUrl}#page=${page}`;
    return this.sanitizer.bypassSecurityTrustResourceUrl(cible);
  }

  private revoquerUrlObjet(): void {
    if (!this.objectUrl) return;
    URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
  }
}
