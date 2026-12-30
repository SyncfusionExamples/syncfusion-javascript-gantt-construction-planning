import { Grid, Edit as GridEdit, Filter, Sort, Toolbar } from '@syncfusion/ej2-grids';
import { Kanban } from '@syncfusion/ej2-kanban';
import { TreeGrid, Edit as TreeEdit, Aggregate, Selection as TreeSelection } from '@syncfusion/ej2-treegrid';
import { Dialog } from '@syncfusion/ej2-popups';
import { NumericTextBox } from '@syncfusion/ej2-inputs';
import { DropDownList } from '@syncfusion/ej2-dropdowns';
import { DatePicker } from '@syncfusion/ej2-calendars';
import { Gantt, Edit as GanttEdit, Toolbar as GanttToolbar, Selection as GanttSelection } from '@syncfusion/ej2-gantt';
import { createMockTaskStore, recalculateBoqItem, validateResourceBooking, generateSyntheticBoqItems } from './logic.js';
import {
  boqItems,
  boqCategories,
  workItems,
  bookings,
  days,
  phases,
  sites,
  resourcesList
} from './data.js';
import {
  progressOf,
  findConflicts,
  formatEur,
  isBoqScheduled,
  resolveConflictBooking
} from './logic.js';

Grid.Inject(GridEdit, Filter, Sort, Toolbar);
TreeGrid.Inject(TreeEdit, Aggregate, TreeSelection);
Gantt.Inject(GanttEdit, GanttToolbar, GanttSelection);

/* ---------------------------------------------------------
   1. BOQ ESTIMATE (TreeGrid + Edit Quantity & Create Task)
   --------------------------------------------------------- */
