import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { DataService } from '../../data.service';
import { PublicationRequestsComponent } from './publication-requests.component';

describe('PublicationRequestsComponent', () => {
  let fixture: ComponentFixture<PublicationRequestsComponent>;
  let loadPublicationRequests: ReturnType<typeof vi.fn>;
  let reviewPublicationRequest: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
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

    await TestBed.configureTestingModule({
      imports: [PublicationRequestsComponent],
      providers: [{
        provide: DataService,
        useValue: { loadPublicationRequests, reviewPublicationRequest },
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
    await fixture.whenStable();

    expect(reviewPublicationRequest).toHaveBeenCalledWith('request-1', 'rejected');
  });
});
