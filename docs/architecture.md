# Amrutam Telemedicine System - High-Level Architecture & Design

This document details the architectural design, scaling strategies, concurrency controls, and transaction patterns implemented in Amrutam's Telemedicine System.

---

## 1. High-Level Architecture & Data Flow

Amrutam’s telemedicine platform uses a modern **Modular Monolith Architecture** moving towards microservices, utilizing a strict **Dependency Injection (DI)** design via **NestJS**. This ensures high modularity, high testability, and clear separation of concerns.

```mermaid
graph TD
    Client[Web & Mobile Clients] -->|HTTPS / REST API| ALB[Application Load Balancer]
    ALB -->|SSL Termination| API[NestJS Backend API Clusters]
    
    API -->|Read/Write Encrypted PII & PHI| PrimaryDB[(PostgreSQL Primary)]
    API -->|Read Repliaces - p95 Latency < 200ms| ReplicaDB[(PostgreSQL Read Replicas)]
    
    API -->|Session, Rate Limiting & Idempotency Key| Redis[(Redis Cache Cluster)]
    API -->|Push Async Jobs| BullMQ[BullMQ Job Queues]
    
    BullMQ -->|Pop PDF & Email Jobs| Worker[Background Workers]
    Worker -->|Send Emails| SES[External SMTP / AWS SES]
    Worker -->|Store Signed Prescriptions| S3[Secure Object Storage S3]
```

### Data Flow Execution:
1. **Request Intake**: Client requests arrive at the Application Load Balancer (ALB). Rate limiting is applied at the ALB level, and a secondary rate limiter operates inside the NestJS app via Redis.
2. **Idempotency Check**: The client passes an `x-idempotency-key` for write operations. The `IdempotencyInterceptor` checks Redis for cached responses.
3. **Authentication & RBAC**: JWT tokens are verified; roles (`PATIENT`, `DOCTOR`, `ADMIN`) are evaluated via Guards.
4. **Data Encryption**: Sensitive PII/PHI (FullName, Phone, Address, Medical details) is encrypted inside NestJS using `AES-256-GCM` before reaching PostgreSQL.
5. **Background Offloading**: Long-running write tasks (such as PDF generation) are offloaded to Redis-backed BullMQ queues to keep client response times low (Writes < 500ms).

---

## 2. Booking Flow Sequence Diagram

The booking workflow ensures that double-booking is impossible and that the payment is settled before slot confirmation.

```mermaid
sequenceDiagram
    autonumber
    actor Patient as Patient Client
    participant API as NestJS Booking Service
    participant Redis as Redis Cache
    participant DB as PostgreSQL Database
    participant Worker as BullMQ / Workers

    Patient->>API: POST /bookings (Idempotency Key, Slot ID, Payment Info)
    API->>Redis: Check Idempotency Key (GET key)
    alt Key exists (Duplicated Request)
        Redis-->>Patient: Return Cached Response (e.g., 200 OK / Reservation Details)
    else Key not found
        API->>Redis: Set Idempotency Key (status: IN_PROGRESS)
        
        API->>DB: BEGIN TRANSACTION (SERIALIZABLE)
        API->>DB: SELECT * FROM availability_slots WHERE id = slot_id FOR UPDATE
        alt Slot Status != AVAILABLE
            DB-->>API: Slot booked or inactive
            API->>DB: ROLLBACK
            API->>Redis: Delete Idempotency Key
            API-->>Patient: 409 Conflict (Slot already booked)
        else Slot Available
            API->>DB: Update slot status to BOOKED & increment version
            API->>DB: Create Consultation (patientId, doctorId, slotId, status: SCHEDULED)
            API->>DB: Process Payment (record transaction_id and status: SUCCESSFUL)
            API->>DB: COMMIT TRANSACTION
            DB-->>API: Transaction Committed Successfully
            
            API->>Redis: Update Idempotency Key (status: DONE, body: response)
            API->>Worker: Enqueue Background Email Job & PDF Generation
            API-->>Patient: 201 Created (Booking confirmation & Consultation ID)
        end
    end
```

---

## 3. Database Entity Relationship Diagram (ERD)

Below is the database structure defined in PostgreSQL via Prisma.

