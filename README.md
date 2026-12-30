# Smart Canteen (VBIT Campus Canteen Ordering System)

Smart Canteen is a web application for college students and canteen staff. Students can order food online, pay through Razorpay (test mode), get a pickup token and a 6-digit OTP, and collect their food without standing in long lines.

This web-only project has **three parts** that share one backend and one MongoDB database:
- **`server/`** — Backend API built with Node.js, Express, and MongoDB
- **`student-web/`** — Student website built with React, TypeScript, and Vite
- **`admin-web/`** — Canteen staff dashboard built with React, TypeScript, and Vite

---

## Why I Built This Project

During college break time, many students go to the canteen together. This causes:
- Long queues and wasted break time
- Food finishing before a student reaches the counter
- Crowding at one counter
- Confusion during order pickup and payment

Smart Canteen solves this by letting students pre-order and pay online, dividing pickups into **5-minute time slots**, and splitting orders evenly across **3 counters**.

---

## Main Features

### For Students (`student-web`)
- Sign up and sign in using email and password
- Browse available food items with search/filter options (Tiffins, Lunch, Puffs & Snacks, Drinks, Veg, Egg, Non-Veg)
- View item details in a popup window
- Add or remove items in the cart (saved for the current browser tab)
- Smooth slide-up cart popup on mobile screens
- Choose pickup window: **Lunch (`12:20 PM – 2:00 PM`)** or **Snacks (`3:20 PM – 4:30 PM`)**
- Pay online using **Razorpay test mode**
- Get a daily pickup token (example: `VB-001`), assigned counter (`1`, `2`, or `3`), 5-minute pickup time, and a **6-digit single-use OTP**
- View active orders and past orders in the **Wallet & Orders** tab

### For Canteen Staff (`admin-web`)
- Sign in securely with a canteen owner account (no public admin signup)
- View today's dashboard stats (orders, collected orders, items sold, revenue)
- Add, edit, hide/show, or delete menu items and update stock
- Manage 5-minute pickup slots across **3 counters**
- View the **kitchen queue** and counter-wise order lists with search
- Verify the student's 6-digit OTP to mark an order as **Collected**
- View completed/collected orders

### Security Built Into the Project
- Passwords hashed with **bcrypt** (12 rounds) and hidden from API responses
- **JWT login** with separate roles (`student` and `canteen`)
- Admin accounts can only be created from the server terminal (`npm run owner:create`)
- All request bodies validated with **Zod**
- Prices are calculated **only on the server** in integer paisa (never trusted from the browser)
- Stock reduction and slot/counter booking run inside a **MongoDB transaction** so items cannot be oversold
- Razorpay payments are verified on the server using **HMAC-SHA256** signature check + live Razorpay API check
- Pickup OTPs are stored as hashes and can only be used **once**
- Built-in **security headers**, **CORS allowlist**, **rate limiting** (login, signup, checkout, OTP checks), and clean JSON error messages (no stack traces shown)
- Signing out clears login token, cart, and saved pickup OTPs from the browser tab

---

## Tech Stack

- **Backend:** Node.js, Express, MongoDB (Mongoose), Zod, bcrypt, jsonwebtoken, Razorpay SDK
- **Frontends:** React , TypeScript, Vite, plain CSS
- **Payments:** Razorpay (Test Mode)

---

## Folder Structure

```text
Project_CanteenMangment/
├── server/         # Express API, MongoDB models, auth & payment logic
├── student-web/    # Website for students (port 5173)
├── admin-web/      # Dashboard for canteen staff (port 5174)
├── images/         # Food/banner images
└── README.md       # Project guide
```

---

## How to Run Locally

### 1. What You Need
- **Node.js** (version 20.6 or newer)
- **MongoDB Atlas** account (or a local MongoDB replica set — required for checkout transactions)
- **Razorpay** account in **Test Mode**

### 2. Install Packages
Run these three commands from the main project folder:

```powershell
npm --prefix server install
npm --prefix admin-web install
npm --prefix student-web install
```

### 3. Add Environment Variables
Copy `server/.env.example` to `server/.env` and fill in your own values:

