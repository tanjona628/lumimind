import { ComponentFixture, TestBed } from '@angular/core/testing';

import { fournirAuthDeTest } from '../../core/auth/fournir-auth-de-test';
import { UserComponent } from './apprenant';

describe('UserComponent', () => {
  let component: UserComponent;
  let fixture: ComponentFixture<UserComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [UserComponent],
      providers: [fournirAuthDeTest()],
    }).compileComponents();

    fixture = TestBed.createComponent(UserComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
