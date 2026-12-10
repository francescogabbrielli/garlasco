import { Component, inject, input, OnInit, computed, output, signal, ViewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { DataService } from '../../data.service';
import type { Schema } from '../../../../amplify/data/resource';
import { FullHypothesis } from '../full-hypothesis';
import { SplashDialogComponent } from '../../ui/splash-dialog/splash-dialog.component';
import { Router } from '@angular/router';

type HypothesisPerson = Schema['HypothesisPerson']['type']
type Person = Schema['Person']['type']
type PublicationRequest = Schema['PublicationRequest']['type']

@Component({
  selector: 'app-hypothesis-card',
  imports: [DatePipe, SplashDialogComponent],
  templateUrl: './hypothesis-card.component.html',
  styleUrl: './hypothesis-card.component.css',
})
export class HypothesisCardComponent implements OnInit {

  private readonly dataService = inject(DataService)

  private readonly router = inject(Router)

  @ViewChild('hypoSplash')
  hypoSplash!: SplashDialogComponent

  caseTitle = input.required<string>()
  record = input.required<FullHypothesis>()
  people = input.required<Person[]>()
  selected = input(false)
  clicked = output<void>()

  readonly loadedActors = signal<HypothesisPerson[]>([])
  readonly actors = computed(() => this.people().filter(p => this.loadedActors().some(a => a.personId === p.id)))

  statusOf(request: PublicationRequest): 'pending' | 'approved' | 'rejected' {
    return request.status ?? 'pending'
  }

  statusLabel(request: PublicationRequest): string {
    switch (this.statusOf(request)) {
      case 'approved': return 'Approvata'
      case 'rejected': return 'Rifiutata'
      default: return 'In attesa'
    }
  }

  statusAction(request: PublicationRequest): string {
    switch (this.statusOf(request)) {
      case 'approved': return 'Visualizza pubblicazione'
      case 'rejected': return 'Motivo del rifiuto'
      default: return 'In attesa'
    }
  }

  async ngOnInit(): Promise<void> {
    this.loadActors()
  }

  private async loadActors(): Promise<void> {
    try {
      this.loadedActors.set(
        await this.dataService.loadHypothesisActors(this.record().hypothesis))
    } catch (e) {
      console.error('Errore nel caricmento degli attori', e)
    }
  }

  onStatusClick(request: PublicationRequest) {
    if (request.status === 'rejected')
      this.hypoSplash.show('Motivo del rifiuto: "' + request.remarks + '"')
    else if (request.status === 'approved')
      request.hypothesis()
        .then(res => res?.data?.published())
        .then(pub => this.router.navigate(['/published', pub?.data?.id]))
  }

}
