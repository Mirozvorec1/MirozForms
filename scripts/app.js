// Главная страница (index.html): выбор роли, список тестов, информация о тесте
// и результаты для преподавателя.
//
// Переходы:
//   index.html                    — эта страница;
//   test.html/<id>                — прохождение конкретного теста;
//   create.html                   — создание нового теста (черновик/публикация);
//   create.html?id=<id>           — редактирование существующего теста/черновика;
//   index.html?results=<id>       — результаты теста (преподаватель).

const ROLE_KEY = "mirozforms:role";
const RESULTS_KEY = "mirozforms:results";
const FAVORITES_KEY = "mirozforms:favorites";

const roleLabels = {
  teacher: "Преподаватель",
  student: "Студент"
};

const state = {
  role: null,
  resultsTestId: null,
  analyticsReport: null,
  infoTestId: null,
  settingsTestId: null,
  testsTab: "published",
  favorites: new Set()
};

// Базовый каталог приложения (где лежат index.html, test.html, create.html).
// Берётся из адреса скрипта, поэтому работает и в подкаталоге, и по file://.
const APP_BASE = (() => {
  const script = document.currentScript;
  if (script && script.src) return new URL("../", script.src);
  return new URL(location.pathname.replace(/[^/]*$/, ""), location.href);
})();

const page = document.querySelector(".page");
const roleScreen = document.getElementById("roleScreen");
const testsScreen = document.getElementById("testsScreen");
const resultsScreen = document.getElementById("resultsScreen");

const screens = {
  role: roleScreen,
  tests: testsScreen,
  results: resultsScreen
};

const roleButtons = document.querySelectorAll(".role-btn");
const guestName = document.getElementById("guestName");
const switchRole = document.getElementById("switchRole");
const roleTitle = document.getElementById("roleTitle");
const pageTitle = document.getElementById("pageTitle");
const createButton = document.getElementById("createTest");
const tests = document.getElementById("tests");
const testsEmpty = document.getElementById("testsEmpty");
const testsEmptyTitle = document.getElementById("testsEmptyTitle");
const testsEmptyText = document.getElementById("testsEmptyText");
const testsTabs = document.getElementById("testsTabs");
const testsTabButtons = [...document.querySelectorAll(".tests-tab")];
const draftsTabButton = document.getElementById("tabDrafts");
const publishedCount = document.getElementById("publishedCount");
const draftCount = document.getElementById("draftCount");
const favoriteCount = document.getElementById("favoriteCount");

const resultsTitle = document.getElementById("resultsTitle");
const resultsCard = document.getElementById("resultsCard");
const resultsAnswersHead = document.getElementById("resultsAnswersHead");
const resultsBody = document.getElementById("resultsBody");
const resultsEmpty = document.getElementById("resultsEmpty");
const takeTest = document.getElementById("takeTest");
const exportExcel = document.getElementById("exportExcel");
const exportPdf = document.getElementById("exportPdf");
const exportSheets = document.getElementById("exportSheets");
const exportStatus = document.getElementById("exportStatus");
const printMeta = document.getElementById("printMeta");
const analyticsContent = document.getElementById("analyticsContent");
const analyticsParams = document.getElementById("analyticsParams");
const printTrend = document.getElementById("printTrend");
const printDetails = document.getElementById("printDetails");
const analyticsStats = document.getElementById("analyticsStats");
const analyticsCharts = document.getElementById("analyticsCharts");
const statAttempts = document.getElementById("statAttempts");
const statAttemptsSub = document.getElementById("statAttemptsSub");
const statStudents = document.getElementById("statStudents");
const statStudentsSub = document.getElementById("statStudentsSub");
const statAverage = document.getElementById("statAverage");
const statAverageSub = document.getElementById("statAverageSub");
const statBest = document.getElementById("statBest");
const statBestSub = document.getElementById("statBestSub");

const studentsBody = document.getElementById("studentsBody");
const studentsSummary = document.getElementById("studentsSummary");
const attemptsSummary = document.getElementById("attemptsSummary");

const distributionContent = document.getElementById("distributionContent");
const distributionSvg = document.getElementById("distributionSvg");
const distributionTotal = document.getElementById("distributionTotal");
const distributionLegend = document.getElementById("distributionLegend");
const distributionEmpty = document.getElementById("distributionEmpty");

const trendChart = document.getElementById("trendChart");
const trendAverage = document.getElementById("trendAverage");
const trendEmpty = document.getElementById("trendEmpty");

const SVG_NS = "http://www.w3.org/2000/svg";
const DISTRIBUTION_BANDS = [
  { label: "Отлично", range: "80–100%", color: "#2f9e69", min: 0.8 },
  { label: "Хорошо", range: "60–79%", color: "#4262ff", min: 0.6 },
  { label: "Удовлетворительно", range: "40–59%", color: "#e0a11b", min: 0.4 },
  { label: "Низкий", range: "0–39%", color: "#dc5d5d", min: 0 }
];

const infoModal = document.getElementById("infoModal");
const infoCard = document.getElementById("infoCard");
const infoCover = document.getElementById("infoCover");
const infoGlyph = document.getElementById("infoGlyph");
const infoName = document.getElementById("infoName");
const infoStatus = document.getElementById("infoStatus");
const infoStatusRow = document.getElementById("infoStatusRow");
const infoCount = document.getElementById("infoCount");
const infoPointsRow = document.getElementById("infoPointsRow");
const infoPoints = document.getElementById("infoPoints");
const infoTimeLimit = document.getElementById("infoTimeLimit");
const infoAttemptLimit = document.getElementById("infoAttemptLimit");
const infoAttempts = document.getElementById("infoAttempts");
const infoAttemptsRow = document.getElementById("infoAttemptsRow");
const infoAction = document.getElementById("infoAction");

const settingsModal = document.getElementById("settingsModal");
const settingsCard = document.getElementById("settingsCard");
const settingsForm = document.getElementById("settingsForm");
const settingsTitleInput = document.getElementById("settingsTitleInput");
const settingsGlyphInput = document.getElementById("settingsGlyphInput");
const settingsCoverInputs = [...document.querySelectorAll('input[name="settingsCover"]')];
const settingsHours = document.getElementById("settingsHours");
const settingsMinutes = document.getElementById("settingsMinutes");
const settingsAttempts = document.getElementById("settingsAttempts");
const settingsLockNote = document.getElementById("settingsLockNote");
const settingsError = document.getElementById("settingsError");
const settingsDelete = document.getElementById("settingsDelete");

let infoTrigger = null;
let settingsTrigger = null;
let exportStatusTimer = null;

init();

function init() {
  state.role = loadRole();
  state.favorites = new Set(loadFavorites());
  applyRole(state.role);

  roleButtons.forEach((button) => {
    button.addEventListener("click", () => selectRole(button.dataset.role));
  });

  switchRole.addEventListener("click", () => {
    closeInfo({ restoreFocus: false });
    closeSettings({ restoreFocus: false });
    clearRole();
    state.role = null;
    state.resultsTestId = null;
    state.testsTab = "published";
    applyRole(null);
    replaceUrl(indexUrl(null));
    showScreen("role");
    roleTitle.focus({ preventScroll: true });
  });

  createButton.addEventListener("click", () => {
    location.href = createUrl();
  });

  testsTabButtons.forEach((button) => {
    button.addEventListener("click", () => setTestsTab(button.dataset.tab));
  });

  testsTabs.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const visibleTabs = testsTabButtons.filter((button) => !button.hidden);
    const index = visibleTabs.findIndex((button) => button.dataset.tab === state.testsTab);
    const step = event.key === "ArrowRight" ? 1 : -1;
    const next = visibleTabs[(index + step + visibleTabs.length) % visibleTabs.length];
    if (next) setTestsTab(next.dataset.tab, { focus: true });
  });

  document.querySelectorAll("[data-back='tests']").forEach((button) => {
    button.addEventListener("click", backToTests);
  });

  takeTest.addEventListener("click", () => {
    if (state.resultsTestId) location.href = testUrl(state.resultsTestId);
  });

  exportExcel.addEventListener("click", handleExportExcel);
  exportPdf.addEventListener("click", handleExportPdf);
  exportSheets.addEventListener("click", handleExportSheets);

  document.querySelectorAll("[data-close='infoModal']").forEach((element) => {
    element.addEventListener("click", () => closeInfo());
  });

  infoAction.addEventListener("click", handleInfoAction);

  document.querySelectorAll("[data-close='settingsModal']").forEach((element) => {
    element.addEventListener("click", () => closeSettings());
  });

  settingsForm.addEventListener("submit", handleSettingsSubmit);
  settingsDelete.addEventListener("click", handleSettingsDelete);

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!settingsModal.hidden) {
      closeSettings();
      return;
    }
    closeInfo();
  });

  window.addEventListener("popstate", () => applyLocation({ focus: true }));

  // Возврат со страницы теста/редактора по кнопке «Назад» может взять
  // страницу из bfcache — перерисовываем список из свежего хранилища.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) applyLocation({ focus: false });
  });

  // Firestore обновил локальный кеш — перерисовываем текущий экран.
  window.addEventListener("miroz:data-updated", () => {
    if (!state.role) return;

    if (!testsScreen.hidden) {
      renderTests();
      return;
    }

    if (!resultsScreen.hidden && state.resultsTestId) {
      const testsMap = getTests();
      const test = testsMap[state.resultsTestId];
      if (test && !test.draft) renderResults(state.resultsTestId, testsMap);
    }
  });

  applyLocation({ focus: false });
}

