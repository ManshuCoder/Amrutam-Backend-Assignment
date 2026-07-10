# Amrutam Telemedicine System - Security & Threat Model

This document outlines the security controls, data classification, key management practices, and OWASP threat mitigations implemented within Amrutam’s telemedicine platform.

---

## 1. Data Classification & Privacy Policy

Amrutam handles highly sensitive patient records, classified under **HIPAA (Health Insurance Portability and Accountability Act)** and data privacy laws.

| Category | Data Fields | Classification Level | Encryption Requirement |
| :--- | :--- | :--- | :--- |
| **Authentication** | Password Hashes, MFA Secrets | **Critical** | Encrypted/Hashed (`bcrypt` / `AES-256-GCM`) |
| **PII (Personally Identifiable Info)** | Full Name, Phone, Email, Address, DOB | **High** | Encrypted at Rest (`AES-256-GCM`) |
| **PHI (Protected Health Info)** | Medicines, Dosage, Diagnosis Notes, PDFs | **High / PHI** | Encrypted at Rest (`AES-256-GCM`) & Transit |
| **Financial / Payments** | Amount, Status, Transaction ID, Payment Token | **Medium** | Tokenized, TLS in transit |
| **Audit Trails** | User ID, Action, Timestamp, IP Address, Agent | **Medium** | Immutable store, plain text (no PII/PHI) |

---

## 2. PII / PHI Encryption & Decryption Strategy

To protect health details, we use the standard **AES-256-GCM (Galois/Counter Mode)** authenticated encryption mechanism.

### Encryption Pipeline:
- **Keys**: We use a 256-bit encryption key (`ENCRYPTION_KEY`) loaded securely via environment variables.
- **IV (Initialization Vector)**: Every encryption call generates a random cryptographically secure 12-byte IV using `crypto.randomBytes(12)`.
- **Auth Tag**: AES-256-GCM generates a 16-byte authentication tag that ensures ciphertext has not been tampered with.
- **Storage**: The database record stores the combined string: `iv_hex:auth_tag_hex:ciphertext_hex`.

### Encryption Implementation:
We write a central `EncryptionService` to process this pipeline seamlessly before data hits the DB hooks.

```typescript
import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';

@Injectable()
export class EncryptionService {
  private readonly algorithm = 'aes-256-gcm';
  private readonly key: Buffer;

  constructor(keyHex: string) {
    this.key = Buffer.from(keyHex, 'hex');
  }

  encrypt(text: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(this.algorithm, this.key, iv);
    
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    const authTag = cipher.getAuthTag().toString('hex');
    return `${iv.toString('hex')}:${authTag}:${encrypted}`;
  }

  decrypt(encryptedText: string): string {
    const [ivHex, authTagHex, ciphertextHex] = encryptedText.split(':');
    if (!ivHex || !authTagHex || !ciphertextHex) {
      throw new Error('Invalid encrypted text format');
    }

    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');
    const decipher = crypto.createDecipheriv(this.algorithm, this.key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(ciphertextHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }
}
```

---

## 3. Cryptographic Key Rotation Policy

1. **Active/Previous Key Schema**:
   - The environment supports multiple keys: `PRIMARY_ENCRYPTION_KEY` and `BACKUP_ENCRYPTION_KEY`.
   - Data is always encrypted using the `PRIMARY_ENCRYPTION_KEY`.
   - Decryption checks the active key, and if decryption fails, fallbacks to the backup key to allow smooth rotation.
2. **Rotation Routine**:
   - Key rotation is triggered every 180 days or in case of security credential leakage.
   - A background BullMQ job is kicked off to load all records from `profiles` and `prescriptions`, decrypt using the backup key, and re-encrypt using the new primary key.

---

## 4. OWASP Mitigations & Defensive Measures

### OWASP Top 10 Mitigation Matrix:

1. **A01:2021-Broken Access Control**:
   - Implement **Strict RBAC Guards** evaluating the payload JWT role.
   - Enforce ownership validation: Patients can only view their own consultations/prescriptions; doctors can only view resources where they are the primary doctor.
2. **A02:2021-Cryptographic Failures**:
   - All REST traffic runs strictly over HTTPS (TLS 1.3).
   - Sensitive columns are encrypted using AES-256-GCM.
   - Passwords are encrypted using high-cost `bcrypt` hashing with salt rounds = 12.
3. **A03:2021-Injection**:
   - Prisma ORM automatically uses parameterized queries, preventing SQL Injection.
   - Input validation filters use **class-validator / Zod** to strip unauthorized parameters from JSON bodies.
4. **A04:2021-Insecure Design**:
   - Secure error handling: Stack traces are suppressed in production.
   - Deep nested transactions with rollback handlers ensure no partial data writes.
5. **A05:2021-Security Misconfiguration**:
   - `helmet` is registered to set safe HTTP headers (CSP, HSTS, X-Frame-Options).
   - Rate limiting via `@nestjs/throttler` blocks brute-force login attempts and DDoS patterns.
6. **A06:2021-Vulnerable and Outdated Components**:
   - Daily automated dependency scans via GitHub Actions (`npm audit` and Snyk scan).
7. **A07:2021-Identification and Authentication Failures**:
   - Standard Multi-Factor Authentication (MFA) using **TOTP (RFC 6238)** via the Google Authenticator protocol.
   - MFA is enforced for Admins and Doctors upon signup and login.

---

## 5. Audit Logging & Compliance (HIPAA Compliance)

Every action involving PHI or user privilege changes creates an immutable record in the `audit_logs` table:
- **Data Captured**: User ID, action performed, description/details (strictly omitting actual PII data), IP Address, and User Agent.
- **Immutability**: The system restricts any `UPDATE` or `DELETE` operations on `AuditLog` records through application guards and database triggers.
- **Alerting**: The logging service hooks into Winston/Pino to immediately trigger Slack or Datadog alerts on multiple audit failure events.
