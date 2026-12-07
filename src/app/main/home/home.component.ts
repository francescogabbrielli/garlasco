import { Component, computed, ElementRef, inject, OnDestroy, OnInit, QueryList, signal, ViewChildren, afterRenderEffect } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { Schema } from '../../../../amplify/data/resource';
import { DataService } from '../../data.service';
import { HypothesisPreviewComponent } from './hypothesis-preview/hypothesis-preview.component';

type PublishedHypothesis = Schema['HypothesisPublished']['type']

@Component({
  selector: 'app-home',
  imports: [DatePipe, HypothesisPreviewComponent],
  templateUrl: './home.component.html',
  styleUrls: [
    '../../analysis/hypothesis-list/hypothesis-list.component.css',
    '../../analysis/hypothesis-card/hypothesis-card.component.css',
    './home.component.css',
  ],
})
export class HomeComponent implements OnInit, OnDestroy {
  private readonly dataService = inject(DataService)
  private readonly route = inject(ActivatedRoute)
  private readonly router = inject(Router)

  readonly hypotheses = signal<PublishedHypothesis[]>([])
  readonly selectedHypothesis = signal<PublishedHypothesis | null>(null)
  readonly selectedEventName = signal('')
  readonly isLoading = signal(true)
  readonly error = signal('')
  readonly selectionError = signal('')
  readonly eventNames = computed(() =>
    [...new Set(this.hypotheses().map(hypothesis => hypothesis.eventName))]
      .sort((a, b) => a.localeCompare(b))
  )
  readonly visibleHypotheses = computed(() =>
    this.hypotheses().filter(hypothesis =>
      !this.selectedEventName() || hypothesis.eventName === this.selectedEventName()
    )
  )

  @ViewChildren('publishedHypothesisItem')
  private hypothesisItems?: QueryList<ElementRef<HTMLLIElement>>

  private routeSubscription?: Subscription

  constructor() {
    afterRenderEffect(() => {
      const selectedId = this.selectedHypothesis()?.id
      this.visibleHypotheses()
      if (!selectedId) return

      const selectedElement = this.hypothesisItems?.find(
        item => item.nativeElement.dataset['hypothesisId'] === selectedId
      )?.nativeElement
      selectedElement?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
    })
  }

  async ngOnInit(): Promise<void> {
    try {
      this.hypotheses.set(await this.dataService.loadPublishedHypotheses())
    } catch (error) {
      console.error('Impossibile caricare le ipotesi pubblicate.', error)
      this.error.set('Impossibile caricare le ipotesi pubblicate.')
    } finally {
      this.isLoading.set(false)
    }

    this.routeSubscription = this.route.paramMap.subscribe(params => {
      this.selectRouteHypothesis(params.get('hypothesis'))
    })
  }

  private selectRouteHypothesis(id: string | null): void {
    this.selectionError.set('')
    if (!id) {
      this.selectedHypothesis.set(null)
      return
    }

    const hypothesis = this.hypotheses().find(item => item.id === id)
    if (!hypothesis) {
      this.selectedHypothesis.set(null)
      this.selectionError.set('L’ipotesi pubblicata richiesta non è disponibile.')
      return
    }
    this.selectedHypothesis.set(hypothesis)
  }

  selectHypothesis(hypothesis: PublishedHypothesis): void {
    this.selectedHypothesis.set(hypothesis)
    this.selectionError.set('')
    if (this.route.snapshot.paramMap.get('hypothesis') === hypothesis.id) return

    void this.router.navigate(['/published', hypothesis.id]).catch(error => {
      console.error('Impossibile aggiornare il percorso dell’ipotesi selezionata.', error)
    })
  }

  selectEvent(event: globalThis.Event): void {
    if (!(event.target instanceof HTMLSelectElement)) return
    this.selectedEventName.set(event.target.value)
  }

  ngOnDestroy(): void {
    this.routeSubscription?.unsubscribe()
  }
}