// ---- Роль ----

function applyRole(role) {
  const active = Boolean(role);
  guestName.textContent = active ? roleLabels[role] || "Гость" : "Гость";
  switchRole.hidden = !active;
  // Создавать тесты может только преподаватель.
  createButton.hidden = role !== "teacher";
}

function selectRole(role) {
  state.role = role;
  state.testsTab = "published";
  saveRole(role);
  applyRole(role);
  replaceUrl(indexUrl(null));
  renderTests();
  showScreen("tests");
  pageTitle.focus({ preventScroll: true });
}

function normalizeTestsTab(tab) {
  if (tab === "favorites") return "favorites";
  if (tab === "drafts" && isTeacher()) return "drafts";
  return "published";
}

function setTestsTab(tab, { focus = false } = {}) {
  const next = normalizeTestsTab(tab);
  if (state.testsTab === next) {
    if (focus) focusTestsTab(next);
    return;
  }
  state.testsTab = next;
  renderTests();
  if (focus) focusTestsTab(next);
}

function focusTestsTab(tab) {
  const button = testsTabButtons.find((item) => item.dataset.tab === tab);
  if (button && !button.hidden) button.focus({ preventScroll: true });
}

function loadRole() {
  try {
    const role = localStorage.getItem(ROLE_KEY);
    return role === "teacher" || role === "student" ? role : null;
  } catch (error) {
    return null;
  }
}

function saveRole(role) {
  try {
    localStorage.setItem(ROLE_KEY, role);
  } catch (error) {
    /* Если хранилище недоступно, роль просто не запомнится. */
  }
}

function clearRole() {
  try {
    localStorage.removeItem(ROLE_KEY);
  } catch (error) {
    /* Ничего страшного. */
  }
}

function loadFavorites() {
  try {
    const data = JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]");
    if (!Array.isArray(data)) return [];
    return data.filter((id) => typeof id === "string" && id);
  } catch (error) {
    return [];
  }
}

function saveFavorites() {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify([...state.favorites]));
  } catch (error) {
    /* Если хранилище недоступно, избранное просто не запомнится. */
  }
}

// ---- Адреса страниц ----

function indexUrl(resultsId) {
  const url = new URL("index.html", APP_BASE);
  if (resultsId) url.searchParams.set("results", resultsId);
  return url.href;
}

function createUrl(testId) {
  const relative = testId
    ? "create.html?id=" + encodeURIComponent(testId)
    : "create.html";
  return new URL(relative, APP_BASE).href;
}

// По http(s) — /test.html/<id>, по file:// — test.html?id=<id>,
// потому что file:// не умеет отдавать вложенные пути.
function testUrl(testId) {
  const encoded = encodeURIComponent(testId);
  const relative = /^https?:$/.test(location.protocol)
    ? "test.html/" + encoded
    : "test.html?id=" + encoded;
  return new URL(relative, APP_BASE).href;
}

function pushUrl(url, stateObject) {
  try {
    history.pushState(stateObject || null, "", url);
    return true;
  } catch (error) {
    return false;
  }
}

function replaceUrl(url, stateObject) {
  try {
    history.replaceState(stateObject || null, "", url);
    return true;
  } catch (error) {
    return false;
  }
}

// ---- Данные ----

function getTests() {
  const map = {};
  TestsStore.list().forEach((test) => {
    map[test.id] = test;
  });
  return map;
}

function isTeacher() {
  return state.role === "teacher";
}

function displayTitle(test) {
  return test.title || "Без названия";
}

// ---- Список тестов ----

function visibleFavoriteIds(testsMap) {
  const teacher = isTeacher();
  return Object.keys(testsMap).filter((testId) => {
    return state.favorites.has(testId) && (teacher || !testsMap[testId].draft);
  });
}

function renderTests() {
  const testsMap = getTests();
  const publishedIds = [];
  const draftIds = [];

  Object.keys(testsMap).forEach((testId) => {
    if (testsMap[testId].draft) draftIds.push(testId);
    else publishedIds.push(testId);
  });

  const teacher = isTeacher();
  const activeTab = normalizeTestsTab(state.testsTab);
  state.testsTab = activeTab;
  const favoriteIds = visibleFavoriteIds(testsMap);
  const ids =
    activeTab === "drafts"
      ? draftIds
      : activeTab === "favorites"
        ? favoriteIds
        : publishedIds;

  testsTabs.hidden = false;
  draftsTabButton.hidden = !teacher;
  testsTabButtons.forEach((button) => {
    const active = button.dataset.tab === activeTab;
    button.classList.toggle("tests-tab--active", active);
    button.setAttribute("aria-selected", active ? "true" : "false");
  });
  publishedCount.textContent = String(publishedIds.length);
  draftCount.textContent = String(draftIds.length);
  favoriteCount.textContent = String(favoriteIds.length);

  const tabLabels = {
    published: "Опубликованные тесты",
    drafts: "Черновики",
    favorites: "Избранные тесты"
  };
  tests.setAttribute("aria-label", tabLabels[activeTab]);

  tests.replaceChildren();
  testsEmpty.hidden = ids.length > 0;

  if (activeTab === "drafts") {
    testsEmptyTitle.textContent = "Черновиков пока нет";
    testsEmptyText.textContent = "Незаконченные формы сохраняются здесь и не мешают опубликованным.";
  } else if (activeTab === "favorites") {
    testsEmptyTitle.textContent = "В избранном пока пусто";
    testsEmptyText.textContent =
      "Нажмите на звёздочку на карточке теста, чтобы добавить его сюда.";
  } else {
    testsEmptyTitle.textContent = "Опубликованных тестов пока нет";
    testsEmptyText.textContent = teacher
      ? "Опубликуйте черновик или создайте новый тест — он появится здесь."
      : "Здесь появятся тесты, когда преподаватель их опубликует.";
  }

  ids.forEach((testId) => {
    const test = testsMap[testId];
    const title = displayTitle(test);

    const card = document.createElement("article");
    const canViewAnalytics = teacher && !test.draft;
    const favoriteActive = state.favorites.has(testId);
    card.className = "test-card" + (test.draft ? " test-card--draft" : "");
    card.dataset.testId = testId;
    card.innerHTML = `
      <div class="test-card__thumb test-card__thumb--${test.cover}">
        <span class="test-card__glyph" aria-hidden="true"></span>
        ${test.draft ? '<span class="test-card__badge">Черновик</span>' : ""}
        <div class="test-card__controls">
          <button class="test-card__icon test-card__info" type="button" title="Информация о тесте">i</button>
          <button class="test-card__icon test-card__favorite" type="button" aria-pressed="${favoriteActive ? "true" : "false"}">
            <svg class="test-card__icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2 7.5 14 3 9.6l6.2-.9L12 3Z"/>
            </svg>
          </button>
          ${
            teacher
              ? `<button class="test-card__icon test-card__settings" type="button" title="Настройки теста">
                  <svg class="test-card__icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="3"/>
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>
                  </svg>
                </button>`
              : ""
          }
        </div>
      </div>
      <div class="test-card__body">
        <h2 class="test-card__name"><button class="test-card__open" type="button"></button></h2>
        <span class="test-card__meta"></span>
      </div>
      ${
        canViewAnalytics
          ? `<div class="test-card__actions">
              <button class="test-card__analytics" type="button">
                <svg class="test-card__analytics-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M4 20V10"/>
                  <path d="M10 20V4"/>
                  <path d="M16 20v-7"/>
                  <path d="M2 20h20"/>
                </svg>
                Аналитика
              </button>
            </div>`
          : ""
      }
    `;

    card.querySelector(".test-card__glyph").textContent = test.glyph || "?";

    const openButton = card.querySelector(".test-card__open");
    openButton.textContent = title;
    openButton.setAttribute(
      "aria-label",
      test.draft
        ? `Редактировать черновик «${title}»`
        : `Открыть тест «${title}»`
    );

    card.querySelector(".test-card__meta").textContent = testCardMeta(test);

    const infoButton = card.querySelector(".test-card__info");
    infoButton.setAttribute("aria-label", `Информация о тесте «${title}»`);
    infoButton.addEventListener("click", (event) => {
      event.stopPropagation();
      openInfo(testId, infoButton);
    });

    const favoriteButton = card.querySelector(".test-card__favorite");
    favoriteButton.title = favoriteActive ? "Убрать из избранного" : "В избранное";
    favoriteButton.setAttribute(
      "aria-label",
      favoriteActive
        ? `Убрать тест «${title}» из избранного`
        : `Добавить тест «${title}» в избранное`
    );
    favoriteButton.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleFavorite(testId, favoriteButton);
    });

    const settingsButton = card.querySelector(".test-card__settings");
    if (settingsButton) {
      settingsButton.setAttribute("aria-label", `Настройки теста «${title}»`);
      settingsButton.addEventListener("click", (event) => {
        event.stopPropagation();
        openSettings(testId, settingsButton);
      });
    }

    const analyticsButton = card.querySelector(".test-card__analytics");
    if (analyticsButton) {
      analyticsButton.setAttribute("aria-label", `Аналитика теста «${title}»`);
      analyticsButton.addEventListener("click", (event) => {
        event.stopPropagation();
        openResults(testId);
      });
    }

    card.addEventListener("click", () => openTestCard(testId));

    tests.append(card);
  });
}

