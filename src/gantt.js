import { Gantt, Edit, Selection, Toolbar, DayMarkers, CriticalPath, Filter, ExcelExport, PdfExport } from '@syncfusion/ej2-gantt';
import { phases, holidays, boqItems, resourcesList } from './data.js';
import { progressOf, applyGanttProgressToBoq } from './logic.js';

Gantt.Inject(Edit, Selection, Toolbar, DayMarkers, CriticalPath, Filter, ExcelExport, PdfExport);

const DETAIL_COLUMNS = ['boqCode', 'Quantity', 'Done', 'Unit', 'Rate', 'Value'];

// Copy BoQ values onto the linked task.
export function fromBoq(row) {
  const item = boqItems.find((b) => b.code === row.boqCode);
  if (!item) return row;
  return {
    ...row,
    TaskName: item.name,
    Quantity: item.qty,
    Done: item.done,
    Unit: item.unit,
    Rate: item.value / item.qty,
    Value: item.value,
    Progress: progressOf(item)
  };
}

export function buildGanttData() {
  return phases.map((p) => ({
    ...p,
    subtasks: p.subtasks.map(fromBoq)
  }));
}

export function createGantt(selector, { onTaskSelect, onProgressSync } = {}) {
  let isSyncing = false;
  const syncEditedTask = (record) => {
    if (isSyncing) return;
    const taskData = record?.taskData || record;
    if (!taskData?.boqCode) return;
    const progressValue = record?.ganttProperties?.progress ?? taskData.Progress;
    const item = applyGanttProgressToBoq(boqItems, taskData.boqCode, progressValue);
    if (!item) return;
    if (record?.TaskID !== undefined) {
      isSyncing = true;
      try {
        gantt.updateRecordByID({
          TaskID: taskData.TaskID,
          Done: item.done,
          Progress: progressOf(item)
        });
      } finally {
        isSyncing = false;
      }
    }
    if (onProgressSync) onProgressSync(item);
  };

  const gantt = new Gantt({
    dataSource: buildGanttData(),
    taskFields: {
      id: 'TaskID',
      name: 'TaskName',
      startDate: 'StartDate',
      endDate: 'EndDate',
      duration: 'Duration',
      progress: 'Progress',
      dependency: 'Predecessor',
      child: 'subtasks',
      baselineStartDate: 'BaselineStartDate',
      baselineEndDate: 'BaselineEndDate',
      resourceInfo: 'Resources'
    },
    resourceFields: {
      id: 'resourceId',
      name: 'resourceName'
    },
    resources: resourcesList,
    columns: [
      { field: 'TaskID', headerText: 'ID', width: 80, minWidth: 75, textAlign: 'Center' },
      { field: 'TaskName', headerText: 'Task Name', width: 220, minWidth: 180 },
      { field: 'StartDate', headerText: 'Start Date', width: 125, minWidth: 120, format: 'dd.MM.yyyy' },
      { field: 'EndDate', headerText: 'End Date', width: 125, minWidth: 120, format: 'dd.MM.yyyy', allowEditing: false },
      { field: 'Duration', headerText: 'Duration', width: 120, minWidth: 115, textAlign: 'Right' },
      { field: 'Progress', headerText: 'Progress %', width: 135, minWidth: 130, textAlign: 'Right' },
      { field: 'Predecessor', headerText: 'Dependency', width: 135, minWidth: 130 },
      // Advanced BoQ columns hidden by default; toggled via "Show BoQ Details"
      { field: 'boqCode', headerText: 'BoQ Code', width: 115, minWidth: 110, visible: false, allowEditing: false },
      { field: 'Quantity', headerText: 'Quantity', width: 115, minWidth: 110, visible: false, allowEditing: false },
      { field: 'Done', headerText: 'Completed', width: 125, minWidth: 120, visible: false, allowEditing: false },
      { field: 'Unit', headerText: 'Unit', width: 90, minWidth: 85, visible: false, allowEditing: false },
      { field: 'Rate', headerText: 'Unit Rate (EUR)', width: 150, minWidth: 145, format: 'C2', visible: false, allowEditing: false },
      { field: 'Value', headerText: 'Value (EUR)', width: 135, minWidth: 130, format: 'C0', visible: false, allowEditing: false }
    ],
    treeColumnIndex: 1,
    dateFormat: 'dd.MM.yyyy',
    projectStartDate: new Date('2026-10-26T00:00:00'),
    workWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    dayWorkingTime: [{ from: 8, to: 12 }, { from: 13, to: 17 }],
    holidays,
    renderBaseline: true,
    baselineColor: '#f59e0b',
    enableCriticalPath: true,
    allowSelection: true,
    allowFiltering: true,
    allowExcelExport: true,
    allowPdfExport: true,
    showColumnMenu: false,
    editSettings: { allowEditing: true, allowTaskbarEditing: true, allowAdding: true },
    toolbar: ['ExpandAll', 'CollapseAll', 'CriticalPath'],
    splitterSettings: { position: '46%' },
    height: '100%',
    width: '100%',
    rowHeight: 38,
    taskbarHeight: 22,
    timelineSettings: {
      topTier: { unit: 'Month', format: 'MMM yyyy' },
      bottomTier: { unit: 'Week', format: 'dd MMM' }
    },
    tooltipSettings: {
      showTooltip: true,
      taskbar: '#ganttTaskbarTooltip'
    },
    rowSelected: (args) => {
      if (onTaskSelect && args.data) onTaskSelect(args.data);
    },
    taskbarEdited: (args) => {
      syncEditedTask(args.data);
    },
    actionComplete: (args) => {
      if (args.requestType === 'save' && args.action !== 'TaskbarEditing') {
        const record = Array.isArray(args.data) ? args.data[0] : args.data;
        syncEditedTask(record);
      }
    },
    pdfExportComplete: () => {
      // Restore user preference if BoQ columns were shown
      if (gantt._showBoqCols) {
        gantt.showColumn(DETAIL_COLUMNS, 'field');
      }
    },
    pdfQueryCellInfo: (args) => {
      if (args.column.field === 'StartDate' && args.data.ganttProperties?.startDate) {
        args.value = args.data.ganttProperties.startDate.toLocaleDateString('lv-LV');
      }
      if (args.column.field === 'EndDate' && args.data.ganttProperties?.endDate) {
        args.value = args.data.ganttProperties.endDate.toLocaleDateString('lv-LV');
      }
    },
    toolbarClick: (args) => {
      if (args.item.id === `${gantt.element.id}_excelexport`) {
        gantt.excelExport({
          fileName: 'BIKUS-Riga-Office-Schedule.xlsx'
        });
      }
      if (args.item.id === `${gantt.element.id}_pdfexport`) {
        gantt._showBoqCols = !gantt.columns.find((c) => c.field === 'boqCode')?.visible === false;
        gantt.hideColumn(DETAIL_COLUMNS, 'field');
        setTimeout(() => gantt.pdfExport({
          fileName: 'BIKUS-Riga-Office-Schedule.pdf',
          pageSize: 'A3',
          pageOrientation: 'Landscape',
          fitToWidthSettings: { isFitToWidth: true }
        }), 300);
      }
    }
  });
  gantt.appendTo(selector);
  return gantt;
}

