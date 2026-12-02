import { Component, ElementRef, QueryList, ViewChildren, afterRenderEffect, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { DataService } from '../../data.service';

import { Schema } from '../../../../amplify/data/resource';

import { HypothesisCardComponent } from '../hypothesis-card/hypothesis-card.component';

type Hypothesis = Schema['Hypothesis']['type']
type Event = Schema['Event']['type']
type Person = Schema['Person']['type']

@Component({
  selector: 'app-hypothesis-list',
  imports: [HypothesisCardComponent],
  templateUrl: './hypothesis-list.component.html',
  styleUrl: './hypothesis-list.component.css',
})
export class HypothesisListComponent {

  dataService = inject(DataService)

  event = input.required<Event>()
  people = input.required<Person[]>()
  selected = output<Hypothesis>()
  selectedItem = model<Hypothesis | null>(null)

  list = signal<Hypothesis[]>([])

  @ViewChildren('hypothesisItem') 
  private hypothesisItems?: QueryList<ElementRef<HTMLLIElement>>

  private loadVersion = 0
  private isLoading = signal(false)
  private triggerUpdate = signal(0)

  constructor() {

    // scroll to selected item
    afterRenderEffect(() => {
      const selectedId = this.selectedItem()?.id
      this.list()
      if (!selectedId) return

      const selectedElement = this.hypothesisItems?.find(
        item => item.nativeElement.dataset['hypothesisId'] === selectedId
      )?.nativeElement
      selectedElement?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    })

    // reload data when event is et or triggerUpdate issued
    effect(() => {

      this.isLoading.set(true)
      this.triggerUpdate()

      const eventId = this.event()?.id
      const version = ++this.loadVersion
      if (!eventId) {
        this.list.set([])
        return
      }

      this.dataService.loadHypotheses(eventId).then(hypotheses => {
        if (version === this.loadVersion) 
          this.list.set(hypotheses)
      }).catch(error => {
        if (version === this.loadVersion)
          console.error('Impossibile caricare le ipotesi per il caso selezionato.', error)
      }).finally(() => {
        if (version === this.loadVersion)
          this.isLoading.set(false)
      })
    })
  }

  update(hypothesis: Hypothesis | null) {
    console.log("UPDATING", hypothesis)
    this.selectedItem.set(hypothesis)
    this.triggerUpdate.update(n => n+1)
  }

}
