// DOM element references (module scripts are deferred, so the document is already parsed).
const byId = id => document.getElementById(id);

export const totalSessionsGroup = byId('total-sessions-group');
export const totalSessionsInput = byId('total-sessions');
export const simulationRunsInput = byId('simulation-runs');
export const calculateBtn = byId('calculate-btn');
export const loadExampleBtn = byId('load-example-btn');
export const normalizeBtn = byId('normalize-btn');
export const errorMessage = byId('error-message');
export const configurationTabs = Array.from(document.querySelectorAll('.configuration-tab'));
export const configTabDemand = byId('config-tab-demand');
export const configTabCurve = byId('config-tab-curve');
export const configTabScenarios = byId('config-tab-scenarios');
export const curveParameterGrid = byId('curve-parameter-grid');
export const scenarioParameterBlocks = byId('scenario-parameter-blocks');
export const resetCurvePresetBtn = byId('reset-curve-preset');

export const modeSessionsBtn = byId('mode-sessions');
export const modeProportionBtn = byId('mode-proportion');
export const dayTabs = byId('day-tabs');
export const copyFromDay = byId('copy-from-day');
export const compareToggle = byId('compare-toggle');
export const compareDay = byId('compare-day');
export const linkedToggle = byId('linked-toggle');
export const barsTrack = byId('bars-track');
export const hourLabels = byId('hour-labels');
export const hourGrid = byId('hour-grid');
export const distTotalLabel = byId('dist-total-label');
export const distSum = byId('dist-sum');
export const resetDistributionBtn = byId('reset-distribution');
export const presetButtons = Array.from(document.querySelectorAll('[data-preset]'));

export const resultsSummary = byId('results-summary');
export const resultsTabs = byId('results-tabs');
export const tabBayRequirements = byId('tab-bay-requirements');
export const tabDistributions = byId('tab-distributions');
export const resultsTable = byId('results-table');
export const resultsChart = byId('results-chart');
export const noResults = byId('no-results');
export const maxBaysDisplay = byId('max-bays');
export const peakDayDisplay = byId('peak-day');
export const recommendedBaysValueDisplay = byId('recommended-bays-value');
export const recommendedBaysExplanation = byId('recommended-bays-explanation');
export const resultsDayPicker = byId('results-day-picker');
export const resultsTableTitle = byId('results-table-title');
export const resultsChartTitle = byId('results-chart-title');
export const resultsTbody = byId('results-tbody');
export const bayRequirementsForecast = byId('bay-requirements-forecast');
export const bayRequirementsForecastLoading = byId('bay-requirements-forecast-loading');
export const bayRequirementsForecastSummary = byId('bay-requirements-forecast-summary');

export const tabInvestment = byId('tab-investment');
export const invCostPerBayInput = byId('inv-cost-per-bay');
export const invMarginKwhInput = byId('inv-margin-kwh');
export const invDiscountRateInput = byId('inv-discount-rate');
export const invOpexBayInput = byId('inv-opex-bay');
export const runInvestmentBtn = byId('run-investment-btn');
export const investmentError = byId('investment-error');
export const investmentSummary = byId('investment-summary');
export const investmentResults = byId('investment-results');

export const tabForecast = byId('tab-forecast');
export const forecastBayCountInput = byId('forecast-bay-count');
export const runForecastBtn = byId('run-forecast-btn');
export const forecastError = byId('forecast-error');
export const forecastSummary = byId('forecast-summary');
export const forecastCharts = byId('forecast-charts');
export const forecastTables = byId('forecast-tables');

export const tabPowerConfig = byId('tab-power-config');
export const powerP90Val = byId('power-p90-val');
export const powerP95Val = byId('power-p95-val');
export const powerP99Val = byId('power-p99-val');
export const powerDetailNote = byId('power-detail-note');

