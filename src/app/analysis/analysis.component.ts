import { Component, computed, inject, OnDestroy, OnInit, Signal, signal, ViewChild } from '@angular/core';
import { ActivatedRoute, ParamMap } from '@angular/router';
import { Subscription } from 'rxjs';
import { Schema } from '../../../amplify/data/resource';

import { UserProfileService } from '../user-profile.service';
import { DataService } from '../data.service';
import { EscapeStack } from '../escape-stack.service';

import { MainComponent } from '../main/main.component';
import { PersonCaseEvent } from '../forms/case-mask/case-mask.component';

import { HypothesisMaskComponent } from './hypothesis-mask/hypothesis-mask.component';
import { HypothesisListComponent } from './hypothesis-list/hypothesis-list.component';
import { SplashDialogComponent } from '../ui/splash-dialog/splash-dialog.component';
import { FullHypothesis } from './full-hypothesis';
import { LogService } from '../log.service';
import { generateClient } from 'aws-amplify/data';

const client = generateClient<Schema>();

type Hypothesis = Schema['Hypothesis']['type']
type Person = Schema['Person']['type']
type Event = Schema['Event']['type']

@Component({
  selector: 'app-analysis',
  imports: [HypothesisListComponent, HypothesisMaskComponent, SplashDialogComponent],
  templateUrl: './analysis.component.html',
  styleUrl: './analysis.component.css',
})
export class AnalysisComponent implements OnInit, OnDestroy {

  private readonly PEOPLE_SORTER = (a: Person, b: Person) => a.surname.localeCompare(b.surname) || a.name.localeCompare(b.name)

  private readonly userService = inject(UserProfileService)
  private readonly dataService = inject(DataService)
  private readonly logService = inject(LogService)
  private readonly route = inject(ActivatedRoute)
  
  private readonly escapeStack = inject(EscapeStack)

  main = inject(MainComponent)

  people = signal<Person[]>([])
  coldCases = signal<Event[]>([])
  selectedEvent = signal<Event | null>(null)

  isEditingEnabled = computed(() => this.userService.user().editEnabled())

  selectedHypothesis = signal<FullHypothesis | null>(null)
  routeHypothesisId = signal<string | null>(null)

  @ViewChild('list')
  private list!:HypothesisListComponent

  @ViewChild('hypothesisMask')
  private hypothesisMask?: HypothesisMaskComponent

  @ViewChild('splash')
  private splash!:SplashDialogComponent

  readonly popupStatus = {
    open: signal(false),
    touched: signal(false),
    error: signal(''),
    toggle: (visible: boolean) => {
      this.popupStatus.touched.set(false)
      this.popupStatus.error.set('')
      this.popupStatus.open.set(visible)
    }
  }
  readonly generatingHypothesis = signal(false)

  private offEscape?: () => void
  private routeSubscription?: Subscription
  private routeSelectionVersion = 0

  async ngOnInit(): Promise<void> {
    this.loadPeople()
    await this.loadColdCases()
    this.routeSubscription = this.route.paramMap.subscribe(params => {
      void this.selectRouteHypothesis(params)
    })
  }

  private async selectRouteHypothesis(params: ParamMap): Promise<void> {
    const version = ++this.routeSelectionVersion
    const id = params.get('hypothesis')
    this.routeHypothesisId.set(null)
    if (!id) return

    try {
      const hypothesis = await this.dataService.getHypothesis(id)
      if (version !== this.routeSelectionVersion) return

      const event = this.coldCases().find(item => item.id === hypothesis.eventId)
      if (event) {
        this.selectedEvent.set(event)
        this.routeHypothesisId.set(id)
      } else {
        this.logService.report(`L'evento dell'ipotesi "${id}" non è disponibile.`)
      }
    } catch (error) {
      if (version === this.routeSelectionVersion) {
        this.logService.reportWithCause('Impossibile selezionare l’ipotesi richiesta(' + id + ')', error)
      }
    }
  }