export function createBoqGrid(selector, { onProgressChange, onOpenScheduleTask, onCreateTaskRequest, notify }) {
  let syntheticItems = null;

  const getActiveBoqItems = () => syntheticItems || boqItems;

  const buildRows = () => {
    const activeItems = getActiveBoqItems();
    const row = (b) => ({
      ...b,
      rate: b.rate ?? b.value / b.qty,
      scopeType: b.scopeType || 'Original',
      isOverrun: Boolean(b.isOverrun || b.done > b.qty || b.value > (b.originalValue ?? b.value)),
      progress: progressOf(b),
      scheduled: isBoqScheduled(b.code, phases)
    });
    if (syntheticItems) {
      const rows = activeItems.map(row);
      const totalVal = rows.reduce((sum, b) => sum + b.value, 0);
      const earnedVal = rows.reduce((sum, b) => sum + b.value * (b.progress / 100), 0);
      return [{
        code: 'SYN',
        name: `Synthetic Performance Dataset (${rows.length} items)`,
        value: totalVal,
        progress: totalVal > 0 ? Math.round((earnedVal / totalVal) * 100) : 0,
        subtasks: rows
      }];
    }
    return boqCategories.map((cat) => {
      const subtasks = activeItems.filter((b) => cat.codes.includes(b.code)).map(row);
      const totalVal = subtasks.reduce((sum, b) => sum + b.value, 0);
      const earnedVal = subtasks.reduce((sum, b) => sum + b.value * (b.progress / 100), 0);
      const avgProgress = totalVal > 0 ? Math.round((earnedVal / totalVal) * 100) : 0;
      return {
        code: cat.code,
        name: cat.name,
        value: totalVal,
        progress: avgProgress,
        subtasks
      };
    });
  };

  let selectedBoqRow = null;

  const tree = new TreeGrid({
    dataSource: buildRows(),
    childMapping: 'subtasks',
    treeColumnIndex: 1,
    allowSelection: true,
    editSettings: { allowEditing: true, mode: 'Cell' },
    columns: [
      { field: 'code', headerText: 'BoQ Code', isPrimaryKey: true, width: 105, allowEditing: false },
      { field: 'name', headerText: 'Work Item', width: 220, allowEditing: false },
      {
        field: 'scopeType',
        headerText: 'Scope',
        width: 105,
        editType: 'dropdownedit',
        edit: {
          params: {
            dataSource: ['Original', 'Variation'].map((scopeType) => ({ scopeType })),
            fields: { text: 'scopeType', value: 'scopeType' }
          }
        }
      },
      {
        field: 'qty',
        headerText: 'Quantity',
        width: 105,
        textAlign: 'Right',
        editType: 'numericedit',
        edit: { params: { min: 1, decimals: 0, showSpinButton: true } }
      },
      { field: 'unit', headerText: 'Unit', width: 75, textAlign: 'Center', allowEditing: false },
      {
        field: 'rate',
        headerText: 'Unit Rate',
        width: 115,
        format: 'C2',
        textAlign: 'Right',
        editType: 'numericedit',
        edit: { params: { min: 0, decimals: 2, showSpinButton: true } }
      },
      { field: 'value', headerText: 'Contract Amount', width: 175, minWidth: 165, format: 'C0', textAlign: 'Right', allowEditing: false },
      {
        field: 'done',
        headerText: 'Completed Qty',
        width: 130,
        textAlign: 'Right',
        editType: 'numericedit',
        edit: { params: { min: 0, decimals: 0, showSpinButton: true } }
      },
      { field: 'progress', headerText: 'Progress', width: 135, textAlign: 'Center', allowEditing: false }
    ],
    aggregates: [
      {
        showChildSummary: false,
        columns: [
          {
            type: 'Custom',
            field: 'value',
            columnName: 'value',
            format: 'C0',
            customAggregate: () => getActiveBoqItems().reduce((sum, b) => sum + b.value, 0),
            footerTemplate: '<strong>Contract Total: ${Custom}</strong>'
          }
        ]
      }
    ],
    queryCellInfo: (args) => {
      if (args.data.hasChildRecords) {
        args.cell.classList.add('boq-category-cell');
      } else if (args.data.progress === 100) {
        args.cell.classList.add('boq-completed-cell');
      }

      if (!args.data.hasChildRecords && args.data.isOverrun && args.column.field === 'value') {
        args.cell.classList.add('cell-overrun');
        args.cell.title = 'Budget overrun compared to original estimate';
      }

      if (['done', 'qty', 'rate'].includes(args.column.field) && !args.data.hasChildRecords) {
        args.cell.classList.add('boq-editable-cell');
        args.cell.title = 'Click to edit';
      }

      if (args.column.field === 'scopeType' && !args.data.hasChildRecords) {
        const isVar = args.data.scopeType === 'Variation';
        args.cell.innerHTML = `<span class="status-pill ${isVar ? 'status-warning' : 'status-ok'}">${args.data.scopeType || 'Original'}</span>`;
      }

      if (args.column.field === 'progress') {
        const pct = Number(args.data.progress) || 0;
        const barColor = pct === 100 ? '#16a34a' : pct > 0 ? '#2563eb' : '#94a3b8';
        args.cell.innerHTML = `
          <div class="progress-cell">
            <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${barColor}"></div></div>
            <span class="progress-label">${pct}%</span>
          </div>`;
      }
    },
    rowSelected: (args) => {
      selectedBoqRow = args.data && !args.data.hasChildRecords ? args.data : null;
      if (onOpenScheduleTask) onOpenScheduleTask(selectedBoqRow);
    },
    cellEdit: (args) => {
      if (args.rowData.hasChildRecords) args.cancel = true;
    },
    actionComplete: (args) => {
      if (args.requestType !== 'save') return;
      const code = args.data.code;
      const item = getActiveBoqItems().find((b) => b.code === code);
      if (!item) return;
      try {
        if (args.data.scopeType) item.scopeType = args.data.scopeType;
        if (args.data.qty !== item.qty || args.data.rate !== item.rate) {
          recalculateBoqItem(item, { qty: args.data.qty, rate: args.data.rate });
        }
        const done = Number(args.data.done);
        const progress = progressOf({ qty: item.qty, done });
        item.done = done;
        item.isOverrun = item.value > Number(item.originalValue ?? item.value);
        notify(`Updated ${item.name}: ${done}/${item.qty} ${item.unit} (${progress}%) · ${formatEur(item.value)}`, 'success');
        setTimeout(() => {
          tree.dataSource = buildRows();
          onProgressChange(item);
        });
      } catch (e) {
        notify(e.message, 'error');
        setTimeout(() => {
          tree.dataSource = buildRows();
        });
      }
    }
  });
  tree.appendTo(selector);

  const openEditQuantityDialog = () => {
    if (!selectedBoqRow) {
      notify('Please select a BoQ work item row first.', 'warning');
      return;
    }
    const item = boqItems.find((b) => b.code === selectedBoqRow.code);
    if (!item) return;

    const host = document.createElement('div');
    document.body.appendChild(host);

    const content = document.createElement('div');
    content.className = 'dialog-form';
    content.innerHTML = `
      <div class="form-summary-box">
        <div><strong>${item.code} — ${item.name}</strong></div>
        <div class="muted">Contracted Quantity: ${item.qty} ${item.unit} | Contract Amount: ${formatEur(item.value)}</div>
      </div>
      <div class="form-field">
        <label>Completed Quantity (${item.unit}) <span class="req">*</span></label>
        <input id="dlg-boq-done" type="text" />
        <div class="field-hint">Enter a value between 0 and ${item.qty} ${item.unit}.</div>
      </div>
      <div id="dlg-boq-err" class="form-error"></div>
    `;

    let numBox;
    const dialog = new Dialog({
      header: 'Update BoQ Completed Quantity',
      content,
      width: '440px',
      isModal: true,
      showCloseIcon: true,
      buttons: [
        {
          buttonModel: { content: 'Save Quantity', isPrimary: true },
          click: () => {
            const val = Number(numBox.value);
            const errEl = content.querySelector('#dlg-boq-err');
            try {
              const pct = progressOf({ qty: item.qty, done: val });
              item.done = val;
              tree.dataSource = buildRows();
              onProgressChange(item);
              notify(`${item.name} updated to ${val} ${item.unit} (${pct}%). Schedule progress synced.`, 'success');
              dialog.hide();
            } catch (err) {
              errEl.textContent = err.message;
            }
          }
        },
        {
          buttonModel: { content: 'Cancel' },
          click: () => dialog.hide()
        }
      ],
      close: () => {
        dialog.destroy();
        host.remove();
      }
    });
    dialog.appendTo(host);
    numBox = new NumericTextBox({
      value: item.done,
      min: 0,
      max: item.qty,
      decimals: 0,
      format: 'n0'
    });
    numBox.appendTo(content.querySelector('#dlg-boq-done'));
  };

  const openCreateTaskDialog = () => {
    if (!selectedBoqRow) {
      notify('Select a BoQ work item first to create a schedule task.', 'warning');
      return;
    }
    const item = boqItems.find((b) => b.code === selectedBoqRow.code);
    if (!item) return;

    if (isBoqScheduled(item.code, phases)) {
      notify(`"${item.name}" (${item.code}) already has a linked task in the Project Schedule.`, 'warning');
      return;
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const content = document.createElement('div');
    content.className = 'dialog-form';
    content.innerHTML = `
      <div class="form-summary-box">
        <div><strong>${item.code} — ${item.name}</strong></div>
        <div class="muted">Quantity: ${item.qty} ${item.unit} | Value: ${formatEur(item.value)}</div>
      </div>
      <div class="form-field">
        <label>Construction Phase <span class="req">*</span></label>
        <input id="dlg-task-phase" type="text" />
      </div>
      <div class="form-row-2">
        <div class="form-field">
          <label>Start Date <span class="req">*</span></label>
          <input id="dlg-task-start" type="text" />
        </div>
        <div class="form-field">
          <label>Duration (Working Days) <span class="req">*</span></label>
          <input id="dlg-task-dur" type="text" />
        </div>
      </div>
      <div class="form-field">
        <label>Predecessor (Optional)</label>
        <input id="dlg-task-pred" type="text" class="e-input" placeholder="e.g. 5FS or 6FS" />
      </div>
      <div id="dlg-task-err" class="form-error"></div>
    `;

    let phaseDrop, startPicker, durBox;
    const dialog = new Dialog({
      header: 'Create Schedule Task from BoQ Item',
      content,
      width: '480px',
      isModal: true,
      showCloseIcon: true,
      buttons: [
        {
          buttonModel: { content: 'Create Schedule Task', isPrimary: true },
          click: () => {
            const errEl = content.querySelector('#dlg-task-err');
            const phaseId = phaseDrop.value;
            const startDate = startPicker.value;
            const duration = Number(durBox.value);
            const predecessor = content.querySelector('#dlg-task-pred').value.trim();

            if (!phaseId || !startDate || !duration || duration < 1) {
              errEl.textContent = 'Please select a phase, start date, and duration of at least 1 day.';
              return;
            }

            onCreateTaskRequest({
              boqItem: item,
              phaseId,
              startDate,
              duration,
              predecessor
            });
            tree.dataSource = buildRows();
            notify(`Schedule task created for ${item.name} (${item.code}).`, 'success');
            dialog.hide();
          }
        },
        {
          buttonModel: { content: 'Cancel' },
          click: () => dialog.hide()
        }
      ],
      close: () => {
        dialog.destroy();
        host.remove();
      }
    });
    dialog.appendTo(host);

    phaseDrop = new DropDownList({
      dataSource: phases.map((p) => ({ id: p.TaskID, text: p.TaskName })),
      fields: { value: 'id', text: 'text' },
      value: phases[1]?.TaskID || phases[0]?.TaskID
    });
    phaseDrop.appendTo(content.querySelector('#dlg-task-phase'));

    startPicker = new DatePicker({
      value: new Date('2027-01-26T00:00:00'),
      format: 'dd.MM.yyyy'
    });
    startPicker.appendTo(content.querySelector('#dlg-task-start'));

    durBox = new NumericTextBox({
      value: 10,
      min: 1,
      max: 120,
      decimals: 0,
      format: 'n0'
    });
    durBox.appendTo(content.querySelector('#dlg-task-dur'));
  };

  const openImportDialog = () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const content = document.createElement('div');
    content.className = 'dialog-form';
    content.innerHTML = `
      <div class="form-field">
        <label>Paste CSV or JSON BoQ rows (or load a mock variation item)</label>
        <textarea id="dlg-boq-import" class="e-input" rows="5" placeholder='[{"code":"B-600","name":"Roof insulation","category":"Structural Works","unit":"m2","qty":180,"rate":95,"done":0,"scopeType":"Variation"}]'></textarea>
      </div>
      <div id="dlg-boq-import-err" class="form-error"></div>
    `;
    const dialog = new Dialog({
      header: 'Import / Mock BoQ Estimate',
      content,
      width: '520px',
      isModal: true,
      showCloseIcon: true,
      buttons: [
        {
          buttonModel: { content: 'Add Mock Variation Item' },
          click: () => {
            const code = `B-${500 + boqItems.length * 10}`;
            boqItems.push({
              code,
              name: `Variation work ${code}`,
              category: 'Structural Works',
              unit: 'm2',
              qty: 100,
              done: 0,
              rate: 120,
              value: 12000,
              originalValue: 12000,
              scopeType: 'Variation',
              documentId: `VAR-${code}`
            });
            boqCategories[1].codes.push(code);
            tree.dataSource = buildRows();
            onProgressChange(boqItems[boqItems.length - 1]);
            notify(`Added mock variation item ${code}.`, 'success');
            dialog.hide();
          }
        },
        {
          buttonModel: { content: 'Import JSON', isPrimary: true },
          click: () => {
            const raw = content.querySelector('#dlg-boq-import').value.trim();
            const errEl = content.querySelector('#dlg-boq-import-err');
            if (!raw) {
              errEl.textContent = 'Paste a JSON array of BoQ items or click Add Mock Variation Item.';
              return;
            }
            try {
              const parsed = JSON.parse(raw);
              if (!Array.isArray(parsed) || parsed.length === 0) throw new Error('Expected a non-empty JSON array.');
              for (const row of parsed) {
                const qty = Number(row.qty) || 1;
                const rate = Number(row.rate) || 0;
                const value = qty * rate;
                const code = String(row.code || `B-${500 + boqItems.length * 10}`);
                boqItems.push({
                  code,
                  name: String(row.name || 'Imported work item'),
                  category: String(row.category || 'Structural Works'),
                  unit: String(row.unit || 'items'),
                  qty,
                  done: Number(row.done) || 0,
                  rate,
                  value,
                  originalValue: value,
                  scopeType: row.scopeType === 'Variation' ? 'Variation' : 'Original',
                  documentId: String(row.documentId || '')
                });
                if (!boqCategories[1].codes.includes(code)) boqCategories[1].codes.push(code);
              }
              tree.dataSource = buildRows();
              onProgressChange(boqItems[boqItems.length - 1]);
              notify(`Imported ${parsed.length} BoQ item(s).`, 'success');
              dialog.hide();
            } catch (err) {
              errEl.textContent = err.message;
            }
          }
        },
        {
          buttonModel: { content: 'Cancel' },
          click: () => dialog.hide()
        }
      ],
      close: () => {
        dialog.destroy();
        host.remove();
      }
    });
    dialog.appendTo(host);
  };

  return {
    tree,
    getSelectedBoq: () => selectedBoqRow,
    openEditQuantityDialog,
    openCreateTaskDialog,
    openImportDialog,
    setSyntheticItems: (itemsOrNull) => {
      syntheticItems = itemsOrNull;
      tree.dataSource = buildRows();
    },
    refresh: () => {
      tree.dataSource = buildRows();
    }
  };
}