function toggleFavorite(testId, button) {
  const test = getTests()[testId];
  if (!test) return;

  const active = !state.favorites.has(testId);
  if (active) state.favorites.add(testId);
  else state.favorites.delete(testId);
  saveFavorites();

  if (state.testsTab === "favorites") {
    renderTests();
    return;
  }

  const title = displayTitle(test);
  button.setAttribute("aria-pressed", active ? "true" : "false");
  button.title = active ? "Убрать из избранного" : "В избранное";
  button.setAttribute(
    "aria-label",
    active
      ? `Убрать тест «${title}» из избранного`
      : `Добавить тест «${title}» в избранное`
  );
  favoriteCount.textContent = String(visibleFavoriteIds(getTests()).length);
}

function openTestCard(testId) {
  if (!state.role) return;

  const test = getTests()[testId];
  if (!test) return;

  // Черновик открывается в редакторе, опубликованный тест — на своей странице.
  if (test.draft) {
    if (isTeacher()) location.href = createUrl(testId);
    return;
  }
  location.href = testUrl(testId);
}

// ---- Информация о тесте ----

function openInfo(testId, trigger) {
  const test = getTests()[testId];
  if (!test) return;
  if (test.draft && !isTeacher()) return;

  state.infoTestId = testId;
  infoTrigger = trigger || null;

  const teacher = isTeacher();
  const attempts = readResults().filter((attempt) => attempt.testId === testId).length;
  const points = TestsStore.getPointsInfo(test);

  infoCover.className = `info-cover info-cover--${test.cover}`;
  infoGlyph.textContent = test.glyph || "?";
  infoName.textContent = displayTitle(test);
  infoStatus.textContent = test.draft ? "Черновик" : "Опубликован";
  infoCount.textContent = questionsLabel(test.questions.length);
  infoPoints.textContent = points.enabled
    ? TestsStore.formatPoints(points.maxPoints)
    : "Не начисляются";
  infoTimeLimit.textContent = timeLimitLabel(test.timeLimit);
  infoAttemptLimit.textContent =
    test.attempts > 0 ? attemptLimitLabel(test.attempts) : "Без ограничения";
  // Студенту показываем только полезные для прохождения данные,
  // преподавателю — полную информацию, включая статус, баллы и число прохождений.
  infoStatusRow.hidden = !teacher;
  infoPointsRow.hidden = !teacher && !points.enabled;
  infoAttemptsRow.hidden = !teacher;
  infoAttempts.textContent = attempts ? attemptsLabel(attempts) : "Пока нет";

  if (test.draft) infoAction.textContent = "Редактировать";
  else infoAction.textContent = teacher ? "Аналитика" : "Пройти тест";

  infoModal.hidden = false;
  infoCard.focus({ preventScroll: true });
}

function closeInfo({ restoreFocus = true } = {}) {
  if (infoModal.hidden) return;

  infoModal.hidden = true;
  state.infoTestId = null;

  const trigger = infoTrigger;
  infoTrigger = null;

  if (restoreFocus && trigger) {
    trigger.focus({ preventScroll: true });
  }
}

function handleInfoAction() {
  const testId = state.infoTestId;
  const test = testId ? getTests()[testId] : null;
  closeInfo({ restoreFocus: false });
  if (!testId || !test) return;

  if (test.draft) {
    location.href = createUrl(testId);
  } else if (isTeacher()) {
    openResults(testId);
  } else {
    location.href = testUrl(testId);
  }
}

// ---- Настройки теста (преподаватель) ----

function openSettings(testId, trigger) {
  if (!isTeacher()) return;

  const test = getTests()[testId];
  if (!test) return;

  state.settingsTestId = testId;
  settingsTrigger = trigger || null;

  settingsTitleInput.value = test.title || "";
  settingsGlyphInput.value = test.glyph || "";
  settingsCoverInputs.forEach((input) => {
    input.checked = input.value === test.cover;
  });
  setSettingsTimeInputs(test.timeLimit);
  settingsAttempts.value = test.attempts > 0 ? String(test.attempts) : "";

  const attempts = readResults().filter((attempt) => attempt.testId === testId).length;
  const locked = attempts > 0;
  [settingsHours, settingsMinutes, settingsAttempts].forEach((input) => {
    input.disabled = locked;
  });
  settingsLockNote.hidden = !locked;
  settingsLockNote.textContent = locked
    ? `По тесту уже есть прохождения (${attemptsLabel(attempts)}). Время и количество попыток заблокированы, чтобы не изменить условия для тех, кто уже прошёл тест. Название и оформление можно менять свободно.`
    : "";

  settingsError.hidden = true;
  settingsError.textContent = "";

  settingsModal.hidden = false;
  settingsCard.focus({ preventScroll: true });
}

function closeSettings({ restoreFocus = true } = {}) {
  if (settingsModal.hidden) return;

  settingsModal.hidden = true;
  state.settingsTestId = null;

  const trigger = settingsTrigger;
  settingsTrigger = null;

  if (restoreFocus && trigger && document.contains(trigger)) {
    trigger.focus({ preventScroll: true });
  }
}

function parseSettingsNumber(input) {
  const value = input.value.trim();
  if (!value) return 0;
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.trunc(number);
}

function readSettingsTimeLimit() {
  const hours = parseSettingsNumber(settingsHours);
  const minutes = parseSettingsNumber(settingsMinutes);
  return Math.min(hours * 60 + minutes, TestsStore.MAX_TIME_LIMIT);
}

