import { EngineScene } from './engine.js';
import { PARTS, LESSONS, CATEGORIES, TERM_GLOSSARY } from './data.js';

const $ = (id) => document.getElementById(id);
const format = (value, digits = 0) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
const byId = new Map(PARTS.map(part => [part.id, part]));

const state = {
  category: 'Alle',
  search: '',
  selected: 'fan',
  throttle: 68,
  running: false,
  flow: true,
  combustion: true,
  explode: 0,
  lessonIndex: 0,
  learning: false,
  activeView: 'assembled',
  mobileLeft: false,
  mobileRight: false
};

const engineContainer = $('engineViewport');
let engine;

function showHint(message) {
  const node = $('hintToast');
  if (!message) return;
  node.textContent = message;
  node.classList.add('visible');
  clearTimeout(showHint.timer);
  showHint.timer = setTimeout(() => node.classList.remove('visible'), 2600);
}

engine = new EngineScene(engineContainer, {
  onSelect: (id) => selectPart(id, false),
  onHover: (hover) => showHover(hover),
  onHint: showHint
});

function selectPart(id, focus = true) {
  const part = byId.get(id);
  if (!part) return;
  state.selected = id;
  engine.setSelected(id);
  if (focus) engine.focusPart(id);
  renderInspector(part);
  renderPartList();
  $('selectedPartMini').textContent = part.name;
  if (window.innerWidth <= 860) {
    document.body.classList.remove('show-parts-panel');
    state.mobileLeft = false;
  }
}

function renderInspector(part) {
  $('inspectorCategory').textContent = part.category;
  $('inspectorName').textContent = part.name;
  $('inspectorSummary').textContent = part.summary;
  $('inspectorDescription').textContent = part.description;
  $('inspectorFunction').textContent = part.function;
  $('inspectorPosition').textContent = part.position;
  $('inspectorRelation').textContent = part.relation;
  $('inspectorMaterial').textContent = part.material;
  $('inspectorNotes').textContent = part.notes;
  const related = $('relatedParts');
  related.replaceChildren();
  part.related.forEach(id => {
    const relatedPart = byId.get(id);
    if (!relatedPart) return;
    const button = document.createElement('button');
    button.className = 'related-chip';
    button.type = 'button';
    button.textContent = relatedPart.name;
    button.title = `Zu ${relatedPart.name} wechseln`;
    button.addEventListener('click', () => selectPart(id));
    related.append(button);
  });
}

function showHover(hover) {
  const tooltip = $('partTooltip');
  if (!hover) {
    tooltip.classList.remove('visible');
    return;
  }
  const part = byId.get(hover.id);
  if (!part) return;
  $('tooltipTitle').textContent = part.name;
  $('tooltipText').textContent = part.summary;
  const rect = engineContainer.getBoundingClientRect();
  const x = Math.min(Math.max(hover.x - rect.left + 18, 12), rect.width - 255);
  const y = Math.min(Math.max(hover.y - rect.top + 16, 12), rect.height - 98);
  tooltip.style.left = `${x}px`;
  tooltip.style.top = `${y}px`;
  tooltip.classList.add('visible');
}

function partMatches(part) {
  const search = state.search.trim().toLocaleLowerCase('de-DE');
  const categoryMatch = state.category === 'Alle' || part.category === state.category;
  if (!search) return categoryMatch;
  const haystack = `${part.name} ${part.category} ${part.summary} ${part.function}`.toLocaleLowerCase('de-DE');
  return categoryMatch && haystack.includes(search);
}