/* ---------------------------------------------------------
   2. TASK MANAGEMENT (Kanban + Grid synchronized)
   --------------------------------------------------------- */
export function createTaskViews(kanbanSelector, gridSelector, { onTasksChanged, notify, ganttSelector = '#task-gantt' }) {
  const taskStore = createMockTaskStore();
  const persistedTasks = taskStore.load();
  if (persistedTasks) workItems.splice(0, workItems.length, ...persistedTasks.map((task) => ({ ...task, Deadline: task.Deadline ? new Date(task.Deadline) : null, StartDate: task.StartDate ? new Date(task.StartDate) : null })));
  let activeSearch = '';
  let activePriority = 'All';

  const getFiltered = () => {
    return workItems
      .filter((w) => {
        const matchesSearch =
          !activeSearch ||
          w.Title.toLowerCase().includes(activeSearch) ||
          w.Assignee.toLowerCase().includes(activeSearch) ||
          w.Id.toLowerCase().includes(activeSearch) ||
          (w.BoqCode || '').toLowerCase().includes(activeSearch);
        const matchesPriority = activePriority === 'All' || w.Priority === activePriority;
        return matchesSearch && matchesPriority;
      })
      .map((w) => ({ ...w }));
  };

  const priorityBadge = (priority) => {
    const cls = priority === 'High' ? 'badge-high' : priority === 'Low' ? 'badge-low' : 'badge-normal';
    return `<span class="prio-badge ${cls}">${priority}</span>`;
  };

  const typeBadge = (type) => {
    const label = type ? type.charAt(0).toUpperCase() + type.slice(1) : 'Task';
    return `<span class="type-badge">${label}</span>`;
  };

  const formatDate = (d) => (d ? new Date(d).toLocaleDateString('lv-LV') : '—');

  const save = (changed) => {
    const snapshots = workItems.map((w) => ({ ...w }));
    for (const c of changed) {
      const target = workItems.find((w) => w.Id === c.Id);
      if (target) Object.assign(target, c);
    }
    try {
      taskStore.save(workItems);
      refresh();
      if (onTasksChanged) onTasksChanged();
    } catch (err) {
      workItems.splice(0, workItems.length, ...snapshots);
      refresh();
      if (notify) notify(err.message, 'error');
    }
  };

  const kanban = new Kanban({
    dataSource: getFiltered(),
    keyField: 'Status',
    columns: [
      { headerText: 'New', keyField: 'New' },
      { headerText: 'In Progress', keyField: 'InProgress' },
      { headerText: 'In Review', keyField: 'InReview' },
      { headerText: 'Completed', keyField: 'Completed' }
    ],
    cardSettings: {
      headerField: 'Id',
      contentField: 'Title',
      template: (data) => `
        <div class="kanban-card-inner">
          <div class="kanban-card-top">
            <span class="kanban-id">${data.Id} · ${data.BoqCode || 'General'}</span>
            ${priorityBadge(data.Priority)}
          </div>
          <div class="kanban-title">${data.Title}</div>
          <div class="kanban-meta">
            <span>${typeBadge(data.Type)}</span>
            <span class="kanban-assignee">👤 ${data.Assignee}</span>
          </div>
          <div class="kanban-footer">
            <span class="kanban-deadline">Due: ${formatDate(data.Deadline)}</span>
          </div>
        </div>`
    },
    dragStop: (args) => {
      setTimeout(() => {
        save(args.data);
        const item = args.data?.[0];
        if (item && notify) {
          notify(`Moved "${item.Title}" to ${item.Status}.`, 'success');
        }
      });
    },
    dialogOpen: (args) => {
      // Prevent default raw Kanban dialog; use our friendly Edit Task dialog
      args.cancel = true;
      if (args.data) openTaskDialog(args.data);
    }
  });
  kanban.appendTo(kanbanSelector);

  const grid = new Grid({
    dataSource: getFiltered(),
    allowFiltering: true,
    allowSorting: true,
    editSettings: { allowEditing: true, mode: 'Normal' },
    toolbar: ['Edit', 'Update', 'Cancel'],
    columns: [
      { field: 'Id', headerText: 'ID', isPrimaryKey: true, width: 80 },
      { field: 'Title', headerText: 'Task Title', width: 220, validationRules: { required: true } },
      {
        field: 'Type',
        headerText: 'Type',
        width: 110,
        editType: 'dropdownedit',
        edit: {
          params: {
            dataSource: ['task', 'defect', 'RFI', 'inspection', 'safety', 'milestone'].map((Type) => ({ Type })),
            fields: { text: 'Type', value: 'Type' }
          }
        }
      },
      {
        field: 'Status',
        headerText: 'Stage',
        width: 130,
        editType: 'dropdownedit',
        edit: {
          params: {
            dataSource: ['New', 'InProgress', 'InReview', 'Completed'].map((Status) => ({ Status })),
            fields: { text: 'Status', value: 'Status' }
          }
        }
      },
      {
        field: 'Priority',
        headerText: 'Priority',
        width: 110,
        editType: 'dropdownedit',
        edit: {
          params: {
            dataSource: ['High', 'Normal', 'Low'].map((Priority) => ({ Priority })),
            fields: { text: 'Priority', value: 'Priority' }
          }
        }
      },
      {
        field: 'Assignee',
        headerText: 'Assigned Crew / Person',
        width: 165,
        editType: 'dropdownedit',
        edit: {
          params: {
            dataSource: ['Concrete crew', 'Electrical crew', 'Excavator', 'Mobile crane', 'Site Engineer'].map(
              (Assignee) => ({ Assignee })
            ),
            fields: { text: 'Assignee', value: 'Assignee' }
          }
        }
      },
      { field: 'Deadline', headerText: 'Deadline', type: 'date', format: 'dd.MM.yyyy', width: 120 },
      {
        field: 'Progress',
        headerText: 'Progress %',
        width: 115,
        editType: 'numericedit',
        edit: { params: { min: 0, max: 100, decimals: 0 } }
      },
      { field: 'BoqCode', headerText: 'BoQ Code', width: 100 },
      { field: 'DocumentId', headerText: 'Document ID', width: 120 }
    ],
    actionComplete: (args) => {
      if (args.requestType === 'save') {
        setTimeout(() => {
          save([args.data]);
          if (notify) notify(`Updated task "${args.data.Title}".`, 'success');
        });
      }
    }
  });
  grid.appendTo(gridSelector);

  function openTaskDialog(existingTask = null) {
    const isEdit = Boolean(existingTask);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const content = document.createElement('div');
    content.className = 'dialog-form';
    content.innerHTML = `
      <div class="form-field">
        <label>Task Title <span class="req">*</span></label>
        <input id="dlg-t-title" type="text" class="e-input" value="${isEdit ? existingTask.Title : ''}" placeholder="e.g. Inspect rebar spacing" />
      </div>
      <div class="form-row-2">
        <div class="form-field">
          <label>Workflow Stage <span class="req">*</span></label>
          <input id="dlg-t-status" type="text" />
        </div>
        <div class="form-field">
          <label>Priority <span class="req">*</span></label>
          <input id="dlg-t-prio" type="text" />
        </div>
      </div>
      <div class="form-row-2">
        <div class="form-field">
          <label>Assigned Crew / Person <span class="req">*</span></label>
          <input id="dlg-t-assignee" type="text" />
        </div>
        <div class="form-field">
          <label>Deadline <span class="req">*</span></label>
          <input id="dlg-t-deadline" type="text" />
        </div>
      </div>
      <div class="form-row-2">
        <div class="form-field">
          <label>Task Type</label>
          <input id="dlg-t-type" type="text" />
        </div>
        <div class="form-field">
          <label>Linked BoQ Code</label>
          <input id="dlg-t-boq" type="text" />
        </div>
      </div>
      <div class="form-row-2">
        <div class="form-field">
          <label>Progress %</label>
          <input id="dlg-t-progress" type="text" />
        </div>
        <div class="form-field">
          <label>Document ID</label>
          <input id="dlg-t-doc" type="text" class="e-input" value="${isEdit ? (existingTask.DocumentId || '') : ''}" placeholder="e.g. RFI-14 or DOC-205" />
        </div>
      </div>
      <div id="dlg-t-err" class="form-error"></div>
    `;

    let statusDrop, prioDrop, assigneeDrop, deadlinePicker, typeDrop, boqDrop, progressBox;
    const dialog = new Dialog({
      header: isEdit ? `Edit Task ${existingTask.Id}` : 'New Construction Task',
      content,
      width: '520px',
      isModal: true,
      showCloseIcon: true,
      buttons: [
        {
          buttonModel: { content: isEdit ? 'Save Changes' : 'Create Task', isPrimary: true },
          click: () => {
            const title = content.querySelector('#dlg-t-title').value.trim();
            const errEl = content.querySelector('#dlg-t-err');
            if (!title) {
              errEl.textContent = 'Task title is required.';
              return;
            }
            if (isEdit) {
              save([{
                Id: existingTask.Id,
                Title: title,
                Status: statusDrop.value,
                Priority: prioDrop.value,
                Assignee: assigneeDrop.value,
                Deadline: deadlinePicker.value || new Date(),
                Type: typeDrop.value,
                BoqCode: boqDrop.value,
                Progress: Number(progressBox.value) || 0,
                DocumentId: content.querySelector('#dlg-t-doc').value.trim()
              }]);
              notify(`Updated "${title}".`, 'success');
            } else {
              const snapshots = workItems.map((w) => ({ ...w }));
              const nextNum = Math.max(0, ...workItems.map((w) => Number(w.Id.replace(/\D/g, '')) || 0)) + 1;
              const deadline = deadlinePicker.value || new Date('2027-01-15T00:00:00');
              workItems.push({
                Id: `T-${nextNum}`,
                Title: title,
                Status: statusDrop.value,
                Priority: prioDrop.value,
                Assignee: assigneeDrop.value,
                StartDate: new Date(deadline.getTime() - 4 * 86400000),
                Deadline: deadline,
                Type: typeDrop.value,
                BoqCode: boqDrop.value,
                Progress: Number(progressBox.value) || 0,
                DocumentId: content.querySelector('#dlg-t-doc').value.trim(),
                Predecessor: ''
              });
              try {
                taskStore.save(workItems);
                refresh();
                if (onTasksChanged) onTasksChanged();
                notify(`Created task T-${nextNum}: "${title}".`, 'success');
              } catch (err) {
                workItems.splice(0, workItems.length, ...snapshots);
                refresh();
                errEl.textContent = err.message;
                return;
              }
            }
            dialog.hide();
          }
        },
        {
          buttonModel: { content: 'Cancel' },
          click: () => dialog.hide()
        }
      ],
      close: () => {
        dialog.destroy();
        host.remove();
      }
    });
    dialog.appendTo(host);

    statusDrop = new DropDownList({
      dataSource: [
        { id: 'New', text: 'New' },
        { id: 'InProgress', text: 'In Progress' },
        { id: 'InReview', text: 'In Review' },
        { id: 'Completed', text: 'Completed' }
      ],
      fields: { value: 'id', text: 'text' },
      value: isEdit ? existingTask.Status : 'New'
    });
    statusDrop.appendTo(content.querySelector('#dlg-t-status'));

    prioDrop = new DropDownList({
      dataSource: ['High', 'Normal', 'Low'],
      value: isEdit ? existingTask.Priority : 'Normal'
    });
    prioDrop.appendTo(content.querySelector('#dlg-t-prio'));

    assigneeDrop = new DropDownList({
      dataSource: ['Concrete crew', 'Electrical crew', 'Excavator', 'Mobile crane', 'Site Engineer'],
      value: isEdit ? existingTask.Assignee : 'Concrete crew'
    });
    assigneeDrop.appendTo(content.querySelector('#dlg-t-assignee'));

    deadlinePicker = new DatePicker({
      value: isEdit && existingTask.Deadline ? new Date(existingTask.Deadline) : new Date('2027-01-15T00:00:00'),
      format: 'dd.MM.yyyy'
    });
    deadlinePicker.appendTo(content.querySelector('#dlg-t-deadline'));

    typeDrop = new DropDownList({
      dataSource: ['task', 'defect', 'RFI', 'inspection', 'safety', 'milestone'],
      value: isEdit ? existingTask.Type : 'task'
    });
    typeDrop.appendTo(content.querySelector('#dlg-t-type'));

    progressBox = new NumericTextBox({
      value: isEdit ? Number(existingTask.Progress) || 0 : 0,
      min: 0,
      max: 100,
      decimals: 0,
      format: 'n0'
    });
    progressBox.appendTo(content.querySelector('#dlg-t-progress'));

    boqDrop = new DropDownList({
      dataSource: boqItems.map((b) => ({ code: b.code, label: `${b.code} — ${b.name}` })),
      fields: { value: 'code', text: 'label' },
      value: isEdit ? existingTask.BoqCode : boqItems[0]?.code
    });
    boqDrop.appendTo(content.querySelector('#dlg-t-boq'));
  }

  let taskGantt = null;

  const toTaskGanttRows = () =>
    getFiltered().map((w) => {
      const end = w.Deadline ? new Date(w.Deadline) : new Date('2027-01-15T00:00:00');
      const start = w.StartDate ? new Date(w.StartDate) : new Date(end.getTime() - 4 * 86400000);
      return {
        TaskID: Number(String(w.Id).replace(/\D/g, '')) || 1,
        WorkItemId: w.Id,
        TaskName: w.Title,
        StartDate: start,
        EndDate: end,
        Progress: Number(w.Progress) || 0,
        Predecessor: w.Predecessor || '',
        Assignee: w.Assignee,
        Type: w.Type,
        BoqCode: w.BoqCode || '',
        DocumentId: w.DocumentId || ''
      };
    });

  const ensureTaskGantt = () => {
    const host = document.querySelector(ganttSelector);
    if (!host) return null;
    if (!taskGantt) {
      taskGantt = new Gantt({
        dataSource: toTaskGanttRows(),
        taskFields: {
          id: 'TaskID',
          name: 'TaskName',
          startDate: 'StartDate',
          endDate: 'EndDate',
          progress: 'Progress',
          dependency: 'Predecessor'
        },
        columns: [
          { field: 'WorkItemId', headerText: 'ID', width: 75, allowEditing: false },
          { field: 'TaskName', headerText: 'Task Title', width: 200 },
          { field: 'Type', headerText: 'Type', width: 95, allowEditing: false },
          { field: 'Assignee', headerText: 'Assignee', width: 135, allowEditing: false },
          { field: 'EndDate', headerText: 'Deadline', width: 115, format: 'dd.MM.yyyy' },
          { field: 'Progress', headerText: 'Progress %', width: 110, textAlign: 'Right' }
        ],
        dateFormat: 'dd.MM.yyyy',
        height: '440px',
        editSettings: { allowEditing: true, allowTaskbarEditing: true, mode: 'Auto' },
        actionComplete: (args) => {
          if (args.requestType === 'save' && args.data?.WorkItemId) {
            save([{
              Id: args.data.WorkItemId,
              Title: args.data.TaskName,
              StartDate: args.data.StartDate,
              Deadline: args.data.EndDate,
              Progress: Number(args.data.Progress) || 0,
              Predecessor: args.data.Predecessor || ''
            }]);
          }
        },
        taskbarEdited: (args) => {
          if (args.data?.WorkItemId) {
            save([{
              Id: args.data.WorkItemId,
              StartDate: args.data.StartDate,
              Deadline: args.data.EndDate,
              Progress: Number(args.data.Progress) || 0
            }]);
          }
        }
      });
      taskGantt.appendTo(host);
    }
    return taskGantt;
  };

  function refresh() {
    const filtered = getFiltered();
    kanban.dataSource = filtered;
    grid.dataSource = filtered;
    if (taskGantt) taskGantt.dataSource = toTaskGanttRows();
  }

  return {
    kanban,
    grid,
    ensureTaskGantt,
    setSimulateError: (flag) => taskStore.setSimulateError(flag),
    setFilter: ({ search, priority }) => {
      if (search !== undefined) activeSearch = search.trim().toLowerCase();
      if (priority !== undefined) activePriority = priority;
      refresh();
    },
    openTaskDialog,
    refresh
  };
}

