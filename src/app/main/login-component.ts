import { Component, inject, OnInit } from '@angular/core';
import { UserProfileService } from '../user-profile.service';
import { Router } from '@angular/router';

@Component({
  selector: 'app-login-component.ts',
  imports: [],
  template: ''
})
export class LoginComponent implements OnInit {

  private readonly userService = inject(UserProfileService)
  private readonly router = inject(Router)

  async ngOnInit() {
    const user = await this.userService.logIn()
    this.router.navigate([user.isMember() ? '/' : "/welcome"])
  }

}
