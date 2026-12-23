# KAMI Workforce — Timekeeping to Payroll Prototype

A browser-based prototype for the KAMI Workforce candidate exercise: turn a day of raw KAMI clock
punches into a manager-reviewed payroll register.

**Stack:** Express API + SQLite (`better-sqlite3`) on the server, React + Vite + Tailwind v4 on the
client. One process serves both (Vite runs as middleware in dev, `dist/` in production).

## Run locally

```bash
cd kami-workforce
npm install
npm run dev      # http://localhost:5180
```

Production-style run: `npm run build && npm start`.

The SQLite file lives at `data/kami.db` and is created and seeded automatically on first boot
(16 employees, three sites, one workday: Tue, Dec 22, 2026). No login — the app runs as one manager
review desk (R. Villanueva, Operations Manager).

## The workflow

1. **Overview** — the day at a glance, the four-step workflow strip, pending exceptions, active rules.
2. **Attendance** — raw clock-in / clock-out records. Any time can be edited in place; every rule
   recalculates instantly. Editing a punch clears any manager decision on that day.
3. **Exceptions** — records flagged as late arrivals, early outs, missing punches or unusual OT.
   - **Approve** → accepts the computed hours.
   - **Adjust** → edit clock-in/clock-out and/or excuse a late arrival (note required), with a live
     recalculation preview before saving.
   - **Reject** → excludes the day from this payroll run (0 payable, note required).
4. **Payroll** — the final register (Employee, Clock In, Clock Out, Late, OT, Exception, Payable)
   handed to KAMI Payroll. Sending is blocked while exceptions are pending; sending locks the
   records, stores a snapshot, and enables CSV export. The run can be reopened.
5. **Rules & notes** — editable policy, the math with worked examples, assumptions, open questions
   for the client, a five-minute test script, and a demo-data reset.

## Rule engine (server/payroll.js)

With the client's default policy:

- Shift 9:00 AM–6:00 PM, fixed 1-hour unpaid lunch → standard day = **8.00 hrs**.
- Arrival at or before **9:10 AM** is not late. Later than that, the full lateness from 9:00 AM is
  deducted (9:14 → 14 min late).
- **Overtime** only counts after **6:30 PM**, rounded **down to 30-minute blocks**.
- **Early out** mirrors the late rule with a 10-min grace (documented assumption — the brief is
  silent on early outs).
- **Unusual OT** = rounded OT ≥ 2 hrs → flagged for manager review.
- Missing or inverted punches hold the day as **Pending** until a manager fixes or rejects it.
- `Payable = (8.00 − late − early out) + OT`.

Policy values are stored in SQLite and editable in the UI. The follow-up interview change
("overtime rounded up to 30 minutes once at least 15 minutes qualify") is just two settings:
OT rounding = **Up**, minimum qualifying OT = **15 min**.

## API

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/state` | Policy, records, computed hours, summary, payroll register |
| PATCH | `/api/records/:id` | Edit a raw punch (clears the day's review) |
| POST | `/api/records/:id/review` | `approve` / `adjust` / `reject` a day |
| DELETE | `/api/records/:id/review` | Undo a decision |
| POST | `/api/preview` | Recalculate a hypothetical punch pair for the Adjust dialog |
| PUT | `/api/policy` | Save policy (recalculates all records, clears reviews) |
| POST | `/api/payroll/submit` | Lock and snapshot the register (blocked while exceptions are pending) |
| POST | `/api/payroll/reopen` | Remove the snapshot and unlock editing |
| GET | `/api/payroll/export` | CSV download of the submitted register |
| POST | `/api/demo/reset` | Restore the seeded records, client policy and empty queue |

All writes are rejected with `409` once the register has been sent, until it is reopened.

## Assumptions & questions

The full list lives in the app under **Rules & notes**, together with the boundary tests the
prototype was built against (9:10 vs 9:11, 6:29 vs 6:59 vs 7:00 PM). Headline assumptions: early
outs mirror the late rule; 6:00–6:30 PM is unpaid buffer; missing punches hold the day; one manager
decision covers the whole day. Key open questions: early-out policy, per-site/role schedules,
pre-9:00 AM credit, audit visibility of excused late minutes, rest-day/holiday OT, and whether
adjustments sync back to KAMI timekeeping.
