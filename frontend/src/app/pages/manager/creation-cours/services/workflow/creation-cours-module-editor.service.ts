import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../../../../services/api/api.services';
import { ModuleCours } from '../../creation-cours.models';

export interface ContenuModuleEditeur {
  contenuEditeur: string;
}

@Injectable({ providedIn: 'root' })
export class CreationCoursModuleEditorService {
  private readonly urlsTemporaires = new Map<string, string>();
  private readonly objectUrls = new Set<string>();
  private readonly imagesEnCache = new Map<string, Blob>();
  private readonly limiteImagesEnCache = 64;

  constructor(private readonly api: ApiService) {}

  async preparerContenu(module: Pick<ModuleCours, 'contenu'>): Promise<ContenuModuleEditeur> {
    if (!module.contenu?.trim()) return { contenuEditeur: '' };
    return { contenuEditeur: await this.hydraterImages(module.contenu) };
  }

  rendrePersistant(contenu: string): string {
    let resultat = contenu;
    for (const [temporaire, persistant] of this.urlsTemporaires) {
      resultat = resultat.split(temporaire).join(persistant);
    }
    return resultat;
  }

  libererUrls(): void {
    for (const url of this.objectUrls) URL.revokeObjectURL(url);
    this.objectUrls.clear();
    this.urlsTemporaires.clear();
  }

  private async hydraterImages(contenu: string): Promise<string> {
    const references = [...contenu.matchAll(/src=(['"])(\/api\/courses\/([0-9a-f-]{36})\/modules\/([0-9a-f-]{36})\/pages\/(\d+))\1/gi)];
    let resultat = contenu;
    const urlsPersistantes = [...new Set(references.map((reference) => reference[2]))];
    const images = await Promise.all(urlsPersistantes.map(async (urlPersistante) => {
      const reference = references.find((item) => item[2] === urlPersistante)!;
      const [, , , courseId, moduleId, numeroPage] = reference;
      let blob = this.imagesEnCache.get(urlPersistante);
      if (blob) {
        this.imagesEnCache.delete(urlPersistante);
      } else {
        blob = await firstValueFrom(
          this.api.getCourseModulePage(courseId, moduleId, Number(numeroPage)),
        );
      }
      this.imagesEnCache.set(urlPersistante, blob);
      while (this.imagesEnCache.size > this.limiteImagesEnCache) {
        this.imagesEnCache.delete(this.imagesEnCache.keys().next().value!);
      }
      const temporaire = URL.createObjectURL(blob);
      this.objectUrls.add(temporaire);
      this.urlsTemporaires.set(temporaire, urlPersistante);
      return { urlPersistante, temporaire };
    }));
    for (const { urlPersistante, temporaire } of images) {
      resultat = resultat.split(urlPersistante).join(temporaire);
    }
    return resultat;
  }
}
