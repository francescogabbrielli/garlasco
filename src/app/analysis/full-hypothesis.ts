import { signal } from "@angular/core"
import { Schema } from "../../../amplify/data/resource"

type Hypothesis = Schema['Hypothesis']['type']
type PublicationRequest = Schema['PublicationRequest']['type']
type HypothesisPublished = Schema['HypothesisPublished']['type']

export class FullHypothesis {

    hypothesis: Hypothesis
    request = signal<PublicationRequest | null>(null)
    published = signal<HypothesisPublished | null>(null)
    clicked = false

    constructor(h:Hypothesis) {
        this.hypothesis = h
        h.publicationRequest().then(r => this.request.set(r.data))
        h.published().then(r => this.published.set(r.data))
    }

    aClickedOne():FullHypothesis {
        return { ...this, clicked: true}
    }

}