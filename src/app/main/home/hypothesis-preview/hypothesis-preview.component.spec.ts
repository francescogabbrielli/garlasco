import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { Schema } from '../../../../../amplify/data/resource';
import { DataService } from '../../../data.service';
import { HypothesisPreviewComponent } from './hypothesis-preview.component';

type PublishedHypothesis = Schema['HypothesisPublished']['type'];
type Person = Schema['Person']['type'];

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
    const mario = {
      id: 'person-1',
      name: 'Mario',
      surname: 'Rossi',
    } as Person;
    const luigi = {
      id: 'person-2',
      name: 'Luigi',
      surname: 'Bianchi',
    } as Person;
    loadHypothesisActors.mockResolvedValue([
      { person: vi.fn().mockResolvedValue({ data: mario }) },
      { person: vi.fn().mockResolvedValue({ data: luigi }) },
    ]);

    const hypothesis = {
      id: 'hypothesis-1',
      name: 'Ipotesi pubblicata',
      description: 'Descrizione',
    } as PublishedHypothesis;
    fixture.componentRef.setInput('hypothesis', hypothesis);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.people()).toEqual([
      mario,
      luigi,
    ]));
    fixture.detectChanges();

    expect(loadHypothesisActors).toHaveBeenCalledWith(hypothesis);
    expect(fixture.nativeElement.textContent).toContain('Mario Rossi');
    expect(fixture.nativeElement.textContent).toContain('Luigi Bianchi');
  });

  it('clears people before loading another hypothesis', async () => {
    const mario = {
      id: 'person-1',
      name: 'Mario',
      surname: 'Rossi',
    } as Person;
    loadHypothesisActors
      .mockResolvedValueOnce([
        { person: vi.fn().mockResolvedValue({ data: mario }) },
      ])
      .mockResolvedValueOnce([]);

    fixture.componentRef.setInput('hypothesis', {
      id: 'hypothesis-1',
      name: 'Prima ipotesi',
      description: '',
    } as PublishedHypothesis);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.people()).toEqual([mario]));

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