```mermaid
erDiagram
    users ||--o| profiles : "has one"
    users ||--o| doctors : "is a"
    users ||--o{ audit_logs : "creates"
    users ||--o{ consultations : "schedules (Patient)"
    users ||--o{ payments : "makes"
    users ||--o{ idempotency_keys : "owns"
    
    doctors ||--o{ availability_slots : "schedules slots"
    doctors ||--o{ consultations : "attends"
    
    availability_slots ||--o| consultations : "booked for"
    
    consultations ||--o| prescriptions : "details"
    consultations ||--o| payments : "settled by"
    
    users {
        uuid id PK
        string email UK
        string passwordHash
        enum role
        boolean mfaEnabled
        string mfaSecret
        datetime createdAt
        datetime updatedAt
    }

    profiles {
        uuid id PK
        uuid userId FK
        string fullName "Encrypted"
        string phone "Encrypted"
        string address "Encrypted"
        string dateOfBirth "Encrypted"
        string gender "Encrypted"
    }

    doctors {
        uuid id PK
        uuid userId FK
        string specialization
        string_array qualifications
        float rating
        string bio
    }

    availability_slots {
        uuid id PK
        uuid doctorId FK
        datetime startTime
        datetime endTime
        enum status
        int version "Optimistic Locking"
    }

    consultations {
        uuid id PK
        uuid patientId FK
        uuid doctorId FK
        uuid slotId FK "Unique"
        enum status
    }

    prescriptions {
        uuid id PK
        uuid consultationId FK "Unique"
        string medicineDetails "Encrypted JSON"
        string dosageInstructions "Encrypted"
        string notes "Encrypted"
        string signedPdfUrl
    }

    payments {
        uuid id PK
        uuid consultationId FK "Unique"
        uuid userId FK
        float amount
        enum status
        string transactionId UK
        string idempotencyKey UK
    }
    
    audit_logs {
        uuid id PK
        uuid userId FK
        string action
        string details
        string ipAddress
        string userAgent
        datetime timestamp
    }

    idempotency_keys {
        string key PK
        uuid userId FK
        int responseStatus
        string responseBody
        datetime createdAt
    }
```

---

## 4. Scaling & Performance Strategy

### PostgreSQL Data Partitioning & Sharding
To comfortably scale to **100k daily consultations** and keep historic data readable under 200ms:
1. **Range Partitioning on `consultations`**:
   - The `consultations` table will be partitioned by range based on `createdAt` (monthly partitions).
   - Queries for recent consultations will target the active partition, avoiding full-table scans.
   - Older partitions (e.g., historical medical records older than 1 year) are compressed or archived to cold storage (e.g., AWS S3 with Athena query interface).
2. **List Partitioning on `audit_logs`**:
   - Partitioned by year and month. Since audits are append-only and highly voluminous, this ensures query performance for compliance checks remains constant.

### Caching Strategy (Redis)
To hit **p95 reads < 200ms**:
1. **Cache-Aside Pattern for Doctor Profiles & Availability**:
   - Cache results for `GET /doctors` and `GET /doctors/:id/slots` in Redis with a 5-minute TTL.
   - When a slot is booked, invalidation triggers for that doctor's availability cache key (`doctor:slots:${doctorId}`).
2. **Session & Rate-Limit Caching**:
   - Store active user sessions and API rate-limiting buckets in Redis.
   - Rate limiters allow up to 100 requests per minute for authenticated endpoints, and 10 requests per minute for authentication endpoints.

### Concurrency Handling & Double-Booking Prevention
1. **Database Row Locks (`SELECT FOR UPDATE`)**:
   - When booking a slot, the system locks the target `AvailabilitySlot` record.
   - This prevents race conditions where two simultaneous API calls attempt to reserve the same slot.
2. **Optimistic Version Verification**:
   - Each `AvailabilitySlot` has a `version` column.
   - On updates, we assert: `UPDATE availability_slots SET status = 'BOOKED', version = version + 1 WHERE id = :id AND version = :version AND status = 'AVAILABLE'`.
   - If 0 rows are updated, the transaction throws a concurrency error, forcing a safe rollback.

---

## 5. Transaction Management & Saga Patterns

When a consultation is created, multiple services are coordinated: Slot Allocation, Consultation Record creation, Payment Processing, and Background Notification.

1. **Local Database Transaction**:
   - Because our database tables share a single relational PostgreSQL instance, we use **Strict ACID Transactions** with a `Read Committed` or `Serializable` isolation level depending on the route.
   - Both the slot update, consultation entry, and payment logging occur inside the same transaction block. If any step fails, everything rollbacks immediately.
2. **Distributed Coordination (Saga Pattern)**:
   - For long-term processes involving external systems (e.g., locking the slot -> calling Stripe -> generating PDF -> sending SMS), we implement an **Orchestrator-Based Saga** using BullMQ:
     - **Step 1 (Local)**: Lock Slot & Create Consultation in PENDING_PAYMENT state.
     - **Step 2 (External)**: Call payment gateway.
     - **Compensating Action on Payment Failure**: If the payment gateway fails or times out, the Orchestrator initiates a fallback job to set the Slot status back to `AVAILABLE` and mark the Consultation as `CANCELLED`.
     - **Step 3 (Local)**: Settle Consultation status to `SCHEDULED` once payment returns successful.

---

## 6. Backup & Disaster Recovery (DR) Strategy

To meet the **99.95% availability** SLA:
1. **Database Backups**:
   - **Continuous WAL Archiving**: We use PGBackRest or AWS Aurora Backtrack for Point-In-Time Recovery (PITR) up to the second.
   - **Daily Automated Snapshots**: Retained for 35 days, encrypted using KMS.
   - **Weekly Offsite Backups**: Copied to an isolated AWS region to protect against regional failures.
2. **Multi-Region Failover**:
   - Primary database operates in an Active-Passive Multi-AZ setup with synchronous replication.
   - If the primary zone fails, the load balancer routes traffic to the standby instance with failover detection in < 30 seconds.
3. **Recovery Objectives**:
   - **RTO (Recovery Time Objective)**: < 15 minutes.
   - **RPO (Recovery Point Objective)**: < 10 seconds (due to continuous replication and write-ahead logs).
