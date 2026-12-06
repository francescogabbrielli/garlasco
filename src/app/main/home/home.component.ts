import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Schema } from '../../../../amplify/data/resource';
import { DataService } from '../../data.service';

type PublishedHypothesis = Schema['HypothesisPublished']['type']

@Component({
  selector: 'app-home',
  imports: [DatePipe],
  templateUrl: './home.component.html',
  styleUrls: [
    '../../analysis/hypothesis-list/hypothesis-list.component.css',
    '../../analysis/hypothesis-card/hypothesis-card.component.css',
    './home.component.css',
  ],
})
export class HomeComponent implements OnInit {
  private readonly dataService = inject(DataService)

  readonly hypotheses = signal<PublishedHypothesis[]>([])
  readonly selectedEventName = signal('')
  readonly isLoading = signal(true)
  readonly error = signal('')
  readonly eventNames = computed(() =>
    [...new Set(this.hypotheses().map(hypothesis => hypothesis.eventName))]
      .sort((a, b) => a.localeCompare(b))
  )
  readonly visibleHypotheses = computed(() =>
    this.hypotheses().filter(hypothesis =>
      !this.selectedEventName() || hypothesis.eventName === this.selectedEventName()
    )
  )

  async ngOnInit(): Promise<void> {
    try {
      this.hypotheses.set(await this.dataService.loadPublishedHypotheses())
    } catch (error) {
      console.error('Impossibile caricare le ipotesi pubblicate.', error)
      this.error.set('Impossibile caricare le ipotesi pubblicate.')
    } finally {
      this.isLoading.set(false)
    }
  }

  selectEvent(event: globalThis.Event): void {
    if (!(event.target instanceof HTMLSelectElement)) return
    this.selectedEventName.set(event.target.value)
  }
}
