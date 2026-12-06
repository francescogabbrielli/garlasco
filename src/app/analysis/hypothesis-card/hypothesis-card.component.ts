import { Component, inject, input, OnInit, computed, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { DataService } from '../../data.service';
import type { Schema } from '../../../../amplify/data/resource';
import { FullHypothesis } from '../full-hypothesis';

type Hypothesis = Schema['Hypothesis']['type']
type HypothesisPerson = Schema['HypothesisPerson']['type']
type Person = Schema['Person']['type']
type HypothesisPublished = Schema['HypothesisPublished']['type']
type PublicationRequest = Schema['PublicationRequest']['type']

@Component({
  selector: 'app-hypothesis-card',
  imports: [DatePipe],
  templateUrl: './hypothesis-card.component.html',
  styleUrl: './hypothesis-card.component.css',
})
export class HypothesisCardComponent implements OnInit {

  private dataService = inject(DataService)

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

}
