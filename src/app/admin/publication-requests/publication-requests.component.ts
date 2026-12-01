import { Component, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { DataService, type PublicationRequestEntry } from '../../data.service';

type Decision = 'approved' | 'rejected'

@Component({
  selector: 'app-publication-requests',
  imports: [DatePipe],
  templateUrl: './publication-requests.component.html',
  styleUrl: './publication-requests.component.css',
})
export class PublicationRequestsComponent implements OnInit {
  private readonly dataService = inject(DataService)

  readonly requests = signal<PublicationRequestEntry[]>([])
  readonly isLoading = signal(true)
  readonly error = signal('')
  readonly updatingRequestId = signal<string | null>(null)

  async ngOnInit(): Promise<void> {
    await this.loadRequests()
  }

  async loadRequests(): Promise<void> {
    this.isLoading.set(true)
    this.error.set('')
    try {
      this.requests.set(await this.dataService.loadPublicationRequests())
    } catch (error) {
      console.error('Impossibile caricare le richieste di pubblicazione.', error)
      this.error.set(error instanceof Error ? error.message : 'Impossibile caricare le richieste.')
    } finally {
      this.isLoading.set(false)
    }
  }

  statusOf(request: PublicationRequestEntry['request']): 'pending' | 'approved' | 'rejected' {
    return request.status ?? 'pending'
  }

  statusLabel(request: PublicationRequestEntry['request']): string {
    switch (this.statusOf(request)) {
      case 'approved': return 'Approvata'
      case 'rejected': return 'Rifiutata'
      default: return 'In attesa'
    }
  }

  async review(entry: PublicationRequestEntry, decision: Decision): Promise<void> {
    if (this.updatingRequestId()) return
    if (decision === 'approved' && !entry.hypothesis) return

    const confirmation = decision === 'approved'
      ? 'Pubblicare questa ipotesi e renderla visibile a tutti?'
      : 'Rifiutare questa richiesta di pubblicazione?'
    if (!confirm(confirmation)) return

    this.updatingRequestId.set(entry.request.id)
    this.error.set('')
    try {
      await this.dataService.reviewPublicationRequest(entry.request.id, decision)
      await this.loadRequests()
    } catch (error) {
      console.error('Impossibile aggiornare la richiesta di pubblicazione.', error)
      this.error.set(error instanceof Error ? error.message : 'Impossibile aggiornare la richiesta.')
    } finally {
      this.updatingRequestId.set(null)
    }
  }
}
