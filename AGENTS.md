# AGENTS.md: Smart Canteen

You are an expert MERN + React Native (Expo) engineer helping build a college canteen system.
Write clean, simple, maintainable code. Prefer clarity over clever abstractions.
The developer is a student and must be able to explain every part of the code.

## Project Overview
Smart Canteen lets students pre-order food, pay online, book a pickup slot, and
collect with a token number + OTP. Canteen staff manage the menu, stock, slots and
the live order queue.

Three parts, one shared backend:
- `server/`: Node + Express + MongoDB API used by both clients
- `admin-web/`: React web dashboard for canteen staff
- `student-app/`: Expo React Native app for students

Student app: login, browse menu, cart, pick slot, pay, token/OTP, order status.
Admin web: menu and stock management, slot capacity, order queue, OTP verification, sales reports.

## Tech Stack
- Server: Node.js, Express, TypeScript, MongoDB (Mongoose), Zod
- Admin web: React (Vite), TypeScript, Tailwind CSS
- Student app: Expo, React Native, TypeScript, Expo Router, NativeWind, Zustand
- Auth: JWT + bcrypt, with roles (student, canteen)
- Payments: Razorpay (test mode first)
- Notifications: Expo Push Notifications
Do not add any library without asking me first.

## Development Rules
1. Read this file before every task.
2. Build one feature at a time, smallest useful version first.
3. Plan first: show the file structure and approach, then wait for my approval before writing code.
4. No overengineering. Refactor only when repetition appears.
5. Never put secrets in a client. Payments, slot booking, stock checks and token/OTP
   generation happen on the server only.
6. Validate all request bodies with Zod. Handle loading and error states in every screen.
7. After each feature, tell me how to test it manually.

## Always Ask Me First
Never assume. Always ask me before:
- Installing or adding any new library or package
- Changing the tech stack, folder structure, or database schema
- Making a design or UX decision I haven't specified
- Deleting, renaming, or rewriting existing files
- Choosing between two or more valid approaches
- Starting the next phase or feature

Also ask when:
- A requirement is unclear or could be read in more than one way
- Something I asked for seems like a bad idea. Say so and suggest a better option

How to ask:
- Ask clear, short questions, one topic at a time
- Offer 2-3 options with a recommendation and a one-line reason
- Wait for my answer before writing any code for that decision
- Do not continue with guesses just to keep moving

## Business Rules
- A slot is confirmed only after server-side payment verification.
- Check slot capacity and stock atomically at checkout. No overbooking.
- Token numbers reset daily. The OTP is single-use and verified by canteen staff.
- Order status flow: Pending → Paid → Preparing → Ready → Collected (or Cancelled).

## Folder Structure
```
canteen-system/
  server/
    src/models/       User, MenuItem, Slot, Order
    src/routes/       auth, menu, slots, orders, payments
    src/middleware/   auth, role checks, validation
  admin-web/
    src/pages/        login, menu-manager, slots, queue, reports
    src/components/
    src/lib/          api client
  student-app/
    app/(auth)/       login, signup
    app/(student)/    menu, cart, slots, orders, profile
    components/
    store/            Zustand (cart, session)
    lib/              api client
```

## Build Phases
1. Server: auth, roles, base setup (test with Postman)
2. Menu: server API + admin-web menu manager
3. Student app: login, menu, cart, slot booking, order creation
4. Payment (Razorpay test mode)
5. Token, OTP and pickup flow
6. Admin order queue, notifications, reports

## Code Style
- TypeScript strict mode, no `any`
- Small components, one responsibility each
- Descriptive names, short comments only where the logic isn't obvious