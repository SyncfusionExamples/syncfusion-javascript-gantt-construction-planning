export function createLazyController(create) {
  let instance = null;
  return {
    getOrCreate() {
      if (!instance) instance = create();
      return instance;
    },
    getIfCreated() {
      return instance;
    }
  };
}

// Business rules, kept free of UI controls so they can be tested.
export function progressOf({ qty, done }) {
  if (done < 0) throw new RangeError('Completed quantity cannot be negative');
  if (qty <= 0) return 0;                       // POC rule: no quantity means 0 %
  if (done > qty) throw new RangeError('Completed quantity exceeds contracted quantity');
  return Math.round((done / qty) * 100);
}

export function applyGanttProgressToBoq(boqItems, boqCode, progress) {
  if (!boqCode) return null;
  const item = boqItems.find((b) => b.code === boqCode);
  if (!item) return null;
  const clamped = Math.max(0, Math.min(100, Number(progress) || 0));
  item.done = Math.round((Number(item.qty) || 0) * (clamped / 100));
  return item;
}

export function recalculateBoqItem(item, changes = {}) {
  const qty = changes.qty === undefined ? Number(item.qty) : Number(changes.qty);
  const rate = changes.rate === undefined ? Number(item.rate ?? (Number(item.value) / Number(item.qty))) : Number(changes.rate);
  if (!Number.isFinite(qty) || qty <= 0) throw new RangeError('Contracted quantity must be greater than zero');
  if (!Number.isFinite(rate) || rate < 0) throw new RangeError('Unit rate cannot be negative');
  item.qty = qty;
  item.rate = rate;
  item.value = Math.round(qty * rate * 100) / 100;
  item.isOverrun = Number(item.done) > qty || item.value > Number(item.originalValue ?? item.value);
  return item;
}

export function validateResourceBooking(bookings, resource, day, site, replacing = null) {
  const occupied = bookings.filter((b) => b.resource === resource && b.day === day && b !== replacing);
  if (occupied.some((b) => b.site === 'Maint')) return { ok: false, reason: 'Resource is reserved for maintenance.' };
  if (occupied.some((b) => b.site === 'Absent')) return { ok: false, reason: 'Resource is marked absent.' };
  if (site === 'Maint' || site === 'Absent') return { ok: true };
  if (occupied.some((b) => b.site === site)) return { ok: false, reason: 'Resource is already assigned to this site on that day.' };
  if (occupied.length) return { ok: false, reason: 'Resource is already assigned elsewhere on that day.' };
  return { ok: true };
}

export function createMockTaskStore(key = 'bikus-work-items', storage = globalThis.localStorage) {
  let simulateError = false;
  return {
    load() {
      const saved = storage?.getItem(key);
      return saved ? JSON.parse(saved) : null;
    },
    save(items) {
      if (simulateError) throw new Error('Mock API save failed. Changes were not persisted.');
      storage?.setItem(key, JSON.stringify(items));
      return items;
    },
    setSimulateError(value) {
      simulateError = Boolean(value);
    }
  };
}

export function generateSyntheticBoqItems(count = 500) {
  const names = ['Temporary works', 'Reinforcement', 'Ductwork', 'Lighting', 'Floor finishes', 'Fire protection'];
  const units = ['m2', 'm3', 't', 'points', 'items'];
  return Array.from({ length: count }, (_, index) => {
    const id = index + 1;
    const qty = 10 + (id % 490);
    const rate = 25 + (id % 875);
    return {
      code: `S-${String(id).padStart(4, '0')}`,
      name: `${names[index % names.length]} ${id}`,
      category: 'Synthetic Dataset',
      unit: units[index % units.length],
      qty,
      done: Math.floor(qty * ((id % 11) / 10)),
      rate,
      value: qty * rate,
      originalValue: qty * rate,
      scopeType: 'Original',
      documentId: ''
    };
  });
}

export function findConflicts(bookings) {
  const slots = new Map();
  for (const b of bookings) {
    const key = `${b.resource}|${b.day}`;
    slots.set(key, [...(slots.get(key) || []), b.site]);
  }
  return [...slots]
    .filter(([, sites]) => sites.length > 1)
    .map(([key, sites]) => {
      const [resource, day] = key.split('|');
      return { resource, day, sites };
    });
}

export function formatEur(amount, decimals = 0) {
  return new Intl.NumberFormat('en-IE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(Number(amount) || 0);
}

export function isBoqScheduled(boqCode, phases) {
  if (!boqCode) return false;
  return phases.some((p) => (p.subtasks || []).some((t) => t.boqCode === boqCode));
}

export function resolveConflictBooking(bookings, resource, day, keepSite) {
  let kept = false;
  for (let i = bookings.length - 1; i >= 0; i--) {
    const b = bookings[i];
    if (b.resource === resource && b.day === day) {
      if (b.site === keepSite && !kept) {
        kept = true;
      } else {
        bookings.splice(i, 1);
      }
    }
  }
  return bookings;
}

export function calculateDashboardMetrics({ boqItems, phases, workItems, bookings, referenceDate = new Date('2026-12-20T00:00:00') }) {
  const totalContractValue = boqItems.reduce((sum, item) => sum + (Number(item.value) || 0), 0);
  const earnedValue = boqItems.reduce((sum, item) => {
    const pct = progressOf(item) / 100;
    return sum + (Number(item.value) || 0) * pct;
  }, 0);
  const overallProgress = totalContractValue > 0 ? Math.round((earnedValue / totalContractValue) * 100) : 0;

  const allTasks = phases.flatMap((p) => p.subtasks || []);
  const totalActivities = allTasks.length;

  let completedActivities = 0;
  let delayedActivities = 0;

  for (const t of allTasks) {
    const boq = t.boqCode ? boqItems.find((b) => b.code === t.boqCode) : null;
    const progress = boq ? progressOf(boq) : (Number(t.Progress) || 0);
    if (progress >= 100) {
      completedActivities++;
    } else if (t.BaselineEndDate && new Date(t.BaselineEndDate) < referenceDate) {
      delayedActivities++;
    }
  }

  const activeTasks = workItems.filter((w) => w.Status !== 'Completed').length;
  const conflicts = findConflicts(bookings);

  return {
    totalContractValue,
    earnedValue,
    overallProgress,
    totalActivities,
    completedActivities,
    delayedActivities,
    activeTasks,
    totalWorkItems: workItems.length,
    conflictCount: conflicts.length,
    conflicts
  };
}
