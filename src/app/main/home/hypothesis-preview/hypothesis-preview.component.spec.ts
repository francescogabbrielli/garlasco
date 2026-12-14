import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { Schema } from '../../../../../amplify/data/resource';
import { DataService } from '../../../data.service';
import { HypothesisPreviewComponent } from './hypothesis-preview.component';

type PublishedHypothesis = Schema['HypothesisPublished']['type'];
type PublishedHypothesisPerson = Schema['HypothesisPublishedPerson']['type'];

describe('HypothesisPreviewComponent', () => {
  let fixture: ComponentFixture<HypothesisPreviewComponent>;
  let loadHypothesisActors: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    loadHypothesisActors = vi.fn();

    await TestBed.configureTestingModule({
      imports: [HypothesisPreviewComponent],
      providers: [{
        provide: DataService,
        useValue: { loadHypothesisActors },
      }],
    }).compileComponents();

    fixture = TestBed.createComponent(HypothesisPreviewComponent);
  });

  it('shows the empty state and loads no people without a hypothesis', () => {
    fixture.detectChanges();

    expect(loadHypothesisActors).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain(
      'Seleziona un\u2019ipotesi',
    );
  });

  it('loads and renders the people associated with a published hypothesis', async () => {
    const actors = [
      { id: 'actor-1', role: 'testimone', personName: 'Mario Rossi' },
      { id: 'actor-2', role: 'indagato', personName: 'Luigi Bianchi' },
    ] as PublishedHypothesisPerson[];
    loadHypothesisActors.mockResolvedValue(actors);

    const hypothesis = {
      id: 'hypothesis-1',
      name: 'Ipotesi pubblicata',
      description: 'Descrizione',
    } as PublishedHypothesis;
    fixture.componentRef.setInput('hypothesis', hypothesis);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.people()).toEqual(actors));
    fixture.detectChanges();

    expect(loadHypothesisActors).toHaveBeenCalledWith(hypothesis);
    expect(fixture.nativeElement.textContent).toContain('Mario Rossi');
    expect(fixture.nativeElement.textContent).toContain('Luigi Bianchi');
  });

  it('clears people before loading another hypothesis', async () => {
    const actor = {
      id: 'actor-1',
      role: 'testimone',
      personName: 'Mario Rossi',
    } as PublishedHypothesisPerson;
    loadHypothesisActors
      .mockResolvedValueOnce([actor])
      .mockResolvedValueOnce([]);

    fixture.componentRef.setInput('hypothesis', {
      id: 'hypothesis-1',
      name: 'Prima ipotesi',
      description: '',
    } as PublishedHypothesis);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.people()).toEqual([actor]));

    const secondHypothesis = {
      id: 'hypothesis-2',
      name: 'Seconda ipotesi',
      description: '',
    } as PublishedHypothesis;
    fixture.componentRef.setInput('hypothesis', secondHypothesis);
    fixture.detectChanges();

    expect(fixture.componentInstance.people()).toEqual([]);
    await vi.waitFor(() => expect(loadHypothesisActors).toHaveBeenLastCalledWith(secondHypothesis));
  });
});
