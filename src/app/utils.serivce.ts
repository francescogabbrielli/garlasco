import { Injectable } from "@angular/core";

@Injectable({ providedIn: 'root' })
export class UtilsService {
    isUrl(url:string) {
        return url.match(/^(https?:\/\/)?([\w-]+(\.[\w-]+)+)([\w.,@?^=%&:/~+#-]*[\w@?^=%&/~+#-])?$/) !== null
    }
}
