// Страница конкретного теста (test.html).
//
// Адрес по http(s): /test.html/<id> — id читается из пути после /test.html/.
// Резервный вариант (file:// и прямые ссылки): test.html?id=<id>.
// Если теста нет или он ещё черновик — показываем экран «Тест не найден».

(function () {
  const RESULTS_KEY = "mirozforms:results";
  const NAME_KEY = "mirozforms:name";

  const page = document.querySelector(".page");
  const testScreen = document.getElementById("testScreen");
  const finishScreen = document.getElementById("finishScreen");
  const notFoundScreen = document.getElementById("notFoundScreen");

  const testTitle = document.getElementById("testTitle");
  const testMeta = document.getElementById("testMeta");
  const testTimer = document.getElementById("testTimer");
  const testTimerValue = document.getElementById("testTimerValue");
  const testForm = document.getElementById("testForm");
  const studentName = document.getElementById("studentName");
  const nameError = document.getElementById("nameError");
  const attemptsHint = document.getElementById("attemptsHint");
  const questions = document.getElementById("questions");
  const testError = document.getElementById("testError");

  const finishTitle = document.getElementById("finishTitle");
  const finishScore = document.getElementById("finishScore");
  const finishLabel = document.getElementById("finishLabel");
  const finishNote = document.getElementById("finishNote");

  const notFoundKicker = document.getElementById("notFoundKicker");
  const notFoundTitle = document.getElementById("notFoundTitle");
  const notFoundText = document.getElementById("notFoundText");

  let currentTest = null;
  let timerId = null;
  let deadline = 0;
  let finished = false;

  let formBound = false;

  init();

  function init() {
    window.addEventListener("miroz:data-updated", (event) => {
      if (!event || !event.detail || !event.detail.tests) return;
      if (currentTest) return;
      openTestFromLocation();
    });

    openTestFromLocation();
  }

  function openTestFromLocation() {
    const testId = getTestIdFromLocation();
    const test = testId ? TestsStore.get(testId) : null;

    if (!test) {
      showNotFound({
        kicker: "Ошибка",
        title: "Тест не найден",
        text: "Проверьте ссылку — возможно, она устарела или тест был удалён."
      });
      return;
    }

    if (test.draft) {
      showNotFound({
        kicker: "Черновик",
        title: "Тест ещё не опубликован",
        text: "Автор пока не завершил работу над этим тестом. Загляните позже."
      });
      return;
    }

    currentTest = test;
    renderTest(test);
    bindForm();
  }

  function bindForm() {
    if (formBound) return;
    formBound = true;

    studentName.addEventListener("input", () => {
      nameError.textContent = "";
      updateAttemptsHint();
    });

    questions.addEventListener("change", () => {
      testError.hidden = true;
    });

    questions.addEventListener("input", () => {
      testError.hidden = true;
    });

    testForm.addEventListener("submit", submitTest);
  }

  function getTestIdFromLocation() {
    const marker = "/test.html/";
    const path = location.pathname;
    const index = path.indexOf(marker);

    if (index !== -1) {
      const rest = path.slice(index + marker.length).replace(/\/+$/, "");
      if (rest) {
        try {
          return decodeURIComponent(rest.split("/")[0]);
        } catch (error) {
          return null;
        }
      }
      return null;
    }

    // Запасной вариант: test.html?id=<id>.
    return new URLSearchParams(location.search).get("id");
  }

  function renderTest(test) {
    const title = test.title || "Без названия";
    document.title = title + " — Miroz";
    testTitle.textContent = title;
    testMeta.textContent = testMetaText(test);
    studentName.value = getSavedName();
    nameError.textContent = "";
    testError.hidden = true;
    testError.textContent = "";
    updateAttemptsHint();

    questions.replaceChildren();

    test.questions.forEach((question, index) => {
      const required = question.required !== false;
      const isText = question.type === "text";
      // Несколько правильных ответов — чекбоксы, один — радиокнопки.
      const multi = !isText && Array.isArray(question.correct) && question.correct.length > 1;

      const block = document.createElement("div");
      block.className = "question";
      block.setAttribute("role", "group");
      block.setAttribute("aria-labelledby", "question-" + index);

      const text = document.createElement("p");
      text.className = "question__text";
      text.id = "question-" + index;
      text.append(document.createTextNode(index + 1 + ". " + question.text));

      if (required) {
        const star = document.createElement("span");
        star.className = "req";
        star.textContent = "*";
        star.title = "Обязательный вопрос";
        star.setAttribute("aria-label", "обязательный вопрос");
        text.append(" ", star);
      } else {
        const badge = document.createElement("span");
        badge.className = "question__optional";
        badge.textContent = "Необязательно";
        badge.title = "Этот вопрос можно пропустить";
        text.append(" ", badge);
      }

      const points = TestsStore.getQuestionPoints(question);
      if (points > 0) {
        const pointsBadge = document.createElement("span");
        pointsBadge.className = "question__points";
        pointsBadge.textContent = TestsStore.formatPoints(points);
        pointsBadge.title = "Столько баллов начисляется за правильный ответ";
        text.append(" ", pointsBadge);
      }
      block.append(text);

      if (isText) {
        const input = document.createElement("input");
        input.type = "text";
        input.className = "field__input question__input";
        input.name = "q" + index;
        input.maxLength = 200;
        input.autocomplete = "off";
        input.placeholder = question.placeholder || "Введите ответ";
        input.setAttribute("aria-label", question.text || "Ответ");
        block.append(input);
      } else {
        if (multi) {
          const hint = document.createElement("p");
          hint.className = "question__hint";
          hint.textContent = "Можно выбрать несколько ответов";
          block.append(hint);
        }

        const answers = document.createElement("div");
        answers.className = "answers";

        question.options.forEach((option, optionIndex) => {
          const label = document.createElement("label");
          label.className = "answer";

          const input = document.createElement("input");
          input.type = multi ? "checkbox" : "radio";
          input.name = "q" + index;
          input.value = String(optionIndex);

          const optionText = document.createElement("span");
          optionText.textContent = option;

          label.append(input, optionText);
          answers.append(label);
        });

        block.append(answers);
      }

      questions.append(block);
    });

    showScreen(testScreen);
    testTitle.focus({ preventScroll: true });
    startTimer(test.timeLimit);
  }

  // --- Таймер ---

  function startTimer(minutes) {
    stopTimer();
    if (!minutes) {
      testTimer.hidden = true;
      testTimer.classList.remove("test-timer--low");
      return;
    }

    testTimer.hidden = false;
    deadline = Date.now() + minutes * 60 * 1000;
    updateTimer();
    timerId = window.setInterval(updateTimer, 250);
  }

  function stopTimer() {
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
  }

  function updateTimer() {
    if (!currentTest || finished) return;

    const left = Math.max(0, deadline - Date.now());
    const totalSeconds = Math.ceil(left / 1000);
    // Показываем часы и минуты; округляем вверх, чтобы 00:00 не появилось раньше времени.
    const totalMinutes = Math.ceil(left / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;

    testTimerValue.textContent =
      String(hours).padStart(2, "0") + ":" + String(minutes).padStart(2, "0");
    testTimerValue.title = "Осталось " + totalMinutes + " мин";
    testTimer.classList.toggle("test-timer--low", totalSeconds <= 30);

    if (left <= 0) {
      stopTimer();
      completeTest({
        name: studentName.value.trim() || getSavedName().trim() || "Без имени",
        answers: collectAnswers(),
        timedOut: true
      });
    }
  }

  // --- Ответы и попытки ---

  function collectAnswers() {
    if (!currentTest) return [];

    return currentTest.questions.map((question, index) => {
      if (question.type === "text") {
        const input = testForm.querySelector(`input[name="q${index}"]`);
        return input ? input.value.trim() : "";
      }
      return Array.from(testForm.querySelectorAll(`input[name="q${index}"]:checked`))
        .map((input) => Number(input.value))
        .sort((a, b) => a - b);
    });
  }

  function hasAnswer(answer) {
    if (Array.isArray(answer)) return answer.length > 0;
    return typeof answer === "string" && answer.trim() !== "";
  }

  function normalizeText(value) {
    return String(value == null ? "" : value).trim().toLowerCase().replace(/\s+/g, " ");
  }

  function isGradedQuestion(question) {
    return TestsStore.isQuestionGraded(question);
  }

  function isAnswerCorrect(question, answer) {
    if (question.type === "text") {
      const expected = normalizeText(question.correctText);
      return expected !== "" && normalizeText(answer) === expected;
    }
    return sameAnswers(Array.isArray(answer) ? answer : [], question.correct || []);
  }

  function sameAnswers(first, second) {
    if (first.length !== second.length) return false;
    for (let i = 0; i < first.length; i += 1) {
      if (first[i] !== second[i]) return false;
    }
    return true;
  }

  function normalizeName(value) {
    return String(value).trim().toLowerCase().replace(/\s+/g, " ");
  }

  function readAttempts() {
    if (window.TestsStore && typeof TestsStore.listResults === "function") {
      return TestsStore.listResults();
    }

    try {
      const data = JSON.parse(localStorage.getItem(RESULTS_KEY) || "[]");
      return Array.isArray(data) ? data : [];
    } catch (error) {
      return [];
    }
  }

  function countAttempts(testId, name) {
    const target = normalizeName(name);
    if (!target) return 0;

    return readAttempts().filter((attempt) => {
      return (
        attempt &&
        attempt.testId === testId &&
        typeof attempt.name === "string" &&
        normalizeName(attempt.name) === target
      );
    }).length;
  }

  function updateAttemptsHint() {
    const test = currentTest;
    if (!test) return;

    if (!test.attempts) {
      attemptsHint.textContent = "";
      attemptsHint.classList.remove("field__hint--warn");
      return;
    }

    const name = studentName.value.trim();
    if (!name) {
      attemptsHint.textContent = "Попыток на тест: " + test.attempts;
      attemptsHint.classList.remove("field__hint--warn");
      return;
    }

    const used = countAttempts(test.id, name);
    const left = Math.max(0, test.attempts - used);
    if (left === 0) {
      attemptsHint.textContent = "Попытки закончились (" + used + " из " + test.attempts + ")";
      attemptsHint.classList.add("field__hint--warn");
    } else {
      attemptsHint.textContent = "Осталось попыток: " + left + " из " + test.attempts;
      attemptsHint.classList.remove("field__hint--warn");
    }
  }

  // --- Отправка ---

  function submitTest(event) {
    event.preventDefault();

    const test = currentTest;
    if (!test || finished) return;

    const name = studentName.value.trim();
    const hasName = Boolean(name);
    let attemptsExceeded = false;

    nameError.textContent = hasName ? "" : "Введите имя.";

    if (hasName && test.attempts > 0) {
      const used = countAttempts(test.id, name);
      if (used >= test.attempts) {
        nameError.textContent =
          "Вы использовали все попытки (" + used + " из " + test.attempts + ").";
        attemptsExceeded = true;
      }
    }

    const answers = collectAnswers();
    // Необязательные вопросы можно оставить без ответа.
    const firstMissing = test.questions.findIndex((question, index) => {
      return question.required !== false && !hasAnswer(answers[index]);
    });

    if (firstMissing === -1) {
      testError.hidden = true;
      testError.textContent = "";
    } else {
      testError.hidden = false;
      testError.textContent = "Ответьте на все обязательные вопросы.";
    }

    if (!hasName || attemptsExceeded || firstMissing !== -1) {
      if (!hasName || attemptsExceeded) {
        studentName.focus();
      } else {
        const input = questions.querySelector(`input[name="q${firstMissing}"]`);
        if (input) input.focus();
      }
      updateAttemptsHint();
      return;
    }

    completeTest({ name, answers, timedOut: false });
  }

  function completeTest({ name, answers, timedOut }) {
    const test = currentTest;
    if (!test || finished) return;

    finished = true;
    stopTimer();

    // Текстовые вопросы без правильного ответа — открытые (имя, контакты):
    // они сохраняются в ответах, но не влияют на оценку.
    const graded = test.questions
      .map((question, index) => ({ question, index }))
      .filter((item) => isGradedQuestion(item.question));
    const pointsMode = TestsStore.getPointsInfo(test).enabled;

    let score = 0;
    let total = 0;

    if (pointsMode) {
      // Баллы начисляются только за вопросы с указанным количеством баллов.
      graded.forEach((item) => {
        const points = TestsStore.getQuestionPoints(item.question);
        if (points <= 0) return;
        total += points;
        if (isAnswerCorrect(item.question, answers[item.index])) score += points;
      });
    } else {
      // По умолчанию баллы не начисляются — считаем правильные ответы.
      score = graded.reduce((sum, item) => {
        return sum + (isAnswerCorrect(item.question, answers[item.index]) ? 1 : 0);
      }, 0);
      total = graded.length;
    }

    const textAnswers = test.questions
      .map((question, index) => ({ question, index, answer: answers[index] }))
      .filter((item) => item.question.type === "text")
      .map((item) => ({
        index: item.index,
        question: item.question.text,
        answer: typeof item.answer === "string" ? item.answer : ""
      }));

    // Полный снимок ответов на все вопросы — для отчёта по каждому студенту
    // в Excel, Google Таблицах и печатной версии. Правильность сохраняем
    // на момент прохождения, чтобы отчёт не менялся при редактировании теста.
    const questionResults = test.questions.map((question, index) => {
      const graded = isGradedQuestion(question);
      const raw = answers[index];

      if (question.type === "text") {
        const value = typeof raw === "string" ? raw.trim() : "";
        return {
          index,
          type: "text",
          question: question.text,
          answer: value,
          correct: graded ? isAnswerCorrect(question, value) : null
        };
      }

      const options = Array.isArray(question.options) ? question.options : [];
      const selected = (Array.isArray(raw) ? raw : [])
        .filter((optionIndex) => {
          return (
            Number.isInteger(optionIndex) &&
            optionIndex >= 0 &&
            optionIndex < options.length
          );
        })
        .slice()
        .sort((a, b) => a - b);
      const answer = selected
        .map((optionIndex) => options[optionIndex])
        .filter((option) => String(option == null ? "" : option).trim() !== "")
        .join("; ");

      return {
        index,
        type: "choice",
        question: question.text,
        selected,
        answer,
        correct: graded ? isAnswerCorrect(question, selected) : null
      };
    });

    // Даже при автоматическом завершении по таймеру не превышаем лимит попыток.
    const attemptsExhausted =
      test.attempts > 0 && countAttempts(test.id, name) >= test.attempts;
    let note = "";

    if (attemptsExhausted) {
      note = timedOut
        ? "Время вышло. Результат не сохранён: попытки для этого имени закончились."
        : "Результат не сохранён: попытки для этого имени закончились.";
    } else {
      saveAttempt({
        testId: test.id,
        name,
        score,
        total,
        scoring: pointsMode ? "points" : "correct",
        date: Date.now(),
        textAnswers,
        answers: questionResults
      });

      if (name && name !== "Без имени") saveName(name);
      if (timedOut) note = "Время вышло — тест завершён автоматически.";
    }

    finishTitle.textContent = test.title || "Без названия";
    if (total > 0) {
      finishScore.textContent = score + " из " + total;
      finishLabel.textContent = pointsMode
        ? TestsStore.pointsGenitive(total)
        : "правильных ответов";
    } else {
      finishScore.textContent = "✓";
      finishLabel.textContent = "Ответы отправлены";
    }
    finishLabel.hidden = false;
    finishNote.hidden = !note;
    finishNote.textContent = note;
    document.title = "Тест завершён — Miroz";
    showScreen(finishScreen);
    finishTitle.focus({ preventScroll: true });
  }

  function testMetaText(test) {
    const parts = [questionsLabel(test.questions.length)];
    const points = TestsStore.getPointsInfo(test);
    if (points.enabled) parts.push(TestsStore.formatPoints(points.maxPoints));
    if (test.timeLimit > 0) parts.push(TestsStore.formatTimeLimit(test.timeLimit));
    if (test.attempts > 0) parts.push(attemptLimitLabel(test.attempts));
    return parts.join(" · ");
  }

  function showNotFound({ kicker, title, text }) {
    document.title = title + " — Miroz";
    notFoundKicker.textContent = kicker;
    notFoundTitle.textContent = title;
    notFoundText.textContent = text;
    showScreen(notFoundScreen);
  }

  function showScreen(screen) {
    [testScreen, finishScreen, notFoundScreen].forEach((item) => {
      item.hidden = item !== screen;
    });
    page.scrollTop = 0;
  }

  function questionsLabel(count) {
    const lastDigit = count % 10;
    const lastTwo = count % 100;

    if (lastDigit === 1 && lastTwo !== 11) return count + " вопрос";
    if (lastDigit >= 2 && lastDigit <= 4 && (lastTwo < 12 || lastTwo > 14)) {
      return count + " вопроса";
    }
    return count + " вопросов";
  }

  function attemptLimitLabel(count) {
    const lastDigit = count % 10;
    const lastTwo = count % 100;

    if (lastDigit === 1 && lastTwo !== 11) return count + " попытка";
    if (lastDigit >= 2 && lastDigit <= 4 && (lastTwo < 12 || lastTwo > 14)) {
      return count + " попытки";
    }
    return count + " попыток";
  }

  function saveAttempt(attempt) {
    if (window.TestsStore && typeof TestsStore.addResult === "function") {
      TestsStore.addResult(attempt);
      return;
    }

    const results = readAttempts();
    results.push(attempt);

    try {
      localStorage.setItem(RESULTS_KEY, JSON.stringify(results));
    } catch (error) {
      /* Если хранилище недоступно, результат просто не сохранится. */
    }
  }

  function getSavedName() {
    try {
      return localStorage.getItem(NAME_KEY) || "";
    } catch (error) {
      return "";
    }
  }

  function saveName(name) {
    try {
      localStorage.setItem(NAME_KEY, name);
    } catch (error) {
      /* Ничего страшного, имя просто не запомнится. */
    }
  }
})();
