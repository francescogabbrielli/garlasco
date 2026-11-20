import { ErrorHandler, Injectable, inject } from '@angular/core';
import { LogService } from './log.service';

@Injectable()
export class AppErrorHandler implements ErrorHandler {
  private readonly logService = inject(LogService);

  handleError(error: unknown): void {
    this.logService.report(error);
  }
}
