# rink.app

I started building rink.app because I wanted a better answer to a pretty basic question at the start of a shift: **What happened before I got here, and what still needs my attention?**

Working in rink operations, I’ve spent a lot of time doing equipment rounds, recording readings, and passing information to the next crew. A reading can be written down, a task can come up in conversation, and the next person still has to piece together what happened. I wanted to see what it would take to put that information in one place and make it easy to find in the middle of a shift.

## What’s in the prototype

- **Shift handoffs and tasks.** See active and recently completed work, assign tasks, and add photos or notes so the next person has some context.
- **Ice maintenance.** Record ice cuts and export the daily log to Excel. The workbook gives crews a familiar way to review or share the record.
- **Equipment and facility logs.** Record CO₂ readings, resurfacer mileage, wipe-downs, and maintenance checks. The dashboard also shows compressor room logging status by shift.

## What I’m trying to figure out

The part I keep coming back to is how much information a crew actually needs to enter for a log to be useful later. If someone is between ice cuts or in the middle of an equipment round, every extra field is one more thing to get through. But if a reading is unusual or a task is unfinished, the next person needs enough detail to know what to follow up on. That’s the balance I’m trying to get right.

The next thing I’d want to test is a full shift handoff on a tablet. I’d watch what the outgoing operator records, what the incoming operator looks for first, and where they still have to ask each other for context. That would tell me which parts of the app are worth developing further.

## About this repository

This is a public snapshot of a work in progress. The frontend uses React, TypeScript, and Vite. Some logs are saved in the browser on the device that entered them, and shared features use Supabase. Ice-cut logs can be exported as `.xlsx` files.
