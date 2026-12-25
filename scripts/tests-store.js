// Хранилище тестов MirozForms.
//
// Общее для index.html (список), test.html (прохождение) и create.html
// (создание и редактирование): тесты лежат в localStorage под ключом
// mirozforms:tests и подхватываются всеми страницами.
//
// Формат теста:
//   {
//     id: "k7m2x9",            // короткий кодовый id, он же /test.html/k7m2x9
//     title: "Дроби и проценты",
//     glyph: "Д",              // значок на карточке
//     cover: "orange",         // orange | blue | green
//     draft: false,            // true — черновик (ещё не опубликован)
//     timeLimit: 0,            // всего минут на выполнение, 0 — без ограничения
//     attempts: 0,             // попыток на ученика, 0 — без ограничения
//     questions: [{
//       type: "choice",        // choice — варианты ответа; text — ручной ввод
//       text: "Сколько процентов составляет 1/2?",
//       options: ["25%", "50%", "75%"], // только для type: "choice"
//       correct: [1],          // индексы правильных вариантов (их может быть несколько)
//       points: 0,             // баллы за правильный ответ; 0 — не начисляются
//       required: true         // false — вопрос необязательный, его можно пропустить
//     }, {
//       type: "text",
//       text: "Ваше имя",
//       correctText: "",       // необязательный ожидаемый ответ; пусто — не оценивается
//       placeholder: "Иван Петров", // подсказка в поле ввода (необязательно)
//       points: 0,             // баллы начисляются только при заполненном correctText
//       required: true
//     }]
//   }
//
// Демонстрационные тесты и прохождения лежат отдельно — в scripts/demo-data.js
// (window.MIROZ_DEMO). При первом запуске новой версии они один раз
// переносятся в localStorage, чтобы аналитика была видна сразу.

