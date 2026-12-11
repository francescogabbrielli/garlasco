import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, vi } from 'vitest';
import { DataService } from '../../data.service';
import { ActivatedRoute, convertToParamMap, ParamMap, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { LogService } from '../../log.service';
import { MainComponent } from '../main.component';

import { HomeComponent } from './home.component';

describe('HomeComponent', () => {
  let component: HomeComponent;
  let fixture: ComponentFixture<HomeComponent>;
  let routeParams: BehaviorSubject<ParamMap>;
  const loadPublishedHypotheses = vi.fn();
  const getPublishedHypothesis = vi.fn();
  const loadHypothesisActors = vi.fn();
  const loadColdCaseEvents = vi.fn();
  const report = vi.fn();
  const originalInnerWidth = window.innerWidth;

  afterEach(() => {
    window.innerWidth = originalInnerWidth;
  });

  beforeEach(async () => {
    routeParams = new BehaviorSubject(convertToParamMap({}));
    loadPublishedHypotheses.mockReset();
    getPublishedHypothesis.mockReset();
    loadHypothesisActors.mockReset();
    loadHypothesisActors.mockResolvedValue([]);
    loadColdCaseEvents.mockReset();
    report.mockReset();
    loadPublishedHypotheses.mockResolvedValue([
      {
        id: 'hypothesis-1',
        name: 'Ipotesi A',
        description: 'Descrizione A',
        eventName: 'Caso A',
        createdBy: 'Mario',
        createdAt: '2026-01-02T00:00:00.000Z',
        sources: ['Fonte A'],
      },
      {
        id: 'hypothesis-2',
        name: 'Ipotesi B',
        description: 'Descrizione B',
        eventName: 'Caso B',
        createdBy: 'Luisa',
        createdAt: '2026-01-03T00:00:00.000Z',
        sources: [],
      },
    ]);
    getPublishedHypothesis.mockImplementation(async (id: string) =>
      [
        {
          id: 'hypothesis-1',
          name: 'Ipotesi A',
          description: 'Descrizione A',
          eventName: 'Caso A',
          createdBy: 'Mario',
          createdAt: '2026-01-02T00:00:00.000Z',
          sources: ['Fonte A'],
        },
        {
          id: 'hypothesis-2',
          name: 'Ipotesi B',
          description: 'Descrizione B',
          eventName: 'Caso B',
          createdBy: 'Luisa',
          createdAt: '2026-01-03T00:00:00.000Z',
          sources: [],
        },
      ].find(hypothesis => hypothesis.id === id)
    );
    loadColdCaseEvents.mockResolvedValue([
      { id: 'event-1', name: 'Caso A' },
      { id: 'event-2', name: 'Caso B' },
    ]);

    await TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [
        {
          provide: DataService,
          useValue: { loadPublishedHypotheses, getPublishedHypothesis, loadHypothesisActors, loadColdCaseEvents },
        },
        { provide: LogService, useValue: { report } },
        { provide: MainComponent, useValue: { help: { set: vi.fn() } } },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: routeParams,
            snapshot: { paramMap: convertToParamMap({}) },
          },
        },
        { provide: Router, useValue: { navigate: vi.fn().mockResolvedValue(true) } },
      ],
    })
    .compileComponents();

    fixture = TestBed.createComponent(HomeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows published hypotheses and allows filtering by case', () => {
    expect(fixture.nativeElement.textContent).toContain('Ipotesi');
    expect(fixture.nativeElement.textContent).toContain('Ipotesi A');
    expect(fixture.nativeElement.textContent).toContain('Ipotesi B');

    const select: HTMLSelectElement = fixture.nativeElement.querySelector('#cold-case-select');
    select.value = 'Caso A';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Ipotesi A');
    expect(fixture.nativeElement.textContent).not.toContain('Ipotesi B');
  });

  it('shows the selected hypothesis in the preview and updates the route', () => {
    const card: HTMLElement = fixture.nativeElement.querySelector(
      '[data-hypothesis-id="hypothesis-1"] article',
    );
    card.click();
    fixture.detectChanges();

    expect(component.selectedHypothesis()?.id).toBe('hypothesis-1');
    expect(component.popupStatus()).toBe(false);
    expect(fixture.nativeElement.querySelector('app-hypothesis-preview').textContent)
      .toContain('Descrizione A');
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith([
      '/published',
      'hypothesis-1',
    ]);
  });

  it('does not reload the selected hypothesis when its route param updates', async () => {
    component.selectHypothesis(component.hypotheses()[0]);
    await vi.waitFor(() => expect(loadHypothesisActors).toHaveBeenCalledTimes(1));

    routeParams.next(convertToParamMap({ hypothesis: 'hypothesis-1' }));
    await fixture.whenStable();

    expect(getPublishedHypothesis).not.toHaveBeenCalled();
    expect(loadHypothesisActors).toHaveBeenCalledTimes(1);
  });

  it('opens the selected hypothesis preview in a popup on mobile', () => {
    window.innerWidth = 390;
    const card: HTMLElement = fixture.nativeElement.querySelector(
      '[data-hypothesis-id="hypothesis-1"] article',
    );

    card.click();
    fixture.detectChanges();

    expect(component.popupStatus()).toBe(true);
    expect(fixture.nativeElement.querySelector('.dialog app-hypothesis-preview').textContent)
      .toContain('Descrizione A');
    expect(fixture.nativeElement.querySelectorAll('app-hypothesis-preview')).toHaveLength(1);
  });

  it('loads the published hypothesis and selects its matching cold case from the route id', async () => {
    component.hypotheses.set([component.hypotheses()[0]]);
    routeParams.next(convertToParamMap({ hypothesis: 'hypothesis-2' }));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.selectedHypothesis()?.id).toBe('hypothesis-2');
    expect(component.selectedEventName()).toBe('Caso B');
    expect(getPublishedHypothesis).toHaveBeenCalledWith('hypothesis-2');
    expect(component.hypotheses().map(hypothesis => hypothesis.id)).toContain('hypothesis-2');
    expect(fixture.nativeElement.querySelector('app-hypothesis-preview').textContent)
      .toContain('Descrizione B');
  });

  it('reports route selection errors to LogService', async () => {
    const error = new Error('Hypothesis lookup failed');
    getPublishedHypothesis.mockRejectedValueOnce(error);
    routeParams.next(convertToParamMap({ hypothesis: 'missing' }));
    await fixture.whenStable();

    expect(report).toHaveBeenCalledWith(error);
    expect(component.selectionError()).toBeTruthy();
  });
});
