# Unified Dental Platform (Lab + Clinic)

[![TypeScript](https://img.shields.io/badge/Language-TypeScript-blue.svg)](https://www.typescriptlang.org/)
[![NestJS](https://img.shields.io/badge/Backend-NestJS-red.svg)](https://nestjs.com/)
[![React](https://img.shields.io/badge/Frontend-React_TypeScript-blue.svg)](https://react.dev/)
[![Prisma](https://img.shields.io/badge/ORM-Prisma-darkblue.svg)](https://www.prisma.io/)
[![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL-336791.svg)](https://www.postgresql.org/)
[![Socket.IO](https://img.shields.io/badge/RealTime-Socket.IO-black.svg)](https://socket.io/)
[![BullMQ](https://img.shields.io/badge/Queues-BullMQ-orange.svg)](https://bullmq.io/)

A modern, **multi-tenant Dental Healthcare SaaS Platform** designed to power independent and unified operations for **Dental Clinics** and **Dental Laboratories**.

---

## 📖 Table of Contents

- [Overview](#-overview)
- [Core Architecture](#-core-architecture)
- [Technology Stack](#-technology-stack)
- [Phased Implementation Roadmap](#-phased-implementation-roadmap)
- [Project Directory Structure](#-project-directory-structure)
- [Getting Started](#-getting-started)
  - [Prerequisites](#prerequisites)
  - [Environment Configuration](#environment-configuration)
  - [Installation & Setup](#installation--setup)
  - [Running the Application](#running-the-application)
- [Development & Agent Rules](#-development--agent-rules)
- [Documentation References](#-documentation-references)

---

## 🌟 Overview

The platform is designed to operate as a single unified SaaS application where each tenant can independently subscribe to and run:
1. **Clinic Only**: Multi-specialization architecture (defaulting to Dental Clinic) with configurable menu selection across modular Clinic menus (`Finance`, `Reminder`, `Inventory`, `Expense`, `Users`, `Patient`, `Appointment`, `Income`, `Medicine`, `Labs`, `Dental Configuration`), while core `Dashboard` and `Branch Management` remain available by default.
2. **Lab Only**: Work orders, prosthesis configurations, process workflows, verifications (internal/external), QR tracking, and deliveries.
3. **Clinic + Lab**: Seamless cross-module workflows (e.g., Clinic Doctor orders lab work directly into Lab module).
4. **Future Modules**: Extensible for future modules (e.g., Radiology) without re-architecting the core.

---

## 🏛 Core & High-Level System Architecture

> 📄 **Detailed Specification**: See [docs/ARCHITECTURE.md](file:///d:/Projects/unified_dental/docs/ARCHITECTURE.md) for the complete architectural specification.  
> 📊 **Visual Flow Diagrams**:
> - **Interactive HTML Flow Diagram**: [docs/process-flow-diagram.html](file:///d:/Projects/unified_dental/docs/process-flow-diagram.html)
> - **Vector Architecture SVG**: [docs/process-flow-diagram.svg](file:///d:/Projects/unified_dental/docs/process-flow-diagram.svg)

```
┌─────────────────────────────────────────────────────────────────────────────────────────────┐
│                                   GLOBAL PLATFORM ADMIN                                     │
│  - System Super Admin          - Global Module Catalog        - Plan & Capacity Enforcement │
│  - Multi-Tenant Provisioning   - Global Audit Trail           - Global Subscription Engine  │
└──────────────────────────────────────────────┬──────────────────────────────────────────────┘
                                               │ Provisions & Governs
                                               ▼
┌─────────────────────────────────────────────────────────────────────────────────────────────┐
│                           TENANT / ORGANIZATION BOUNDARY                                    │
│   Subdomain Scope: {tenant-slug}.app.example.com  |  Tenant Admin  |  Shared Organization DB│
├─────────────────────────────────────────────────────────────────────────────────────────────┤
│                                  CORE OPERATIONS                                            │
│   • Dashboard (`/`)      • Branch (`/branches`)  • Settings (`/settings`)                   │
│   • Finance (`/finance`) • Reminder (`/reminders`) • Inventory (`/inventory`) • Expenses (`/expenses`) │
├──────────────────────────────────────────────┬──────────────────────────────────────────────┤
│                                              │                                              │
│                     ▼                        │                       ▼                      │
│   ┌────────────────────────────────────┐     │     ┌────────────────────────────────────┐   │
│   │         DENTAL LAB MODULE          │     │     │        DENTAL CLINIC MODULE        │   │
│   ├────────────────────────────────────┤     │     ├────────────────────────────────────┤   │
│   │ • Lab Branches (Milling, Finish)   │     │     │ • Clinic Branches (Main, Outpost)  │   │
│   │ • Scoped Roles:                    │     │     │ • Scoped Roles:                    │   │
│   │   - Lab Manager                    │     │     │   - Clinic Admin                   │   │
│   │   - Master Technician              │     │     │   - Dentist / Doctor               │   │
│   │   - Lab Technician                 │     │     │   - Dental Assistant               │   │
│   │   - QC Inspector (Verification)    │     │     │   - Receptionist / Front Desk      │   │
│   │   - Delivery Courier               │     │     │   - Billing Specialist             │   │
│   │ • Menus & Pipelines:               │     │     │ • Menus & Pipelines:               │   │
│   │   - Users (Admin, Tech, Doctors)   │     │     │   - Users (Admin, Staff, Doctors)  │   │
│   │   - Work Orders (`/lab/work-orders`)│    │     │   - Patient (`/clinic/patients`)   │   │
│   │   - Prosthesis (`/lab/prosthesis`) │     │     │   - Appointment (`/clinic/appointments`) │
│   │   - Process (`/lab/processes`)     │     │     │   - Income (`/clinic/income`)      │   │
│   │   - Process Areas (`/lab/areas`)   │     │     └────────────────────────────────────┘   │
│   │   - Whatsapp Template (`/lab/wa`)  │                                                    │
│   └─────────────────┬──────────────────┘                                                    │
│                     │                                                                       │
│                     └───────────────► ⟷ CROSS-MODULE BRIDGE ⟷ ◄────────────────────────────┘
│                                       (Clinic → Lab Orders, Shared Patients,
│                                        Live QC Status, Unified Invoicing)
└─────────────────────────────────────────────────────────────────────────────────────────────┘
```

### 1. Multi-Tenant Subdomain Isolation
Each tenant is isolated and accessed via its unique subdomain:
```text
smile-dental.app.example.com  -->  Tenant: "smile-dental"
precision-lab.app.example.com -->  Tenant: "precision-lab"
```
- **Platform Super Admin Single Sign-On (SSO)**: Super Admins can click **"Open Portal"** on any tenant in `/tenants` to seamlessly enter the tenant's isolated subdomain and land as a **Tenant Administrator** without entering credentials. The flow uses a short-lived (60s), single-use cryptographic exchange ticket (`POST /api/auth/portal-token` → `POST /api/auth/exchange-portal-token`), logs full audit trails, and provides a top-bar banner to exit back to the platform admin anytime.

### 2. Sibling Module Independence
Modules are independent siblings sharing a common core:
- A tenant can operate in **Lab-Only Mode**, **Clinic-Only Mode**, or **Combined Clinic + Lab Mode**.
- Zero database-level foreign key locks exist between sibling modules; cross-module communication uses **Application Contracts** and **Domain Events**.

### 3. Native Authentication & Granular RBAC
- **Native NestJS Auth**: Passport.js + JWT + bcrypt (no third-party cloud auth lock-in).
- **Permission-Driven RBAC**: Enforces granular permissions (e.g. `can('work_order.create')`) alongside attribute-based authorization (e.g. Doctor `is_owner`).
- **Server-Enforced**: Subdomain context, tenant, branch, module entitlement, and permissions are validated server-side for every API endpoint.

### 4. Single-Expand Accordion & Tree-Line Navigation Standard
- **Core Operations**: `Dashboard`, `Branch`, `Settings`, `Finance`, `Reminder`, `Inventory`, `Expense`.
- **Dental Lab**: `Users` (`Lab Admin`, `Technician`, `Doctors`), `Clinics`, `Odontogram`, `Work Orders`, `Prosthesis type`, `Process`, `Process Areas`, `Whatsapp Template`.
- **Dental Clinic**: `Users` (`Admin`, `Staff`, `Doctors`), `Patient`, `Appointment`, `Income`, `Dental Configuration` (`Specialization`, `Services`, `Payment Methods`, `WhatsApp Template`).
- Strict route-based active group expansion, single-group expansion enforcement, and visual tree-line indentation hierarchy.

---

## 🛠 Technology Stack

| Component | Technology | Description |
|---|---|---|
| **Backend** | NestJS | Modular Node.js framework with TypeScript |
| **Frontend** | React (TypeScript) | SPA monolith bundled & served directly via NestJS |
| **Database** | PostgreSQL | Relational database (Hostinger VPS) |
| **ORM** | Prisma | Type-safe query builder and database migrations |
| **Authentication** | Native NestJS | Passport.js, JWT tokens & bcrypt password hashing |
| **Real-time** | Socket.IO | Real-time events, status updates, and notifications |
| **Queue / Workers** | BullMQ + Redis | Background job processing (Hostinger Redis) |
| **Mail Service** | Nodemailer / `@nestjs-modules/mailer` | Transactional email engine with BullMQ async delivery |
| **File Storage** | In-App / Local FS | Secure local storage with metadata and access control |
| **SSL** | Let's Encrypt | Wildcard SSL for `*.app.example.com` |
| **i18n** | nestjs-i18n & react-i18next | Multi-language support (English & Spanish) |

---

## 🗺 Phased Implementation Roadmap

Development is organized into **5 sequential phases** (detailed in [project_scope.md](file:///d:/Projects/unified_dental/project_scope.md)):

| Phase | Description | Status |
|---|---|---|
| **Phase 1** | **Shared Core, Platform Foundation & i18n**<br>• Tenancy (subdomains) & Branch management<br>• **Single-Expand Accordion Sidebar Navigation**: Dedicated collapsible accordion groups for Core Operations (`Dashboard`, `Branch`, `Settings`, `Finance`, `Reminder`, `Inventory`, `Expense`) and Dental Lab (`Users` -> `Lab Admin`, `Technician`, `Doctors`, `Prosthesis type`, `Process`, `Process Areas`, `Whatsapp Template`), with single-group expansion enforcement and default core expansion on page load<br>• **Timezone & Regional Localization Foundation**: Process-level UTC normalization (`process.env.TZ = 'UTC'`), native timezone conversion utilities (`timezone.util.ts`), calendar-date off-by-one day shift prevention (`parseCalendarDate` & `normalizeCalendarDate`), and default localization for Mexican client dental operations (`America/Mexico_City`, `MXN`)<br>• **Tenant Settings & Branding (`/settings`)**: Dedicated organization profile, custom branding/logo upload with drag-and-drop, and Regional & Localization preferences (Timezone, Currency, Date Format) with dynamic live preview and instant synchronization<br>• **Role-Restricted Navigation**: Branches (`/branches`) and Tenant Settings (`/settings`) menus are strictly restricted to the Tenant Admin role (hidden and protected from Super Admin platform mode and standard user roles)<br>• **Dynamic System Modules Management (`/modules`)**: Create, Edit, Delete, and Toggle status without hardcoded seeds<br>• **Comprehensive Subscription Plans & Pricing Model (`/plans`)**: Configurable mandatory pricing (`price`), module count (`moduleCount`), tenant-level branch count (`branchCount`), member count excluding tenant admin (`memberCount`), and upload file size limit (`maxUploadFileSizeMb`)<br>• **Tenant-Plan-Module, Pricing & Date Management (`/tenants`)**: Selecting a plan automatically displays capacity limits & price, enables bounded module selection, supports custom price overrides per tenant, and requires mandatory Subscription Start Date (auto-populated with today's date) and End Date<br>• **Limit Enforcement**: Server-side validation for branch creation, user creation/invitation (excluding tenant admin), file uploads, and module activation<br>• Native Auth (JWT, Passport.js, bcrypt)<br>• RBAC & Permission system<br>• Mail Service (SMTP, BullMQ async queue, templates)<br>• Audit logging, In-App file uploads, Notifications<br>• **Bilingual i18n Foundation (EN/ES)** with Header Language Switcher<br>• **Cross-Module Expense Management & Subcategory Amount Tracking (`/expenses`)**: Cross-cutting Core Operation for Clinic and Lab modules. Features hierarchical Category and Subcategory management, dedicated separate columns in the expense table for **Category** and **Subcategory** with styled badges, independent Category ("All Categories" default) and Subcategory ("All Subcategories" default) filtering, universal Date Range filter preset to **ALL** by default for complete historical visibility, expandable accordion drill-down in Categories tab with real-time financial tracking per category and subcategory, cascading Subcategory selection in Add/Edit Expense popup modal, and View Expense details modal.<br>• **Dark / Light / System Theme Engine**: Persistent theme switcher with CSS variables across all layout, header, auth, and data management views<br>• Monolith layout (NestJS serving React SPA) | 🟢 **Completed** |
| **Phase 2** | **Lab Module (Bilingual EN/ES)**<br>• **Lab Admin Process Flow & User Management (`/lab/users/admin`)**: Dedicated administration screen for Dental Lab managers and supervisors. Restricted to Tenant Administrators for creation and branch assignments; enforces branch prerequisite; screenshot-accurate Create Admin modal with First Name, Last Name, Email, Country Code + Phone, Branch selection via `<SearchableSelect />`, and Default Lab Admin flag; dispatches localized welcome email with a 24-hour single-use reset password link. **Mandatory Branch Default Admin**: Guarantees every branch maintains a default administrator (the first admin created for a branch is automatically assigned as default, legacy branches auto-resolve and persist their earliest admin, and admin deletions auto-promote the next available active admin).<br>• **Lab Technicians Management (`/lab/users/technicians`)**: Lab Admin scoped creation/editing of technicians within their assigned branch, with Tenant Admin-only deletion authority.<br>• **Doctors & Groups Management (`/lab/users/doctors` & `/lab/doctors`)**: Comprehensive management of prescribing client doctors, dental clinics, and custom doctor lists for the Dental Lab. Strictly enforces that **Lab Administrators only** can create doctors (auto-assigned to their designated branch) while Tenant Administrators have exclusive deletion authority. Supports distinct **Doctor Types** with visual badges (**Local** for internal doctors created via lab UI; **Integrated** for future API-synced clinics). Includes an interactive **Doctor Groups & Lists** tab (`DoctorList` / `DoctorListMember`) for organizing doctors into specialized tiers with integrated doctor multi-selection, live search filtering, and member management directly inside the group creation and editing dialogs. Features an **Export CSV** action downloading filtered doctors with the 6 core details (Doctor Name, Clinic / Practice, Email, Phone, Specialization, Address) with language-sensitive column headers.<br>• **Process Areas Management (`/lab/process-areas`)**: Lab departments and workstations (e.g. CAD/CAM, Ceramics, Milling). Branch-scoped for Lab Admin, organizational oversight for Tenant Admin; deletion protected against active processes.<br>• **Processes Management (`/lab/processes`)**: Granular manufacturing and verification steps (Production, Internal Verification, External Verification). Dynamic technician or doctor reviewer assignments; deletion protected against active recipes.<br>• **Prosthesis Types & Workflow Recipe Builder (`/lab/prosthesis-types`)**: Dental appliance catalog with sequential manufacturing workflow recipes, interactive step builder, dedicated reorder modal (`/reorder`), base catalog pricing, and multi-currency formatting.<br>• **Work Orders & Process Assignment Flow (`/lab/work-orders`)**: Core dental lab work order creation and process tracking pipeline. Strictly enforces **Lab Admin only** creation (`canCreate = isLabAdmin`) while Tenant Admins and Super Admins retain read/delete authority. Features a pixel-accurate 3-tab creation modal: **Tab 1: Order Details** (Doctor\*, Patient, collision-resistant branch folio number preview e.g. `CRIMA0145`, File, Box, UTC-noon normalized Delivery Date, Prosthesis Type\*, Specification\*, Color\* default "A1", Initial Notes) with strict validation guarding navigation to subsequent tabs; **Tab 2: Process Steps** with auto-loaded recipe sequence, dynamic reordering ($\uparrow$/$\downarrow$), step removal, inline `+ Add Process` row with automatic Doctor assignee detection for `EXTERNAL_VERIFICATION` steps; **Tab 3: Payments** (Total quote, initial payment, reference tags). Supports dual save modes: **Save** (status `CREATED`) and **Save & Assign** (status `ASSIGNED` with in-app notification to Step 1 technician).<br>• **Work Orders List & Comprehensive Management Experience (`/lab/work-orders`)**: 9 dedicated columns in order (**Folio, Patient, Doctor, Color, Status, Quoted Price, Created By, Created At, Actions**); **View Modal** (`ViewWorkOrderModal`) with comprehensive Order Details, Workflow Process Step Timeline, and Interactive Notes & History; **Edit Work Order Overhaul** (`EditWorkOrderModal`) featuring screenshot-accurate 3-tab architecture (**Tab 1: Order Details** with integrated collapsible **Notes & History Accordion** and instant note posting; **Tab 2: Process Steps** showing real-time step statuses, dynamic step adding, and strict lifecycle protection locking technician assignments and step deletion once a process has started; **Tab 3: Payments** with live balance calculation and reference chips; **Conditional Action Buttons** providing both "Save" and "Save & Assign" when status is `CREATED`, or "Save Changes" only when in progress); **Role-Based Notes Management**: Admins can edit and delete all notes, while Technicians can only edit and delete notes they authored (with view-only access for admin-created notes), backed by full server-side permission verification, inline text editors, and confirmation modals; centralized `<Pagination />` with dynamic page sizes `[10, 25, 50, 100]` and localized range summaries.<br>• **Technician Requested Orders Page (`/lab/work-orders/requested`)**: Dedicated requested orders workbench for dental lab technicians. Allows technicians to submit new work orders with strict business constraints: **Simple General Details Form Only** (`TechnicianCreateWorkOrderModal`) containing Doctor, Patient, File No., Box No., normalized Delivery Date, Prosthesis Type, Specification, Color, and Notes, with complete exclusion of payment fields and process step editors; **Automated Recipe Step Generation**: Backend auto-populates standard process steps directly from the selected Prosthesis Type recipe (`ProsthesisTypeProcess` joined with `Process`); **Enforced Status `CREATED` & Zero Payment**: Request enters the system with status `CREATED` and zero payment/quotes; **In-App Admin Notification**: Automatically notifies branch Lab Administrators of the new technician request for review and assignment; **Self-Requested Order Isolation**: The Requested Orders table strictly filters and displays only orders requested by the authenticated technician (`createdById === actor.id`), with clean live search, status filtering, and view details inspection (`ViewWorkOrderModal`).<br>• **Technician Portal & Active Workbench (`/` & `/lab/work-orders/my`)**: Dedicated workflow workbench for dental lab technicians. Includes **Technician Dashboard** (`/`) featuring 4 KPI metric cards (**Pending Steps, Active Steps, Paused Steps, Completed Today**) and live **My Work Queue** with instant real-time WebSocket synchronization (`work_order:created`, `work_order:assigned`) when lab admins create/assign orders, readiness status (`Ready to Start`, `In Progress`, `Paused`, `Waiting Previous Step`), current step display, and direct "Start Process" action; **My Work Orders Card Grid** (`/lab/work-orders/my`) with live search, status tabs, and strict **payment data redaction** (zero financial information displayed to technicians); **Work Order Details Modal** with **General Information Tab** (read-only dental specifications, collapsible notes history accordion, and technician note submission), **Process & Audit Tab** with interactive **Process Timing Control Panel** (live second-precision timer, Start, Pause, Resume, Complete actions), screenshot-accurate **Workflow Stepper Sequence** with continuous vertical connector line connecting step nodes (`( 1 )`, `( 🔒 )`, `( ✓ )`), accurate Work Order current process highlighting, and technician-filtered **Process Activity & Audit Log** timeline (displaying only the current technician's actions); **Automated Sequential Handoff**: Completing a step automatically triggers an in-app & socket notification to the next technician and unlocks their step.<br>• **Lab Admin Dashboard & Verification/Rework Suite (`/`)**: Comprehensive command center for Dental Lab administrators. Features 4 live KPI metric cards (**Active Orders, Pending Verifications, Pending Tech Steps, Completed Today**) positioned at the top; **Unified Tabbed Console**: Modern pill switcher toggling between **`My Production Tasks`** (steps assigned directly to the admin with real-time timers, Start/Pause/Resume/Complete actions, and sequence-locking indicators) and **`Verification Alerts`** (pending internal/external QC checks with quick evaluation triggers), displaying the top 3 records by default with an interactive **"Show All (N)" / "Show Less"** expander; **Dual-Surface Process Execution**: Admins can operate manufacturing process steps both directly from the dashboard and inside the Work Order Detail modal (`Processes & Audit` tab); **Rearchitected External Verification Process Flow**: When preceding step completes, Work Order enters `EXTERNAL_VERIFICATION` status while the process step automatically transitions from `NOT_STARTED` to `IN_PROGRESS` for **Local Doctors**, logs a time audit in `ProcessActivityLog` and `AuditLog`, dispatches an in-app notification to the Branch Default Admin, and strictly restricts the **End Verification** action (`evaluateVerification`) to the Branch Default Admin; **Verify Work Order Modal** displaying doctor details and offering 3 distinct outcomes: **Approve (Success)**, **Flag (Repetition Needed)**, and **Flag (Rework Needed)**; **Real-Time Active Monitoring Header** with animated pulse badge reflecting live WebSocket connectivity.<br>• **Dedicated Work Order Chat & Real-Time Collaboration (`ViewWorkOrderModal` Chat Tab)**: Real-time discussion feed connecting Lab Administrators, assigned Technicians, and Integrated Doctors (excluding local doctors who lack portal access) for each Work Order. Features screenshot-accurate header with participant counter, interactive avatar pill stack, collapsible **Hide / Show Members** directory with colored avatar badges, role subtitles (`Administrator • Main Branch`, `Technician • Main Branch`), and `(You)` tags. Includes empty state illustrations, auto-scrolling message stream, and clean input form with enter-to-send; **Bidirectional Unread Indicators & Notifications (Vice-Versa)**: When a Lab Admin sends a message, assigned technicians receive in-app notifications in the top bar and live unread badges/dots on their work order cards in `/lab/work-orders/my` (replacing the previous notes icon beside the QR icon); vice-versa, when a technician sends a message, Lab Administrators receive top-bar in-app notifications and live unread badge counters on the dedicated Chat icon button (`<MessageSquare />`) in the Actions column of `/lab/work-orders`; opening the chat modal instantly clears unread indicators for that user.<br>• **Finance Module & Financial Analytics (`/finance`)**: Comprehensive multi-tab financial command center for **Tenant Administrators** and **Lab Administrators**. Features role-adaptive views: **Tenant Admin ("All Branches" Mode)** provides aggregated KPIs (*Total Revenue*, *Total Collected*, *Outstanding*, *Collection %*, *Pending Payments*), interactive SVG multi-line revenue vs collections trend chart, SVG Revenue by Branch bar chart, SVG Collections vs Outstanding grouped bar chart, interactive SVG Payment Status Distribution donut chart, and a side-by-side **Branch Financial Performance Table**; **Lab Admin Mode** is strictly scoped to the administrator's assigned branch with focused monthly trends and payment distribution. Includes **Tab 2: Doctor Balances** featuring accounts receivable tracking, live doctor/clinic search, pending balance filter toggle, status badges, calculated **Subtotal Row**, and a comprehensive **Doctor Orders Modal (`ViewOrders`)** with 3-metric banner and instant **"Mark as Paid"** quick settlement action (`POST /finance/orders/:orderId/mark-as-paid`); and **Tab 3: Doctor Lists** with group-level financial aggregation, **Subtotal Row**, and an interactive **Doctor List Breakdown Modal (`ViewBreakdown`)** enabling nested drill-down into individual doctor order histories. Complete bilingual EN/ES support and Light/Dark theme compliance.<br>• QR Public Tracking & Deliveries (Phase 2.3) | 🟡 *In Progress* |
| **Phase 3** | **Clinic Module (Bilingual EN/ES)**<br>• **Clinic Specialization Architecture (`/modules` Sub-Tab 2 & `/clinic-types`)**: Extensible specialization profiles (defaulting to Dental Clinic) with configurable menu selection across modular Clinic menus (`Finance`, `Reminder`, `Inventory`, `Expense`, `Users`, `Patient`, `Appointment`, `Income`, `Dental Configuration`); base `Dashboard` & `Branch Management` available by default to every tenant owner; dynamic sidebar displaying only configured menus via `hasClinicFeature`; server-side URL route protection (`FeatureProtectedRoute`); compact and description-free configurable menus catalog grid; and dual-layer cascade deletion guards preventing deletion of default or tenant-assigned profiles.<br>• **Tenant Clinic Type Provisioning (`/tenants`)**: Selecting the `CLINIC` module allows selecting a Clinic Specialization profile counting as 1 module slot against subscription plan quota.<br>• **Clinic User Hierarchy & Doctor Management (`/clinic/users/admin`, `/clinic/users/staff`, `/clinic/users/doctors`)**: Scoped administration for Clinic Admins, Staff, and Doctors under branch-level isolation, default branch admin guarantees, and role-based access rules. Includes a dedicated **Export CSV** action on the Doctors directory to export doctor profiles with the 6 core details (Doctor Name, Clinic / Practice, Email, Phone, Specialization, Address) with language-sensitive column headers.<br>• **Dental Configuration Services & Doctor Count Tracking (`/clinic/configurations/services`)**: Procedures and services catalog with base pricing, status management, and real-time **Doctor Count** column dynamically calculating and displaying attending doctors assigned to each procedure via doctor profile configurations.<br>• **Clinic Payment Methods & Type Classification (`/clinic/configurations/payment-methods`)**: Branch-scoped payment options with **Type** classification (**Income**, **Expense**, and **Both**). Integrated into operational expenses (`/expenses`) to display strictly payment methods configured as `Expense` or `Both`, and pre-wired for upcoming Income module filtering.<br>• **Patient Management & Electronic Health Records (`/clinic/patients`)**: Comprehensive patient registry featuring a **Zero-Scroll Tabbed Registration Modal** (**Personal**, **Contact**, **Medical**) preventing vertical popup scrolling across viewports; real-time age calculation; live BMI calculator with categorization pills; compact `90px` country code selector (default `+52` Mexico); high-visibility medical alert badges for critical allergies; guardian/emergency contacts; referral sources; fast slide-over profile drawer; status filtering; and mobile-responsive stacked card views.<br>• **Patient Clinical Actions & Add Note Workflow (`AddPatientNoteModal`)**: Dedicated clinical action in the Patient List allowing doctors and staff to quickly record patient progress notes featuring a **Responsive Dual-Pane Architecture** (side-by-side note form and real-time clinical notes timeline on desktop/tablet, and segmented switcher `[New Note]` | `[Existing Notes]` on mobile); live search filtering; "Copy to Note" quick reference quoting; and pagination compliance per Rule 11; automatically logs creator identity and audit timestamp (`createdAt`, `createdById`).<br>• **Patient-Wise Clinical History Timeline (`PatientClinicalHistoryModal`)**: Dedicated clinical history dialog accessible via the Clinical Actions column and patient profile view, presenting chronological patient notes, note date badges, topic tags, author details, exact audit timestamps, in-modal keyword search, embedded quick `+ Add Note` button, clean and simplified header displaying essential patient information without clutter, direct **"View Odontogram"** header navigation, and conditional **"Treatment Plan"** header action when treatments exist on the odontogram.<br>• **Patient Treatment Plan & Quadrant Summary (`/clinic/patients/:patientId/treatment-plan`)**: Dedicated treatment plan view displaying essential patient demographics and contact details, header quick actions (**📝 Add Note** opening the unified patient note modal with existing history, and **🦷 View Odontogram**), alongside a **Collapsible Treatments Summary (by Quadrant)** (collapsed by default with procedure counter badge, title, and expand/collapse trigger) housing an **Interactive 4-Quadrant Anatomical Dental Chart** (real-time procedure filter chips, Maxilla/Mandible spatial 2×2 cross, Posterior/Anterior zone partitions, tooth pills, surfaces, and status tracking), integrated with a comprehensive **Proposed Treatment Plan Workbench** (visit group creation, native HTML5 multi-row selection & drag-and-drop treatment moving between visits, centralized `<SearchableSelect />` searchable dropdowns for Doctor and Service selection and header batch "Move to..." visit transfer, streamlined layout without redundant group column, non-overflowing responsive layout without horizontal scrollbars, repositioned Qty column before Unit Price (MXN), currency declaration in Unit Price header with numeric-only input cells, clean service name display with automatic ellipsis truncation, aggregated teeth quantities per quadrant/zone, doctor selection with dynamic assigned services filtering, auto-populated unit prices and subtotal calculations, direct appointment scheduling modal, sticky Grand Total calculation, and full PostgreSQL JSONB persistence).<br>• **Patient Odontogram & Treatment Planning (`/clinic/patients/:patientId/odontogram`)**: Interactive 2D dental chart engine featuring concentric circular teeth with curved arc sectors, center Occlusal circles, and Apical capsule bars; dual dedicated tabs (**Diagnostics** & **Treatment**); dynamically loaded diagnostic and treatment catalogs from Odontogram Settings with custom color coding and whole-tooth badges; dedicated **Treatment Quadrant View** partitioned into **ZONA POSTERIOR** and **ZONA ANTERIOR** across quadrants Q1–Q4 with live tooth selection synchronization; patient-scoped dentition model switching (`Adult 32`, `Child 20`, `Complete 52`) with zero config mutation; top & bottom persistent **Save** triggers with atomic batch saving and full state restoration on revisit; and direct navigation from the Patient List via the dedicated **Clinical Action** tooth icon column.<br>• **Clinic Appointments & Unified Date Range Filtering (`/clinic/appointments`)**: Comprehensive appointment scheduling and calendar management standardizing on the application-wide `<DateRangePicker />` component with preset **ALL** default, auto-aligning non-overflowing popover, quick presets, and custom From/To range picker; doctor working hours; and appointment status workflows.<br>• **Medicine Catalog & Patient Prescriptions (`/clinic/medicines` & `/clinic/patients`)**: Clinic-only Medicine catalog (`name`, `category`, `dosageForm`, `dosage`, `defaultFrequency`, `defaultDuration`, `instructions`, `description`) gated via configurable menu `medicines`; Clinical Actions prescription trigger on every patient row; dual-pane `AddPatientPrescriptionModal` with live **Previous Prescriptions** history, allergy & overlap alerts, and full medicine field visibility; printable Rx sheets; and **Recent Prescriptions** + **Prescriptions** tab in the Patient View Profile page (Clinic Admin: Create/View/Edit/Update; Tenant Admin: View/Delete).<br>• Appointment scheduling & Reminder emails<br>• Dental charts & Treatment plans<br>• Invoicing/Billing with PDF receipts<br>• Clinic Dashboard | 🟡 *In Progress* |
| **Phase 4** | **Cross-Module Integration**<br>• **Lab ↔ Clinic Branch Connections (`/lab/clinics` & `/clinic/labs`)**: Symmetric many-to-many Branch-to-Branch partnerships (`labBranchId ↔ clinicBranchId`) across both same-tenant and cross-tenant organizations via a decoupled Core `LabClinicConnection` bridge (`src/core/connections/`), unique `Branch.partnerCode` identifiers (`LAB-XXXXXX` / `CLN-XXXXXX`), strict `Lab Admin` & `Clinic Admin` role scoping, **Connect Now** vs **Save for Later** initiation modes, uniform `Initiate → Pending → Accept/Reject → Connected/Rejected` approval workflow with safe **Disconnect** & **Reconnect**, configurable Clinic menu (`clinic_labs`), and real-time in-app WebSocket notifications<br>• Shared patient linking<br>• Clinic → Lab Work Order workflow<br>• Doctor identity linking<br>• Cross-module notifications & unified dashboards | 🟡 *In Progress* |
| **Phase 5** | **Production Hardening & Observability**<br>• Security audit & penetration testing<br>• Performance tuning & indexing<br>• Logging, monitoring, and health checks<br>• Hostinger VPS deployment, Let's Encrypt Wildcard SSL & automated backups | ⚪ *Planned* |

> 📌 **Rule for Agents & Developers:** Whenever a phase or module is implemented, update the status and details in this section!

---

## 📁 Project Directory Structure

```text
unified_dental/
├── .agents/                    # Workspace agent rules & customization
│   └── rules/
│       └── agent-rules.md
├── src/                        # NestJS Backend source
│   ├── core/                   # Shared Core Infrastructure
│   │   ├── auth/               # Passport.js, JWT, bcrypt
│   │   ├── tenancy/            # Subdomain resolution & tenant context
│   │   ├── users/              # User management & tenant memberships
│   │   ├── rbac/               # Roles, permissions, guards, decorators
│   │   ├── branches/           # Multi-branch management
│   │   ├── audit/              # Audit logging service
│   │   ├── files/              # In-app file storage & metadata
│   │   ├── mail/               # Email engine (SMTP, templates, queues)
│   │   └── notifications/      # Event-driven notification engine
│   ├── modules/                # Independent Business Modules
│   │   ├── lab/                # Dental Lab Domain
│   │   └── clinic/             # Dental Clinic Domain
│   ├── shared/                 # Shared DTOs, utilities, constants
│   ├── app.module.ts
│   └── main.ts
├── client/                     # React (TypeScript) Frontend SPA
│   ├── src/
│   │   ├── core/               # Auth, layout, navigation, tenant context
│   │   ├── modules/
│   │   │   ├── lab/            # Lab UI views & components
│   │   │   └── clinic/         # Clinic UI views & components
│   │   └── shared/             # Reusable UI components & hooks
│   └── vite.config.ts
├── prisma/
│   ├── schema.prisma           # Prisma schema & database models
│   └── migrations/             # Version-controlled DB migrations
├── AGENTS.md                   # Strict Agent Guidelines
├── project_scope.md            # Comprehensive Phased Project Scope
├── instructions.md             # Master Architecture Specification
└── README.md                   # Main Project Readme & Run Guide
```

---

## 🚀 Getting Started

### Prerequisites
- **Node.js**: `v20.x` or higher
- **Package Manager**: `npm` or `pnpm`
- **PostgreSQL**: `v15` or higher
- **Redis**: `v7` or higher

### Environment Configuration
Create a `.env` file in the root directory (refer to `.env.example` once created):

```env
# Server
PORT=3000
NODE_ENV=development
BASE_DOMAIN=app.example.com

# Database (PostgreSQL)
DATABASE_URL="postgresql://user:password@localhost:5432/unified_dental?schema=public"

# Redis (BullMQ & Socket.IO)
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=

# JWT Secrets
JWT_SECRET=your_super_secret_access_key
JWT_REFRESH_SECRET=your_super_secret_refresh_key
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d

# File Storage
STORAGE_LOCAL_PATH=./uploads

# Mail / SMTP (Hostinger Mail or Custom SMTP)
# In development (NODE_ENV=development), emails are sent directly via SMTP without requiring local Redis.
# In production (NODE_ENV=production), emails are automatically enqueued via BullMQ with async workers & retries.
SMTP_HOST=smtp.hostinger.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=notifications@yourdomain.com
SMTP_PASSWORD=your_smtp_password
MAIL_FROM_NAME="Unified Dental Platform"
MAIL_FROM_ADDRESS=notifications@yourdomain.com
```

### Installation & Setup
```bash
# 1. Install root & backend dependencies
npm install

# 2. Run Prisma migrations & generate Prisma client
npx prisma migrate dev --name init
npx prisma generate

# 3. Seed initial roles & permissions
npm run seed
```

### Running the Application
```bash
# Development (with hot-reload)
npm run start:dev

# Build (Backend + Frontend Monolith)
npm run build

# Production Start
npm run start:prod
```

---

## ⚠️ Development & Agent Rules

1. **Mandatory Scope Check**: Before writing any code, always check [project_scope.md](file:///d:/Projects/unified_dental/project_scope.md) to confirm current phase boundaries, data models, and requirements.
2. **Phase-by-Phase Discipline**: Never jump ahead or build out-of-scope modules without explicit user confirmation.
3. **Update Documentation**: Whenever a new module or feature is implemented, you **MUST** update this [README.md](file:///d:/Projects/unified_dental/README.md) file to reflect current progress, usage instructions, and configuration.
4. **Tenant Isolation**: Never bypass tenant validation. Always resolve the tenant from the subdomain and JWT context.
5. **Sibling Independence**: Never couple Clinic and Lab code directly. Use domain events and application service interfaces.
6. **Mobile-First & Responsive UI**: All frontend components, pages, forms, tables, and dialogs in `client/` must be fully responsive across mobile (<640px, <768px), tablet, and desktop viewports. Mobile responsiveness is a primary requirement for all implementations.

---

## 📚 Documentation References

- [project_scope.md](file:///d:/Projects/unified_dental/project_scope.md) — Phased specifications, entity checklists, and decision records.
- [AGENTS.md](file:///d:/Projects/unified_dental/AGENTS.md) — Mandatory agent & developer compliance guidelines.
- [instructions.md](file:///d:/Projects/unified_dental/instructions.md) — Master architectural & domain design document (80 sections).
- [docs/README.md](file:///d:/Projects/unified_dental/docs/README.md) — Complete Documentation Hub across all roles and modules.
- [docs/lab-module/work-orders.md](file:///d:/Projects/unified_dental/docs/lab-module/work-orders.md) — Work orders lifecycle, QR code generation, download/print, public tracking, payment status tracking, and interactive delivery calendar.
- [docs/lab-module/processes.md](file:///d:/Projects/unified_dental/docs/lab-module/processes.md) — Process workflows, visual verification differentiation (Internal Amber / External Medical Teal vs clean Production baseline), and unified Role Identity System (Admins, Technicians, Doctors).
- [docs/lab-module/technician-portal.md](file:///d:/Projects/unified_dental/docs/lab-module/technician-portal.md) — Technician Portal & Work Order Detail Modal, live timers, stepper timeline verification badges, and role identification.
- [docs/lab-module/reminders.md](file:///d:/Projects/unified_dental/docs/lab-module/reminders.md) — Cross-module Lab & Clinic recurring reminders, real-time 2-hour and overdue in-app Socket.IO alerts (zero email dispatch), manual execution lifecycle (`Pending`, `In Progress`, `Completed`, `Cancelled`), `LOCAL` Lab Doctor proxy routing/completion, role-scoped dashboards/bell deep-linking, interactive calendar, and mobile-first responsive controls.
- [docs/lab-module/finance.md](file:///d:/Projects/unified_dental/docs/lab-module/finance.md) — Financial analytics, accounts receivable, doctor balances, and mobile-responsive stacked/one-by-one chart viewing.
- [docs/lab-module/payment-methods.md](file:///d:/Projects/unified_dental/docs/lab-module/payment-methods.md) — Branch payment methods management, work order payments integration, and responsive data table.
- [docs/lab-module/whatsapp-templates.md](file:///d:/Projects/unified_dental/docs/lab-module/whatsapp-templates.md) — WhatsApp notification templates, localized dynamic placeholders, and interactive preview.
- [docs/clinic-module/payment-methods.md](file:///d:/Projects\unified_dental/docs/clinic-module/payment-methods.md) — Dental Clinic branch payment methods configuration, Type classification (Income, Expense, Both), Expense and Income module filtering, and responsive data table.
- [docs/platform-admin/qr-inquiries.md](file:///d:/Projects/unified_dental/docs/platform-admin/qr-inquiries.md) — Platform Super Admin QR leads and inquiries management.
- [docs/clinic-module/user-management.md](file:///d:/Projects/unified_dental/docs/clinic-module/user-management.md) — Clinic User & Doctor Management: creation fields (name, email, phone, address, specialization searchable dropdown synced with clinic specializations, qualification degree replacing license number, streamlined doctor calendar color picker with circular preview swatch and direct hex code input, per-doctor services assignment with custom pricing while strictly preserving reference base prices, appointment calendar doctor color identification, and welcome email password setup flow).
- [docs/clinic-module/dental-configuration.md](file:///d:/Projects/unified_dental/docs/clinic-module/dental-configuration.md) — Dental Configuration (Specializations master, Services procedure catalog & pricing with real-time Doctor Count tracking, Payment Methods with Type classification, automated WhatsApp dynamic templates with View modals and live search, and Odontogram Settings with Default Arch Models, Treatments, and Diagnostics).
- [docs/clinic-module/patient-odontogram.md](file:///d:/Projects/unified_dental/docs/clinic-module/patient-odontogram.md) — Patient Odontogram & Treatment Planning (Interactive 2D dental chart, FDI adult/child/complete numbering, independent upper & lower cervical curved arcs, dark cyan portal hover tooltips, and complete bilingual localization).

- [docs/clinic-module/inventory.md](file:///d:/Projects/unified_dental/docs/clinic-module/inventory.md) — Inventory Stock Management & Audit History (Status auto-management for In Stock, Low Stock, and Out of Stock based on thresholds with Discontinued manual management; Add Stock button centralized exclusively in the Actions column; additive replenishment; unified View Inventory popup featuring dedicated Overview and Audit & Stock History tabs; card-based activity display; Field Changes & Details modal for granular before/after diffs; and compliant responsive pagination).
