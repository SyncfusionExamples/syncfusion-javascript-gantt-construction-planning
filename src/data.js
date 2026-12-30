// Fictional sample data. BoQ codes are the stable link between estimate and schedule.
export const projectInfo = {
  name: 'Riga Commercial Office Construction',
  client: 'BIKUS Development SIA',
  location: 'Riga, Latvia',
  currency: 'EUR',
  referenceDate: new Date('2026-12-20T00:00:00')
};

export const boqCategories = [
  { code: 'A', name: 'Groundworks & Foundations', codes: ['B-100', 'B-200'] },
  { code: 'B', name: 'Structural & Electrical Works', codes: ['B-300', 'B-400', 'B-500'] }
];

export const boqItems = [
  { code: 'B-100', name: 'Excavation', category: 'Groundworks', unit: 'm3', qty: 500, done: 500, rate: 50, value: 25000, originalValue: 25000, scopeType: 'Original', documentId: 'DOC-100' },
  { code: 'B-200', name: 'Concrete foundation', category: 'Foundations', unit: 'm3', qty: 200, done: 130, rate: 180, value: 36000, originalValue: 36000, scopeType: 'Original', documentId: 'DOC-200' },
  { code: 'B-300', name: 'Structural steel', category: 'Structural Works', unit: 't', qty: 40, done: 8, rate: 2000, value: 80000, originalValue: 80000, scopeType: 'Original', documentId: 'DOC-300' },
  { code: 'B-400', name: 'Electrical installation', category: 'Electrical Works', unit: 'points', qty: 120, done: 0, rate: 150, value: 18000, originalValue: 18000, scopeType: 'Original', documentId: 'DOC-400' },
  { code: 'B-500', name: 'Facade glazing & curtain wall', category: 'Structural Works', unit: 'm2', qty: 300, done: 0, rate: 150, value: 45000, originalValue: 45000, scopeType: 'Variation', documentId: 'DOC-500' }
];

const d = (day) => new Date(`${day}T00:00:00`);

function task(TaskID, boqCode, start, duration, Predecessor, baselineStart, baselineEnd, resources = []) {
  return {
    TaskID,
    boqCode,
    StartDate: d(start),
    Duration: duration,
    Predecessor,
    BaselineStartDate: d(baselineStart),
    BaselineEndDate: d(baselineEnd),
    Resources: resources
  };
}

export const phases = [
  {
    TaskID: 1,
    TaskName: 'Groundworks',
    subtasks: [
      task(2, 'B-100', '2026-11-02', 10, '', '2026-11-02', '2026-11-13', [3]),
      task(3, 'B-200', '2026-11-16', 15, '2FS', '2026-11-16', '2026-12-04', [1])
    ]
  },
  {
    TaskID: 4,
    TaskName: 'Structure and services',
    subtasks: [
      task(5, 'B-300', '2026-12-07', 20, '3FS', '2026-12-07', '2027-01-07', [4]),
      task(6, 'B-400', '2027-01-08', 12, '5FS', '2027-01-08', '2027-01-25', [2]),
      { TaskID: 7, TaskName: 'Handover', StartDate: d('2027-01-25'), Duration: 0, Predecessor: '6FS' }
    ]
  }
];

export const holidays = [
  { from: d('2026-12-24'), to: d('2026-12-26'), label: 'Christmas' },
  { from: d('2026-12-31'), to: d('2027-01-01'), label: 'New Year' }
];

export const workItems = [
  { Id: 'T-1', Title: 'Door alignment', Type: 'defect', Status: 'New', Assignee: 'Concrete crew', StartDate: d('2027-01-04'), Deadline: d('2027-01-08'), Priority: 'Normal', Progress: 0, BoqCode: 'B-200', DocumentId: 'DOC-201', Predecessor: '' },
  { Id: 'T-2', Title: 'HVAC inspection', Type: 'defect', Status: 'InReview', Assignee: 'Electrical crew', StartDate: d('2027-01-09'), Deadline: d('2027-01-15'), Priority: 'High', Progress: 80, BoqCode: 'B-400', DocumentId: 'DOC-402', Predecessor: '1' },
  { Id: 'T-3', Title: 'Rebar mill certificate check', Type: 'RFI', Status: 'InProgress', Assignee: 'Site Engineer', StartDate: d('2026-12-16'), Deadline: d('2026-12-22'), Priority: 'High', Progress: 45, BoqCode: 'B-200', DocumentId: 'RFI-12', Predecessor: '' },
  { Id: 'T-4', Title: 'Crane pad compaction test', Type: 'task', Status: 'Completed', Assignee: 'Excavator', StartDate: d('2026-11-09'), Deadline: d('2026-11-12'), Priority: 'Normal', Progress: 100, BoqCode: 'B-100', DocumentId: 'DOC-104', Predecessor: '' }
];

export const sites = {
  A: 'Site A: Commercial Office Building',
  B: 'Site B: Warehouse Construction',
  Maint: 'Scheduled Maintenance',
  Absent: 'Crew Absence'
};

export const resourcesList = [
  { resourceId: 1, resourceName: 'Concrete crew', role: 'Structural Concrete Team', site: 'Site A' },
  { resourceId: 2, resourceName: 'Electrical crew', role: 'MEP Electrical Team', site: 'Site A / Site B' },
  { resourceId: 3, resourceName: 'Excavator', role: 'Heavy Earthmoving Equipment', site: 'Site A / Site B' },
  { resourceId: 4, resourceName: 'Mobile crane', role: 'Heavy Lifting Equipment', site: 'Site B' }
];

export const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
// One entry per booking. 'Maint' blocks the resource for that day.
const week = {
  'Concrete crew': ['A', 'A', 'A', 'B', 'B'],
  'Electrical crew': ['', 'A', 'A', 'A+B', 'B'],
  'Excavator': ['A', 'A', 'B', 'B', 'B'],
  'Mobile crane': ['', 'B', 'B', 'Maint', 'Maint']
};

export const bookings = Object.entries(week).flatMap(([resource, cells]) =>
  cells.flatMap((cell, i) => cell ? cell.split('+').map((site) => ({ resource, day: days[i], site })) : [])
);
