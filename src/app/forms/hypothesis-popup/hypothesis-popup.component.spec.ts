import { ComponentFixture, TestBed } from '@angular/core/testing';

import { HypothesisPopupComponent } from './hypothesis-popup.component';

describe('HypothesisPopupComponent', () => {
  let component: HypothesisPopupComponent;
  let fixture: ComponentFixture<HypothesisPopupComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HypothesisPopupComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(HypothesisPopupComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
