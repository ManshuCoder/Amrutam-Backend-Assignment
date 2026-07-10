import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { EncryptionService } from '../../common/encryption.service.js';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { SignupDto } from './dto/signup.dto.js';
import { LoginDto } from './dto/login.dto.js';
import * as bcrypt from 'bcrypt';
import { generateSecret, generateURI, verify } from 'otplib';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly encryptionService: EncryptionService,
  ) {}

  async signup(dto: SignupDto) {
    // Check if email already exists
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });
    if (existing) {
      throw new ConflictException('Email is already registered');
    }

    // Hash password
    const saltRounds = 12;
    const passwordHash = await bcrypt.hash(dto.password, saltRounds);

    // Create user and profile in a transaction
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: dto.email.toLowerCase(),
          passwordHash,
          role: dto.role,
        },
      });

      // Encrypt sensitive profile PII
      const fullName = this.encryptionService.encrypt(dto.fullName);
      const phone = dto.phone
        ? this.encryptionService.encrypt(dto.phone)
        : null;
      const address = dto.address
        ? this.encryptionService.encrypt(dto.address)
        : null;
      const dateOfBirth = dto.dateOfBirth
        ? this.encryptionService.encrypt(dto.dateOfBirth)
        : null;
      const gender = dto.gender
        ? this.encryptionService.encrypt(dto.gender)
        : null;

      await tx.profile.create({
        data: {
          userId: user.id,
          fullName,
          phone,
          address,
          dateOfBirth,
          gender,
        },
      });

      // If user is a doctor, create Doctor profile
      if (dto.role === 'DOCTOR') {
        if (!dto.specialization) {
          throw new BadRequestException(
            'Specialization is required for doctor role',
          );
        }
        await tx.doctor.create({
          data: {
            userId: user.id,
            specialization: dto.specialization,
            qualifications: JSON.stringify(dto.qualifications || []),
            bio: dto.bio || '',
          },
        });
      }

      // Record Audit Log
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: 'USER_SIGNUP',
          details: `User created with role ${dto.role}`,
        },
      });

      return {
        id: user.id,
        email: user.email,
        role: user.role,
      };
    });
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    // Check if MFA is enabled
    if (user.mfaEnabled) {
      // Return a temporary token indicating MFA is required
      const tempToken = await this.jwtService.signAsync({
        sub: user.id,
        email: user.email,
        role: user.role,
        mfaEnabled: true,
        mfaVerified: false,
      });

      return {
        mfaRequired: true,
        tempToken,
      };
    }

    // Generate normal access token
    const token = await this.jwtService.signAsync({
      id: user.id,
      email: user.email,
      role: user.role,
      mfaEnabled: false,
      mfaVerified: false,
    });

    // Record Audit Log
    await this.prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'USER_LOGIN',
        details: 'User logged in successfully without MFA',
      },
    });

    return {
      mfaRequired: false,
      token,
    };
  }

  async setupMfa(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!user) {
      throw new BadRequestException('User not found');
    }

    if (user.mfaEnabled) {
      throw new BadRequestException('MFA is already enabled on this account');
    }

    const secret = generateSecret();
    const appName =
      this.configService.get<string>('MFA_APP_NAME') || 'AmrutamTelemedicine';
    const otpAuthUrl = generateURI({
      issuer: appName,
      label: user.email,
      secret,
    });

    // Save secret temporarily (we enable MFA fully only after verification)
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaSecret: secret },
    });

    return {
      secret,
      otpAuthUrl,
    };
  }

  async verifyAndEnableMfa(userId: string, code: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!user || !user.mfaSecret) {
      throw new BadRequestException('MFA has not been setup yet');
    }

    const result = await verify({
      token: code,
      secret: user.mfaSecret,
    });
    const isValid = result.valid;

    if (!isValid) {
      throw new UnauthorizedException('Invalid MFA verification code');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaEnabled: true },
    });

    // Record Audit Log
    await this.prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'MFA_ENABLED',
        details: 'Multi-factor authentication successfully enabled',
      },
    });

    return { success: true };
  }

  async verifyMfaLogin(tempToken: string, code: string) {
    try {
      const payload = await this.jwtService.verifyAsync(tempToken);
      if (!payload.mfaEnabled || payload.mfaVerified) {
        throw new BadRequestException('Invalid MFA verify request');
      }

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
      });
      if (!user || !user.mfaSecret) {
        throw new BadRequestException('MFA setup missing');
      }

      const result = await verify({
        token: code,
        secret: user.mfaSecret,
      });
      const isValid = result.valid;

      if (!isValid) {
        throw new UnauthorizedException('Invalid MFA verification code');
      }

      // Generate final authenticated token
      const token = await this.jwtService.signAsync({
        id: user.id,
        email: user.email,
        role: user.role,
        mfaEnabled: true,
        mfaVerified: true,
      });

      // Record Audit Log
      await this.prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'MFA_VERIFIED_LOGIN',
          details: 'User logged in and verified via MFA successfully',
        },
      });

      return { token };
    } catch (e) {
      throw new UnauthorizedException('MFA verification failed');
    }
  }
}
