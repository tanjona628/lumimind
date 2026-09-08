import { Pipe, PipeTransform } from '@angular/core';

@Pipe({ name: 'tempsDepuis' })
export class TempsDepuisPipe implements PipeTransform {
  transform(valeur: Date | string | number): string {
    const date = new Date(valeur);
    const secondes = Math.floor((Date.now() - date.getTime()) / 1000);
    if (secondes < 60) return `il y a ${secondes}s`;
    const minutes = Math.floor(secondes / 60);
    if (minutes < 60) return `il y a ${minutes} min`;
    const heures = Math.floor(minutes / 60);
    if (heures < 24) return `il y a ${heures} h`;
    const jours = Math.floor(heures / 24);
    return `il y a ${jours} j`;
  }
}
