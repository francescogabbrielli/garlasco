import { Component, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DataService, type PublicationRequestEntry } from '../../data.service';

type Decision = 'approved' | 'rejected'

@Component({
  selector: 'app-publication-requests',
  imports: [DatePipe, FormsModule],
  templateUrl: './publication-requests.component.html',
  styleUrl: './publication-requests.component.css',
})
export class PublicationRequestsComponent implements OnInit {
  private readonly dataService = inject(DataService)

  readonly requests = signal<PublicationRequestEntry[]>([])
  readonly isLoading = signal(true)
  readonly error = signal('')
  readonly updatingRequestId = signal<string | null>(null)
  readonly rejectingRequestId = signal<string | null>(null)
  readonly rejectionRemarks = signal<Record<string, string>>({})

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

  rejectionRemarksFor(requestId: string): string {
    return this.rejectionRemarks()[requestId] ?? ''
  }

  setRejectionRemarks(requestId: string, remarks: string): void {
    this.rejectionRemarks.update(current => ({
      ...current,
      [requestId]: remarks,
    }))
  }

  cancelRejection(requestId: string): void {
    this.rejectingRequestId.set(null)
    this.rejectionRemarks.update(current => {
      const next = { ...current }
      delete next[requestId]
      return next
    })
  }

  async review(entry: PublicationRequestEntry, decision: Decision): Promise<void> {
    if (this.updatingRequestId()) return
    if (decision === 'approved' && !entry.hypothesis) return

    if (decision === 'approved') {
      if (!confirm('Pubblicare questa ipotesi e renderla visibile a tutti?')) return
    } else {
      const remarks = this.rejectionRemarks()[entry.request.id]?.trim()
      if (!remarks) {
        this.error.set('Inserisci una motivazione prima di rifiutare la richiesta.')
        return
      }
      if (!confirm('Rifiutare questa richiesta di pubblicazione?')) return
    }

    this.updatingRequestId.set(entry.request.id)
    this.error.set('')
    try {
      if (decision === 'rejected') {
        await this.dataService.reviewPublicationRequest(
          entry.request.id,
          decision,
          this.rejectionRemarks()[entry.request.id]?.trim(),
        )
      } else {
        await this.dataService.reviewPublicationRequest(entry.request.id, decision)
      }
      await this.loadRequests()
      this.rejectingRequestId.set(null)
      this.rejectionRemarks.update(current => {
        const next = { ...current }
        delete next[entry.request.id]
        return next
      })
    } catch (error) {
      console.error('Impossibile aggiornare la richiesta di pubblicazione.', error)
      this.error.set(error instanceof Error ? error.message : 'Impossibile aggiornare la richiesta.')
    } finally {
      this.updatingRequestId.set(null)
    }
  }

  async deleteRequest(entry: PublicationRequestEntry): Promise<void> {
    if (this.updatingRequestId()) return
    if (this.statusOf(entry.request) === 'pending') return
    if (!confirm('Eliminare definitivamente questa richiesta di pubblicazione?')) return

    this.updatingRequestId.set(entry.request.id)
    this.error.set('')
    try {
      await this.dataService.deletePublicationRequest(entry.request.id)
      await this.loadRequests()
    } catch (error) {
      console.error('Impossibile eliminare la richiesta di pubblicazione.', error)
      this.error.set(error instanceof Error ? error.message : 'Impossibile eliminare la richiesta.')
    } finally {
      this.updatingRequestId.set(null)
    }
  }
}