/* ---------------------------------------------------------
   3. RESOURCE PLANNING (Weekly Matrix + Conflict Resolution)
   --------------------------------------------------------- */
export function createResourceWeek(selector, conflictsHostSelector, { onBookingsChanged, notify }) {
  const host = document.querySelector(selector);
  const conflictsHost = document.querySelector(conflictsHostSelector);
  const names = [...new Set(bookings.map((b) => b.resource))];

  const formatSiteCell = (rawSites) => {
    if (!rawSites.length) return 'Available';
    return rawSites
      .map((s) => (s === 'A' ? 'Site A' : s === 'B' ? 'Site B' : s === 'Maint' ? 'Maintenance' : s === 'Absent' ? 'Absent' : s))
      .join(' + ');
  };

  const openReassignDialog = (resourceName, day) => {
    const existing = bookings.filter((b) => b.resource === resourceName && b.day === day);
    const hostEl = document.createElement('div');
    document.body.appendChild(hostEl);
    const content = document.createElement('div');
    content.className = 'dialog-form';
    content.innerHTML = `
      <div class="form-summary-box">
        <div><strong>${resourceName}</strong> · ${day}</div>
        <div class="muted">Reassign site, move to another day, or mark Maintenance / Absent.</div>
      </div>
      <div class="form-row-2">
        <div class="form-field">
          <label>Target Day</label>
          <input id="dlg-re-day" type="text" />
        </div>
        <div class="form-field">
          <label>Assignment</label>
          <input id="dlg-re-site" type="text" />
        </div>
      </div>
      <div id="dlg-re-err" class="form-error"></div>
    `;

    let dayDrop, siteDrop;
    const dialog = new Dialog({
      header: 'Reassign Resource Allocation',
      content,
      width: '460px',
      isModal: true,
      showCloseIcon: true,
      buttons: [
        {
          buttonModel: { content: 'Save Assignment', isPrimary: true },
          click: () => {
            const targetDay = dayDrop.value;
            const targetSite = siteDrop.value;
            const errEl = content.querySelector('#dlg-re-err');
            if (targetSite !== 'Available') {
              const check = validateResourceBooking(bookings, resourceName, targetDay, targetSite, existing[0]);
              if (!check.ok) {
                errEl.textContent = check.reason;
                return;
              }
            }
            for (let i = bookings.length - 1; i >= 0; i--) {
              if (bookings[i].resource === resourceName && bookings[i].day === day) bookings.splice(i, 1);
            }
            if (targetSite !== 'Available') {
              bookings.push({ resource: resourceName, day: targetDay, site: targetSite });
            }
            render();
            if (onBookingsChanged) onBookingsChanged();
            notify(`Updated ${resourceName} (${targetDay}): ${targetSite}.`, 'success');
            dialog.hide();
          }
        },
        {
          buttonModel: { content: 'Cancel' },
          click: () => dialog.hide()
        }
      ],
      close: () => {
        dialog.destroy();
        hostEl.remove();
      }
    });
    dialog.appendTo(hostEl);

    dayDrop = new DropDownList({ dataSource: days, value: day });
    dayDrop.appendTo(content.querySelector('#dlg-re-day'));

    siteDrop = new DropDownList({
      dataSource: [
        { id: 'A', text: 'Site A' },
        { id: 'B', text: 'Site B' },
        { id: 'Maint', text: 'Maintenance' },
        { id: 'Absent', text: 'Absent' },
        { id: 'Available', text: 'Available (Clear)' }
      ],
      fields: { value: 'id', text: 'text' },
      value: existing[0]?.site || 'Available'
    });
    siteDrop.appendTo(content.querySelector('#dlg-re-site'));
  };

  const openResolveDialog = (conflict) => {
    const hostEl = document.createElement('div');
    document.body.appendChild(hostEl);
    const content = document.createElement('div');
    content.className = 'dialog-form';
    content.innerHTML = `
      <div class="alert-banner alert-warning" style="margin-bottom:12px;">
        <strong>Conflict Detected:</strong> ${conflict.resource} is double-booked on <strong>${conflict.day}</strong> across ${conflict.sites.map((s) => `Site ${s}`).join(' and ')}.
      </div>
      <div class="form-field">
        <label>Select the primary site to keep for ${conflict.day} <span class="req">*</span></label>
        <input id="dlg-res-site" type="text" />
      </div>
    `;

    let siteDrop;
    const dialog = new Dialog({
      header: 'Resolve Resource Allocation Conflict',
      content,
      width: '460px',
      isModal: true,
      showCloseIcon: true,
      buttons: [
        {
          buttonModel: { content: 'Confirm Assignment', isPrimary: true },
          click: () => {
            const keepSite = siteDrop.value;
            resolveConflictBooking(bookings, conflict.resource, conflict.day, keepSite);
            render();
            if (onBookingsChanged) onBookingsChanged();
            notify(
              `Resolved ${conflict.resource} (${conflict.day}) conflict: assigned exclusively to ${sites[keepSite] || `Site ${keepSite}`}.`,
              'success'
            );
            dialog.hide();
          }
        },
        {
          buttonModel: { content: 'Cancel' },
          click: () => dialog.hide()
        }
      ],
      close: () => {
        dialog.destroy();
        hostEl.remove();
      }
    });
    dialog.appendTo(hostEl);

    siteDrop = new DropDownList({
      dataSource: conflict.sites.map((s) => ({ id: s, text: sites[s] || `Site ${s}` })),
      fields: { value: 'id', text: 'text' },
      value: conflict.sites[0]
    });
    siteDrop.appendTo(content.querySelector('#dlg-res-site'));
  };

  const render = () => {
    const conflicts = findConflicts(bookings);
    const data = names.map((name) => {
      const meta = resourcesList.find((r) => r.resourceName.toLowerCase() === name.toLowerCase());
      const row = {
        Resource: name,
        Role: meta ? meta.role : 'Field Resource'
      };
      for (const day of days) {
        const daySites = bookings.filter((b) => b.resource === name && b.day === day).map((b) => b.site);
        row[day] = formatSiteCell(daySites);
      }
      row.Status = conflicts.some((c) => c.resource === name)
        ? 'Conflict'
        : bookings.some((b) => b.resource === name && (b.site === 'Maint' || b.site === 'Absent'))
          ? 'Restricted'
          : 'OK';
      return row;
    });

    host.innerHTML = '';
    const tableDiv = host.appendChild(document.createElement('div'));
    new Grid({
      dataSource: data,
      columns: [
        { field: 'Resource', headerText: 'Resource', width: 155 },
        { field: 'Role', headerText: 'Category / Role', width: 185 },
        ...days.map((day) => ({ field: day, headerText: day, width: 120, textAlign: 'Center' })),
        { field: 'Status', headerText: 'Status', width: 110, textAlign: 'Center' }
      ],
      queryCellInfo: (args) => {
        const colField = args.column.field;
        const val = args.data[colField];
        if (conflicts.some((c) => c.resource === args.data.Resource && c.day === colField)) {
          args.cell.classList.add('cell-conflict');
        } else if (val === 'Maintenance') {
          args.cell.classList.add('cell-maint');
        } else if (val === 'Absent') {
          args.cell.classList.add('cell-absent');
        } else if (val === 'Available') {
          args.cell.classList.add('cell-free');
        } else if (days.includes(colField)) {
          args.cell.classList.add('cell-assigned');
        }

        if (days.includes(colField)) {
          args.cell.style.cursor = 'pointer';
          args.cell.title = 'Click to reassign or reschedule';
          args.cell.addEventListener('click', () => openReassignDialog(args.data.Resource, colField));
        }

        if (colField === 'Status') {
          args.cell.innerHTML =
            val === 'Conflict'
              ? '<span class="status-pill status-danger">Conflict</span>'
              : '<span class="status-pill status-ok">Balanced</span>';
        }
      }
    }).appendTo(tableDiv);

    if (conflictsHost) {
      conflictsHost.innerHTML = '';
      if (conflicts.length === 0) {
        conflictsHost.innerHTML = `
          <div class="alert-banner alert-success">
            <strong>No Resource Conflicts:</strong> All crews and heavy equipment have balanced assignments across Site A and Site B.
          </div>`;
      } else {
        for (const c of conflicts) {
          const card = document.createElement('div');
          card.className = 'alert-banner alert-warning conflict-card';
          card.innerHTML = `
            <div>
              <strong>${c.resource} has conflicting assignments on ${c.day}.</strong>
              <div class="muted">Currently double-booked on ${c.sites.map((s) => sites[s] || `Site ${s}`).join(' and ')}.</div>
            </div>
          `;
          const btn = document.createElement('button');
          btn.className = 'btn btn-primary';
          btn.textContent = 'Resolve Conflict';
          btn.onclick = () => openResolveDialog(c);
          card.appendChild(btn);
          conflictsHost.appendChild(card);
        }
      }
    }
  };

  render();
  return { render };
}
