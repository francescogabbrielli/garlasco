import { DatePipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { Schema } from '../../../../../amplify/data/resource';

type PublishedHypothesis = Schema['HypothesisPublished']['type']

@Component({
  selector: 'app-hypothesis-preview',
  imports: [DatePipe],
  templateUrl: './hypothesis-preview.component.html',
  styleUrl: './hypothesis-preview.component.css',
})
export class HypothesisPreviewComponent {
  hypothesis = input<PublishedHypothesis | null>(null)
}