function setSettingsTimeInputs(minutes) {
  const number = Number(minutes);
  const total = Number.isFinite(number)
    ? Math.min(Math.max(Math.trunc(number), 0), TestsStore.MAX_TIME_LIMIT)
    : 0;
  settingsHours.value = total ? String(Math.floor(total / 60)) : "";
  settingsMinutes.value = total ? String(total % 60) : "";
}

function readSettingsAttempts() {
  return Math.min(parseSettingsNumber(settingsAttempts), TestsStore.MAX_ATTEMPTS);
}

function showSettingsError(message) {
  settingsError.textContent = message;
  settingsError.hidden = false;
}

function handleSettingsSubmit(event) {
  event.preventDefault();

  const testId = state.settingsTestId;
  const test = testId ? getTests()[testId] : null;
  if (!test) return;

  const title = settingsTitleInput.value.trim();
  if (!title) {
    showSettingsError("Введите название.");
    settingsTitleInput.focus();
    return;
  }

  const updated = { ...test, title };
  const glyph = settingsGlyphInput.value.trim().slice(0, 2);
  updated.glyph = glyph || title.slice(0, 1).toUpperCase();

  const coverInput = settingsCoverInputs.find((input) => input.checked);
  if (coverInput) updated.cover = coverInput.value;

  // Условия прохождения можно менять, только пока тест никто не проходил.
  const attempts = readResults().filter((attempt) => attempt.testId === testId).length;
  if (attempts === 0) {
    updated.timeLimit = readSettingsTimeLimit();
    updated.attempts = readSettingsAttempts();
  }

  try {
    TestsStore.save(updated);
  } catch (error) {
    showSettingsError("Не удалось сохранить изменения.");
    return;
  }

  closeSettings({ restoreFocus: false });
  renderTests();
  focusCardButton(testId, ".test-card__settings");
}

function focusCardButton(testId, selector) {
  const card = [...tests.children].find((item) => item.dataset.testId === testId);
  const button = card ? card.querySelector(selector) : null;
  if (button) button.focus({ preventScroll: true });
}

function handleSettingsDelete() {
  const testId = state.settingsTestId;
  const test = testId ? getTests()[testId] : null;
  if (!test) return;

  const attempts = readResults().filter((attempt) => attempt.testId === testId).length;
  const title = displayTitle(test);
  const message = attempts > 0
    ? `Удалить тест «${title}»? Его уже прошли (${attemptsLabel(attempts)}), сохранённые результаты тоже будут удалены без возможности вернуть.`
    : `Удалить тест «${title}» без возможности вернуть?`;
  if (!window.confirm(message)) return;

  deleteTest(testId);
  closeSettings({ restoreFocus: false });
  renderTests();
  pageTitle.focus({ preventScroll: true });
}

function deleteTest(testId) {
  TestsStore.remove(testId);

  state.favorites.delete(testId);
  saveFavorites();

  try {
    const remaining = readResults().filter((attempt) => attempt.testId !== testId);
    localStorage.setItem(RESULTS_KEY, JSON.stringify(remaining));
  } catch (error) {
    /* Если хранилище недоступно, результаты просто останутся невидимыми. */
  }

  if (window.TestsStore && typeof TestsStore.removeResultsForTest === "function") {
    TestsStore.removeResultsForTest(testId);
  }
}

// ---- Результаты ----

function openResults(testId) {
  const testsMap = getTests();
  const test = testsMap[testId];
  if (!test || test.draft) return;

  renderResults(testId, testsMap);
  pushUrl(indexUrl(testId), { mirozResults: true });
  resultsTitle.focus({ preventScroll: true });
}

function renderResults(testId, testsMap) {
  const test = testsMap[testId];
  state.resultsTestId = testId;
  state.analyticsReport = null;
  clearExportStatus();
  resultsTitle.textContent = displayTitle(test);
  printMeta.textContent = "";

  const attempts = readResults()
    .filter((attempt) => attempt.testId === testId)
    .sort((a, b) => b.date - a.date);
  const graded = attempts.filter((attempt) => attemptRatio(attempt) !== null);
  const students = buildStudentStats(attempts);
  const hasAttempts = attempts.length > 0;

  resultsBody.replaceChildren();
  studentsBody.replaceChildren();
  distributionSvg.replaceChildren();
  distributionLegend.replaceChildren();
  trendChart.replaceChildren();
  printTrend.replaceChildren();
  printDetails.replaceChildren();
  analyticsParams.replaceChildren();

  analyticsContent.hidden = !hasAttempts;
  resultsEmpty.hidden = hasAttempts;
  analyticsStats.hidden = !hasAttempts;
  analyticsParams.hidden = !hasAttempts;
  resultsCard.hidden = !hasAttempts;

  if (hasAttempts) {
    const ratios = graded.map(attemptRatio);
    const average = ratios.length
      ? ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length
      : null;
    const best = ratios.length ? Math.max(...ratios) : null;
    const bestAttempt =
      best === null
        ? null
        : graded.find((attempt) => attemptRatio(attempt) === best) || null;
    const repeatStudents = students.filter((student) => student.attempts.length > 1).length;
    const averageRaw = averageRawValue(graded);

    statAttempts.textContent = String(attempts.length);
    statAttemptsSub.textContent = `с оценкой: ${graded.length}`;
    statStudents.textContent = String(students.length);
    statStudentsSub.textContent = `с несколькими попытками: ${repeatStudents}`;
    statAverage.textContent = formatPercent(average);
    statAverageSub.textContent =
      average === null
        ? "нет оценённых прохождений"
        : averageRaw
          ? "в среднем " + averageRaw
          : "по процентам выполнения";
    statBest.textContent = formatPercent(best);
    statBestSub.textContent = bestAttempt
      ? `${displayStudentName(bestAttempt.name)} · ${attemptScoreText(bestAttempt)}`
      : "нет оценённых прохождений";

    studentsSummary.textContent = `Студентов: ${students.length} · прохождений: ${attempts.length}`;
    attemptsSummary.textContent = `Всего: ${attempts.length} · с оценкой: ${graded.length}`;

    state.analyticsReport = buildAnalyticsReport(test, attempts);
    renderAnalyticsParams(state.analyticsReport);
    renderStudentTable(students);
    renderDistribution(graded);
    renderTrendChart(graded, average);
    renderPrintTrend(state.analyticsReport);
    renderPrintDetails(state.analyticsReport);
    printMeta.textContent =
      `Отчёт сформирован: ${formatDate(state.analyticsReport.generatedAt)}` +
      ` · Прохождений: ${attempts.length}` +
      ` · Студентов: ${students.length}`;
  } else {
    studentsSummary.textContent = "";
    attemptsSummary.textContent = "";
    trendChart.hidden = true;
    trendAverage.hidden = true;
    trendEmpty.hidden = true;
    distributionContent.hidden = true;
    distributionEmpty.hidden = true;
  }

  (state.analyticsReport ? state.analyticsReport.attempts : []).forEach((attempt) => {
    const row = document.createElement("tr");

    const nameCell = document.createElement("td");
    nameCell.textContent = attempt.name;

    const scoreCell = document.createElement("td");
    appendScoreCell(
      scoreCell,
      attempt.scoreText,
      attempt.ratio === null ? "" : attempt.percentText
    );

    const answersCell = buildAttemptAnswersCell(attempt.answers);

    const dateCell = document.createElement("td");
    dateCell.textContent = attempt.dateText;

    row.append(nameCell, scoreCell, answersCell, dateCell);
    resultsBody.append(row);
  });

  showScreen("results");
}

// ---- Аналитика ----

function normalizeStudentKey(name) {
  const value = String(name == null ? "" : name).trim().toLowerCase().replace(/\s+/g, " ");
  return value || "без имени";
}

function displayStudentName(name) {
  const value = String(name == null ? "" : name).trim().replace(/\s+/g, " ");
  return value || "Без имени";
}

function attemptRatio(attempt) {
  if (!attempt || !(attempt.total > 0)) return null;
  const ratio = attempt.score / attempt.total;
  if (!Number.isFinite(ratio)) return null;
  return Math.max(0, Math.min(1, ratio));
}

