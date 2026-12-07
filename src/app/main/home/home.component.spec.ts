import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { DataService } from '../../data.service';
import { ActivatedRoute, convertToParamMap, ParamMap, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { HomeComponent } from './home.component';

describe('HomeComponent', () => {
  let component: HomeComponent;
  let fixture: ComponentFixture<HomeComponent>;
  let routeParams: BehaviorSubject<ParamMap>;
  const loadPublishedHypotheses = vi.fn();

  beforeEach(async () => {
    routeParams = new BehaviorSubject(convertToParamMap({}));
    loadPublishedHypotheses.mockReset();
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

    await TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [
        { provide: DataService, useValue: { loadPublishedHypotheses } },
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

    const select: HTMLSelectElement = fixture.nativeElement.querySelector('#published-case-select');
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
    expect(fixture.nativeElement.querySelector('app-hypothesis-preview').textContent)
      .toContain('Descrizione A');
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith([
      '/published',
      'hypothesis-1',
    ]);
  });

  it('selects a published hypothesis from the route id', () => {
    routeParams.next(convertToParamMap({ hypothesis: 'hypothesis-2' }));
    fixture.detectChanges();

    expect(component.selectedHypothesis()?.id).toBe('hypothesis-2');
    expect(fixture.nativeElement.querySelector('app-hypothesis-preview').textContent)
      .toContain('Descrizione B');
  });
});
