# SLMS

School management for South African schools, Grade R to 12: a React web system, a React Native app, an API, and a Postgres database on Neon.

| Folder | What it is |
| --- | --- |
| `apps/web` | React and Vite. Portals for parents, learners, teachers, school administrators and the platform team |
| `apps/mobile` | React Native and Expo. Portals for parents, learners and teachers |
| `apps/api` | Node API (Hono). Sign-in, and every read and change, run as the signed-in person |
| `packages/shared` | Used by all three: types, the API client, colours, school calendar, marks rules, validation |
| `db` | Database migrations and their tests |

## Early Support

Most school systems store absences and marks. This one reads them and tells staff who is slipping while there is still time to help. Teachers and administrators see a list of learners with the reasons in plain words ("Absent 3 recorded days in a row", "Mathematics fell from 61% to 44%"), write down the call, meeting or plan, and set a date to follow up.

- The rules are fixed and readable, in `packages/shared/src/support.ts`. There is no AI and no hidden score.
- Teachers see only learners they teach, and marks only in their own subjects. Administrators see the whole school.
- Parents and learners cannot see the list or the notes in the apps.

There is no sample data. Everything you see comes from the database.

## Set up Neon (once)

1. Create a project at [neon.tech](https://neon.tech). On the dashboard, open **Connect** and copy the connection string.
2. In this folder, copy `.env.example` to `.env`. Paste the connection string into `DATABASE_URL`, and set `JWT_SECRET` to the output of:
   `node -e "console.log(crypto.randomBytes(48).toString('base64url'))"`
3. Run `npm install`, then `npm run db:migrate`. This creates the tables, rules and functions in Neon. Run it again whenever a new file appears in `db/migrations`; it only applies new ones.

Keep `.env` private. Anyone with `DATABASE_URL` can read every school's data, and anyone with `JWT_SECRET` can sign in as anyone.

## Run it

Needs Node 24.3 or newer. Run these from this folder, each in its own terminal.

| Command | What it does |
| --- | --- |
| `npm run api` | The API at http://localhost:8787. Start this first. http://localhost:8787/health shows whether it reaches Neon |
| `npm run web` | Web system at http://localhost:5173 |
| `npm run mobile` | The app. Scan the code with Expo Go. For a real phone, copy `apps/mobile/.env.example` to `apps/mobile/.env` and put your computer's Wi-Fi address in it |
| `npm run reset-password -- person@example.com` | Gives someone who is locked out a temporary password and ends their other sign-ins. Check who is asking first |
| `npm test` | Shared rules and database checks (in-memory Postgres, no Neon needed) |
| `npm run typecheck`, `npm run lint`, `npm run build` | Checks and the production web build |

## First steps in a new database

1. **You:** open the web system, create an account (as school staff), then run `npm run make-admin -- you@example.com`. Sign out and in: you now have the **Platform team** portal.
2. **A principal** creates an account and chooses **Register a school**. You approve it under Platform team > Schools. They become its administrator.
3. **The administrator** opens **School setup**: adds the school year (term dates are filled in from the gazette), grades, subjects, classes, then staff by email (each person creates their own account first), and who teaches what. Turning on admissions for a year lets parents apply.
4. **Parents** create an account and register a learner: they choose the school, grade and year, and get an AP number and a reserved student number (SCN) at once. When the school approves, the child is placed in a class and the parent sees marks, homework, attendance and the calendar.
5. **Teachers** take the register, add assessments, enter and publish marks, and set homework. They can open an earlier day's register to correct it. **Learners** get their own login when the administrator links an account to them (Learners > Give login).

## How it fits together

The apps never talk to the database directly. They call the API, which checks the sign-in token, then runs each request inside a transaction as the Postgres role `authenticated`, with the person's id set for `auth.uid()`. The row-level rules and functions in `db/migrations` decide what each person may see and change, so a bug in the API or an app cannot show one school's data to another.

- Passwords are hashed with scrypt; tokens are signed with `JWT_SECRET` and last 30 days, or until the password changes. Sign-in allows 10 tries per 15 minutes per email.
- `auth.users` holds emails and password hashes. Nothing the apps can call reads it, apart from functions that return the signed-in person's own email or look someone up by an email an administrator typed.

Not built yet: resetting a forgotten password by email, email verification, document upload, notifications, report cards.

## School calendar

Dates for public schools live in `packages/shared/src/calendar.ts` and, for the database, in `db/migrations/20261212000200_academic_calendar.sql`. A test fails if the two differ.

- 2027: final. [Government Gazette 52178, Notice 5902](https://www.gov.za/sites/default/files/gcis_document/202502/52178gon5902.pdf), 25 February 2025
- 2028: proposed. [Government Gazette 53626, Notice 6792](https://www.gov.za/sites/default/files/gcis_document/202511/53626gon6792.pdf), 4 November 2025. When you have the final notice, check the dates and change `status` to `final`.

## Colours

"Jacaranda & Ember", in `packages/shared/src/theme.ts`, with dark and light versions. Jacaranda purple marks structure and time. Ember orange is kept for today, public holidays and the main action on a page.