export const powerNumChargersInput = byId('power-num-chargers');
export const powerMaxKwInput = byId('power-max-kw');
export const powerBaysPerChargerInput = byId('power-bays-per-charger');
export const installedBaysInput = byId('installed-bays');
export const runPowerSimBtn = byId('run-power-sim-btn');
export const powerSimError = byId('power-sim-error');
export const powerSimResults = byId('power-sim-results');
export const hardwareDependencyChain = byId('hardware-dependency-chain');
export const tabExecutive = byId('tab-executive');
export const executiveSummaryContent = byId('executive-summary-content');
export const siteSummaryBays = byId('site-summary-bays');
export const siteSummaryChargers = byId('site-summary-chargers');
export const siteSummaryPower = byId('site-summary-power');
export const siteSummaryService = byId('site-summary-service');
export const siteSummaryIrr = byId('site-summary-irr');
export const siteSummaryNpv = byId('site-summary-npv');

// Site appraisal screen
export const appraisalForm = byId('appraisal-form');
export const siteNameInput = byId('site-name');
export const siteTypeOptions = byId('site-type-options');
export const weekdaySessionsInput = byId('weekday-sessions');
export const weekendSessionsInput = byId('weekend-sessions');
export const budgetInput = byId('budget');
export const advancedAssumptions = byId('advanced-assumptions');
export const assumptionCostPerBayInput = byId('assumption-cost-per-bay');
export const assumptionMarginInput = byId('assumption-margin');
export const assumptionOpexInput = byId('assumption-opex');
export const assumptionDiscountInput = byId('assumption-discount');
export const assumptionChargerKwInput = byId('assumption-charger-kw');
export const assumptionBaysPerChargerInput = byId('assumption-bays-per-charger');
export const getRecommendationBtn = byId('get-recommendation-btn');
export const appraisalError = byId('appraisal-error');

// Recommendation screen
export const recSiteName = byId('rec-site-name');
export const recSiteSummary = byId('rec-site-summary');
export const recStaleNotice = byId('rec-stale-notice');
export const recProgress = byId('rec-progress');
export const recProgressSteps = byId('rec-progress-steps');
export const recError = byId('rec-error');
export const recContent = byId('rec-content');
export const recVerdict = byId('rec-verdict');
export const recTitle = byId('rec-title');
export const recHardware = byId('rec-hardware');
export const recMetrics = byId('rec-metrics');
export const recBudgetNote = byId('rec-budget-note');
export const recNarrative = byId('rec-narrative');
export const recAssumptions = byId('rec-assumptions');
export const changeAssumptionsBtn = byId('change-assumptions-btn');
export const recOptions = byId('rec-options');
export const recOutlookTitle = byId('rec-outlook-title');
export const recOutlookText = byId('rec-outlook-text');
export const recOutlookChart = byId('rec-outlook-chart');
export const demandCaseButtons = Array.from(document.querySelectorAll('[data-demand-case]'));
export const printSummaryBtn = byId('print-summary-btn');
export const saveAppraisalBtn = byId('save-appraisal-btn');
export const recSaveStatus = byId('rec-save-status');
export const recSaveStatusText = byId('rec-save-status-text');
export const saveDialog = byId('save-dialog');
export const saveDialogForm = byId('save-dialog-form');
export const saveNameInput = byId('save-name');
export const saveDialogError = byId('save-name-error');
export const saveDialogCancelBtn = byId('save-dialog-cancel');

// Saved sites screen
export const savedStatus = byId('saved-status');
export const savedEmpty = byId('saved-empty');
export const savedListSection = byId('saved-list-section');
export const savedTableBody = byId('saved-table-body');
export const savedSelectionHint = byId('saved-selection-hint');
export const compareBtn = byId('compare-btn');
export const comparisonSection = byId('comparison');
export const comparisonNotice = byId('comparison-notice');
export const comparisonTable = byId('comparison-table');
export const printComparisonBtn = byId('print-comparison-btn');

// Detailed workings view
export const detailedBackBtn = byId('detailed-back-btn');
