import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { DataService } from '../../data.service';
import { PublicationRequestsComponent } from './publication-requests.component';

describe('PublicationRequestsComponent', () => {
  let fixture: ComponentFixture<PublicationRequestsComponent>;
  let loadPublicationRequests: ReturnType<typeof vi.fn>;
  let reviewPublicationRequest: ReturnType<typeof vi.fn>;
  let deletePublicationRequest: ReturnType<typeof vi.fn>;
  let routeParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  beforeEach(async () => {
    routeParams = new BehaviorSubject(convertToParamMap({}));
    loadPublicationRequests = vi.fn().mockResolvedValue([
      {
        request: {
          id: 'request-1',
          status: 'pending',
          createdAt: '2026-11-30T12:00:00.000Z',
        },
        hypothesis: {
          id: 'hypothesis-1',
          name: 'Ipotesi da esaminare',
          description: 'Descrizione dell’ipotesi',
          eventName: 'Caso di prova',
        },
      },
    ]);
    reviewPublicationRequest = vi.fn().mockResolvedValue(undefined);
    deletePublicationRequest = vi.fn().mockResolvedValue(undefined);

    await TestBed.configureTestingModule({
      imports: [PublicationRequestsComponent],
      providers: [{
        provide: DataService,
        useValue: { loadPublicationRequests, reviewPublicationRequest, deletePublicationRequest },
      }, {
        provide: ActivatedRoute,
        useValue: { paramMap: routeParams },
      }],
    }).compileComponents();

    fixture = TestBed.createComponent(PublicationRequestsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows pending publication requests with review actions', () => {
    expect(fixture.nativeElement.textContent).toContain('Ipotesi da esaminare');
    expect(fixture.nativeElement.textContent).toContain('In attesa');
    expect(fixture.nativeElement.textContent).toContain('Pubblica');
    expect(fixture.nativeElement.textContent).toContain('Rifiuta');
  });

  it('selects and scrolls to the request identified by the route', async () => {
    const requestCard: HTMLElement = fixture.nativeElement.querySelector('.request-card');
    const scrollIntoView = vi.fn();
    Object.defineProperty(requestCard, 'scrollIntoView', { value: scrollIntoView });

    routeParams.next(convertToParamMap({ id: 'request-1' }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(requestCard.classList.contains('selected')).toBe(true);
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
  });

  it('approves a request through the data service', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    const publishButton: HTMLButtonElement = fixture.nativeElement.querySelector('.action-button');

    publishButton.click();
    await fixture.whenStable();

    expect(reviewPublicationRequest).toHaveBeenCalledWith('request-1', 'approved');
  });

  it('rejects a request through the data service', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    const rejectButton: HTMLButtonElement = fixture.nativeElement.querySelector('.request-actions .danger-button');

    rejectButton.click();
    fixture.detectChanges();

    const textarea: HTMLTextAreaElement = fixture.nativeElement.querySelector('.rejection-panel textarea');
    textarea.value = 'Informazioni insufficienti';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const confirmButton: HTMLButtonElement = fixture.nativeElement.querySelector('.rejection-panel .danger-button');
    confirmButton.click();
    await fixture.whenStable();

    expect(reviewPublicationRequest).toHaveBeenCalledWith(
      'request-1',
      'rejected',
      'Informazioni insufficienti',
    );
  });

  it('requires remarks before rejecting a request', async () => {
    const rejectButton: HTMLButtonElement = fixture.nativeElement.querySelector('.request-actions .danger-button');
    rejectButton.click();
    fixture.detectChanges();

    const confirmButton: HTMLButtonElement = fixture.nativeElement.querySelector('.rejection-panel .danger-button');
    expect(confirmButton.disabled).toBe(true);
  });

  it('shows remarks for a rejected request', async () => {
    loadPublicationRequests.mockResolvedValue([{
      request: {
        id: 'request-1',
        status: 'rejected',
        remarks: 'Fonte non verificabile',
        createdAt: '2026-11-30T12:00:00.000Z',
      },
      hypothesis: {
        id: 'hypothesis-1',
        name: 'Ipotesi rifiutata',
        description: 'Descrizione dell’ipotesi',
        eventName: 'Caso di prova',
      },
    }]);

    await fixture.componentInstance.loadRequests();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Motivazione');
    expect(fixture.nativeElement.textContent).toContain('Fonte non verificabile');
  });

  it.each(['approved', 'rejected'] as const)(
    'deletes an %s request through the data service',
    async status => {
      loadPublicationRequests.mockResolvedValue([{
        request: {
          id: 'request-1',
          status,
          createdAt: '2026-11-30T12:00:00.000Z',
        },
        hypothesis: {
          id: 'hypothesis-1',
          name: 'Ipotesi esaminata',
          description: 'Descrizione dell’ipotesi',
          eventName: 'Caso di prova',
        },
      }]);
      vi.stubGlobal('confirm', vi.fn(() => true));

      await fixture.componentInstance.loadRequests();
      fixture.detectChanges();

      const deleteButton: HTMLButtonElement = fixture.nativeElement.querySelector('.request-actions .danger-button');
      expect(deleteButton.textContent).toContain('Elimina');

      deleteButton.click();
      await fixture.whenStable();

      expect(deletePublicationRequest).toHaveBeenCalledWith('request-1');
    },
  );
});