function renderPartList() {
  const list = $('partsList');
  list.replaceChildren();
  const filtered = PARTS.filter(partMatches);
  $('partsCount').textContent = `${filtered.length} / ${PARTS.length}`;
  if (!filtered.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Keine passenden Bauteile gefunden.';
    list.append(empty);
    return;
  }
  let lastCategory = '';
  filtered.forEach(part => {
    if (part.category !== lastCategory) {
      lastCategory = part.category;
      const heading = document.createElement('div');
      heading.className = 'parts-group-label';
      heading.textContent = part.category;
      list.append(heading);
    }
    const row = document.createElement('div');
    row.className = `part-row ${state.selected === part.id ? 'active' : ''}`;
    const select = document.createElement('button');
    select.className = 'part-select';
    select.type = 'button';
    select.title = `${part.name}: ${part.summary}`;
    const dot = document.createElement('span');
    dot.className = `part-dot cat-${categorySlug(part.category)}`;
    const name = document.createElement('span');
    name.className = 'part-row-name';
    name.textContent = part.name;
    select.append(dot, name);
    select.addEventListener('click', () => selectPart(part.id));
    const visibility = document.createElement('button');
    visibility.type = 'button';
    visibility.className = 'visibility-btn';
    const visible = engine.groups.get(part.id)?.visible ?? true;
    visibility.innerHTML = visible ? '<span aria-hidden="true">◉</span>' : '<span aria-hidden="true">○</span>';
    visibility.title = visible ? `${part.name} ausblenden` : `${part.name} einblenden`;
    visibility.setAttribute('aria-label', visibility.title);
    visibility.addEventListener('click', () => {
      engine.setGroupVisible(part.id, !visible);
      renderPartList();
      showHint(`${part.name} ${visible ? 'ausgeblendet' : 'eingeblendet'}.`);
    });
    row.append(select, visibility);
    list.append(row);
  });
}

function categorySlug(value) {
  return value.toLocaleLowerCase('de-DE').replaceAll(' & ', '-').replaceAll(' ', '-').replaceAll('ä', 'a').replaceAll('ö', 'o').replaceAll('ü', 'u');
}

function renderMetrics() {
  const power = engine.getPower();
  // These are illustrative teaching values, not engine-deck or aircraft data.
  const fanRpm = power * 3300;
  const lpRpm = fanRpm;
  const hpRpm = power * 10800;
  const thrust = Math.pow(power, 1.35) * 112;
  const egt = 190 + power * 790;
  const pressureRatio = 1 + power * 29;
  $('metricFan').textContent = `${format(fanRpm)} rpm`;
  $('metricLP').textContent = `${format(lpRpm)} rpm`;
  $('metricHP').textContent = `${format(hpRpm)} rpm`;
  $('metricThrust').textContent = `${format(thrust, 1)} kN`;
  $('metricEGT').textContent = `${format(egt)} °C`;
  $('metricPR').textContent = `${format(pressureRatio, 1)} : 1`;
  $('fanMetricBar').style.width = `${Math.min(100, power * 100)}%`;
  $('lpMetricBar').style.width = `${Math.min(100, power * 100)}%`;
  $('hpMetricBar').style.width = `${Math.min(100, power * 100)}%`;
  $('thrustMetricBar').style.width = `${Math.min(100, thrust / 112 * 100)}%`;
  $('tempMetricBar').style.width = `${Math.min(100, (egt - 190) / 790 * 100)}%`;
  $('pressureMetricBar').style.width = `${Math.min(100, (pressureRatio - 1) / 29 * 100)}%`;
  $('powerBar').style.width = `${power * 100}%`;
  $('powerReadout').textContent = `${format(power * 100)} %`;
  $('engineState').textContent = state.running ? (power < 0.1 ? 'HOCHLAUF' : 'BETRIEB') : (power > 0.08 ? 'AUSLAUF' : 'GESTOPPT');
  $('engineState').classList.toggle('is-running', state.running || power > 0.08);
}

function updateThrottle(value) {
  state.throttle = Number(value);
  engine.setThrottle(state.throttle / 100);
  $('throttleValue').textContent = `${state.throttle} %`;
  $('throttleSlider').value = state.throttle;
}

function toggleEngine() {
  state.running = !state.running;
  engine.setRunning(state.running);
  const button = $('powerButton');
  button.innerHTML = state.running ? '<span class="control-icon">Ⅱ</span> Triebwerk stoppen' : '<span class="control-icon">▶</span> Triebwerk starten';
  button.classList.toggle('stop-mode', state.running);
  $('engineState').textContent = state.running ? 'HOCHLAUF' : 'AUSLAUF';
  showHint(state.running ? 'Startsequenz aktiviert – Drehzahl und Temperatur steigen im Simulationsmodell.' : 'Abstellsequenz aktiviert – die Wellen laufen im Modell aus.');
}

