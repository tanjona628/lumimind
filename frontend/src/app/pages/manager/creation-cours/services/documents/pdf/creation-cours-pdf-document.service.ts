import { Injectable } from '@angular/core';

export interface DocumentPdfCharge {
  document: any;
  destroy(): Promise<void>;
}

@Injectable({ providedIn: 'root' })
export class CreationCoursPdfDocumentService {
  private readonly documents = new Map<File, Promise<DocumentPdfCharge>>();
  private readonly nombreDocumentsEnCache = 2;

  charger(fichier: File): Promise<DocumentPdfCharge> {
    const documentExistant = this.documents.get(fichier);
    if (documentExistant) {
      this.documents.delete(fichier);
      this.documents.set(fichier, documentExistant);
      return documentExistant;
    }

    const chargement = this.chargerDocument(fichier).catch((error: unknown) => {
      if (this.documents.get(fichier) === chargement) this.documents.delete(fichier);
      throw error;
    });
    this.documents.set(fichier, chargement);
    this.evictDocumentsAnciens();
    return chargement;
  }

  private async chargerDocument(fichier: File): Promise<DocumentPdfCharge> {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'assets/pdf.worker.min.mjs',
      document.baseURI,
    ).toString();
    const task = pdfjs.getDocument({ data: await fichier.arrayBuffer() });
    try {
      const pdf = await task.promise;
      return { document: pdf, destroy: () => task.destroy() };
    } catch (error) {
      await task.destroy().catch(() => undefined);
      throw error;
    }
  }

  private evictDocumentsAnciens(): void {
    while (this.documents.size > this.nombreDocumentsEnCache) {
      const entreeAncienne = this.documents.entries().next().value as
        | [File, Promise<DocumentPdfCharge>]
        | undefined;
      if (!entreeAncienne) return;
      const [fichier, chargement] = entreeAncienne;
      this.documents.delete(fichier);
      void chargement.then((entree) => entree.destroy()).catch(() => undefined);
    }
  }
}
