import { DatePipe } from '@angular/common';
import { Component, input, inject, signal, effect } from '@angular/core';
import { Schema } from '../../../../../amplify/data/resource';
import { DataService } from '../../../data.service';
import { UtilsService } from '../../../utils.serivce';

type PublishedHypothesis = Schema['HypothesisPublished']['type']
type PublishedHypothesisPerson = Schema['HypothesisPublishedPerson']['type']
type Person = Schema['Person']['type']

@Component({
  selector: 'app-hypothesis-preview',
  imports: [DatePipe],
  templateUrl: './hypothesis-preview.component.html',
  styleUrl: './hypothesis-preview.component.css',
})
export class HypothesisPreviewComponent {

  private readonly dataService = inject(DataService)

  utils = inject(UtilsService)

  hypothesis = input<PublishedHypothesis | null>(null)

  people = signal<PublishedHypothesisPerson[]>([])

  constructor() {
    effect(() => {
      this.people.set([])
      const h = this.hypothesis()
      if (!h) return
      void (async () => {
        this.people.set(await this.dataService.loadHypothesisActors(h))
        //const list = await Promise.all(hpList.map(async (p) => (await p.person()).data!))
        //if (this.hypothesis()?.id === h.id) this.people.set(list)
      })()
    })
  }

}
