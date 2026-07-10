import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { EncryptionService } from '../../common/encryption.service.js';

@Injectable()
export class DoctorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryptionService: EncryptionService,
  ) {}

  async searchDoctors(specialty?: string, minRating?: number, name?: string) {
    const minRatingVal = minRating ? parseFloat(minRating as any) : 0.0;

    // Search doctors matching constraints
    const doctors = await this.prisma.doctor.findMany({
      where: {
        specialization: specialty ? { contains: specialty } : undefined,
        rating: {
          gte: minRatingVal,
        },
      },
      include: {
        user: {
          select: {
            email: true,
            profile: {
              select: {
                fullName: true,
              },
            },
          },
        },
      },
      orderBy: {
        rating: 'desc',
      },
    });

    // Decrypt the doctor names in the result set before returning
    const results = doctors.map((doc: any) => {
      let decryptedName = 'Encrypted Doctor';
      if (doc.user.profile?.fullName) {
        try {
          decryptedName = this.encryptionService.decrypt(
            doc.user.profile.fullName,
          );
        } catch {
          decryptedName = 'Decryption Error';
        }
      }

      return {
        id: doc.id,
        specialization: doc.specialization,
        qualifications: JSON.parse(doc.qualifications || '[]'),
        rating: doc.rating,
        bio: doc.bio,
        email: doc.user.email,
        fullName: decryptedName,
      };
    });

    // Filter by name (in-memory since name is encrypted in the database)
    if (name) {
      const searchName = name.toLowerCase();
      return results.filter((doc) =>
        doc.fullName.toLowerCase().includes(searchName),
      );
    }

    return results;
  }
}
