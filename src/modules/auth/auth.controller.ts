import { Controller, Post, Body, UseGuards, Req } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { SignupDto } from './dto/signup.dto.js';
import { LoginDto, VerifyMfaDto } from './dto/login.dto.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('signup')
  @ApiOperation({ summary: 'Register a new patient or doctor' })
  @ApiResponse({ status: 201, description: 'User successfully created' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 409, description: 'Email already exists' })
  async signup(@Body() dto: SignupDto) {
    return this.authService.signup(dto);
  }

  @Post('login')
  @ApiOperation({ summary: 'Authenticate user and get JWT token' })
  @ApiResponse({ status: 200, description: 'Token generated or MFA required' })
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('mfa/setup')
  @ApiOperation({
    summary: 'Generate MFA setup details (Google Authenticator)',
  })
  @ApiResponse({
    status: 200,
    description: 'MFA setup URI and secret returned',
  })
  async setupMfa(@Req() req: any) {
    return this.authService.setupMfa(req.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('mfa/enable')
  @ApiOperation({ summary: 'Enable MFA with verification code' })
  @ApiResponse({ status: 200, description: 'MFA successfully enabled' })
  async enableMfa(@Req() req: any, @Body() dto: VerifyMfaDto) {
    return this.authService.verifyAndEnableMfa(req.user.id, dto.code);
  }

  @Post('mfa/verify')
  @ApiOperation({ summary: 'Verify MFA code for temporary login tokens' })
  @ApiResponse({
    status: 200,
    description: 'Fully authenticated JWT token returned',
  })
  @ApiResponse({ status: 401, description: 'Invalid verification code' })
  async verifyMfa(
    @Body('tempToken') tempToken: string,
    @Body('code') code: string,
  ) {
    return this.authService.verifyMfaLogin(tempToken, code);
  }
}
