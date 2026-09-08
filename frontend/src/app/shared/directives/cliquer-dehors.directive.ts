import { Directive, ElementRef, inject, output } from '@angular/core';

@Directive({ selector: '[appCliquerDehors]' })
export class CliquerDehorsDirective {
  private readonly element = inject(ElementRef);
  clicDehors = output<void>();

  constructor() {
    document.addEventListener('click', (evenement) => {
      const cible = evenement.target as Node;
      if (!this.element.nativeElement.contains(cible)) {
        this.clicDehors.emit();
      }
    });
  }
}
