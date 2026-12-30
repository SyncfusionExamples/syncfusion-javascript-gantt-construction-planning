import { registerLicense } from '@syncfusion/ej2-base';
import '@syncfusion/ej2-tailwind3-theme/styles/tailwind3.css';
import './styles.css';

import { projectInfo, boqItems, phases, workItems, bookings } from './data.js';
import { calculateDashboardMetrics, createLazyController, formatEur, isBoqScheduled, progressOf } from './logic.js';
import { createGantt, buildGanttData, syncProgress, toggleBoqColumns, toggleResourceView, addTaskFromBoq } from './gantt.js';
import { createBoqGrid, createTaskViews, createResourceWeek } from './views.js';

// Put your key in .env.local as VITE_SYNCFUSION_LICENSE_KEY (do not commit it).
registerLicense(import.meta.env.VITE_SYNCFUSION_LICENSE_KEY || '');

const toastEl = document.getElementById('toast-banner');
let toastTimer = null;

function notify(text, type = 'success') {
  if (!text) {
    toastEl.hidden = true;
    return;
  }
  toastEl.textContent = text;
  toastEl.className = `toast-banner toast-${type}`;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 4500);
}

/* ---------------------------------------------------------
   Dashboard Renderer (live data, zero hardcoded KPIs)
   --------------------------------------------------------- */