  private async loadColdCases(): Promise<void> {
    try {
      const events = await this.dataService.loadColdCaseEvents()
      this.coldCases.set(events)
      this.selectedEvent.set(events[0] ?? null)
    } catch (e) {
      this.logService.reportWithCause('Impossibile caricare i cold case', e)
    }
  }

  selectEvent(event: globalThis.Event): void {
    if (!(event.target instanceof HTMLSelectElement)) return
    const target = event.target as HTMLSelectElement
    const selectedEvent = this.coldCases().find(item => item.id === target?.value) ?? null
    this.selectedEvent.set(selectedEvent)
  }

  private async loadPeople(): Promise<void> {
    try {
      const peps = await this.dataService.loadPersons()
      this.people.set(peps.sort(this.PEOPLE_SORTER) ?? [])
    } catch (e) {
      this.logService.reportWithCause('Impossibile caricare le persone nella sezione analisi', e)
    }
  }

  /** Refresh person's list if a person has been created, updated, or deleted */
  update(event: PersonCaseEvent) {
    this.popupStatus.touched.set(false)
    if (event && event.personSaved.length) {
      this.people.update((list: Person[]) => {
        const savedMap = new Map(event.personSaved.map(p => [p.id, p]))
        return [
          ...list.map(p => savedMap.get(p.id) || p),
          ...event.personSaved.filter(p => !list.some(b => b.id === p.id)),
        ].sort(this.PEOPLE_SORTER)
      })
    }
    if (event && event.personDeleted?.length) {
      this.people.update((list: Person[]) => list.filter(p => !event.personDeleted.includes(p.id)))
    }
    this.list.update(event.case as Hypothesis, event.deleted)
  }

  createNewHypothesis() {
    this.openPopup()
  }

  async generateHypothesis(): Promise<void> {
    const event = this.selectedEvent()
    if (!event) return

    const description = prompt('Descrivi l’ipotesi da generare con IA')?.trim()
    if (!description) return

    this.generatingHypothesis.set(true)
    this.popupStatus.error.set('')
    try {
      this.main.isLoading.set(true)
      const { data, errors } = await client.queries.generateHypothesis({
        description,
        eventName: event.name,
        eventDescription: event.description,
        eventStartDate: event.startDate,
      })
      if (errors?.length || !data) throw new Error(errors?.[0]?.message ?? 'Nessun risultato')
      if (!this.hypothesisMask) throw new Error('Il modulo ipotesi non è pronto')
      this.hypothesisMask.applyGenerated(data)
    } catch (error) {
      this.popupStatus.error.set(
        'Generazione ipotesi non riuscita (' + (error instanceof Error ? error.message : String(error)) + ')'
      )
    } finally {
      this.generatingHypothesis.set(false)
      this.main.isLoading.set(false)
    }
  }

  async publishHypothesis() {
    const id = this.selectedHypothesis()?.hypothesis.id
    if (id) {
      this.dataService.submitPublicationRequest(id, this.selectedHypothesis()!.hypothesis.name, this.selectedEvent()!.name)
        .then(() => this.list.update(this.selectedHypothesis()?.hypothesis))
        .then(() => this.splash.show("🚀 Richiesta di pubblicazione inviata correttamente!"))
        .catch(error => this.splash.show(error))
    }
  }

  openPublished(event: globalThis.Event) {
    event.stopPropagation()
    window.open(`/published/${this.selectedHypothesis()?.published()?.id}`, '_blank', 'noopener,noreferrer')
  }

  openPopup(data: FullHypothesis | null = null) {
    if (data?.clicked && !this.popupStatus.open() && this.isEditingEnabled()) {
      data.clicked = false
      this.offEscape = this.escapeStack.push(() => this.closePopup())
      this.popupStatus.toggle(true)
    }
    this.selectedHypothesis.set(data)
  }

  closePopup() {
    if (!this.popupStatus.touched() || confirm('Sei sicuro di voler chiudere? Potrebbero esserci modifiche non salvate.')) {
      this.offEscape?.()
      this.popupStatus.toggle(false)
    }
  }

  ngOnDestroy() {
    this.offEscape?.()
    this.routeSubscription?.unsubscribe()
  }

}
