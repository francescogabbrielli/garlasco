import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DataService } from '../../data.service';
import { Schema } from '../../../../amplify/data/resource';

import { HypothesisListComponent } from './hypothesis-list.component';
import { FullHypothesis } from '../full-hypothesis';

type Hypothesis = Schema['Hypothesis']['type'];

describe('HypothesisListComponent', () => {
  let component: HypothesisListComponent;
  let fixture: ComponentFixture<HypothesisListComponent>;
  let hypotheses: Hypothesis[];

  beforeEach(async () => {
    hypotheses = [];
    await TestBed.configureTestingModule({
      imports: [HypothesisListComponent],
      providers: [{
        provide: DataService,
        useValue: {
          loadHypotheses: async () => hypotheses,
          loadHypothesisActors: async () => [],
        },
      }]
    })
    .compileComponents();

    fixture = TestBed.createComponent(HypothesisListComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('event', { id: 'event-1', name: 'Evento' });
    fixture.componentRef.setInput('people', []);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('selects a hypothesis requested by id after loading the event list', async () => {
    const hypothesis = {
      id: 'hypothesis-1',
      name: 'Ipotesi',
      description: '',
      publicationRequest: async () => ({ data: null }),
      published: async () => ({ data: null }),
    } as unknown as Hypothesis;
    const otherHypothesis = {
      ...hypothesis,
      id: 'hypothesis-2',
      name: 'Altra ipotesi',
    };
    hypotheses = [hypothesis, otherHypothesis];
    const selected = vi.fn();
    component.selected.subscribe(selected);

    fixture.componentRef.setInput('selectedHypothesisId', hypothesis.id);
    fixture.componentRef.setInput('event', { id: 'event-2', name: 'Evento' });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.selectedItem()?.hypothesis.id).toBe(hypothesis.id);
    expect(selected).toHaveBeenCalledWith(
      expect.objectContaining({ hypothesis }),
    );

    component.onClick(new FullHypothesis(otherHypothesis));
    expect(component.selectedItem()?.hypothesis.id).toBe(otherHypothesis.id);
  });
});
