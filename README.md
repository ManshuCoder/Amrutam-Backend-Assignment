# Amrutam Telemedicine Backend Service

A production-grade backend for Amrutam's Telemedicine System built with **NestJS**, **TypeScript**, **PostgreSQL**, and **Redis**. Designed for high availability (99.95%), strict security (AES-256-GCM PHI/PII encryption, JWT, MFA, RBAC), write-idempotency, and concurrency controls to prevent slot double-booking.

---

## 🚀 Key Features Implemented

1. **User Lifecycle & Authentication**:
   - Secure signup and login powered by `bcrypt` (12 rounds) and `JSON Web Tokens (JWT)`.
   - Multi-Factor Authentication (MFA) using **TOTP (RFC 6238)** via Google Authenticator (`otplib`).
   - Strict **Role-Based Access Control (RBAC)** guards (`@Roles(Role.PATIENT, Role.DOCTOR, Role.ADMIN)`).

2. **Doctor Availability & Locking**:
   - Availability slot scheduling and listings with overlapping checks.
   - Concurrency locking using database-level `SELECT FOR UPDATE` row locks to completely eliminate race conditions and double-booking.

3. **Booking & Write-Idempotency**:
   - Mutating routes secure request de-duplication using custom `IdempotencyInterceptor` check on `x-idempotency-key` headers.
   - ACID-compliant transactions syncing slot bookings, consultation creations, and payment settlements.

4. **Prescription Lifecycle & Async Workers**:
   - Secure patient records: sensitive contact info and medical details are encrypted using **AES-256-GCM** authenticated encryption.
   - High-load background PDF generation and client notifications offloaded asynchronously using **Redis-backed BullMQ queues**.

5. **Observability**:
   - Ultra-low overhead HTTP request logging and telemetry tracking using the `Pino` log aggregator.
   - System resource telemetry metrics endpoint (`admin/analytics`).

---

## 🛠️ Technology Stack

- **Framework**: [NestJS](https://nestjs.com/) (Node.js/TypeScript)
- **Database ORM**: [Prisma Client](https://www.prisma.io/) (PostgreSQL primary datasource)
- **Caching & Queue**: [Redis](https://redis.io/) (BullMQ integration)
- **Security & Headers**: Helmet, CORS, otplib, bcrypt, class-validator
- **APIs & Specs**: REST protocols documented via OpenAPI / Swagger

---

## 📋 Environmental Configuration

Create a `.env` file in the root directory. You can copy the template from `.env.example`:

```bash
cp .env.example .env
```

Review and adjust variables inside `.env`:

```env
PORT=3000
NODE_ENV=development

# Database Connection (PostgreSQL)
DATABASE_URL="postgresql://postgres:amrutam123@localhost:5432/amrutam_db?schema=public"

# Redis Server (BullMQ and Caching)
REDIS_HOST=localhost
REDIS_PORT=6379

# JWT Token Settings
JWT_SECRET="secure-development-jwt-secret-key-that-is-long"
JWT_EXPIRES_IN="1h"

# Multi-Factor Authentication
MFA_APP_NAME="AmrutamTelemedicine"

# Hex-encoded 32-byte key for AES-256-GCM encryption
ENCRYPTION_KEY="603deb1015ca71be2b73aef0857d77811f352c073b6108d72d9810a30914dff4"
```

---

## 📦 Setting Up Local Environment

### 1. Database & Cache Services (Docker)
Spin up PostgreSQL and Redis services in the background using Docker Compose:

```bash
docker compose up -d
```

*(If you run databases locally without Docker, ensure Postgres is running on port `5432` with database `amrutam_db` and Redis on port `6379`.)*

### 2. Install Project Dependencies
Initialize project libraries and compile Prisma bindings:

```bash
npm install
npx prisma generate
```

### 3. Database Migration & Seeding
Execute migrations to create schemas in your PostgreSQL database, and seed sample entries:

```bash
# Run migrations
npx prisma migrate dev --name init

# Seed database with sample patients, doctors, and slots
npx prisma db seed
```

#### Seeding credentials generated:
- **Admin**: `admin@amrutam.com` / `adminpassword123`
- **Doctors**:
  - `cardio.doctor@amrutam.com` / `doctorpassword123` (Cardiology)
  - `ortho.doctor@amrutam.com` / `doctorpassword123` (Orthopedics)
- **Patients**:
  - `patient1@amrutam.com` / `patientpassword123`
  - `patient2@amrutam.com` / `patientpassword123`

---

## 💻 Running the Application

To compile and start the NestJS API server locally:

```bash
# Development (with hot-reload watch mode)
npm run start:dev

# Production Build and Run
npm run build
npm run start:prod
```

Once running, you can access the following:
- **REST APIs base**: `http://localhost:3000`
- **Interactive OpenAPI (Swagger) Documentation**: `http://localhost:3000/api/docs`

---

## 🧪 Executing the Test Suites

To execute unit and integration tests (validating booking ACID concurrency, and idempotency interceptor pipelines):

```bash
npm run test
```

To run end-to-end tests:

```bash
npm run test:e2e
```

---

## 📂 Project Architecture

```text
├── .github/workflows/      # GitHub Actions CI/CD workflows
├── docs/                   # Architectural & Threat modeling specs
├── prisma/                 # Database schema models & seed scripts
├── src/
│   ├── common/             # Interceptors, filters, services (Prisma, Encryption)
│   ├── config/             # Config loaders
│   ├── modules/
│   │   ├── auth/           # Login, Signups, RBAC, & MFA TOTP logic
│   │   ├── slots/          # Availability slot creation and retrieval
│   │   ├── booking/        # Concurrency-safe slot booking
│   │   ├── consultations/  # Life cycle managers, prescriptions and BullMQ
│   │   ├── doctors/        # Directory indices search and filter operations
│   │   └── analytics/      # Aggregated metrics dashboards
│   ├── main.ts             # App bootstrap config
│   └── app.module.ts       # Module coordinating entrypoint
├── Dockerfile              # Multi-stage production container build
├── docker-compose.yml      # Local DB & Redis cluster setup
└── tsconfig.json           # strict TypeScript rules compiler config
```