export function toggleBoqColumns(gantt, show) {
  if (show) {
    gantt.showColumn(DETAIL_COLUMNS, 'field');
  } else {
    gantt.hideColumn(DETAIL_COLUMNS, 'field');
  }
}

export function toggleResourceView(gantt, enableResourceView) {
  gantt.viewType = enableResourceView ? 'ResourceView' : 'ProjectView';
  gantt.refresh();
}

export function addTaskFromBoq(gantt, { boqItem, phaseId, startDate, duration, predecessor }) {
  const phase = phases.find((p) => p.TaskID === Number(phaseId));
  if (!phase) throw new Error('Selected construction phase was not found.');

  const maxId = Math.max(
    0,
    ...phases.flatMap((p) => [p.TaskID, ...(p.subtasks || []).map((t) => t.TaskID)])
  );
  const newId = maxId + 1;
  const start = new Date(startDate);
  const baselineEnd = new Date(start);
  baselineEnd.setDate(baselineEnd.getDate() + Math.max(1, Number(duration)) - 1);

  const newTask = {
    TaskID: newId,
    boqCode: boqItem.code,
    StartDate: start,
    Duration: Number(duration),
    Predecessor: predecessor || '',
    BaselineStartDate: new Date(start),
    BaselineEndDate: baselineEnd,
    Resources: []
  };

  phase.subtasks.push(newTask);
  if (gantt) gantt.dataSource = buildGanttData();
  return fromBoq(newTask);
}

// Called when the estimate changes. Baseline fields are never touched.
export function syncProgress(gantt, item) {
  if (!gantt || !gantt.flatData) return;
  const record = gantt.flatData.find((r) => r.taskData && r.taskData.boqCode === item.code);
  if (!record) return;
  gantt.updateRecordByID({
    TaskID: record.taskData.TaskID,
    Done: item.done,
    Progress: progressOf(item)
  });
}