function formatPercent(ratio) {
  if (ratio === null || !Number.isFinite(ratio)) return "—";
  return Math.round(ratio * 100) + "%";
}

function formatDecimal(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return number.toLocaleString("ru-RU", { maximumFractionDigits: 1 });
}

function formatShortDate(value, withTime) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const dayMonth = date.toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "2-digit"
  });
  if (!withTime) return dayMonth;
  return (
    dayMonth +
    " " +
    date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })
  );
}

function correctAnswersWord(total) {
  const lastDigit = total % 10;
  const lastTwo = total % 100;
  return lastDigit === 1 && lastTwo !== 11 ? "правильного ответа" : "правильных ответов";
}

function averageRawValue(graded) {
  if (!graded.length) return "";
  const first = graded[0];
  const sameScale = graded.every((attempt) => {
    return (
      attempt.total === first.total &&
      (attempt.scoring === "points") === (first.scoring === "points")
    );
  });
  if (!sameScale) return "";

  const averageScore =
    graded.reduce((sum, attempt) => sum + attempt.score, 0) / graded.length;
  if (first.scoring === "points") {
    return `${formatDecimal(averageScore)} из ${first.total} ${TestsStore.pointsGenitive(first.total)}`;
  }
  return `${formatDecimal(averageScore)} из ${first.total} ${correctAnswersWord(first.total)}`;
}

function buildStudentStats(attempts) {
  const map = new Map();

  attempts.forEach((attempt) => {
    const key = normalizeStudentKey(attempt.name);
    let student = map.get(key);
    if (!student) {
      student = { key, attempts: [] };
      map.set(key, student);
    }
    student.attempts.push(attempt);
  });

  return [...map.values()].map((student) => {
    const sortedAttempts = student.attempts.slice().sort((a, b) => b.date - a.date);
    const graded = sortedAttempts.filter((attempt) => attemptRatio(attempt) !== null);
    const ratios = graded.map(attemptRatio);
    const average = ratios.length
      ? ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length
      : null;
    const best = ratios.length ? Math.max(...ratios) : null;
    const bestAttempt =
      best === null
        ? null
        : graded.find((attempt) => attemptRatio(attempt) === best) || null;

    return {
      key: student.key,
      name: displayStudentName(sortedAttempts[0].name),
      attempts: sortedAttempts,
      graded,
      average,
      best,
      bestAttempt,
      last: sortedAttempts[0]
    };
  });
}

function appendScoreCell(cell, mainText, subText) {
  const main = document.createElement("span");
  main.className = "results__value";
  main.textContent = mainText;
  cell.append(main);

  if (subText) {
    const sub = document.createElement("span");
    sub.className = "results__sub";
    sub.textContent = subText;
    cell.append(sub);
  }
}

function sortStudents(students) {
  return students.slice().sort((a, b) => {
    const aAverage = a.average === null ? -1 : a.average;
    const bAverage = b.average === null ? -1 : b.average;
    if (bAverage !== aAverage) return bAverage - aAverage;
    if (b.attempts.length !== a.attempts.length) {
      return b.attempts.length - a.attempts.length;
    }
    return a.name.localeCompare(b.name, "ru");
  });
}

function renderStudentTable(students) {
  sortStudents(students).forEach((student) => {
    const row = document.createElement("tr");

    const nameCell = document.createElement("td");
    nameCell.textContent = student.name;

    const attemptsCell = document.createElement("td");
    attemptsCell.textContent = String(student.attempts.length);

    const averageCell = document.createElement("td");
    appendScoreCell(
      averageCell,
      formatPercent(student.average),
      student.average === null
        ? "нет оценки"
        : averageRawValue(student.graded) || "по процентам выполнения"
    );

    const bestCell = document.createElement("td");
    appendScoreCell(
      bestCell,
      formatPercent(student.best),
      student.bestAttempt ? attemptScoreText(student.bestAttempt) : "нет оценки"
    );

    const lastCell = document.createElement("td");
    appendScoreCell(lastCell, attemptScoreText(student.last), formatDate(student.last.date));

    row.append(nameCell, attemptsCell, averageCell, bestCell, lastCell);
    studentsBody.append(row);
  });
}

function svgEl(tag, attrs) {
  const element = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    Object.keys(attrs).forEach((key) => {
      element.setAttribute(key, String(attrs[key]));
    });
  }
  return element;
}

function renderDistribution(graded) {
  distributionSvg.replaceChildren();
  distributionLegend.replaceChildren();
  distributionContent.hidden = graded.length === 0;
  distributionEmpty.hidden = graded.length > 0;
  distributionTotal.textContent = String(graded.length);
  if (!graded.length) return;

  const counts = DISTRIBUTION_BANDS.map(() => 0);
  graded.forEach((attempt) => {
    const ratio = attemptRatio(attempt);
    if (ratio === null) return;
    const bandIndex = DISTRIBUTION_BANDS.findIndex((band) => ratio >= band.min);
    if (bandIndex !== -1) counts[bandIndex] += 1;
  });

  const radius = 54;
  const circumference = 2 * Math.PI * radius;

  const svgTitle = svgEl("title");
  svgTitle.textContent = `Распределение результатов: ${graded.length} с оценкой`;
  distributionSvg.append(svgTitle);

  distributionSvg.append(
    svgEl("circle", {
      class: "donut__track",
      cx: 80,
      cy: 80,
      r: radius
    })
  );

  let offset = 0;
  DISTRIBUTION_BANDS.forEach((band, index) => {
    const count = counts[index];
    const percent = Math.round((count / graded.length) * 100);

    if (count > 0) {
      const length = (count / graded.length) * circumference;
      const gap = count === graded.length ? circumference : circumference - length;
      const segment = svgEl("circle", {
        class: "donut__segment",
        cx: 80,
        cy: 80,
        r: radius,
        stroke: band.color,
        "stroke-dasharray": `${length.toFixed(2)} ${gap.toFixed(2)}`,
        "stroke-dashoffset": (-offset).toFixed(2),
        transform: "rotate(-90 80 80)"
      });
      const segmentTitle = svgEl("title");
      segmentTitle.textContent = `${band.label} (${band.range}): ${count} · ${percent}%`;
      segment.append(segmentTitle);
      distributionSvg.append(segment);
      offset += length;
    }

    const item = document.createElement("li");
    item.className = "legend__item";

    const dot = document.createElement("span");
    dot.className = "legend__dot";
    dot.style.backgroundColor = band.color;

    const name = document.createElement("span");
    name.className = "legend__name";
    const nameText = document.createTextNode(band.label + " ");
    const range = document.createElement("span");
    range.className = "legend__range";
    range.textContent = band.range;
    name.append(nameText, range);

    const value = document.createElement("span");
    value.className = "legend__value";
    const countEl = document.createElement("strong");
    countEl.textContent = String(count);
    value.append(countEl, document.createTextNode(` · ${percent}%`));

    item.append(dot, name, value);
    distributionLegend.append(item);
  });
}