function renderDashboard() {
  const m = calculateDashboardMetrics({
    boqItems,
    phases,
    workItems,
    bookings,
    referenceDate: projectInfo.referenceDate
  });

  const conflictBadge = document.getElementById('nav-conflict-badge');
  if (conflictBadge) {
    conflictBadge.hidden = m.conflictCount === 0;
    conflictBadge.textContent = String(m.conflictCount);
  }

  const kpiGrid = document.getElementById('kpi-grid');
  kpiGrid.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Total Contract Value</div>
      <div class="kpi-value">${formatEur(m.totalContractValue)}</div>
      <div class="kpi-sub">Earned: ${formatEur(m.earnedValue)}</div>
    </div>
    <div class="kpi-card kpi-success">
      <div class="kpi-label">Overall Progress</div>
      <div class="kpi-value">${m.overallProgress}%</div>
      <div class="kpi-sub">Weighted by BoQ value</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Scheduled Activities</div>
      <div class="kpi-value">${m.totalActivities}</div>
      <div class="kpi-sub">${m.completedActivities} completed · ${m.delayedActivities} delayed</div>
    </div>
    <div class="kpi-card ${m.delayedActivities > 0 ? 'kpi-warning' : ''}">
      <div class="kpi-label">Delayed Activities</div>
      <div class="kpi-value">${m.delayedActivities}</div>
      <div class="kpi-sub">Behind baseline end date</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Active Field Tasks</div>
      <div class="kpi-value">${m.activeTasks}</div>
      <div class="kpi-sub">Of ${m.totalWorkItems} total work items</div>
    </div>
    <div class="kpi-card ${m.conflictCount > 0 ? 'kpi-danger' : 'kpi-success'}">
      <div class="kpi-label">Resource Conflicts</div>
      <div class="kpi-value">${m.conflictCount}</div>
      <div class="kpi-sub">${m.conflictCount > 0 ? 'Double-booked crew days' : 'All sites balanced'}</div>
    </div>
  `;

  const boqSummaryEl = document.getElementById('dashboard-boq-summary');
  boqSummaryEl.innerHTML = boqItems
    .map((item) => {
      const pct = progressOf(item);
      const scheduled = isBoqScheduled(item.code, phases);
      return `
        <div class="summary-row">
          <div>
            <div class="summary-row-title">${item.code} · ${item.name}</div>
            <div class="muted">${item.done} / ${item.qty} ${item.unit} · ${formatEur(item.value)} · ${scheduled ? 'Scheduled' : 'Not yet scheduled'}</div>
          </div>
          <span class="status-pill ${pct === 100 ? 'status-ok' : ''}" style="background:${pct === 100 ? '#dcfce7' : '#eff6ff'};color:${pct === 100 ? '#166534' : '#1e40af'}">${pct}%</span>
        </div>`;
    })
    .join('');

  const alertsEl = document.getElementById('dashboard-alerts');
  const alertRows = [];
  for (const c of m.conflicts) {
    alertRows.push(`
      <div class="summary-row" style="border-color:#fcd34d;background:#fffbeb;">
        <div>
          <div class="summary-row-title">⚠ ${c.resource} conflict (${c.day})</div>
          <div class="muted">Assigned to Site ${c.sites.join(' and Site ')}</div>
        </div>
        <button class="btn btn-secondary" data-goto="resources">Resolve</button>
      </div>`);
  }
  const unscheduled = boqItems.filter((b) => !isBoqScheduled(b.code, phases));
  for (const u of unscheduled) {
    alertRows.push(`
      <div class="summary-row">
        <div>
          <div class="summary-row-title">Unscheduled BoQ: ${u.code} ${u.name}</div>
          <div class="muted">${formatEur(u.value)} · Ready to add to Project Schedule</div>
        </div>
        <button class="btn btn-secondary" data-goto="boq">Schedule</button>
      </div>`);
  }
  if (alertRows.length === 0) {
    alertRows.push('<div class="alert-banner alert-success">No open conflicts or unscheduled BoQ items.</div>');
  }
  alertsEl.innerHTML = alertRows.join('');
}

/* ---------------------------------------------------------
   Initialize Syncfusion Modules
   --------------------------------------------------------- */
const ganttController = createLazyController(() => createGantt('#gantt', {
  onProgressSync: () => {
    boqController.refresh();
    renderDashboard();
  }
}));
const getGantt = () => ganttController.getOrCreate();
const isScheduleVisible = () => document.getElementById('view-schedule')?.classList.contains('active');
let ganttDataDirty = false;

const boqController = createBoqGrid('#boq', {
  onProgressChange: (item) => {
    const gantt = ganttController.getIfCreated();
    if (gantt && isScheduleVisible()) {
      syncProgress(gantt, item);
    } else if (gantt) {
      ganttDataDirty = true;
    }
    renderDashboard();
  },
  onOpenScheduleTask: (row) => {
    const bar = document.getElementById('boq-selection-bar');
    if (!row) {
      bar.innerHTML = 'Select a BoQ work item row to update completed quantities or link it to the Project Schedule.';
      return;
    }
    const scheduled = isBoqScheduled(row.code, phases);
    bar.innerHTML = `Selected: <strong>${row.code} — ${row.name}</strong> (${row.done}/${row.qty} ${row.unit}, ${row.progress}%) · ${
      scheduled ? '<span style="color:#16a34a;font-weight:600;">Linked to Project Schedule</span>' : '<span style="color:#d97706;font-weight:600;">Not yet in schedule — click Create Schedule Task</span>'
    }`;
  },
  onCreateTaskRequest: (payload) => {
    const gantt = ganttController.getIfCreated();
    addTaskFromBoq(gantt && isScheduleVisible() ? gantt : null, payload);
    if (gantt && !isScheduleVisible()) ganttDataDirty = true;
    renderDashboard();
  },
  notify
});

const taskController = createTaskViews('#kanban', '#grid', {
  onTasksChanged: () => renderDashboard(),
  notify
});

createResourceWeek('#resources', '#resource-conflicts-host', {
  onBookingsChanged: () => renderDashboard(),
  notify
});

renderDashboard();

/* ---------------------------------------------------------
   Navigation (preserves all in-memory state)
   --------------------------------------------------------- */
const MODULE_LABELS = {
  dashboard: 'Dashboard',
  schedule: 'Project Schedule',
  boq: 'BoQ Estimate',
  resources: 'Resource Planning',
  tasks: 'Task Management'
};

function closeMobileNav() {
  const sidebar = document.getElementById('app-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const toggle = document.getElementById('mobile-nav-toggle');
  if (sidebar) sidebar.classList.remove('open');
  if (backdrop) backdrop.hidden = true;
  if (toggle) toggle.setAttribute('aria-expanded', 'false');
}

function openMobileNav() {
  const sidebar = document.getElementById('app-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const toggle = document.getElementById('mobile-nav-toggle');
  if (sidebar) sidebar.classList.add('open');
  if (backdrop) backdrop.hidden = false;
  if (toggle) toggle.setAttribute('aria-expanded', 'true');
}

document.getElementById('mobile-nav-toggle')?.addEventListener('click', openMobileNav);
document.getElementById('mobile-nav-close')?.addEventListener('click', closeMobileNav);
document.getElementById('sidebar-backdrop')?.addEventListener('click', closeMobileNav);

function navigateTo(route) {
  closeMobileNav();
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === route);
  });
  document.querySelectorAll('.module-view').forEach((view) => {
    view.classList.toggle('active', view.id === `view-${route}`);
  });
  document.getElementById('topbar-module').textContent = MODULE_LABELS[route] || route;

  // Refresh layout of Syncfusion controls when their container becomes visible
  if (route === 'schedule') {
    setTimeout(() => {
      const gantt = getGantt();
      if (ganttDataDirty) {
        ganttDataDirty = false;
        gantt.dataSource = buildGanttData();
      } else {
        gantt.refresh();
      }
    }, 50);
  }
  if (route === 'boq') setTimeout(() => boqController.tree.refresh(), 50);
  if (route === 'tasks') setTimeout(() => { taskController.kanban.refresh(); taskController.grid.refresh(); }, 50);
  if (route === 'dashboard') renderDashboard();
}

document.addEventListener('click', (e) => {
  const navBtn = e.target.closest('[data-route]');
  if (navBtn) navigateTo(navBtn.dataset.route);

  const gotoBtn = e.target.closest('[data-goto]');
  if (gotoBtn) navigateTo(gotoBtn.dataset.goto);
});

/* ---------------------------------------------------------
   Toolbar & Action Wiring
   --------------------------------------------------------- */
document.getElementById('toggle-boq-cols').addEventListener('change', (e) => {
  toggleBoqColumns(getGantt(), e.target.checked);
});

document.getElementById('toggle-resource-view').addEventListener('change', (e) => {
  toggleResourceView(getGantt(), e.target.checked);
});

const triggerExcelExport = () => {
  const gantt = getGantt();
  if (isScheduleVisible()) {
    gantt.excelExport({ fileName: 'BIKUS-Riga-Office-Schedule.xlsx' });
    return;
  }
  navigateTo('schedule');
  setTimeout(() => getGantt().excelExport({ fileName: 'BIKUS-Riga-Office-Schedule.xlsx' }), 100);
};
const triggerPdfExport = () => {
  const runPdfExport = () => {
    const gantt = getGantt();
    gantt.hideColumn(['boqCode', 'Quantity', 'Done', 'Unit', 'Rate', 'Value'], 'field');
    setTimeout(() => gantt.pdfExport({
      fileName: 'BIKUS-Riga-Office-Schedule.pdf',
      pageSize: 'A3',
      pageOrientation: 'Landscape',
      fitToWidthSettings: { isFitToWidth: true }
    }), 250);
  };
  if (isScheduleVisible()) {
    runPdfExport();
    return;
  }
  navigateTo('schedule');
  setTimeout(runPdfExport, 100);
};

document.getElementById('quick-export-excel').addEventListener('click', triggerExcelExport);
document.getElementById('quick-export-pdf').addEventListener('click', triggerPdfExport);

document.getElementById('btn-edit-boq-qty').addEventListener('click', () => boqController.openEditQuantityDialog());
document.getElementById('btn-create-schedule-task').addEventListener('click', () => boqController.openCreateTaskDialog());
document.getElementById('btn-new-task').addEventListener('click', () => taskController.openTaskDialog());

document.querySelectorAll('[data-task-view]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-task-view]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const container = document.getElementById('tasks-container');
    container.className = `tasks-container mode-${btn.dataset.taskView}`;
    setTimeout(() => {
      taskController.kanban.refresh();
      taskController.grid.refresh();
    }, 50);
  });
});

document.getElementById('task-search').addEventListener('input', (e) => {
  taskController.setFilter({ search: e.target.value });
});

document.getElementById('task-priority-filter').addEventListener('change', (e) => {
  taskController.setFilter({ priority: e.target.value });
});

window.addEventListener('resize', () => {
  if (window.innerWidth > 820) closeMobileNav();
  if (isScheduleVisible()) ganttController.getIfCreated()?.refresh();
  boqController.tree.refresh();
  taskController.kanban.refresh();
  taskController.grid.refresh();
});

window.poc = { get gantt() { return ganttController.getIfCreated(); }, boqController, taskController, navigateTo };
