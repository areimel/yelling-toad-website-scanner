---
title: Queue and schedules
description: Line up crawls to run one after another, and set crawls to start on a date or a repeat.
order: 4
---

Yelling Toad runs one crawl at a time. The queue holds the crawls that are waiting their turn, and schedules add crawls to it on dates you choose. Both live on the Jobs screen.

## Open the Jobs screen

Choose Jobs on Home, or press `Ctrl+3`. It has two tabs: Queue and Schedules.

## The queue

A job is an address and a mode, Raw or Rendered. Everything else (concurrency, delay, what to fetch) is read from your settings when the job starts, not when you add it.

### Add a job

There are two ways:

- Start a crawl while another one is running. The start button then reads "Add to queue", and the crawl waits.
- Use the form on the Queue tab.

Jobs run in the order they are listed, and each starts when the one before it has finished. You can move a waiting job up or down, or remove it.

A job can fail to start, for example when its address is no longer valid. It then stays in the queue with a short error message. Choose Retry to try it again, or Remove to drop it.

### Starting a crawl by hand

If nothing is running, a crawl you start by hand begins straight away, ahead of the queue. The queue keeps its order and carries on when that crawl ends.

### Hold and continue

If you pause a crawl while jobs are waiting, the queue goes on hold, so the next job does not start behind your back. The Queue tab says so and shows a Continue queue button. The queue is also on hold when the app starts and finds jobs left over from last time.

You can hold the queue yourself with Hold queue. Press Continue queue to let it run again. Starting or resuming a crawl by hand also lifts the hold.

A queue on hold holds scheduled jobs too: they wait with the rest.

When you close the window or quit, nothing new starts. Jobs still waiting are there the next time you open the app, on hold.

## Schedules

A schedule adds a crawl to the queue at a time you choose. Open the Schedules tab and press New schedule. You will set:

- **Name** and **Address**.
- **How pages are fetched**: Raw or Rendered.
- **Run on** and **Starts at**: the first date and the time of day.
- **Repeat**: Does not repeat, Daily, Weekly or Monthly. Use Every to repeat every 2 days, 3 weeks and so on. For weekly schedules, On these days picks the weekdays.
- **Ends**: Never, or On date with a last day.

The form shows the next few runs as you fill it in, so you can check it does what you mean. Each schedule on the tab also shows its next run. You can switch a schedule off without deleting it, edit it, delete it, or press Run now to add a job straight away. Run now does not change the schedule's next run.

### When a schedule runs

When a schedule comes due, it adds a job to the queue. The queue then runs it like any other, so a scheduled crawl waits if another crawl is running. A scheduled crawl is an ordinary crawl: it appears in All crawls and gives the usual "Crawl finished" notification.

If a job from that schedule is still waiting when the next run comes due, no second job is added. That run is skipped.

### What schedules need

Schedules run only while the app is open or in the tray. To keep the app running with its window closed, turn on Close to tray in Settings > Behaviour.

There is no start at login. If the app is closed at the time a run is due, or the computer is asleep, that run is skipped and noted as missed. Missed runs are never caught up. A run that is up to five minutes late still goes ahead.

A one-off schedule switches itself off after it runs. So does a repeating schedule once it passes its last day.

If you import data from a file, any schedules in it arrive switched off. Turn one on to compute its next run.

## The command line

The command line tool does not know about the queue or schedules. See [Command line](../command-line/) for running crawls from a terminal or a script.
