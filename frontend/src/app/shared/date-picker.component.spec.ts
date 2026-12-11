import '@angular/compiler';

import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { DatePickerComponent } from './date-picker.component';

describe('DatePickerComponent', () => {
  it('emits selected date values and opens the native picker from its visible button', async () => {
    await TestBed.configureTestingModule({
      imports: [DatePickerComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(DatePickerComponent);
    const component = fixture.componentInstance;
    const valueChange = vi.fn();
    component.valueChange.subscribe(valueChange);
    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    input.value = '2026-12-10';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(valueChange).toHaveBeenCalledWith('2026-12-10');

    const openPicker = vi.fn();
    Object.defineProperty(input, 'showPicker', { configurable: true, value: openPicker });
    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();

    expect(openPicker).toHaveBeenCalledOnce();
    fixture.destroy();
    TestBed.resetTestingModule();
  });
});
