# Varun Decorators ERP

The application includes a MySQL schema, JWT/RBAC authentication, the shared responsive staff layout, Customer Management, Event Booking Management, Packages and Services, Quotations/Invoices/Payments, Inventory and Purchase Management, Waste Management, Employee Management, Payroll, Task Management, Performance Management, the responsive customer-facing website, and Reports & Analytics.

## Requirements

- Node.js 18 or newer
- MySQL 8.0 or newer

## Database setup

Run these commands from the project root in PowerShell. For a fresh database:

```powershell
cmd /c "mysql -u root -p < backend\schema.sql"
```

For a database from the previous project version, back it up, apply `backend\migration_auth_roles.sql` once, then import `backend\schema.sql` to add the remaining module tables:

```powershell
cmd /c "mysql -u root -p < backend\migration_auth_roles.sql"
cmd /c "mysql -u root -p < backend\schema.sql"
```

For an existing database that already has the ERP modules, apply the 3D Design Studio migration once:

```powershell
cmd /c "mysql -u root -p < backend\migration_3d_studio.sql"
```

Apply the Stage & Decor Designs and customer photo upload migration for existing databases:

```powershell
cmd /c "mysql -u root -p < backend\migration_stage_decor_designs.sql"
```

If upgrading a database created during earlier ERP stages, run the task completion timestamp migration once after importing the schema:

```powershell
cmd /c "mysql -u root -p varun_erp < backend\migration_step4.sql"
```

Create the first Admin interactively (no demo accounts or sample business records are created):

```powershell
Set-Location backend
Copy-Item .env.example .env
npm install
npm run create-admin
```

Set MySQL credentials in `backend\.env` before creating the Admin. The command prompts for the Admin email and a password; the password must be at least 12 characters. Role records are system configuration required by authentication, not sample accounts.

To deliberately erase all application data while preserving the database schema and the first Admin account, run `npm run reset-db` from `backend`. The command requires typing `RESET` before it performs the deletion. Do not run this command against data you need to keep.

## Configure and run

In the backend directory, replace `JWT_SECRET` with a unique random value of at least 32 characters. Do not commit `.env` files.

Configure the frontend once:

```powershell
Set-Location ..\frontend
Copy-Item .env.example .env
npm install
```

Start each server in its own PowerShell terminal from the project root:

```powershell
Set-Location backend
npm start
```

```powershell
Set-Location frontend
npm run dev
```

The API listens on `http://localhost:5000`; open `http://localhost:5173` for the frontend.

## Module access

- Admin: all staff modules
- Manager: operational modules and Reports & Analytics, except Payroll
- Employee: Tasks, Performance, Payroll, and Packages
- Customer: no staff modules; the customer website is Step 5

## Implemented APIs

- `POST /api/auth/login`, `GET /api/auth/me`
- `/api/users` — admin-only user administration
- `/api/customers` — customer CRUD and search for authorized staff
- `/api/bookings` — booking management and venue/date conflict prevention
- `/api/packages` and `/api/packages/services` — catalogue management
- `/api/billing/quotations`, `/api/billing/invoices`, `/api/billing/payments`
- `/api/inventory/items`, `/api/inventory/suppliers`, `/api/inventory/purchase-orders`, `/api/inventory/movements`, and `/api/inventory/summary`
- `/api/waste/records` and `/api/waste/summary`
- `/api/employees` and `/api/employees/attendance` — employee profiles and attendance
- `/api/payroll` — monthly salary calculation, status, and employee self-service payslips
- `/api/tasks` — event task assignment and employee status updates
- `/api/performance` — task metrics and employee reviews
- `/api/reports` — date-filtered bookings, collected revenue, customer, event, and package analytics (Admin/Manager)
- `/api/public` — public packages, gallery, published reviews, booking/quotation requests, contact, consultations, and FAQ chatbot
- `/api/customer-portal` — customer-only account, appointment, and feedback APIs

Package and service images accept JPG, PNG, or WebP up to 5 MB and are served from `/uploads`.

Inventory supports stock items, suppliers, purchase orders and receiving, stock in/out, low-stock alerts, and booking-linked usage. Waste entries can link to an inventory item (cost impact is calculated from its unit cost) or record a material name and cost manually. Waste entries are separate from stock movements; record event consumption as a stock-out movement to adjust stock.

The staff sidebar exposes Inventory and Waste to Admin and Manager roles. Employees and Customers cannot access either module.

Employee roles can see only their own assigned tasks, performance metrics, and payslips; an employee login must be linked to an employee record. Payroll calculation and payment marking are Admin-only. Task completion timestamps drive the on-time performance calculation.

Reports are available to Admin and Manager roles from the staff sidebar. Choose a six- or twelve-month period or a custom date range, compare the selected period with the preceding period, export an Excel-compatible CSV, or use Print / Save PDF for a PDF copy. The customer planning assistant uses the rule-based `/api/public/chatbot` endpoint and provides links for packages, quotations, booking, consultation, gallery, reviews, and account tracking.

The customer site is available at `/customer`. Packages, services, gallery entries, and published reviews appear only after they have been added through the application.

The customer 3D Design Studio is available at `/customer/studio`. Admins manage function halls and their slot anchors from **Function Halls**, create 3D decoration items and package compositions from **Packages**, and manage the photo/model design library from **Stage & Decor Designs**. Hall and item models support `.glb` and self-contained `.gltf` uploads up to 30 MB; use GLB for compressed models and embed glTF resources because external files are not uploaded. Customer stage photos support JPG, PNG, and WebP up to 10 MB and are stored in the database and `backend\uploads\studio`. The no-AI billboard mode is available by default. AI image-to-3D generation returns a clear unavailable response until an AI provider integration is configured.

Studio APIs include public `GET /api/halls`, `GET /api/decoration-items`, `GET /api/decor-designs`, and `GET /api/packages/:id/items`; admin hall/slot, decoration-item, and decor-design CRUD; customer-only `POST /api/studio/upload`, `POST /api/studio/image-to-3d`, and `GET /api/studio/job/:id`; and authenticated customer `POST /api/designs`, `GET /api/designs/my`, and `GET /api/designs/:id`. Shared designs use an unguessable share token at `/api/designs/shared/:token`. Booking records retain their saved design reference and expose its share link in booking details.
