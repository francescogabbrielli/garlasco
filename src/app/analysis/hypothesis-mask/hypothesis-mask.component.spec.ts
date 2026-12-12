import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HypothesisMaskComponent } from './hypothesis-mask.component';

describe('HypothesisMaskComponent', () => {
  let fixture: ComponentFixture<HypothesisMaskComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HypothesisMaskComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(HypothesisMaskComponent);
    fixture.componentRef.setInput('event', {
      id: 'event-1',
      name: 'Evento',
      relevance: 0,
    });
    fixture.componentRef.setInput('people', []);
    fixture.detectChanges();
  });

  it('creates with its required event and people inputs', () => {
    expect(fixture.componentInstance).toBeTruthy();
    expect(fixture.componentInstance.form.controls.name.value).toBe('');
  });

  it('applies generated hypothesis details to the form', () => {
    fixture.componentInstance.applyGenerated({
      name: 'Ricostruzione',
      description: 'Descrizione generata',
      startDate: '2007-08-13T10:00:00+02:00',
      endDate: null,
      startPosition: { latitude: 45.123456, longitude: 9.123456, radius: 25 },
      endPosition: null,
      sources: ['https://example.test/source'],
    });

    expect(fixture.componentInstance.form.controls.name.value).toBe('Ricostruzione');
    expect(fixture.componentInstance.form.controls.description.value).toBe('Descrizione generata');
    expect(fixture.componentInstance.form.controls.start.controls.latitude.value).toBe('45.123456');
    expect(fixture.componentInstance.form.controls.start.controls.longitude.value).toBe('9.123456');
    expect(fixture.componentInstance.sources()).toEqual(['https://example.test/source']);
    expect(fixture.componentInstance.form.touched).toBe(true);
  });
});