function renderTrendChart(graded, average) {
  const points = graded.slice().sort((a, b) => a.date - b.date);
  const hasPoints = points.length > 0;
  trendChart.hidden = !hasPoints;
  trendEmpty.hidden = hasPoints;
  trendAverage.hidden = !hasPoints;
  if (!hasPoints) return;

  trendAverage.textContent = "Средний: " + formatPercent(average);

  const width = 640;
  const height = 250;
  const margin = { top: 22, right: 16, bottom: 38, left: 44 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const bottom = margin.top + plotHeight;

  const svg = svgEl("svg", {
    class: "trend__svg",
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": `Линейный график результатов: ${points.length} прохождений, средний результат ${formatPercent(average)}`
  });
  const svgTitle = svgEl("title");
  svgTitle.textContent = `Динамика результатов по ${points.length} прохождениям`;
  svg.append(svgTitle);

  [0, 25, 50, 75, 100].forEach((tick) => {
    const y = margin.top + (1 - tick / 100) * plotHeight;
    svg.append(
      svgEl("line", {
        class: "trend__grid",
        x1: margin.left,
        y1: y.toFixed(2),
        x2: width - margin.right,
        y2: y.toFixed(2)
      })
    );
    const label = svgEl("text", {
      class: "trend__axis-label",
      x: margin.left - 8,
      y: (y + 3.5).toFixed(2),
      "text-anchor": "end"
    });
    label.textContent = tick + "%";
    svg.append(label);
  });

  const xAt = (index) => {
    if (points.length === 1) return margin.left + plotWidth / 2;
    return margin.left + (index / (points.length - 1)) * plotWidth;
  };
  const yAt = (ratio) => margin.top + (1 - ratio) * plotHeight;
  const coords = points.map((attempt, index) => {
    const ratio = attemptRatio(attempt);
    return {
      attempt,
      ratio,
      x: xAt(index),
      y: yAt(ratio)
    };
  });

  if (coords.length > 1) {
    const linePath = coords
      .map((point, index) => {
        const command = index === 0 ? "M" : "L";
        return `${command} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`;
      })
      .join(" ");
    const first = coords[0];
    const last = coords[coords.length - 1];
    const areaPath = `${linePath} L ${last.x.toFixed(2)} ${bottom} L ${first.x.toFixed(2)} ${bottom} Z`;
    svg.append(svgEl("path", { class: "trend__area", d: areaPath }));
    svg.append(svgEl("path", { class: "trend__line", d: linePath }));
  }

  const dotRadius = coords.length > 30 ? 2.8 : coords.length > 15 ? 3.3 : 4;
  const showValues = coords.length <= 12;
  coords.forEach((point) => {
    const dot = svgEl("circle", {
      class: "trend__dot",
      cx: point.x.toFixed(2),
      cy: point.y.toFixed(2),
      r: dotRadius
    });
    const dotTitle = svgEl("title");
    dotTitle.textContent = `${displayStudentName(point.attempt.name)}: ${formatPercent(point.ratio)} (${attemptScoreText(point.attempt)}) · ${formatDate(point.attempt.date)}`;
    dot.append(dotTitle);
    svg.append(dot);

    // При небольшом числе прохождений подписываем значения прямо на графике.
    if (showValues) {
      const valueLabel = svgEl("text", {
        class: "trend__point-label",
        x: point.x.toFixed(2),
        y: Math.max(10, point.y - 11).toFixed(2),
        "text-anchor": "middle"
      });
      valueLabel.textContent = formatPercent(point.ratio);
      svg.append(valueLabel);
    }
  });

  const labelIndices = [];
  if (coords.length <= 6) {
    coords.forEach((_, index) => labelIndices.push(index));
  } else {
    for (let step = 0; step < 6; step += 1) {
      labelIndices.push(Math.round((step * (coords.length - 1)) / 5));
    }
  }

  const withTime = coords.length <= 4;
  [...new Set(labelIndices)].forEach((index) => {
    const point = coords[index];
    let anchor = "middle";
    if (coords.length > 1 && index === 0) anchor = "start";
    else if (coords.length > 1 && index === coords.length - 1) anchor = "end";
    const label = svgEl("text", {
      class: "trend__axis-label",
      x: point.x.toFixed(2),
      y: (bottom + 22).toFixed(2),
      "text-anchor": anchor
    });
    label.textContent = formatShortDate(point.attempt.date, withTime);
    svg.append(label);
  });

  trendChart.append(svg);
}

function appendAnswerLines(container, answers) {
  (Array.isArray(answers) ? answers : []).forEach((answer) => {
    const line = document.createElement("div");
    line.className = "results__answer";
    if (answer.correct === true) line.classList.add("results__answer--correct");
    else if (answer.correct === false) line.classList.add("results__answer--wrong");

    const questionPart = document.createElement("span");
    questionPart.className = "results__answer-question";
    questionPart.textContent = `${answer.number}. ${answer.question}: `;

    const answerPart = document.createElement("span");
    answerPart.className = "results__answer-value";
    answerPart.textContent = answer.answer || "—";

    line.append(questionPart, answerPart);

    if (answer.correct === true || answer.correct === false) {
      const mark = document.createElement("span");
      mark.className =
        "results__mark " +
        (answer.correct ? "results__mark--ok" : "results__mark--bad");
      mark.textContent = answer.correct ? " ✓" : " ✗";
      mark.title = answer.correct ? "Верный ответ" : "Неверный ответ";
      mark.setAttribute("aria-label", answer.correct ? "верно" : "неверно");
      line.append(mark);
    }

    container.append(line);
  });
}

function buildAttemptAnswersCell(answers) {
  const cell = document.createElement("td");
  cell.className = "results__answers";
  appendAnswerLines(cell, answers);
  return cell;
}

function renderAnalyticsParams(report) {
  analyticsParams.replaceChildren();
  if (!report) return;

  const items = [
    ["Вопросов", String(report.test.questionCount)],
    ["Баллы", report.test.pointsText],
    ["Время на выполнение", report.test.timeLimitText],
    ["Попыток на студента", report.test.attemptsLimitText]
  ];

  items.forEach(([label, value]) => {
    const item = document.createElement("span");
    item.className = "analytics-param";

    const labelEl = document.createElement("span");
    labelEl.className = "analytics-param__label";
    labelEl.textContent = label + ": ";

    const valueEl = document.createElement("strong");
    valueEl.className = "analytics-param__value";
    valueEl.textContent = value;

    item.append(labelEl, valueEl);
    analyticsParams.append(item);
  });
}

function renderPrintTrend(report) {
  printTrend.replaceChildren();
  if (!report) return;

  const heading = document.createElement("h2");
  heading.className = "analytics__heading print-details__heading";
  heading.textContent = "Динамика по прохождениям";
  printTrend.append(heading);

  const trend = Array.isArray(report.trend) ? report.trend : [];
  if (!trend.length) {
    const note = document.createElement("p");
    note.className = "print-details__note";
    note.textContent =
      "Нет оценённых прохождений — данные динамики появятся после первых оценённых результатов.";
    printTrend.append(note);
    return;
  }

  const table = document.createElement("table");
  table.className = "results__table print-trend__table";

  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  ["Дата", "Студент", "Баллы", "Результат, %", "Уровень"].forEach((label) => {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = label;
    headRow.append(th);
  });
  thead.append(headRow);

  const tbody = document.createElement("tbody");
  trend.forEach((point) => {
    const row = document.createElement("tr");
    [point.dateText, point.name, point.scoreText, point.percentText, point.level].forEach(
      (value) => {
        const td = document.createElement("td");
        td.textContent = value || "—";
        row.append(td);
      }
    );
    tbody.append(row);
  });

  table.append(thead, tbody);
  printTrend.append(table);
}

function renderPrintDetails(report) {
  printDetails.replaceChildren();
  if (!report || !report.students.length) return;

  const heading = document.createElement("h2");
  heading.className = "analytics__heading print-details__heading";
  heading.textContent = "Ответы студентов";
  printDetails.append(heading);

  report.students.forEach((student) => {
    const section = document.createElement("section");
    section.className = "print-student";

    const title = document.createElement("div");
    title.className = "print-student__title";
    const name = document.createElement("strong");
    name.textContent = `Студент: ${student.name}`;
    const meta = document.createElement("span");
    meta.textContent =
      `Попыток: ${student.attempts}` +
      ` · Средний балл: ${student.averageText}` +
      ` · Лучший результат: ${student.bestText}`;
    title.append(name, meta);

    const table = document.createElement("table");
    table.className = "results__table print-student__table";

    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    ["Попытка", "Дата", "Результат", "Процент", "Уровень", "Ответы"].forEach(
      (label) => {
        const th = document.createElement("th");
        th.scope = "col";
        th.textContent = label;
        headRow.append(th);
      }
    );
    thead.append(headRow);

    const tbody = document.createElement("tbody");
    student.details.forEach((attempt) => {
      const row = document.createElement("tr");

      const numberCell = document.createElement("td");
      numberCell.textContent = `Попытка ${attempt.number}`;

      const dateCell = document.createElement("td");
      dateCell.textContent = attempt.dateText;

      const scoreCell = document.createElement("td");
      scoreCell.textContent = attempt.scoreText;

      const percentCell = document.createElement("td");
      percentCell.textContent = attempt.percentText;

      const levelCell = document.createElement("td");
      levelCell.textContent = attempt.level;

      const answersCell = buildAttemptAnswersCell(attempt.answers);

      row.append(
        numberCell,
        dateCell,
        scoreCell,
        percentCell,
        levelCell,
        answersCell
      );
      tbody.append(row);
    });

    table.append(thead, tbody);
    section.append(title, table);
    printDetails.append(section);
  });
}

// ---- Экспорт аналитики ----

function bandIndexForRatio(ratio) {
  if (ratio === null) return -1;
  return DISTRIBUTION_BANDS.findIndex((band) => ratio >= band.min);
}

function normalizeAnswerText(value) {
  return String(value == null ? "" : value)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function isTextAnswerCorrect(question, answer) {
  const expected = normalizeAnswerText(question.correctText);
  return expected !== "" && normalizeAnswerText(answer) === expected;
}

function sameAnswerSelection(first, second) {
  const a = Array.isArray(first) ? first : [];
  const b = Array.isArray(second) ? second : [];
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

// Ответ студента на конкретный вопрос. Новые прохождения хранят полный
// снимок ответов в attempt.answers; для старых записей остаётся только
// textAnswers, поэтому ответы на вопросы с выбором будут «—».
function buildQuestionAnswer(attempt, question, index, info) {
  const type = question.type === "text" ? "text" : "choice";
  const saved = Array.isArray(attempt.answers)
    ? attempt.answers.find((item) => item && item.index === index) || null
    : null;

  let recorded = false;
  let answer = "";
  let selected = null;
  let correct = null;

  if (saved) {
    recorded = true;
    answer = typeof saved.answer === "string" ? saved.answer.trim() : "";

    if (type === "choice" && Array.isArray(saved.selected)) {
      const optionCount = Array.isArray(question.options) ? question.options.length : 0;
      selected = saved.selected
        .map((value) => Number(value))
        .filter(
          (value) => Number.isInteger(value) && value >= 0 && value < optionCount
        )
        .sort((a, b) => a - b);
    }

    if (info.graded) {
      if (typeof saved.correct === "boolean") {
        correct = saved.correct;
      } else if (type === "choice" && selected) {
        correct = sameAnswerSelection(selected, question.correct || []);
      } else if (type === "text") {
        correct = isTextAnswerCorrect(question, answer);
      }
    }
  } else if (type === "text") {
    const savedText = Array.isArray(attempt.textAnswers)
      ? attempt.textAnswers.find((item) => item && item.index === index) || null
      : null;
    if (savedText) {
      recorded = true;
      answer = typeof savedText.answer === "string" ? savedText.answer.trim() : "";
      if (info.graded) correct = isTextAnswerCorrect(question, answer);
    }
  }

  if (type === "choice" && selected && !answer) {
    answer = selected
      .map((optionIndex) => (question.options || [])[optionIndex])
      .filter((option) => String(option == null ? "" : option).trim() !== "")
      .join("; ");
  }

  return {
    index,
    number: index + 1,
    type,
    question: question.text || "Вопрос " + (index + 1),
    answer,
    correct: info.graded ? correct : null,
    recorded
  };
}

// Модель отчёта — единый снимок аналитики для страницы, PDF, Excel
// и Google Таблиц. Все экспорты строятся из него и показывают одни и те же
// разделы: показатели, параметры, распределение, динамику, студентов
// с подробными ответами и все прохождения.
function buildAnalyticsReport(test, attempts) {
  const orderedAttempts = attempts
    .slice()
    .sort((a, b) => (b.date || 0) - (a.date || 0));
  const graded = orderedAttempts.filter((attempt) => attemptRatio(attempt) !== null);
  const students = sortStudents(buildStudentStats(orderedAttempts));
  const ratios = graded.map(attemptRatio);
  const average = ratios.length
    ? ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length
    : null;
  const best = ratios.length ? Math.max(...ratios) : null;
  const bestAttempt =
    best === null
      ? null
      : graded.find((attempt) => attemptRatio(attempt) === best) || null;
  const repeatStudents = students.filter(
    (student) => student.attempts.length > 1
  ).length;
  const points = TestsStore.getPointsInfo(test);
  const counts = DISTRIBUTION_BANDS.map(() => 0);

  graded.forEach((attempt) => {
    const bandIndex = bandIndexForRatio(attemptRatio(attempt));
    if (bandIndex !== -1) counts[bandIndex] += 1;
  });

  const questions = (Array.isArray(test.questions) ? test.questions : []).map(
    (question, index) => ({
      index,
      number: index + 1,
      type: question.type === "text" ? "text" : "choice",
      text: question.text || "Вопрос " + (index + 1),
      graded: TestsStore.isQuestionGraded(question),
      points: TestsStore.getQuestionPoints(question)
    })
  );

  const rawAverage = averageRawValue(graded);
  const averageRaw =
    average === null
      ? "нет оценённых прохождений"
      : rawAverage || "по процентам выполнения";

  const attemptReports = orderedAttempts.map((attempt) => {
    const ratio = attemptRatio(attempt);
    const bandIndex = bandIndexForRatio(ratio);

    return {
      name: displayStudentName(attempt.name),
      studentKey: normalizeStudentKey(attempt.name),
      score: attempt.score,
      total: attempt.total,
      scoring: attempt.scoring === "points" ? "points" : "correct",
      ratio,
      percentText: formatPercent(ratio),
      scoreText: attemptScoreText(attempt),
      level:
        ratio === null
          ? "Без оценки"
          : DISTRIBUTION_BANDS[Math.max(0, bandIndex)].label,
      date: attempt.date,
      dateText: formatDate(attempt.date),
      answers: (test.questions || []).map((question, index) =>
        buildQuestionAnswer(attempt, question, index, questions[index])
      )
    };
  });

  const reportByAttempt = new Map();
  orderedAttempts.forEach((attempt, index) => {
    reportByAttempt.set(attempt, attemptReports[index]);
  });

  const trend = graded
    .slice()
    .sort((a, b) => (a.date || 0) - (b.date || 0))
    .map((attempt, index) => {
      const info = reportByAttempt.get(attempt);
      return {
        number: index + 1,
        name: info.name,
        date: info.date,
        dateText: info.dateText,
        ratio: info.ratio,
        percentText: info.percentText,
        scoreText: info.scoreText,
        level: info.level
      };
    });

  return {
    generatedAt: Date.now(),
    test: {
      id: test.id,
      title: displayTitle(test),
      questionCount: (test.questions || []).length,
      pointsEnabled: points.enabled,
      maxPoints: points.maxPoints,
      pointsText: points.enabled
        ? TestsStore.formatPoints(points.maxPoints)
        : "По правильным ответам",
      pointsNote: points.enabled
        ? "Максимум за тест: " + points.maxPoints
        : "Баллы не начисляются",
      timeLimit: test.timeLimit,
      timeLimitText: timeLimitLabel(test.timeLimit),
      attemptsLimit: test.attempts,
      attemptsLimitText:
        test.attempts > 0 ? attemptLimitLabel(test.attempts) : "Без ограничения"
    },
    summary: {
      attempts: orderedAttempts.length,
      graded: graded.length,
      students: students.length,
      repeatStudents,
      average,
      averageText: formatPercent(average),
      averageRaw,
      best,
      bestText: formatPercent(best),
      bestSub: bestAttempt
        ? `${displayStudentName(bestAttempt.name)} · ${attemptScoreText(bestAttempt)}`
        : "нет оценённых прохождений"
    },
    distribution: DISTRIBUTION_BANDS.map((band, index) => {
      const count = counts[index];
      const percent = graded.length ? count / graded.length : null;
      return {
        label: band.label,
        range: band.range,
        color: band.color,
        count,
        percent,
        percentText:
          percent === null ? "—" : Math.round(percent * 100) + "%"
      };
    }),
    questions,
    trend,
    students: students.map((student) => {
      const lastRatio = attemptRatio(student.last);
      const details = student.attempts
        .map((attempt) => reportByAttempt.get(attempt))
        .filter(Boolean)
        .slice()
        .sort((a, b) => (a.date || 0) - (b.date || 0))
        .map((info, index) => ({
          number: index + 1,
          date: info.date,
          dateText: info.dateText,
          score: info.score,
          total: info.total,
          scoreText: info.scoreText,
          ratio: info.ratio,
          percentText: info.percentText,
          level: info.level,
          answers: info.answers
        }));

      return {
        name: student.name,
        attempts: student.attempts.length,
        graded: student.graded.length,
        average: student.average,
        averageText: formatPercent(student.average),
        best: student.best,
        bestText: formatPercent(student.best),
        bestScoreText: student.bestAttempt
          ? attemptScoreText(student.bestAttempt)
          : "нет оценки",
        lastText: attemptScoreText(student.last),
        lastRatio,
        lastPercentText: formatPercent(lastRatio),
        lastDate: student.last.date,
        lastDateText: formatDate(student.last.date),
        details
      };
    }),
    attempts: attemptReports
  };
}

function clearExportStatus() {
  if (exportStatusTimer) {
    window.clearTimeout(exportStatusTimer);
    exportStatusTimer = null;
  }
  if (exportStatus) {
    exportStatus.textContent = "";
    delete exportStatus.dataset.tone;
  }
}

function showExportStatus(message, tone) {
  if (!exportStatus) return;
  exportStatus.textContent = message;
  if (tone) exportStatus.dataset.tone = tone;
  else delete exportStatus.dataset.tone;
  if (exportStatusTimer) window.clearTimeout(exportStatusTimer);
  exportStatusTimer = window.setTimeout(() => {
    exportStatus.textContent = "";
    delete exportStatus.dataset.tone;
    exportStatusTimer = null;
  }, 7000);
}

function handleExportExcel() {
  const report = state.analyticsReport;
  if (!report || !window.AnalyticsExport) {
    showExportStatus("Нет данных для экспорта.", "error");
    return;
  }

  try {
    window.AnalyticsExport.downloadExcel(report);
    showExportStatus(
      "Excel-файл с диаграммами и отчётом по студентам скачан — проверьте загрузки.",
      "success"
    );
  } catch (error) {
    showExportStatus("Не удалось сформировать файл Excel.", "error");
  }
}

function handleExportPdf() {
  const report = state.analyticsReport;
  if (!report || !window.AnalyticsExport) {
    showExportStatus("Нет данных для экспорта.", "error");
    return;
  }

  const previousTitle = document.title;
  const restoreTitle = () => {
    document.title = previousTitle;
    window.removeEventListener("afterprint", restoreTitle);
  };

  window.addEventListener("afterprint", restoreTitle);
  document.title = window.AnalyticsExport.makeFileName(report, "pdf").replace(/\.pdf$/i, "");
  showExportStatus("В окне печати выберите «Сохранить как PDF».", "info");

  try {
    window.print();
  } catch (error) {
    restoreTitle();
    showExportStatus("Не удалось открыть окно печати.", "error");
  }
}

function handleExportSheets(event) {
  const report = state.analyticsReport;
  if (!report || !window.AnalyticsExport) {
    event.preventDefault();
    showExportStatus("Нет данных для экспорта.", "error");
    return;
  }

  // Копируем отчёт в буфер синхронно, пока активен жест пользователя:
  // сразу после обработчика ссылка откроет новую Google Таблицу.
  const copyResult = window.AnalyticsExport.copyReport(report);
  Promise.resolve(copyResult).then((copied) => {
    if (copied) {
      showExportStatus(
        "Отчёт с диаграммами скопирован. В Google Таблице нажмите Ctrl+V (⌘V), чтобы вставить данные и графики.",
        "success"
      );
    } else {
      showExportStatus(
        "Не удалось скопировать отчёт. Скачайте Excel или вставьте данные в Google Таблицы вручную.",
        "error"
      );
    }
  });
}

function backToTests() {
  closeInfo({ restoreFocus: false });
  closeSettings({ restoreFocus: false });

  const inResults = new URLSearchParams(location.search).has("results");
  if (inResults && history.state && history.state.mirozResults) {
    // Возвращаемся к предыдущей записи истории (списку тестов).
    history.back();
    return;
  }

  if (inResults) replaceUrl(indexUrl(null));
  state.resultsTestId = null;

  if (state.role) {
    renderTests();
    showScreen("tests");
    pageTitle.focus({ preventScroll: true });
  } else {
    showScreen("role");
    roleTitle.focus({ preventScroll: true });
  }
}

// ---- Применение текущего адреса (загрузка, «Назад/Вперёд») ----

function applyLocation({ focus = false } = {}) {
  const params = new URLSearchParams(location.search);
  const resultsId = params.get("results");
  const testsMap = getTests();
  const resultTest = resultsId ? testsMap[resultsId] : null;

  if (resultsId && resultTest && !resultTest.draft && isTeacher()) {
    renderResults(resultsId, testsMap);
    if (focus) resultsTitle.focus({ preventScroll: true });
    return;
  }

  if (resultsId) replaceUrl(indexUrl(null));
  state.resultsTestId = null;
  closeInfo({ restoreFocus: false });
  closeSettings({ restoreFocus: false });

  if (state.role) {
    renderTests();
    showScreen("tests");
    if (focus) pageTitle.focus({ preventScroll: true });
  } else {
    showScreen("role");
    if (focus) roleTitle.focus({ preventScroll: true });
  }
}

function showScreen(name) {
  Object.keys(screens).forEach((key) => {
    screens[key].hidden = key !== name;
  });
  page.scrollTop = 0;
}

// ---- Утилиты ----

function questionsLabel(count) {
  const lastDigit = count % 10;
  const lastTwo = count % 100;

  if (lastDigit === 1 && lastTwo !== 11) return `${count} вопрос`;
  if (lastDigit >= 2 && lastDigit <= 4 && (lastTwo < 12 || lastTwo > 14)) {
    return `${count} вопроса`;
  }
  return `${count} вопросов`;
}

function attemptScoreText(attempt) {
  if (!(attempt.total > 0)) return "Без оценки";
  if (attempt.scoring === "points") {
    return `${attempt.score} из ${attempt.total} ${TestsStore.pointsGenitive(attempt.total)}`;
  }
  return `${attempt.score} из ${attempt.total}`;
}

function testCardMeta(test) {
  const parts = [questionsLabel(test.questions.length)];
  const points = TestsStore.getPointsInfo(test);
  if (points.enabled) parts.push(TestsStore.formatPoints(points.maxPoints));
  if (test.timeLimit > 0) parts.push(TestsStore.formatTimeLimit(test.timeLimit));
  return parts.join(" · ");
}

function timeLimitLabel(minutes) {
  return minutes > 0 ? TestsStore.formatTimeLimit(minutes) : "Без ограничения";
}

function attemptLimitLabel(count) {
  const lastDigit = count % 10;
  const lastTwo = count % 100;

  if (lastDigit === 1 && lastTwo !== 11) return `${count} попытка`;
  if (lastDigit >= 2 && lastDigit <= 4 && (lastTwo < 12 || lastTwo > 14)) {
    return `${count} попытки`;
  }
  return `${count} попыток`;
}

function attemptsLabel(count) {
  const lastDigit = count % 10;
  const lastTwo = count % 100;

  if (lastDigit === 1 && lastTwo !== 11) return `${count} прохождение`;
  if (lastDigit >= 2 && lastDigit <= 4 && (lastTwo < 12 || lastTwo > 14)) {
    return `${count} прохождения`;
  }
  return `${count} прохождений`;
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function readResults() {
  if (window.TestsStore && typeof TestsStore.listResults === "function") {
    return TestsStore.listResults();
  }

  try {
    const data = JSON.parse(localStorage.getItem(RESULTS_KEY) || "[]");
    if (!Array.isArray(data)) return [];

    return data.filter((attempt) => {
      return (
        attempt &&
        typeof attempt.testId === "string" &&
        typeof attempt.name === "string" &&
        typeof attempt.score === "number" &&
        typeof attempt.total === "number" &&
        typeof attempt.date === "number"
      );
    });
  } catch (error) {
    return [];
  }
}
