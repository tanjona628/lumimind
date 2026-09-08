import { Pipe, PipeTransform } from '@angular/core';

@Pipe({ name: 'tronquer' })
export class TronquerPipe implements PipeTransform {
  transform(valeur: string, longueur = 100, suffixe = '...'): string {
    if (!valeur || valeur.length <= longueur) {
      return valeur;
    }
    return valeur.slice(0, longueur).trimEnd() + suffixe;
  }
}
