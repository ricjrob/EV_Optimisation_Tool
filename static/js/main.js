import { loadExampleBtn } from './dom.js';
import { siteConfiguration } from './state.js';
import { renderSiteConfiguration } from './executive.js';
import { initCurvePresetEditor } from './curve-preset.js';
import { renderForecastScenarioEditor } from './scenario-config.js';
import { initDistributionEditor, loadExample } from './distribution.js';
import { initBaysTab } from './bays.js';
import { initPowerTab } from './power.js';
import { initInvestmentTab } from './investment.js';
import { initForecastTab } from './forecast.js';
import { initResultsTabs } from './tabs.js';
import { initViews } from './views.js';
import { initAppraisal } from './appraisal.js';
import { initRecommendation } from './recommendation.js';
import { initDetailedView } from './detailed.js';
import { initSavedSites } from './saved-sites.js';

siteConfiguration.subscribe(renderSiteConfiguration);

loadExampleBtn.addEventListener('click', loadExample);
initBaysTab();
initPowerTab();
initInvestmentTab();
initForecastTab();

initCurvePresetEditor();
renderForecastScenarioEditor();
initDistributionEditor();
initResultsTabs();

initViews();
initAppraisal();
initRecommendation();
initDetailedView();
initSavedSites();
