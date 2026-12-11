import { Component, computed, ElementRef, inject, OnDestroy, OnInit, QueryList, signal, ViewChildren, afterRenderEffect } from '@angular/core';
import { DatePipe, DOCUMENT } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { Schema } from '../../../../amplify/data/resource';
import { DataService } from '../../data.service';
import { HypothesisPreviewComponent } from './hypothesis-preview/hypothesis-preview.component';
import { LogService } from '../../log.service';
import { MainComponent } from '../main.component';
import { EscapeStack } from '../../escape-stack.service';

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
  private readonly logService = inject(LogService)
  private readonly document = inject(DOCUMENT)
  private readonly route = inject(ActivatedRoute)
  private readonly router = inject(Router)

  private readonly escapeStack = inject(EscapeStack)

  readonly main = inject(MainComponent)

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

  private offEscape?: () => void
  readonly popupStatus = signal(false)

  private routeSubscription?: Subscription
  private routeSelectionVersion = 0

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

  private async selectRouteHypothesis(id: string | null): Promise<void> {
    const version = ++this.routeSelectionVersion
    this.selectionError.set('')
    if (!id) {
      this.selectedHypothesis.set(null)
      return
    }

    const selected = this.selectedHypothesis()
    if (selected?.id === id) {
      this.selectedEventName.set(selected.eventName)
      return
    }

    try {
      const hypothesis = await this.dataService.getPublishedHypothesis(id)
      if (version !== this.routeSelectionVersion) return

      const coldCases = await this.dataService.loadColdCaseEvents()
      if (version !== this.routeSelectionVersion) return

      const event = coldCases.find(item => item.name === hypothesis.eventName)
      if (!event) {
        throw new Error(`Nessun caso trovato per l’ipotesi pubblicata "${id}".`)
      }

      this.selectedEventName.set(event.name)
      this.hypotheses.update(items =>
        items.some(item => item.id === hypothesis.id) ? items : [hypothesis, ...items]
      )
      this.selectedHypothesis.set(hypothesis)
      this.openMobilePreview()
    } catch (error) {
      if (version !== this.routeSelectionVersion) return
      this.logService.report(error)
      this.selectedHypothesis.set(null)
      this.selectionError.set('Impossibile selezionare l’ipotesi pubblicata richiesta.')
    }
  }

  selectHypothesis(hypothesis: PublishedHypothesis): void {
    this.selectedHypothesis.set(hypothesis)
    this.selectionError.set('')
    this.openMobilePreview()
    if (this.route.snapshot.paramMap.get('hypothesis') === hypothesis.id) return

    void this.router.navigate(['/published', hypothesis.id]).catch(error => {
      this.logService.report(error)
    })
  }

  selectEvent(event: globalThis.Event): void {
    if (!(event.target instanceof HTMLSelectElement)) return
    this.selectedEventName.set(event.target.value)
  }

  openPopup() {
    if (!this.popupStatus()) {
      this.offEscape = this.escapeStack.push(() => this.closePopup())
      this.popupStatus.set(true)
    }
  }

  private openMobilePreview(): void {
    if ((this.document.defaultView?.innerWidth ?? Infinity) <= 600) {
      this.openPopup()
    }
  }

  closePopup() {
    this.offEscape?.()
    this.popupStatus.set(false)
  }

  ngOnDestroy() {
    this.offEscape?.()
    this.routeSubscription?.unsubscribe()
  }
}
