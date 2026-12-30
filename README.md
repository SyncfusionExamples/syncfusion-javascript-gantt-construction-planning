# Construction Project Manager Sample

This sample demonstrates project planning and tracking for a fictional Riga commercial office construction project. It uses Syncfusion EJ2 JavaScript components and local sample data. It does not connect to a production API.

## Requirements

- Node.js and npm
- A Syncfusion license key for the Syncfusion components used by this sample

## Install and Run

Install the project dependencies:

```bash
npm install
```

Create a `.env.local` file in the project root and add your license key:

```env
VITE_SYNCFUSION_LICENSE_KEY=your-generated-key
```

Keep `.env.local` out of source control. Vite embeds this value in the browser build, so a JavaScript license key is visible to users. For deployment, set `VITE_SYNCFUSION_LICENSE_KEY` in the hosting provider's build environment.

Start the development server:

```bash
npm run dev
```

Open the local URL printed by Vite.

## Build and Test

Run the unit tests:

```bash
npm test
```

Create a production build in `dist/`:

```bash
npm run build
```

## Hosting Under a Path

The Vite base path is configured as `/gantt-construction-planning/` in `vite.config.js`. Build the sample with `npm run build` and publish the contents of `dist/` at that path on your web server. The host must serve `dist/index.html` for the `/gantt-construction-planning/` route.

If the deployment path changes, update the `base` value in `vite.config.js` to match the new path and rebuild.

## Sample Modules

- **Dashboard:** Shows project totals, progress, schedule status, tasks, and resource conflicts.
- **Project Schedule:** Displays the construction schedule and linked BoQ progress. Excel and PDF export actions are available.
- **BoQ Estimate:** Displays the bill of quantities, supports completed quantity updates, and links BoQ items to schedule tasks.
- **Resource Planning:** Shows crew bookings and conflicts, with controls to update assignments.
- **Task Management:** Provides Kanban, Grid, and Split views for site tasks.

The sample includes local persistence for task changes and mock data for resource and task workflows. It is intended for demonstration, not production project data.

## Project Files

- `index.html` contains the application shell and module markup.
- `src/main.js` starts the application and connects modules.
- `src/data.js` contains the fictional project data.
- `src/views.js` creates the BoQ, resource planning, and task views.
- `src/gantt.js` creates the project schedule and its export actions.
- `src/logic.js` contains business rules and sample data helpers.
- `src/styles.css` contains application styling.
- `test/logic.test.js` tests the business rules.
