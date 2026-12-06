import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { DataService } from '../../data.service';

import { HomeComponent } from './home.component';

describe('HomeComponent', () => {
  let component: HomeComponent;
  let fixture: ComponentFixture<HomeComponent>;
  const loadPublishedHypotheses = vi.fn();

  beforeEach(async () => {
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
    expect(fixture.nativeElement.textContent).toContain('Ipotesi pubblicate');
    expect(fixture.nativeElement.textContent).toContain('Ipotesi A');
    expect(fixture.nativeElement.textContent).toContain('Ipotesi B');

    const select: HTMLSelectElement = fixture.nativeElement.querySelector('#published-case-select');
    select.value = 'Caso A';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Ipotesi A');
    expect(fixture.nativeElement.textContent).not.toContain('Ipotesi B');
  });
});
