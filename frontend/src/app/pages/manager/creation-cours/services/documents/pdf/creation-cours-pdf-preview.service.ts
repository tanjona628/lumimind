import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../../../../../services/api/api.services';
import { ApercuPagesModule, ModuleCours } from '../../../creation-cours.models';

@Injectable({ providedIn: 'root' })
export class CreationCoursPdfPreviewService {
  private readonly apercus = new Map<string, ApercuPagesModule>();
  private requeteActive = 0;

  constructor(private readonly api: ApiService) {}

  async chargerApercuModule(
    code: string,
    modules: ModuleCours[],
    documentLocal: File | null,
    pdfUrl: string,
  ): Promise<ApercuPagesModule | null> {
    const requete = ++this.requeteActive;
    const module = modules.find((item) =>
      code === item.code || code.startsWith(`${item.code}.`),
    );
    if (!module?.pagePdf) throw new Error('La page de début de ce module est inconnue.');

    const cached = this.apercus.get(module.code);
    if (cached) return cached;

    try {
      const file = await this.obtenirFichierPdf(documentLocal, pdfUrl);
      if (!file) {
        throw new Error('Importez le PDF dans LumiMind pour générer les pages A4 du module.');
      }

      const prochainDebutModule = modules
        .map((item) => item.pagePdf)
        .filter((page): page is number => page !== undefined && page > module.pagePdf!)
        .sort((premiere, seconde) => premiere - seconde)[0];
      const apercu = await this.genererApercuPagesModule(file, module, prochainDebutModule);
      if (requete !== this.requeteActive) return null;

      this.apercus.set(module.code, apercu);
      return apercu;
    } catch (error) {
      if (requete !== this.requeteActive) return null;
      throw error;
    }
  }

  invaliderApercus(moduleCode?: string): void {
    this.requeteActive++;
    if (moduleCode) {
      this.apercus.delete(moduleCode);
    } else {
      this.apercus.clear();
    }
  }

  async genererApercuPagesModule(
    file: File,
    module: ModuleCours,
    prochainDebutModule?: number,
  ): Promise<ApercuPagesModule> {
    if (!module.pagePdf) throw new Error('La page de début du module est inconnue.');
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'assets/pdf.worker.min.mjs',
      document.baseURI,
    ).toString();
    const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
    const pdf = await task.promise;

    try {
      const pageDebut = Math.min(Math.max(1, module.pagePdf), pdf.numPages);
      const pageFin = prochainDebutModule
        ? Math.min(pdf.numPages, Math.max(pageDebut, prochainDebutModule - 1))
        : pdf.numPages;
      const pages: ApercuPagesModule['pages'] = [];
      for (let numeroPage = pageDebut; numeroPage <= pageFin; numeroPage++) {
        pages.push({ numeroPage, image: await this.rendrePageA4(pdf, numeroPage) });
      }
      return { code: module.code, titre: module.titre, pageDebut, pageFin, pages };
    } finally {
      await task.destroy();
    }
  }

  async genererApercuPage(
    file: File,
    pageNumber: number,
  ): Promise<{ image: string; nombrePages: number }> {
    if (!Number.isInteger(pageNumber) || pageNumber < 1) {
      throw new Error('Le numéro de page doit être supérieur à zéro.');
    }

    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'assets/pdf.worker.min.mjs',
      document.baseURI,
    ).toString();
    const task = pdfjs.getDocument({ data: await file.arrayBuffer() });

    try {
      const pdf = await task.promise;
      if (pageNumber > pdf.numPages) {
        throw new Error(`Le PDF ne contient pas la page ${pageNumber}.`);
      }
      return {
        image: await this.rendrePageA4(pdf, pageNumber),
        nombrePages: pdf.numPages,
      };
    } finally {
      await task.destroy();
    }
  }

  async obtenirFichierPdf(
    documentLocal: File | null,
    pdfUrl: string,
  ): Promise<File | null> {
    if (
      documentLocal &&
      (documentLocal.type.toLowerCase() === 'application/pdf' ||
        documentLocal.name.toLowerCase().endsWith('.pdf'))
    ) {
      return documentLocal;
    }

    const pdfInterne = pdfUrl.match(/^\/api\/courses\/([0-9a-f-]{36})\/pdf$/i);
    if (!pdfInterne) return null;

    const blob = await firstValueFrom(this.api.getCoursePdf(pdfInterne[1]));
    return new File([blob], 'cours.pdf', { type: 'application/pdf' });
  }

  private async rendrePageA4(
    pdf: { getPage(pageNumber: number): Promise<any> },
    pageNumber: number,
  ): Promise<string> {
    const page = await pdf.getPage(pageNumber);
    const initial = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({
      scale: Math.min(900 / initial.width, 1273 / initial.height),
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Impossible de préparer le rendu de la page PDF.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    const image = canvas.toDataURL('image/webp', 0.7);
    canvas.width = 0;
    canvas.height = 0;
    return image;
  }
}
