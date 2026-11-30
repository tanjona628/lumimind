import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
} from '@angular/core';

import { ParametrageOption } from '../../../../core/models/parametrage.model';

const ESPACE_SOUHAITE = 220;

/** Liste déroulante du PLPF : positionne le panneau vers le haut s'il n'y a pas la place en bas. */
@Component({
  selector: 'app-plpf-select',
  standalone: true,
  templateUrl: './plpf-select.component.html',
})
export class PlpfSelectComponent {
  @Input() options: ParametrageOption[] = [];
  @Input() value = '';
  @Input() placeholder = 'Sélectionner une option';
  @Input() disabled = false;
  @Input() searchPlaceholder = 'Rechercher...';
  @Input() uppercaseOptions = false;

  @Output() valueChange = new EventEmitter<string>();

  open = false;
  recherche = '';
  private position: 'bottom' | 'top' = 'bottom';

  constructor(private readonly elementRef: ElementRef<HTMLElement>) {}

  get filteredOptions(): ParametrageOption[] {
    const terme = this.recherche.trim().toLocaleLowerCase('fr');
    return terme ? this.options.filter((option) => option.label.toLocaleLowerCase('fr').includes(terme)) : this.options;
  }

  get dropdownStyle(): { top: string; bottom: string } {
    return this.position === 'top'
      ? { top: 'auto', bottom: `calc(100% + 10px)` }
      : { top: 'calc(100% + 10px)', bottom: 'auto' };
  }

  get selectedLabel(): string {
    const selected = this.options.find((option) => this.matchesValue(option.id));
    return selected?.label ?? '';
  }

  matchesValue(optionId: number | string): boolean {
    return String(optionId) === String(this.value);
  }

  toggle(): void {
    if (this.disabled) {
      return;
    }

    if (!this.open) {
      this.computeDropdownPosition();
    }

    this.open = !this.open;
  }

  selectValue(nextValue: string): void {
    this.value = nextValue;
    this.open = false;
    this.recherche = '';
    this.valueChange.emit(nextValue);
  }

  onSearchChange(texte: string): void {
    this.recherche = texte;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.elementRef.nativeElement.contains(event.target as Node)) {
      this.open = false;
      this.recherche = '';
    }
  }

  private computeDropdownPosition(): void {
    const rect = this.elementRef.nativeElement.getBoundingClientRect();
    const espaceEnDessous = window.innerHeight - rect.bottom;

    this.position =
      espaceEnDessous >= ESPACE_SOUHAITE || espaceEnDessous >= rect.top ? 'bottom' : 'top';
  }
}