- `NODE_ENV` — `development` (use `production` when deployed)
- `MONGODB_URI` — your MongoDB connection link
- `JWT_SECRET` — a long random secret string
- `OTP_SECRET` — another different long random secret string
- `PORT` — `3000`
- `ALLOWED_ORIGINS` — `http://localhost:5173,http://localhost:5174`
- `RAZORPAY_KEY_ID` — your Razorpay test key ID
- `RAZORPAY_KEY_SECRET` — your Razorpay test key secret

Add these additional server values:

- `RAZORPAY_WEBHOOK_SECRET` — a separate secret configured in the Razorpay dashboard
- `PENDING_ORDER_TTL_MINUTES` — unpaid reservation lifetime; default is `15`

> **Important:** Never upload or share your real `server/.env` file on GitHub.

### 4. Create a Canteen Owner Account
Run this once in your terminal (password stays hidden while typing):

```powershell
npm --prefix server run owner:create
```

### 5. Start All Three Apps
Open **3 terminals** and run:

```powershell
# Terminal 1 - Backend API (http://localhost:3000)
npm --prefix server start

# Terminal 2 - Admin Dashboard (http://localhost:5174)
npm --prefix admin-web run dev

# Terminal 3 - Student Website (http://localhost:5173)
npm --prefix student-web run dev
```

Open `http://localhost:5173` for students and `http://localhost:5174` for canteen staff.

---

## How to Build for Deployment

```powershell
npm --prefix student-web run build
npm --prefix admin-web run build
```

When deploying online (for example, backend on **Render/Railway** and frontends on **Vercel/Netlify**):
1. Set all environment variables on your backend host with `NODE_ENV=production` and `ALLOWED_ORIGINS` set to your exact deployed frontend HTTPS URLs (comma-separated).
2. Set `VITE_API_URL` on both frontend hosts to your deployed backend URL (example: `https://your-api.onrender.com`).
3. Configure MongoDB Atlas or another MongoDB replica set. Checkout and payment confirmation use transactions.
4. In Razorpay Test Mode, create a webhook pointing to `https://your-api-host.com/api/orders/webhooks/razorpay`, subscribe to `payment.captured` and `order.paid`, and use the same value as `RAZORPAY_WEBHOOK_SECRET`.
5. Keep Razorpay in **Test Mode** for demos so nobody gets charged real money.
6. The server cleans stale unpaid reservations every five minutes. A scheduled fallback is available with `npm --prefix server run orders:cleanup`.

### Resume/demo payment checklist

1. Create a student account and add a menu item to the cart.
2. Select an available pickup window and press **Place order**.
3. Complete Razorpay checkout using Razorpay's test credentials.
4. Confirm that the student receives a token and six-digit OTP.
5. In the canteen dashboard, use **Start preparing** and **Mark ready**.
6. Enter the OTP to mark the order as collected.
7. For recovery testing, close the browser after payment, reopen the student app, and refresh **Wallet & Orders**.

---

## Main API Endpoints

- **Health:** `GET /health`
- **Auth:** `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`
- **Menu:** `GET /api/menu`, `GET /api/menu/manage`, `POST /api/menu`, `PATCH /api/menu/:id`, `DELETE /api/menu/:id`
- **Slots:** `GET /api/slots`, `GET /api/slots/manage`, `POST /api/slots`, `PATCH /api/slots/:id`
- **Orders & Payments:** `GET /api/orders/mine`, `GET /api/orders/manage`, `GET /api/orders/completed`, `GET /api/orders/stats`, `PATCH /api/orders/:orderId/status`, `POST /api/orders/:orderId/verify-pickup`, `POST /api/orders/checkout`, `POST /api/orders/:orderId/verify-payment`, `POST /api/orders/:orderId/reconcile-payment`, `POST /api/orders/:orderId/cancel`, `POST /api/orders/webhooks/razorpay`

---

## Honest Notes & Future Improvements

This is a working college/demo project using Razorpay **Test Mode**. Things I plan to improve next:
- Add **live updates** (WebSockets or Server-Sent Events) instead of refreshing the queue
- Add push/email notifications when an order is ready
- Upgrade major dependencies (`mongoose`, `zod`, `bcrypt`) on a separate branch with full testing

---

## License

Built for learning, college use, and placement demo purposes.