function setView(mode) {
  state.activeView = mode;
  engine.setView(mode);
  document.querySelectorAll('[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === mode));
  $('viewName').textContent = ({ assembled:'Gesamtansicht', cutaway:'Längsschnitt', cross:'Querschnitt', schematic:'Technische Ansicht' })[mode] || 'Ansicht';
}

function openLearning() {
  state.learning = true;
  $('learningModal').classList.add('open');
  $('learningModal').setAttribute('aria-hidden', 'false');
  renderLesson();
}

function closeLearning() {
  state.learning = false;
  $('learningModal').classList.remove('open');
  $('learningModal').setAttribute('aria-hidden', 'true');
}

function renderLesson() {
  const lesson = LESSONS[state.lessonIndex];
  $('lessonNumber').textContent = `${state.lessonIndex + 1} / ${LESSONS.length}`;
  $('lessonTitle').textContent = lesson.title;
  $('lessonText').textContent = lesson.text;
  $('lessonProgress').style.width = `${((state.lessonIndex + 1) / LESSONS.length) * 100}%`;
  $('lessonBack').disabled = state.lessonIndex === 0;
  $('lessonNext').textContent = state.lessonIndex === LESSONS.length - 1 ? 'Lernmodus beenden ✓' : 'Nächster Schritt →';
  engine.setFlowEnabled(true);
  if (state.lessonIndex >= 5) engine.setCombustionEnabled(true);
  engine.setSelected(lesson.part);
  const part = byId.get(lesson.part);
  if (part) renderInspector(part);
  engine.focusPart(lesson.part);
  if (['combustor','hpt','lpt','nozzle'].includes(lesson.flow)) setView('cutaway');
  else setView('assembled');
  $('lessonFocus').textContent = `Im Modell hervorgehoben: ${part?.name || 'Triebwerk'}`;
}

function showGlossary() {
  const content = $('glossaryContent');
  content.replaceChildren();
  TERM_GLOSSARY.forEach(([term, definition]) => {
    const row = document.createElement('div');
    row.className = 'glossary-row';
    const title = document.createElement('strong');
    title.textContent = term;
    const desc = document.createElement('p');
    desc.textContent = definition;
    row.append(title, desc);
    content.append(row);
  });
  $('glossaryModal').classList.add('open');
  $('glossaryModal').setAttribute('aria-hidden', 'false');
}

function closeGlossary() {
  $('glossaryModal').classList.remove('open');
  $('glossaryModal').setAttribute('aria-hidden', 'true');
}

function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => showHint('Vollbild wird von diesem Browser nicht freigegeben.'));
  else document.exitFullscreen?.();
}