(function () {
  const KEY = "mirozforms:tests";
  const RESULTS_KEY = "mirozforms:results";
  const DEMO_KEY = "mirozforms:demo-version";
  const COVERS = ["orange", "blue", "green"];
  const MAX_TIME_HOURS = 99;
  const MAX_TIME_MINUTES = 59;
  const MAX_TIME_LIMIT = MAX_TIME_HOURS * 60 + MAX_TIME_MINUTES;
  const MAX_ATTEMPTS = 999;
  const MAX_POINTS = 100;

  const DEMO_SOURCE =
    window.MIROZ_DEMO && typeof window.MIROZ_DEMO === "object" ? window.MIROZ_DEMO : {};
  const DEMO_VERSION = String(DEMO_SOURCE.version || "0");
  const DEFAULT_TESTS = Array.isArray(DEMO_SOURCE.tests) ? DEMO_SOURCE.tests : [];
  const DEMO_ATTEMPTS = Array.isArray(DEMO_SOURCE.attempts) ? DEMO_SOURCE.attempts : [];

  // id встроенных тестов из прошлых версий: их можно заменять на актуальные
  // демонстрационные, не затрагивая тесты, созданные пользователем.
  const PREVIOUS_DEMO_IDS = ["math", "history", "russian", "feedback", "final"];

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function clampInt(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(Math.max(Math.trunc(number), min), max);
  }

  function normalizePoints(value) {
    return clampInt(value, 0, MAX_POINTS, 0);
  }

  // Вопрос проверяется автоматически: выбор вариантов или текстовый ввод
  // с заполненным правильным ответом. Только за такие вопросы дают баллы.
  function isQuestionGraded(question) {
    if (!question) return false;
    if (question.type === "text") {
      return (
        typeof question.correctText === "string" &&
        question.correctText.trim() !== ""
      );
    }
    return true;
  }

  function getQuestionPoints(question) {
    if (!isQuestionGraded(question)) return 0;
    return normalizePoints(question.points);
  }

  // Сводка по баллам: включены, только если хотя бы один проверяемый вопрос
  // оценивается в баллах. По умолчанию у всех вопросов points: 0.
  function getPointsInfo(test) {
    const questions = test && Array.isArray(test.questions) ? test.questions : [];
    let maxPoints = 0;
    questions.forEach((question) => {
      maxPoints += getQuestionPoints(question);
    });
    return { enabled: maxPoints > 0, maxPoints };
  }

  function pointsWord(count) {
    const number = Math.max(0, Math.trunc(Number(count) || 0));
    const lastDigit = number % 10;
    const lastTwo = number % 100;

    if (lastDigit === 1 && lastTwo !== 11) return "балл";
    if (lastDigit >= 2 && lastDigit <= 4 && (lastTwo < 12 || lastTwo > 14)) {
      return "балла";
    }
    return "баллов";
  }

  function formatPoints(count) {
    const number = Math.max(0, Math.trunc(Number(count) || 0));
    return number + " " + pointsWord(number);
  }

  // Форма для оборота «из N …»: из 1 балла, из 2 баллов, из 11 баллов.
  function pointsGenitive(count) {
    const number = Math.max(0, Math.trunc(Number(count) || 0));
    const lastDigit = number % 10;
    const lastTwo = number % 100;
    return lastDigit === 1 && lastTwo !== 11 ? "балла" : "баллов";
  }

  // Единый формат времени в интерфейсе: часы:минуты, например 01:30.
  function formatTimeLimit(minutes) {
    const total = clampInt(minutes, 0, MAX_TIME_LIMIT, 0);
    const hours = Math.floor(total / 60);
    const rest = total % 60;
    return String(hours).padStart(2, "0") + ":" + String(rest).padStart(2, "0");
  }

  function normalizeCorrect(value, optionCount) {
    let list = [];
    if (Array.isArray(value)) list = value;
    else if (value !== undefined && value !== null) list = [value];

    const result = [];
    list.forEach((item) => {
      const index = Number(item);
      if (
        Number.isInteger(index) &&
        index >= 0 &&
        index < optionCount &&
        result.indexOf(index) === -1
      ) {
        result.push(index);
      }
    });
    result.sort((a, b) => a - b);
    return result;
  }

  function normalizeQuestion(question) {
    if (!question || typeof question !== "object") return null;

    if (question.type === "text") {
      const correctText = question.correctText == null ? "" : String(question.correctText).trim();
      return {
        type: "text",
        text: question.text == null ? "" : String(question.text),
        correctText,
        placeholder: question.placeholder == null ? "" : String(question.placeholder).trim(),
        points: correctText ? normalizePoints(question.points) : 0,
        required: question.required !== false
      };
    }

    let options = Array.isArray(question.options)
      ? question.options.map((option) => (option == null ? "" : String(option)))
      : [];
    // Черновик может быть сохранён с пустыми вариантами — структуру не теряем.
    if (!options.length) options = ["", "", ""];

    return {
      type: "choice",
      text: question.text == null ? "" : String(question.text),
      options,
      correct: normalizeCorrect(question.correct, options.length),
      points: normalizePoints(question.points),
      required: question.required !== false
    };
  }

  function normalize(test) {
    if (!test || typeof test.id !== "string" || !test.id) return null;

    const questions = Array.isArray(test.questions)
      ? test.questions.map(normalizeQuestion).filter(Boolean)
      : [];

    return {
      id: test.id,
      title: test.title == null ? "" : String(test.title),
      glyph: test.glyph == null ? "" : String(test.glyph),
      cover: COVERS.indexOf(test.cover) !== -1 ? test.cover : COVERS[0],
      draft: Boolean(test.draft),
      timeLimit: clampInt(test.timeLimit, 0, MAX_TIME_LIMIT, 0),
      attempts: clampInt(test.attempts, 0, MAX_ATTEMPTS, 0),
      questions
    };
  }

  // Ключ отсутствует — отдаём тесты по умолчанию (ещё ничего не сохранялось).
  // Ключ есть (даже пустой массив) — доверяем ему: иначе удалённые
  // тесты воскресали бы при каждой загрузке.
  function read() {
    let raw = null;
    try {
      raw = localStorage.getItem(KEY);
    } catch (error) {
      raw = null;
    }

    if (raw !== null) {
      try {
        const data = JSON.parse(raw);
        if (Array.isArray(data)) {
          return data.map(normalize).filter(Boolean);
        }
      } catch (error) {
        /* Повреждённый JSON — вернём тесты по умолчанию. */
      }
    }

    return clone(DEFAULT_TESTS).map(normalize);
  }

  function write(list) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
    } catch (error) {
      /* Хранилище недоступно — тест просто не сохранится. */
    }
  }

  function readLocalResults() {
    try {
      const raw = localStorage.getItem(RESULTS_KEY);
      if (raw === null) return [];
      const data = JSON.parse(raw);
      return Array.isArray(data) ? data : [];
    } catch (error) {
      return [];
    }
  }

  function writeLocalResults(list) {
    try {
      localStorage.setItem(RESULTS_KEY, JSON.stringify(list));
    } catch (error) {
      /* Если хранилище недоступно, результаты просто не сохранятся. */
    }
  }

  function isValidResult(attempt) {
    return Boolean(
      attempt &&
        typeof attempt.testId === "string" &&
        typeof attempt.name === "string" &&
        typeof attempt.score === "number" &&
        typeof attempt.total === "number" &&
        typeof attempt.date === "number"
    );
  }

  // --- Демонстрационные данные ---
  //
  // Один раз переносим статические данные из scripts/demo-data.js в
  // localStorage. Если у пользователя уже есть старые встроенные тесты
  // (math / history / russian и др.), заменяем их актуальными версиями и
  // подставляем готовые прохождения. Свои тесты и их результаты сохраняем.

  function parseStoredList(key) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return null;
      const data = JSON.parse(raw);
      return Array.isArray(data) ? data : null;
    } catch (error) {
      return null;
    }
  }

  function demoNormalizeText(value) {
    return String(value == null ? "" : value).trim().toLowerCase().replace(/\s+/g, " ");
  }

  function demoIsTextCorrect(question, answer) {
    const expected = demoNormalizeText(question.correctText);
    return expected !== "" && demoNormalizeText(answer) === expected;
  }

  function demoWrongSelection(question) {
    const options = Array.isArray(question.options) ? question.options : [];
    const correct = Array.isArray(question.correct) ? question.correct : [];
    for (let i = 0; i < options.length; i += 1) {
      if (correct.indexOf(i) === -1) return [i];
    }
    return [];
  }

  // Подбираем правильные/неправильные ответы на вопросы с выбором так,
  // чтобы сумма баллов совпала с сохранённым результатом демо-прохождения.
  function demoChoicePlan(test, spec, textValues) {
    const pointsMode = getPointsInfo(test).enabled;
    const choice = [];
    let textScore = 0;

    test.questions.forEach((question, index) => {
      if (question.type === "text") {
        if (isQuestionGraded(question) && demoIsTextCorrect(question, textValues[index])) {
          textScore += pointsMode ? getQuestionPoints(question) : 1;
        }
        return;
      }
      const worth = pointsMode ? getQuestionPoints(question) : 1;
      if (worth > 0) choice.push({ index, worth });
    });

    const target = Math.max(0, (Number(spec.score) || 0) - textScore);
    let bestMask = 0;
    let bestDiff = Infinity;
    const combos = 1 << choice.length;
    for (let mask = 0; mask < combos; mask += 1) {
      let sum = 0;
      for (let bit = 0; bit < choice.length; bit += 1) {
        if (mask & (1 << bit)) sum += choice[bit].worth;
      }
      const diff = Math.abs(sum - target);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestMask = mask;
        if (diff === 0) break;
      }
    }

    const correctChoices = {};
    choice.forEach((item, bit) => {
      if (bestMask & (1 << bit)) correctChoices[item.index] = true;
    });
    return correctChoices;
  }

  function buildDemoResults(demoTests) {
    const byId = {};
    demoTests.forEach((test) => {
      byId[test.id] = test;
    });

    return DEMO_ATTEMPTS.filter((spec) => spec && byId[spec.testId]).map((spec) => {
      const test = byId[spec.testId];
      const pointsMode = getPointsInfo(test).enabled;
      const textValues = {};
      const textAnswers = [];

      test.questions.forEach((question, index) => {
        if (question.type !== "text") return;
        const hasAnswer =
          spec.text && Object.prototype.hasOwnProperty.call(spec.text, index);
        const answer = hasAnswer ? String(spec.text[index]) : "";
        textValues[index] = answer;
        textAnswers.push({
          index,
          question: question.text,
          answer
        });
      });

      const correctChoices = demoChoicePlan(test, spec, textValues);
      const answers = test.questions.map((question, index) => {
        if (question.type === "text") {
          const answer = textValues[index] || "";
          return {
            index,
            type: "text",
            question: question.text,
            answer,
            correct: isQuestionGraded(question)
              ? demoIsTextCorrect(question, answer)
              : null
          };
        }

        const options = Array.isArray(question.options) ? question.options : [];
        const graded = isQuestionGraded(question);
        const worthScored = pointsMode ? getQuestionPoints(question) > 0 : true;
        // Вопросы с выбором без баллов не влияют на итог: отмечаем их
        // правильными у половины прохождений, чтобы отчёт выглядел живым.
        const correct = graded
          ? worthScored
            ? Boolean(correctChoices[index])
            : (Number(spec.hoursAgo) || 0) % 2 === 0
          : null;
        const selected = correct
          ? (Array.isArray(question.correct) ? question.correct.slice() : [])
          : demoWrongSelection(question);
        return {
          index,
          type: "choice",
          question: question.text,
          selected,
          answer: selected
            .map((optionIndex) => options[optionIndex])
            .filter((option) => String(option == null ? "" : option).trim() !== "")
            .join("; "),
          correct
        };
      });

      return {
        testId: spec.testId,
        name: spec.name,
        score: spec.score,
        total: spec.total,
        scoring: spec.scoring,
        date: Date.now() - spec.hoursAgo * 60 * 60 * 1000,
        textAnswers,
        answers
      };
    });
  }

  function seedDemoData() {
    if (!DEFAULT_TESTS.length || !DEMO_VERSION) return;

    let marker = null;
    try {
      marker = localStorage.getItem(DEMO_KEY);
    } catch (error) {
      return;
    }
    if (marker === DEMO_VERSION) return;

    const demoById = {};
    const demoIds = {};
    DEFAULT_TESTS.forEach((test) => {
      if (!test || typeof test.id !== "string" || !test.id) return;
      const normalized = normalize(test);
      if (!normalized) return;
      demoById[normalized.id] = normalized;
      demoIds[normalized.id] = true;
    });

    const previousIds = {};
    PREVIOUS_DEMO_IDS.concat(Object.keys(demoIds)).forEach((id) => {
      previousIds[id] = true;
    });

    const storedTests = parseStoredList(KEY);
    const hasStoredTests = Array.isArray(storedTests);
    const onlyPreviousDemoTests =
      hasStoredTests &&
      storedTests.length > 0 &&
      storedTests.every((test) => test && previousIds[test.id]);

    const existingResults = parseStoredList(RESULTS_KEY) || [];
    // Свои результаты (для не-демонстрационных тестов) не трогаем.
    const otherResults = existingResults.filter(
      (attempt) => attempt && !previousIds[attempt.testId]
    );

    let finalTests = null;

    if (!hasStoredTests || onlyPreviousDemoTests) {
      finalTests = clone(DEFAULT_TESTS).map(normalize).filter(Boolean);
    } else if (storedTests.length > 0) {
      // Есть свои тесты: обновляем только встроенные, остальные сохраняем.
      let touched = false;
      const next = [];
      storedTests.forEach((item) => {
        if (!item || typeof item.id !== "string") {
          next.push(item);
          return;
        }
        if (demoById[item.id]) {
          next.push(clone(demoById[item.id]));
          touched = true;
        } else if (previousIds[item.id]) {
          // Старый встроенный тест, которого больше нет в наборе.
          touched = true;
        } else {
          next.push(item);
        }
      });
      if (touched) finalTests = next.map(normalize).filter(Boolean);
    }

    if (finalTests) {
      write(finalTests);
      const demoPresent = finalTests.filter((test) => demoIds[test.id]);
      const allResults = otherResults.concat(buildDemoResults(demoPresent));
      try {
        localStorage.setItem(RESULTS_KEY, JSON.stringify(allResults));
      } catch (error) {
        /* Если хранилище недоступно, аналитика просто останется пустой. */
      }
    }

    try {
      localStorage.setItem(DEMO_KEY, DEMO_VERSION);
    } catch (error) {
      /* Без маркера данные попробуют заполниться при следующем запуске. */
    }
  }

  // Короткий кодовый id: первая буква + буквы/цифры, всего 6 символов.
  const ID_FIRST = "abcdefghijklmnopqrstuvwxyz";
  const ID_REST = "abcdefghijklmnopqrstuvwxyz0123456789";

  function randomChar(chars) {
    if (window.crypto && typeof window.crypto.getRandomValues === "function") {
      const value = new Uint32Array(1);
      window.crypto.getRandomValues(value);
      return chars[value[0] % chars.length];
    }
    return chars[Math.floor(Math.random() * chars.length)];
  }

  function randomCode(length) {
    let code = randomChar(ID_FIRST);
    for (let i = 1; i < length; i += 1) code += randomChar(ID_REST);
    return code;
  }

  // Уникальный id вида "k7m2x9".
  function makeId() {
    const existing = {};
    read().forEach((test) => {
      existing[test.id] = true;
    });

    let id = randomCode(6);
    while (existing[id]) id = randomCode(6);
    return id;
  }

  // --- Синхронизация с Firebase Firestore ---
  //
  // Интерфейс TestsStore остаётся синхронным: страницы читают и пишут кеш в
  // localStorage, а Firestore обновляет этот кеш через onSnapshot и получает
  // изменения при сохранении. Если Firebase недоступен, приложение
  // продолжает работать только с localStorage.

  const firestoreDb =
    window.MirozFirebase && window.MirozFirebase.db ? window.MirozFirebase.db : null;
  let firestoreSyncStarted = false;
  let firestoreMigrationDone = false;

  function firestoreAvailable() {
    return Boolean(firestoreDb && typeof firestoreDb.collection === "function");
  }

  function firestoreError(scope, error) {
    console.warn("MirozForms: Firestore (" + scope + ")", error);
  }

  function notifyDataUpdated(detail) {
    try {
      window.dispatchEvent(
        new CustomEvent("miroz:data-updated", { detail: detail || {} })
      );
    } catch (error) {
      /* CustomEvent недоступен — просто не уведомляем страницы. */
    }
  }

  // При первом запуске с пустой базой переносим локальные тесты и результаты
  // (включая демо-данные) в Firestore.
  async function migrateLocalToFirestore() {
    if (!firestoreAvailable() || firestoreMigrationDone) return;
    firestoreMigrationDone = true;

    const localTests = read();
    const localResults = readLocalResults();
    if (!localTests.length && !localResults.length) return;

    try {
      const batch = firestoreDb.batch();
      const orderBase = Date.now();

      localTests.forEach((test, index) => {
        const ref = firestoreDb.collection("tests").doc(test.id);
        batch.set(
          ref,
          Object.assign({}, test, {
            order: orderBase - (localTests.length - index),
            updatedAt: Date.now()
          })
        );
      });

      let resultsChanged = false;
      const migratedResults = localResults.map((attempt) => {
        if (!attempt || typeof attempt !== "object") return attempt;
        if (typeof attempt.id === "string" && attempt.id) return attempt;
        resultsChanged = true;
        return Object.assign({}, attempt, { id: randomCode(20) });
      });

      migratedResults.forEach((attempt) => {
        if (!attempt || typeof attempt !== "object" || !attempt.id) return;
        const ref = firestoreDb.collection("results").doc(attempt.id);
        batch.set(ref, attempt);
      });

      await batch.commit();
      if (resultsChanged) writeLocalResults(migratedResults);
    } catch (error) {
      firestoreError("migration", error);
      firestoreMigrationDone = false;
    }
  }

  function subscribeFirestore() {
    if (!firestoreAvailable()) return;

    try {
      firestoreDb.collection("tests").onSnapshot(
        (snapshot) => {
          const entries = [];
          snapshot.forEach((doc) => {
            const raw = doc.data() || {};
            const test = normalize(Object.assign({}, raw, { id: doc.id }));
            if (!test) return;
            const order =
              typeof raw.order === "number" ? raw.order : Number(raw.updatedAt) || 0;
            entries.push({ test: test, order: order });
          });

          entries.sort((a, b) => {
            if (a.order !== b.order) return a.order - b.order;
            return String(a.test.id).localeCompare(String(b.test.id));
          });

          write(entries.map((entry) => entry.test));
          notifyDataUpdated({ tests: true });
        },
        (error) => firestoreError("tests subscription", error)
      );

      firestoreDb.collection("results").onSnapshot(
        (snapshot) => {
          const results = [];
          snapshot.forEach((doc) => {
            const raw = doc.data() || {};
            if (!isValidResult(raw)) return;
            results.push(Object.assign({}, raw, { id: doc.id }));
          });

          results.sort((a, b) => (a.date || 0) - (b.date || 0));
          writeLocalResults(results);
          notifyDataUpdated({ results: true });
        },
        (error) => firestoreError("results subscription", error)
      );
    } catch (error) {
      firestoreError("subscription setup", error);
    }
  }

  async function startFirestoreSync() {
    if (!firestoreAvailable() || firestoreSyncStarted) return;
    firestoreSyncStarted = true;

    try {
      const probe = await firestoreDb.collection("tests").limit(1).get();
      if (probe.empty) await migrateLocalToFirestore();
    } catch (error) {
      firestoreError("initial read", error);
    }

    subscribeFirestore();
  }

  function writeTestToFirestore(test, isNew) {
    if (!firestoreAvailable()) return;
    const ref = firestoreDb.collection("tests").doc(test.id);
    const payload = Object.assign({}, test, { updatedAt: Date.now() });
    if (isNew) payload.order = Date.now();
    ref.set(payload, { merge: true }).catch((error) => firestoreError("save test", error));
  }

  function removeTestFromFirestore(id) {
    if (!firestoreAvailable()) return;
    firestoreDb
      .collection("tests")
      .doc(id)
      .delete()
      .catch((error) => firestoreError("delete test", error));
  }

  function deleteRemoteResults(testId) {
    if (!firestoreAvailable()) return;
    firestoreDb
      .collection("results")
      .where("testId", "==", testId)
      .get()
      .then((snapshot) => {
        if (snapshot.empty) return null;
        const batch = firestoreDb.batch();
        snapshot.forEach((doc) => batch.delete(doc.ref));
        return batch.commit();
      })
      .catch((error) => firestoreError("delete results", error));
  }

  seedDemoData();

  window.TestsStore = {
    MAX_TIME_HOURS,
    MAX_TIME_MINUTES,
    MAX_TIME_LIMIT,
    MAX_ATTEMPTS,
    MAX_POINTS,
    formatTimeLimit,
    formatPoints,
    pointsWord,
    pointsGenitive,
    isQuestionGraded,
    getQuestionPoints,
    getPointsInfo,

    list: read,

    get(id) {
      return read().find((test) => test.id === id) || null;
    },

    // Тесты в виде объекта по id — для прохождения и результатов.
    toObject() {
      const map = {};
      read().forEach((test) => {
        map[test.id] = test;
      });
      return map;
    },

    makeId,

    listResults() {
      return readLocalResults().filter(isValidResult);
    },

    // Сохранение результата прохождения (локально + Firestore).
    addResult(attempt) {
      const saved = Object.assign({}, attempt, { id: randomCode(20) });
      const results = readLocalResults();
      results.push(saved);
      writeLocalResults(results);

      if (firestoreAvailable()) {
        firestoreDb
          .collection("results")
          .doc(saved.id)
          .set(saved)
          .catch((error) => firestoreError("save result", error));
      }

      return saved;
    },

    removeResultsForTest(testId) {
      writeLocalResults(
        readLocalResults().filter((attempt) => !attempt || attempt.testId !== testId)
      );
      deleteRemoteResults(testId);
    },

    // Сохранение (создание или обновление по id).
    save(test) {
      const normalized = normalize(test);
      if (!normalized) throw new Error("Некорректный тест.");

      const list = read();
      const index = list.findIndex((item) => item.id === normalized.id);
      const isNew = index === -1;
      if (isNew) list.push(normalized);
      else list[index] = normalized;

      write(list);
      writeTestToFirestore(normalized, isNew);
      return normalized;
    },

    remove(id) {
      write(read().filter((test) => test.id !== id));
      removeTestFromFirestore(id);
    },

    // Пустой черновик для нового теста.
    createDraft() {
      return {
        id: null,
        title: "",
        glyph: "",
        cover: COVERS[read().length % COVERS.length],
        draft: true,
        timeLimit: 0,
        attempts: 0,
        questions: [
          {
            type: "choice",
            text: "",
            options: ["", "", ""],
            correct: [],
            points: 0,
            required: true
          }
        ]
      };
    }
  };

  startFirestoreSync();
})();
