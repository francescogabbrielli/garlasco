import { Component, computed, effect, inject, input, model, output, signal, ViewChild } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';

import type { Schema } from '../../../../amplify/data/resource';
import { DataService } from '../../data.service';
import { MapPickerComponent } from '../../ui/map-picker/map-picker.component';
import { PersonDialogComponent } from '../../forms/person-popup/person-popup.component';
import { SplashDialogComponent } from '../../ui/splash-dialog/splash-dialog.component';

import { CaseMaskComponent, PersonCaseEvent } from '../../forms/case-mask/case-mask.component';
import { LogService } from '../../log.service';
import { FullHypothesis } from '../full-hypothesis';

type Hypothesis = Schema['Hypothesis']['type']
type Person = Schema['Person']['type']
type Event = Schema['Event']['type']
type GeneratedHypothesis = Schema['GeneratedHypothesis']['type']

@Component({
  selector: 'app-hypothesis-mask',
  imports: [ReactiveFormsModule, MatAutocompleteModule, MapPickerComponent, PersonDialogComponent, SplashDialogComponent],
  templateUrl: './hypothesis-mask.component.html',
  styleUrls: ['./hypothesis-mask.component.css', '../../forms/case-mask/case-mask.component.css'],
})
export class HypothesisMaskComponent extends CaseMaskComponent {

  private dataService = inject(DataService)
  private logService = inject(LogService)

  people = input.required<Person[]>()
  event = input.required<Event>()
  hypothesis = input<Hypothesis | null>(null)

  saved = output<PersonCaseEvent>()
  modified = output<boolean>()

  submitError = model('')

  fullHypothesis = computed(() => this.hypothesis() ? new FullHypothesis(this.hypothesis()!) : null)

  @ViewChild('hypothesisSplash')
  private splash!: SplashDialogComponent

  private loadedActorsIds = [] as string[]
  readonly allPeople = computed(() => {
    const base = this.people()
    const saved = this.savedPeople()
    const deleted = new Set(this.deletedPeopleIds())
    const savedMap = new Map(saved.map(p => [p.id, p]))
    return [
      ...base.filter(p => !deleted.has(p.id)).map(p => savedMap.get(p.id) || p),
      ...saved.filter(p => !base.some(b => b.id === p.id)),
    ]
  })

  override getForm(): FormGroup {
    return this.form
  }

  override setError(message: string): void {
    this.submitError.set(message)
  }
  
  override showSplash(message: string): void {
    this.splash.show(message)
  }

  override maskModified(val: boolean): void {
    this.modified.emit(val)
  }

  readonly isSaving = signal(false)

  applyGenerated(generated: GeneratedHypothesis): void {
    this.form.patchValue({
      name: generated.name,
      description: generated.description,
      start: {
        date: this.dateToLocalInput(generated.startDate),
        latitude: generated.startPosition ? this.COORDS_FORMAT.format(generated.startPosition.latitude) : null,
        longitude: generated.startPosition ? this.COORDS_FORMAT.format(generated.startPosition.longitude) : null,
        radius: generated.startPosition ? String(generated.startPosition.radius) : null,
      },
      end: {
        date: this.dateToLocalInput(generated.endDate),
        latitude: generated.endPosition ? this.COORDS_FORMAT.format(generated.endPosition.latitude) : null,
        longitude: generated.endPosition ? this.COORDS_FORMAT.format(generated.endPosition.longitude) : null,
        radius: generated.endPosition ? String(generated.endPosition.radius) : null,
      },
    })
    this.sources.set(generated.sources ?? [])
    this.maskModified(true)
    this.form.markAsTouched()
  }

  readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    description: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    start: new FormGroup({
      date: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      latitude: new FormControl<string | null>(null),
      longitude: new FormControl<string | null>(null),
      radius: new FormControl<string | null>(null),
    }),
    end: new FormGroup({
      date: new FormControl('', { nonNullable: false }),
      latitude: new FormControl<string | null>(null),
      longitude: new FormControl<string | null>(null),
      radius: new FormControl<string | null>(null),
    }),
  })

  constructor() {
    super()
    const delayed = effect(() => {
      // re-run once the people list is available so actor names can be resolved
      if (this.people().length === 0) return
      this.load()
      delayed.destroy()
    })
  }

  async load(): Promise<void> {
    const h = this.hypothesis()
    if (h) {
      this.form.patchValue({
        name: h.name,
        description: h.description,
        start: h.startPosition ? {
          date: this.dateToLocalInput(h.startDate),
          latitude: this.COORDS_FORMAT.format(h.startPosition.latitude),
          longitude: this.COORDS_FORMAT.format(h.startPosition.longitude),
          radius: String(h.startPosition.radius),
        } : undefined,
        end: h.endPosition ? {
          date: this.dateToLocalInput(h.endDate),
          latitude: this.COORDS_FORMAT.format(h.endPosition.latitude),
          longitude: this.COORDS_FORMAT.format(h.endPosition.longitude),
          radius: String(h.endPosition.radius),
        } : undefined,
      })
      this.sources.set(h.sources ? [...h.sources] : [])
      await this.loadActors(h)      
    }
    this.loadingComplete()
  }

  private async loadActors(hypothesis: Hypothesis): Promise<void> {
    try {
      const actors = await this.dataService.loadHypothesisActors(hypothesis)
      this.loadedActorsIds = actors.map(a => a.id)
      this.selectedActors.set(
        actors.map(a => ({
          rowId: this.actorStatus.nextRowId++,
          personId: a.personId,
          personQuery: this.personName(a.personId),
          role: a.role,
        })),
      )
    } catch (e) {
      this.logService.report(e)
      console.log("Errore nel caricamento attori ipotesi", e)
    }
  }

  // ── Submit ──
  async submit(): Promise<void> {

    if (!super.checkForm()) return

    const start = this.form.controls.start.getRawValue()
    const end = this.form.controls.end.getRawValue()

    if (!start.latitude) {
      this.setError('Seleziona la posizione di partenza.')
      return
    }

    const payload = {
      ...(this.hypothesis()?.id ? { id: this.hypothesis()!.id } : {}),
      eventId: this.event().id,
      eventName: this.event().name,
      eventRelevance: this.event().relevance,
      name: this.form.controls.name.value.trim(),
      description: this.form.controls.description.value.trim(),
      startDate: new Date(this.form.controls.start.controls.date.value).toISOString(),
      endDate: this.form.controls.end.controls.date.value ? new Date(this.form.controls.end.controls.date.value).toISOString() : null,
      startPosition: start.latitude ? {
        latitude: Number(start.latitude),
        longitude: Number(start.longitude),
        radius: Number(start.radius),
      } : null,
      endPosition: end.latitude ? {
        latitude: Number(end.latitude),
        longitude: Number(end.longitude),
        radius: Number(end.radius),
      } : null,
      sources: this.sources(),
    }

    this.isSaving.set(true)
    try {
      const saved = await this.dataService.saveHypothesis(payload, this.loadedActorsIds, this.selectedActors())
      this.loadedActorsIds = []
      await this.splash.show(`Ipotesi ${this.hypothesis()?.id ? 'modificata' : 'creata'} con successo!`)
      this.saved.emit({
        personSaved: this.savedPeople(),
        personDeleted: this.deletedPeopleIds(),
        case: saved
      })
    } catch (e) {
      this.setError(e instanceof Error ? e.message : 'Errore durante il salvataggio dell’ipotesi')
      this.logService.report(e)
    } finally {
      this.isSaving.set(false)
    }
  }

  async deleteHypothesis(): Promise<void> {
    const id = this.hypothesis()?.id
    if (!id || this.fullHypothesis()?.published()) return
    if (!confirm('Sei sicuro di voler eliminare questa ipotesi?')) return

    this.isSaving.set(true)
    try {
      await this.dataService.deleteHypothesis(id, this.loadedActorsIds)
      await this.splash.show('Ipotesi eliminata!')
      this.saved.emit({
        personSaved: this.savedPeople(),
        personDeleted: this.deletedPeopleIds(),
        case: this.hypothesis(),
        deleted: true
      })
    } catch (e) {
      this.setError(e instanceof Error ? e.message : 'Errore durante l’eliminazione.')
      this.logService.report(e)
    } finally {
      this.isSaving.set(false)
    }
  }

}
