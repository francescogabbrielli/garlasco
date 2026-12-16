import { Component, ElementRef, QueryList, ViewChildren, afterRenderEffect, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { DataService } from '../../data.service';

import { Schema } from '../../../../amplify/data/resource';

import { HypothesisCardComponent } from '../hypothesis-card/hypothesis-card.component';
import { FullHypothesis } from '../full-hypothesis';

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
  selectedHypothesisId = input<string | null>(null)
  selected = output<FullHypothesis | null>()
  selectedItem = model<FullHypothesis | null>(null)

  list = signal<FullHypothesis[]>([])

  @ViewChildren('hypothesisItem') 
  private hypothesisItems?: QueryList<ElementRef<HTMLLIElement>>

  private loadVersion = 0
  private isLoading = signal(false)
  private triggerUpdate = signal(0)

  constructor() {

    // scroll to selected item
    afterRenderEffect(() => {
      const selectedId = this.selectedItem()?.hypothesis.id
      this.list()
      if (!selectedId) return

      const selectedElement = this.hypothesisItems?.find(
        item => item.nativeElement.dataset['hypothesisId'] === selectedId
      )?.nativeElement
      selectedElement?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
    })

    effect(() => {
      const id = this.selectedHypothesisId()
      if (!id || untracked(() => this.selectedItem()?.hypothesis.id === id)) return

      const item = this.list().find(record => record.hypothesis.id === id)
      if (item) this.onClick(item)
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
          this.list.set(hypotheses.map(h => new FullHypothesis(h)))
      }).catch(error => {
        if (version === this.loadVersion)
          console.error('Impossibile caricare le ipotesi per il caso selezionato.', error)
      }).finally(() => {
        if (version === this.loadVersion)
          this.isLoading.set(false)
      })
    })
  }

  onClick(item: FullHypothesis | null) {
    this.selectedItem.set(item)
    this.selected.emit(item || null)
  }

  update(hypothesis: Hypothesis | undefined | null, deleted: boolean = false) {
    if (!hypothesis) {
      this.selectedItem.set(null)
    } else if (deleted) {
      this.selectedItem.set(null)
      this.list.update(l => l.filter(record => record.hypothesis.id !== hypothesis.id))
      this.onClick(null)
    } else {
      const newData = new FullHypothesis(hypothesis) //force refresh
      let isNew = true
      const tempList = this.list().map(record => {
        if (record.hypothesis.id === hypothesis.id) {
          isNew = false
          return newData
        }
        return record
      })
      this.list.set(isNew ? [...tempList, newData] : tempList)
      this.onClick(newData)
    }
    //this.triggerUpdate.update(n => n+1)
  }

}
