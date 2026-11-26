import { Component, signal } from "@angular/core";
import { ImportComponent } from "./import/import.component";
import { ExportComponent } from "./export/export.component";

@Component({
  selector: 'app-import-export',
  imports: [ImportComponent, ExportComponent],
  template: '<app-import [(isWorking)]="isWorking"></app-import><app-export [(isWorking)]="isWorking"></app-export>',
})
export class ImportExportComponent {

    isWorking = signal(false)

}