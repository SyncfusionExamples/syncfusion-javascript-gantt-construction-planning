export const LABELS = {
  en: {
    modules: {
      dashboard: 'Dashboard',
      schedule: 'Project Schedule',
      boq: 'BoQ Estimate',
      resources: 'Resource Planning',
      tasks: 'Task Management'
    },
    projectTitle: 'Riga Commercial Office Construction',
    exportExcel: 'Export Excel',
    exportPdf: 'Export PDF',
    liveSync: 'Live Sync Enabled',
    starterDataset: 'Starter Dataset',
    largeDataset: 'Large Dataset (500+)',
    simulateError: 'Simulate API Error',
    importMock: 'Import / Mock Estimate',
    updateQty: 'Update Completed Quantity',
    createTask: '+ Create Schedule Task',
    newTask: '+ New Task'
  },
  lv: {
    modules: {
      dashboard: 'Pārskats',
      schedule: 'Projekta grafiks',
      boq: 'Tāme (BoQ)',
      resources: 'Resursu plānošana',
      tasks: 'Uzdevumu pārvaldība'
    },
    projectTitle: 'Rīgas biroja ēkas būvniecība',
    exportExcel: 'Eksportēt Excel',
    exportPdf: 'Eksportēt PDF',
    liveSync: 'Tiešsaistes sinhronizācija',
    starterDataset: 'Sākuma dati',
    largeDataset: 'Liels datu apjoms (500+)',
    simulateError: 'Simulēt API kļūdu',
    importMock: 'Importēt / parauga tāme',
    updateQty: 'Atjaunināt izpildīto apjomu',
    createTask: '+ Izveidot grafika uzdevumu',
    newTask: '+ Jauns uzdevums'
  }
};

export function getLabels(lang = 'en') {
  return LABELS[lang] || LABELS.en;
}
