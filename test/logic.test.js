import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  progressOf,
  findConflicts,
  formatEur,
  isBoqScheduled,
  resolveConflictBooking,
  calculateDashboardMetrics,
  createLazyController,
  applyGanttProgressToBoq,
  recalculateBoqItem,
  validateResourceBooking,
  createMockTaskStore
} from '../src/logic.js';
import { boqItems, bookings, phases, workItems } from '../src/data.js';

test('progress matches the sample BoQ', () => {
  assert.deepEqual(boqItems.map(progressOf), [100, 65, 20, 0, 0]);
});

test('quantity limits', () => {
  assert.equal(progressOf({ qty: 0, done: 0 }), 0);
  assert.throws(() => progressOf({ qty: 10, done: -1 }));
  assert.throws(() => progressOf({ qty: 10, done: 11 }));
});

test('only the Thursday electrical crew conflicts', () => {
  assert.deepEqual(findConflicts(bookings), [{ resource: 'Electrical crew', day: 'Thu', sites: ['A', 'B'] }]);
});

test('isBoqScheduled detects linked vs unlinked BoQ items', () => {
  assert.equal(isBoqScheduled('B-100', phases), true);
  assert.equal(isBoqScheduled('B-500', phases), false);
});

test('resolveConflictBooking removes duplicate site assignment for the chosen site', () => {
  const sample = [
    { resource: 'Electrical crew', day: 'Thu', site: 'A' },
    { resource: 'Electrical crew', day: 'Thu', site: 'B' },
    { resource: 'Concrete crew', day: 'Mon', site: 'A' }
  ];
  resolveConflictBooking(sample, 'Electrical crew', 'Thu', 'A');
  assert.equal(findConflicts(sample).length, 0);
  assert.deepEqual(sample, [
    { resource: 'Electrical crew', day: 'Thu', site: 'A' },
    { resource: 'Concrete crew', day: 'Mon', site: 'A' }
  ]);
});

test('calculateDashboardMetrics computes live totals from project data', () => {
  const metrics = calculateDashboardMetrics({ boqItems, phases, workItems, bookings });
  assert.equal(metrics.totalContractValue, 204000);
  assert.equal(metrics.totalActivities, 5);
  assert.equal(metrics.completedActivities, 1);
  assert.equal(metrics.delayedActivities, 1);
  assert.equal(metrics.activeTasks, 3);
  assert.equal(metrics.conflictCount, 1);
  assert.equal(metrics.overallProgress, 32);
});

test('formatEur formats currency cleanly', () => {
  assert.equal(formatEur(36000), '€36,000');
});

test('grid dropdown choices are record collections keyed by their task field', async () => {
  const { DataManager, Predicate, Query } = (await import('@syncfusion/ej2-data')).default;

  for (const [field, choices] of Object.entries({
    Type: ['defect', 'inspection', 'safety', 'milestone'],
    Status: ['New', 'InProgress', 'InReview', 'Completed'],
    Priority: ['High', 'Normal', 'Low'],
    Assignee: ['Concrete crew', 'Electrical crew', 'Excavator', 'Mobile crane', 'Site Engineer']
  })) {
    const stringRows = new DataManager(choices).executeLocal(
      new Query().where(new Predicate(field, 'notequal', null, true, false)).select(field)
    );
    assert.deepEqual(stringRows, []);

    const recordRows = new DataManager(choices.map((value) => ({ [field]: value }))).executeLocal(
      new Query().where(new Predicate(field, 'notequal', null, true, false)).select(field)
    );
    assert.deepEqual(recordRows.map((row) => row[field]), choices);
  }
});

test('createLazyController defers initialization until getOrCreate is called', () => {
  let calls = 0;
  const controller = createLazyController(() => {
    calls++;
    return { id: calls };
  });

  assert.equal(controller.getIfCreated(), null);
  assert.equal(calls, 0);

  const first = controller.getOrCreate();
  const second = controller.getOrCreate();
  assert.equal(calls, 1);
  assert.strictEqual(first, second);
  assert.strictEqual(controller.getIfCreated(), first);
});

test('applyGanttProgressToBoq updates BoQ done quantity from Gantt progress percentage', () => {
  const sampleBoq = [{ code: 'B-300', name: 'Structural steel frame', qty: 40, unit: 't', value: 120000, done: 8 }];
  const updated = applyGanttProgressToBoq(sampleBoq, 'B-300', 50);

  assert.equal(updated.done, 20);
  assert.equal(progressOf(updated), 50);
  assert.equal(applyGanttProgressToBoq(sampleBoq, 'MISSING', 75), null);
});

test('recalculateBoqItem updates value, clamps/validates qty & rate, and flags budget overrun', () => {
  const item = { code: 'B-200', name: 'Concrete', qty: 200, rate: 180, value: 36000, originalValue: 36000, done: 130, scopeType: 'Original' };
  const updated = recalculateBoqItem(item, { qty: 250, rate: 200 });
  assert.equal(updated.value, 50000);
  assert.equal(updated.isOverrun, true);
  assert.throws(() => recalculateBoqItem(item, { qty: -5 }));
  assert.throws(() => recalculateBoqItem(item, { rate: -10 }));
});

test('validateResourceBooking blocks Maintenance and Absent days', () => {
  const sample = [
    { resource: 'Mobile crane', day: 'Thu', site: 'Maint' },
    { resource: 'Concrete crew', day: 'Fri', site: 'Absent' },
    { resource: 'Concrete crew', day: 'Mon', site: 'A' }
  ];
  assert.equal(validateResourceBooking(sample, 'Mobile crane', 'Thu', 'A').ok, false);
  assert.equal(validateResourceBooking(sample, 'Concrete crew', 'Fri', 'B').ok, false);
  assert.equal(validateResourceBooking(sample, 'Concrete crew', 'Tue', 'B').ok, true);
});

test('createMockTaskStore persists tasks and surfaces simulated API errors', () => {
  const memory = new Map();
  const storage = {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => memory.set(k, v)
  };
  const store = createMockTaskStore('test-tasks', storage);
  store.save([{ Id: 'T-1', Title: 'Door alignment', Status: 'New' }]);
  assert.equal(store.load().length, 1);

  store.setSimulateError(true);
  assert.throws(() => store.save([{ Id: 'T-1', Title: 'Door alignment', Status: 'InReview' }]));
});