function bindEvents() {
  $('searchParts').addEventListener('input', event => { state.search = event.target.value; renderPartList(); });
  $('categoryFilter').addEventListener('change', event => { state.category = event.target.value; renderPartList(); });
  $('throttleSlider').addEventListener('input', event => updateThrottle(event.target.value));
  $('explodeSlider').addEventListener('input', event => {
    state.explode = Number(event.target.value);
    engine.setExplode(state.explode / 100);
    $('explodeValue').textContent = `${state.explode} %`;
    $('explodeButton').classList.toggle('active', state.explode > 0);
  });
  $('shellSlider').addEventListener('input', event => {
    engine.setCasingOpacity(Number(event.target.value) / 100);
    $('shellValue').textContent = `${event.target.value} %`;
  });
  $('powerButton').addEventListener('click', toggleEngine);
  $('explodeButton').addEventListener('click', () => {
    const target = state.explode > 0 ? 0 : 100;
    state.explode = target;
    $('explodeSlider').value = target;
    $('explodeSlider').dispatchEvent(new Event('input'));
  });
  $('flowToggle').addEventListener('change', event => {
    state.flow = event.target.checked;
    engine.setFlowEnabled(state.flow);
  });
  $('combustionToggle').addEventListener('change', event => {
    state.combustion = event.target.checked;
    engine.setCombustionEnabled(state.combustion);
  });
  $('performanceToggle').addEventListener('change', event => {
    engine.setPerformanceMode(event.target.checked);
    showHint(event.target.checked ? 'Performance-Modus: reduzierte Kantenglättung und Partikeldichte.' : 'Hohe Darstellungsqualität aktiviert.');
  });
  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
  document.querySelectorAll('[data-camera]').forEach(button => button.addEventListener('click', () => {
    engine.setCameraPreset(button.dataset.camera);
    document.querySelectorAll('[data-camera]').forEach(b => b.classList.toggle('active', b === button));
  }));
  $('resetCamera').addEventListener('click', () => {
    engine.resetView();
    state.explode = 0;
    $('explodeSlider').value = 0;
    $('explodeValue').textContent = '0 %';
    $('explodeButton').classList.remove('active');
    setView('assembled');
    document.querySelectorAll('[data-camera]').forEach(button => button.classList.toggle('active', button.dataset.camera === 'iso'));
    showHint('Kamera und Modellansicht zurückgesetzt.');
  });
  $('fullscreenButton').addEventListener('click', toggleFullscreen);
  $('learnButton').addEventListener('click', openLearning);
  $('lessonClose').addEventListener('click', closeLearning);
  $('lessonBack').addEventListener('click', () => { state.lessonIndex = Math.max(0, state.lessonIndex - 1); renderLesson(); });
  $('lessonNext').addEventListener('click', () => {
    if (state.lessonIndex >= LESSONS.length - 1) { closeLearning(); return; }
    state.lessonIndex += 1;
    renderLesson();
  });
  $('glossaryButton').addEventListener('click', showGlossary);
  $('glossaryClose').addEventListener('click', closeGlossary);
  $('glossaryModal').addEventListener('click', event => { if (event.target === $('glossaryModal')) closeGlossary(); });
  $('learningModal').addEventListener('click', event => { if (event.target === $('learningModal')) closeLearning(); });
  $('mobilePartsButton').addEventListener('click', () => {
    state.mobileLeft = !state.mobileLeft;
    document.body.classList.toggle('show-parts-panel', state.mobileLeft);
    document.body.classList.remove('show-info-panel');
    state.mobileRight = false;
  });
  $('mobileInfoButton').addEventListener('click', () => {
    state.mobileRight = !state.mobileRight;
    document.body.classList.toggle('show-info-panel', state.mobileRight);
    document.body.classList.remove('show-parts-panel');
    state.mobileLeft = false;
  });
  $('mobileBackdrop').addEventListener('click', () => {
    document.body.classList.remove('show-parts-panel', 'show-info-panel');
    state.mobileLeft = state.mobileRight = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') { closeLearning(); closeGlossary(); }
    if (event.code === 'Space' && !['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)) {
      event.preventDefault();
      toggleEngine();
    }
    if (event.key.toLowerCase() === 'r' && !['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)) $('resetCamera').click();
    if (event.key === '/' && !['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)) { event.preventDefault(); $('searchParts').focus(); }
  });
  document.addEventListener('fullscreenchange', () => {
    $('fullscreenButton').textContent = document.fullscreenElement ? 'Vollbild verlassen' : 'Vollbild';
    setTimeout(() => engine.resize(), 80);
  });
}

// Populate category selector from the data model.
CATEGORIES.filter(category => category !== 'Alle').forEach(category => {
  const option = document.createElement('option');
  option.value = category;
  option.textContent = category;
  $('categoryFilter').append(option);
});

bindEvents();
renderPartList();
selectPart('fan', false);
updateThrottle(68);
engine.setFlowEnabled(true);
engine.setCombustionEnabled(true);
engine.setRunning(false);
setView('assembled');

// UI telemetry refresh is intentionally separate from the render loop.
setInterval(renderMetrics, 100);
renderMetrics();
