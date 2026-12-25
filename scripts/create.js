// Страница создания и редактирования тестов (create.html).
//
// Адреса:
//   create.html          — создание нового теста;
//   create.html?id=<id>  — редактирование сохранённого черновика или теста.
//
// «Сохранить черновик» сохраняет тест в любом состоянии (можно с пустым
// названием и незаполненными вопросами) и ставит пометку draft: true.
// «Опубликовать» проверяет заполненность и снимает пометку, после чего тест
// открывается по адресу test.html/<id>.

(function () {
  const editorTitle = document.getElementById("editorTitle");
  const editorError = document.getElementById("editorError");
  const editorSaved = document.getElementById("editorSaved");
  const editorForm = document.getElementById("editorForm");
  const testTitleInput = document.getElementById("testTitle");
  const testHoursInput = document.getElementById("testHours");
  const testMinutesInput = document.getElementById("testMinutes");
  const testAttemptsInput = document.getElementById("testAttempts");
  const questionsBox = document.getElementById("editorQuestions");
  const addQuestionBtn = document.getElementById("addQuestion");
  const addTextQuestionBtn = document.getElementById("addTextQuestion");
  const saveDraftBtn = document.getElementById("saveDraft");
  const saveBtn = document.getElementById("saveTest");
  const deleteBtn = document.getElementById("deleteTest");
  const questionNav = document.getElementById("questionNav");
  const questionsCount = document.getElementById("questionsCount");

  const params = new URLSearchParams(location.search);
  const requestedId = params.get("id");

  const MAX_OPTIONS = 8;
  const MIN_OPTIONS = 2;

  // Редактируемая копия теста. Для нового — черновик из TestsStore.
  let draft = null;

  // Свёрнутые карточки вопросов (WeakSet — переживает перерисовку и перемещение).
  let collapsed = new WeakSet();
  // Карточка вопроса в DOM по объекту вопроса.
  const cardElements = new Map();
  // Счётчики уникальных id для всплывающих подсказок и полей карточек.
  let infoDotSeq = 0;
  let fieldSeq = 0;
  // Номер вопроса, на котором остановилась проверка перед публикацией.
  let errorIndex = -1;

  // Маленький значок «i» с текстом, который раскрывается при наведении или фокусе.
  function createInfoDot(label, text) {
    infoDotSeq += 1;
    const wrap = document.createElement("span");
    wrap.className = "info-dot";

    const button = document.createElement("button");
    button.type = "button";
    button.className = "info-dot__btn";
    button.textContent = "i";
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-expanded", "false");
    const tipId = "editorInfo" + infoDotSeq;
    button.setAttribute("aria-describedby", tipId);

    const pop = document.createElement("span");
    pop.className = "info-dot__pop";
    pop.id = tipId;
    pop.setAttribute("role", "tooltip");
    pop.textContent = text;

    wrap.append(button, pop);
    return wrap;
  }

  // --- Редактор ---

  function openEditor(id) {
    if (id) {
      const existing = TestsStore.get(id);
      if (!existing) {
        goTo("index.html");
        return;
      }
      draft = JSON.parse(JSON.stringify(existing));
      draft.draft = Boolean(draft.draft);
    } else {
      draft = TestsStore.createDraft();
    }

    if (!Array.isArray(draft.questions) || !draft.questions.length) {
      draft.questions = [createEmptyQuestion()];
    }

    draft.questions.forEach((question) => {
      if (question.type === "text") {
        question.correctText = typeof question.correctText === "string" ? question.correctText : "";
        question.placeholder = typeof question.placeholder === "string" ? question.placeholder : "";
        question.options = [];
        question.correct = [];
      } else {
        question.type = "choice";
        if (!Array.isArray(question.options) || question.options.length < MIN_OPTIONS) {
          const options = Array.isArray(question.options) ? question.options.slice() : [];
          while (options.length < MIN_OPTIONS) options.push("");
          question.options = options;
        }
        if (!Array.isArray(question.correct)) question.correct = [];
      }
      question.required = question.required !== false;
      question.points = TestsStore.getQuestionPoints(question);
    });

    testTitleInput.value = draft.title || "";
    setTimeInputs(draft.timeLimit);
    testAttemptsInput.value = draft.attempts ? String(draft.attempts) : "";

    hideError();
    editorSaved.hidden = true;
    collapsed = new WeakSet();
    renderQuestions();
    renderNav();
    updateChrome();
  }

  function createEmptyQuestion() {
    return {
      type: "choice",
      text: "",
      options: ["", "", ""],
      correct: [],
      points: 0,
      required: true
    };
  }

  function createEmptyTextQuestion() {
    return {
      type: "text",
      text: "",
      options: [],
      correct: [],
      correctText: "",
      placeholder: "",
      points: 0,
      required: true
    };
  }

  function previewText(question) {
    const text = question.text.trim();
    return text || "Без текста";
  }

  function renderQuestions() {
    questionsBox.replaceChildren();
    cardElements.clear();

    draft.questions.forEach((question, index) => {
      const card = buildQuestionCard(question, index);
      cardElements.set(question, card);
      questionsBox.append(card);
    });
  }

  function buildQuestionCard(question, index) {
    const card = document.createElement("div");
    card.className = "question q-card";
    card.dataset.index = String(index);
    if (collapsed.has(question)) card.classList.add("q-card--collapsed");
    if (question.required === false) card.classList.add("q-card--optional");

    // --- Шапка карточки ---
    const head = document.createElement("div");
    head.className = "q-card__head";

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "q-card__toggle";
    const isCollapsed = collapsed.has(question);
    toggle.setAttribute("aria-expanded", String(!isCollapsed));
    toggle.title = isCollapsed ? "Развернуть вопрос" : "Свернуть вопрос";
    toggle.innerHTML = `
      <span class="q-card__chevron" aria-hidden="true">▾</span>
      <span class="q-card__num"><span class="q-card__num-word">Вопрос </span><span class="q-card__num-value"></span></span>
      <span class="q-card__star req" aria-hidden="true">*</span>
      <span class="q-card__tag">Необязательный</span>
      <span class="q-card__kind" hidden>Текстовый ввод</span>
      <span class="q-card__points-badge" hidden></span>
      <span class="q-card__preview"></span>
    `;
    toggle.querySelector(".q-card__num-value").textContent = String(index + 1);
    toggle.querySelector(".q-card__preview").textContent = previewText(question);
    toggle.querySelector(".q-card__star").hidden = question.required === false;
    toggle.querySelector(".q-card__tag").hidden = question.required !== false;
    toggle.querySelector(".q-card__kind").hidden = question.type !== "text";

    toggle.addEventListener("click", () => {
      const nowCollapsed = !card.classList.contains("q-card--collapsed");
      card.classList.toggle("q-card--collapsed", nowCollapsed);
      if (nowCollapsed) collapsed.add(question);
      else collapsed.delete(question);
      toggle.setAttribute("aria-expanded", String(!nowCollapsed));
      toggle.title = nowCollapsed ? "Развернуть вопрос" : "Свернуть вопрос";
    });

    const tools = document.createElement("div");
    tools.className = "q-card__tools";

    const moveUp = createToolButton("↑", "up", "Переместить выше", "Переместить вопрос " + (index + 1) + " выше");
    moveUp.disabled = index === 0;
    moveUp.addEventListener("click", () => moveQuestion(question, -1));

    const moveDown = createToolButton("↓", "down", "Переместить ниже", "Переместить вопрос " + (index + 1) + " ниже");
    moveDown.disabled = index === draft.questions.length - 1;
    moveDown.addEventListener("click", () => moveQuestion(question, 1));

    const duplicate = createToolButton("⧉", "duplicate", "Дублировать вопрос", "Дублировать вопрос " + (index + 1));
    duplicate.addEventListener("click", () => duplicateQuestion(question));

    const remove = createToolButton("✕", "remove", "Удалить вопрос", "Удалить вопрос " + (index + 1));
    remove.classList.add("q-card__tool--danger");
    remove.addEventListener("click", () => removeQuestion(question));

    tools.append(moveUp, moveDown, duplicate, remove);
    head.append(toggle, tools);

    // --- Тело карточки ---
    const body = document.createElement("div");
    body.className = "q-card__body";

    const textField = document.createElement("label");
    textField.className = "field field--wide q-card__text-field";
    textField.innerHTML = `
      <span class="field__label">Текст вопроса <span class="req" aria-hidden="true">*</span></span>
      <input class="field__input q-card__text" type="text" maxlength="200" placeholder="Например: Чему равна сумма 1/4 + 1/4?">
    `;
    const textInput = textField.querySelector("input");
    textInput.value = question.text;
    textInput.addEventListener("input", () => {
      question.text = textInput.value;
      const preview = card.querySelector(".q-card__preview");
      if (preview) preview.textContent = previewText(question);
      markDirty();
    });

    const typeRow = document.createElement("div");
    typeRow.className = "q-card__type-row";

    const typeLabel = document.createElement("span");
    typeLabel.className = "q-card__label";
    typeLabel.textContent = "Тип ответа";

    const typeSwitch = document.createElement("div");
    typeSwitch.className = "q-card__type";
    typeSwitch.setAttribute("role", "group");
    typeSwitch.setAttribute("aria-label", "Тип ответа");

    const currentType = question.type === "text" ? "text" : "choice";
    [
      { value: "choice", label: "Варианты ответа" },
      { value: "text", label: "Текстовый ввод" }
    ].forEach((item) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "q-card__type-btn";
      button.dataset.type = item.value;
      button.textContent = item.label;
      const active = currentType === item.value;
      button.classList.toggle("q-card__type-btn--active", active);
      button.setAttribute("aria-pressed", String(active));
      button.addEventListener("click", () => setQuestionType(question, item.value));
      typeSwitch.append(button);
    });

    typeRow.append(typeLabel, typeSwitch);

    const pointsControl = buildPointsControl(question, toggle);
    const answerSection = question.type === "text"
      ? buildTextAnswers(question, pointsControl.sync)
      : buildChoiceAnswers(question);

    const requiredRow = document.createElement("div");
    requiredRow.className = "q-card__required-row";

    const requiredLabel = document.createElement("label");
    requiredLabel.className = "q-card__required";

    const requiredCheck = document.createElement("input");
    requiredCheck.type = "checkbox";
    requiredCheck.checked = question.required !== false;
    requiredCheck.addEventListener("change", () => {
      question.required = requiredCheck.checked;
      card.classList.toggle("q-card--optional", !question.required);
      toggle.querySelector(".q-card__star").hidden = !question.required;
      toggle.querySelector(".q-card__tag").hidden = question.required;
      markDirty();
    });

    const requiredText = document.createElement("span");
    requiredText.textContent = "Обязательный вопрос";
    requiredLabel.append(requiredCheck, requiredText);
    requiredRow.append(
      requiredLabel,
      createInfoDot(
        "Подробнее об обязательном вопросе",
        "Снимите галочку, чтобы вопрос стал необязательным — участник сможет его пропустить."
      )
    );

    const footer = document.createElement("div");
    footer.className = "q-card__footer";
    footer.append(requiredRow, pointsControl.element);

    body.append(textField, typeRow, answerSection, footer);
    card.append(head, body);

    return card;
  }

  function buildPointsControl(question, toggle) {
    fieldSeq += 1;
    const labelId = "qPointsLabel" + fieldSeq;

    const wrap = document.createElement("div");
    wrap.className = "q-card__points";

    const head = document.createElement("div");
    head.className = "q-card__points-head";

    const label = document.createElement("span");
    label.className = "q-card__label";
    label.id = labelId;
    label.textContent = "Баллы за правильный ответ";

    head.append(
      label,
      createInfoDot(
        "Подробнее о баллах за вопрос",
        "Сколько баллов получит участник за правильный ответ. Пустое поле — баллы не начисляются. Если баллы указаны хотя бы у одного вопроса, итог считается в баллах, а вопросы без баллов в него не входят. Для текстового ввода нужен заполненный правильный ответ."
      )
    );

    const control = document.createElement("span");
    control.className = "q-card__points-control";

    const input = document.createElement("input");
    input.className = "field__input q-card__points-input";
    input.type = "number";
    input.min = "0";
    input.max = String(TestsStore.MAX_POINTS);
    input.step = "1";
    input.inputMode = "numeric";
    input.autocomplete = "off";
    input.setAttribute("aria-labelledby", labelId);

    const suffix = document.createElement("span");
    suffix.className = "input-suffix__text";
    suffix.textContent = "балл.";

    control.append(input, suffix);
    wrap.append(head, control);

    function readPoints() {
      const value = input.value.trim();
      if (!value) return 0;
      const number = Number(value);
      if (!Number.isFinite(number) || number <= 0) return 0;
      return Math.min(Math.trunc(number), TestsStore.MAX_POINTS);
    }

    function updateBadge() {
      const badge = toggle.querySelector(".q-card__points-badge");
      if (!badge) return;
      const points = TestsStore.getQuestionPoints(question);
      badge.hidden = points <= 0;
      badge.textContent = points > 0 ? TestsStore.formatPoints(points) : "";
    }

    function sync() {
      const graded = TestsStore.isQuestionGraded(question);
      input.disabled = !graded;
      if (!graded) {
        question.points = 0;
        input.value = "";
        input.placeholder = "Нужен правильный ответ";
        input.title = "Баллы доступны, только когда указан правильный ответ.";
      } else {
        input.placeholder = "Не начисляются";
        input.title = "Оставьте пустым, если баллы за вопрос не начисляются";
        const points = TestsStore.getQuestionPoints(question);
        input.value = points > 0 ? String(points) : "";
      }
      updateBadge();
    }

    input.addEventListener("input", () => {
      question.points = TestsStore.isQuestionGraded(question) ? readPoints() : 0;
      updateBadge();
      markDirty();
    });

    input.addEventListener("blur", () => {
      if (input.disabled) return;
      question.points = TestsStore.getQuestionPoints(question);
      input.value = question.points > 0 ? String(question.points) : "";
      updateBadge();
    });

    sync();

    return { element: wrap, sync, updateBadge };
  }

  function buildChoiceAnswers(question) {
    const answers = document.createElement("div");
    answers.className = "q-card__answers";

    const answersHead = document.createElement("div");
    answersHead.className = "q-card__answers-head";

    const answersLabel = document.createElement("span");
    answersLabel.className = "q-card__label-row";
    answersLabel.innerHTML = `
      <span class="q-card__label">Варианты ответа <span class="req" aria-hidden="true">*</span></span>
    `;
    answersLabel.append(
      createInfoDot(
        "Подробнее о вариантах ответа",
        "Отметьте галочками один или несколько правильных вариантов. Участник увидит варианты в том же порядке."
      )
    );
    answersHead.append(answersLabel);
    answers.append(answersHead);

    const optionsList = document.createElement("div");
    optionsList.className = "q-card__options";

    question.options.forEach((option, optionIndex) => {
      const row = document.createElement("div");
      row.className = "q-card__option";

      const check = document.createElement("input");
      check.type = "checkbox";
      check.className = "q-card__correct";
      check.checked = question.correct.indexOf(optionIndex) !== -1;
      check.title = "Правильный ответ";
      check.setAttribute("aria-label", "Вариант " + (optionIndex + 1) + " — правильный ответ");
      check.addEventListener("change", () => {
        if (check.checked) {
          if (question.correct.indexOf(optionIndex) === -1) {
            question.correct.push(optionIndex);
            question.correct.sort((a, b) => a - b);
          }
        } else {
          question.correct = question.correct.filter((i) => i !== optionIndex);
        }
        markDirty();
      });

      const input = document.createElement("input");
      input.className = "field__input";
      input.type = "text";
      input.maxLength = 120;
      input.placeholder = "Вариант " + (optionIndex + 1);
      input.value = option;
      input.addEventListener("input", () => {
        question.options[optionIndex] = input.value;
        markDirty();
      });

      const optionRemove = document.createElement("button");
      optionRemove.type = "button";
      optionRemove.className = "q-card__option-remove";
      optionRemove.textContent = "✕";
      optionRemove.title = "Удалить вариант";
      optionRemove.setAttribute("aria-label", "Удалить вариант " + (optionIndex + 1));
      optionRemove.disabled = question.options.length <= MIN_OPTIONS;
      optionRemove.addEventListener("click", () => removeOption(question, optionIndex));

      row.append(check, input, optionRemove);
      optionsList.append(row);
    });

    const addOption = document.createElement("button");
    addOption.type = "button";
    addOption.className = "q-card__add-option";
    addOption.textContent = "+ Добавить вариант";
    addOption.disabled = question.options.length >= MAX_OPTIONS;
    addOption.addEventListener("click", () => addOptionToQuestion(question));

    answers.append(optionsList, addOption);
    return answers;
  }

  function buildTextAnswers(question, onCorrectTextChange) {
    const answers = document.createElement("div");
    answers.className = "q-card__answers q-card__answers--text";

    const head = document.createElement("div");
    head.className = "q-card__answers-head";

    const headLabel = document.createElement("span");
    headLabel.className = "q-card__label-row";
    headLabel.innerHTML = `<span class="q-card__label">Текстовый ввод</span>`;
    headLabel.append(
      createInfoDot(
        "Подробнее о текстовом вводе",
        "Участник впишет ответ вручную. Подойдёт для имени, контактов и других ответов, которые нельзя выбрать из списка. Ответы сохраняются и видны в результатах."
      )
    );
    head.append(headLabel);

    const placeholderField = document.createElement("label");
    placeholderField.className = "field q-card__subfield";
    placeholderField.innerHTML = `
      <span class="field__label">Подсказка в поле ввода</span>
      <input class="field__input q-card__placeholder" type="text" maxlength="80" placeholder="Например: Иван Петров" autocomplete="off">
    `;
    const placeholderInput = placeholderField.querySelector("input");
    placeholderInput.value = question.placeholder || "";
    placeholderInput.addEventListener("input", () => {
      question.placeholder = placeholderInput.value;
      markDirty();
    });

    fieldSeq += 1;
    const correctId = "qTextCorrect" + fieldSeq;

    const correctField = document.createElement("div");
    correctField.className = "field q-card__subfield";

    const correctLabelRow = document.createElement("div");
    correctLabelRow.className = "field__label-row";

    const correctLabel = document.createElement("label");
    correctLabel.className = "field__label";
    correctLabel.htmlFor = correctId;
    correctLabel.innerHTML =
      'Правильный ответ <span class="q-card__optional-mark">необязательно</span>';

    correctLabelRow.append(
      correctLabel,
      createInfoDot(
        "Подробнее о правильном ответе",
        "Если заполнить поле, ответ проверится автоматически без учёта регистра и лишних пробелов. Если оставить пустым, ответ не оценивается, но сохраняется и показывается преподавателю."
      )
    );

    const correctInput = document.createElement("input");
    correctInput.className = "field__input q-card__correct-text";
    correctInput.id = correctId;
    correctInput.type = "text";
    correctInput.maxLength = 120;
    correctInput.placeholder = "Оставьте пустым, если ответ не оценивается";
    correctInput.autocomplete = "off";
    correctInput.value = question.correctText || "";
    correctInput.addEventListener("input", () => {
      question.correctText = correctInput.value;
      if (typeof onCorrectTextChange === "function") onCorrectTextChange();
      markDirty();
    });

    correctField.append(correctLabelRow, correctInput);
    answers.append(head, placeholderField, correctField);
    return answers;
  }

  function setQuestionType(question, type) {
    const next = type === "text" ? "text" : "choice";
    const current = question.type === "text" ? "text" : "choice";
    if (current === next) return;

    question.type = next;
    if (next === "text") {
      if (typeof question.correctText !== "string") question.correctText = "";
      if (typeof question.placeholder !== "string") question.placeholder = "";
    } else {
      if (!Array.isArray(question.options) || question.options.length < MIN_OPTIONS) {
        question.options = ["", "", ""];
      }
      if (!Array.isArray(question.correct)) question.correct = [];
    }

    const card = refreshCard(question);
    markDirty();
    if (card) {
      const activeBtn = card.querySelector('.q-card__type-btn[data-type="' + next + '"]');
      if (activeBtn) activeBtn.focus({ preventScroll: true });
    }
  }

  function createToolButton(text, action, title, label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "q-card__tool";
    button.dataset.action = action;
    button.textContent = text;
    button.title = title;
    button.setAttribute("aria-label", label);
    return button;
  }

  // --- Действия с вопросами ---

  function markDirty() {
    editorSaved.hidden = true;
    hideError();
    if (draft && draft.id) {
      editorTitle.textContent = testTitleInput.value.trim() || "Без названия";
    }
    updateNavStates();
  }

  function isQuestionComplete(question) {
    if (question.type === "text") return question.text.trim() !== "";
    return (
      question.text.trim() !== "" &&
      question.options.length >= MIN_OPTIONS &&
      question.options.every((option) => option.trim() !== "") &&
      question.correct.length > 0
    );
  }

  function renderNav() {
    questionNav.replaceChildren();
    questionsCount.textContent = String(draft.questions.length);

    draft.questions.forEach((question, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "q-nav__item";
      button.textContent = String(index + 1);
      button.addEventListener("click", () => focusQuestion(question, false));
      questionNav.append(button);
    });

    updateNavStates();
  }

  function updateNavStates() {
    const buttons = questionNav.querySelectorAll(".q-nav__item");
    draft.questions.forEach((question, index) => {
      const button = buttons[index];
      if (!button) return;
      const complete = isQuestionComplete(question);
      const hasError = index === errorIndex;
      button.classList.toggle("q-nav__item--done", complete);
      button.classList.toggle("q-nav__item--optional", question.required === false);
      button.classList.toggle("q-nav__item--error", hasError);
      const points = TestsStore.getQuestionPoints(question);
      button.title =
        "Вопрос " + (index + 1) +
        (question.type === "text" ? " · текстовый ввод" : "") +
        (question.required === false ? " · необязательный" : "") +
        (points > 0 ? " · " + TestsStore.formatPoints(points) : "") +
        (hasError ? " · нужно заполнить" : complete ? " · заполнен" : " · не заполнен");
    });
  }

  function focusQuestion(question, focusText) {
    collapsed.delete(question);
    const card = cardElements.get(question);
    if (!card) return;

    card.classList.remove("q-card--collapsed");
    const toggle = card.querySelector(".q-card__toggle");
    if (toggle) {
      toggle.setAttribute("aria-expanded", "true");
      toggle.title = "Свернуть вопрос";
    }

    card.scrollIntoView({ behavior: "smooth", block: "center" });
    if (focusText) {
      const input = card.querySelector(".q-card__text");
      if (input) input.focus({ preventScroll: true });
    }
  }

  function addQuestion() {
    const question = createEmptyQuestion();
    draft.questions.push(question);
    renderQuestions();
    renderNav();
    markDirty();
    focusQuestion(question, true);
  }

  function addTextQuestion() {
    const question = createEmptyTextQuestion();
    draft.questions.push(question);
    renderQuestions();
    renderNav();
    markDirty();
    focusQuestion(question, true);
  }

  function removeQuestion(question) {
    const index = draft.questions.indexOf(question);
    if (index === -1) return;

    draft.questions.splice(index, 1);
    if (!draft.questions.length) draft.questions.push(createEmptyQuestion());

    renderQuestions();
    renderNav();
    markDirty();

    const neighbor = draft.questions[Math.min(index, draft.questions.length - 1)];
    const card = neighbor ? cardElements.get(neighbor) : null;
    if (card) card.scrollIntoView({ block: "nearest" });
  }

  function duplicateQuestion(question) {
    const index = draft.questions.indexOf(question);
    if (index === -1) return;

    const copy = JSON.parse(JSON.stringify(question));
    draft.questions.splice(index + 1, 0, copy);

    renderQuestions();
    renderNav();
    markDirty();

    const card = cardElements.get(copy);
    if (card) {
      card.scrollIntoView({ block: "nearest" });
      const input = card.querySelector(".q-card__text");
      if (input) input.focus({ preventScroll: true });
    }
  }

  function moveQuestion(question, delta) {
    const index = draft.questions.indexOf(question);
    const target = index + delta;
    if (index === -1 || target < 0 || target >= draft.questions.length) return;

    const other = draft.questions[target];
    draft.questions[target] = question;
    draft.questions[index] = other;

    renderQuestions();
    renderNav();
    markDirty();

    const card = cardElements.get(question);
    if (!card) return;
    card.scrollIntoView({ block: "nearest" });

    const preferred = card.querySelector('[data-action="' + (delta < 0 ? "up" : "down") + '"]');
    const fallback = card.querySelector('[data-action="' + (delta < 0 ? "down" : "up") + '"]');
    const next = preferred && !preferred.disabled ? preferred : fallback && !fallback.disabled ? fallback : null;
    if (next) next.focus({ preventScroll: true });
  }

  function removeOption(question, optionIndex) {
    if (question.options.length <= MIN_OPTIONS) return;

    question.options.splice(optionIndex, 1);
    question.correct = question.correct
      .filter((i) => i !== optionIndex)
      .map((i) => (i > optionIndex ? i - 1 : i));

    refreshCard(question);
    markDirty();
  }

  function addOptionToQuestion(question) {
    if (question.options.length >= MAX_OPTIONS) return;
    question.options.push("");
    refreshCard(question, question.options.length - 1);
    markDirty();
  }

  // Перерисовывает одну карточку (например, после добавления/удаления варианта),
  // не трогая остальные и сохраняя фокус.
  function refreshCard(question, focusOptionIndex) {
    const index = draft.questions.indexOf(question);
    const oldCard = cardElements.get(question);
    if (index === -1 || !oldCard) {
      renderQuestions();
      return null;
    }

    const newCard = buildQuestionCard(question, index);
    cardElements.set(question, newCard);
    oldCard.replaceWith(newCard);

    if (focusOptionIndex !== undefined) {
      const inputs = newCard.querySelectorAll(".q-card__option .field__input");
      const input = inputs[focusOptionIndex];
      if (input) input.focus();
    }

    return newCard;
  }

  // --- Сохранение и удаление ---

  function parseLimit(input, max) {
    const value = input.value.trim();
    if (!value) return 0;
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) return 0;
    return Math.min(Math.trunc(number), max);
  }

  function parseTimeInput(input) {
    const value = input.value.trim();
    if (!value) return 0;
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) return 0;
    return Math.trunc(number);
  }

  // В модели время хранится в минутах, а в интерфейсе — отдельными часами и минутами.
  function readTimeLimit() {
    const hours = parseTimeInput(testHoursInput);
    const minutes = parseTimeInput(testMinutesInput);
    return Math.min(hours * 60 + minutes, TestsStore.MAX_TIME_LIMIT);
  }

  function setTimeInputs(minutes) {
    const number = Number(minutes);
    const total = Number.isFinite(number)
      ? Math.min(Math.max(Math.trunc(number), 0), TestsStore.MAX_TIME_LIMIT)
      : 0;

    testHoursInput.value = total ? String(Math.floor(total / 60)) : "";
    testMinutesInput.value = total ? String(total % 60) : "";
  }

  // При потере фокуса приводим пару «часы : минуты» к допустимому виду
  // (например, 90 минут превращаются в 1 час 30 минут).
  function normalizeTimeInputs() {
    setTimeInputs(readTimeLimit());
    markDirty();
  }

  function bindTimeWheel(input, max) {
    input.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        const delta = event.deltaY < 0 ? 1 : -1;
        const next = Math.min(Math.max(parseTimeInput(input) + delta, 0), max);
        input.value = String(next);
        markDirty();
      },
      { passive: false }
    );
  }

  function syncDraft() {
    draft.title = testTitleInput.value.trim();
    draft.timeLimit = readTimeLimit();
    draft.attempts = parseLimit(testAttemptsInput, TestsStore.MAX_ATTEMPTS);
    draft.questions.forEach((question) => {
      question.points = TestsStore.getQuestionPoints(question);
    });
    // Глиф для нового/чернового теста — первая буква названия.
    if (draft.draft || !draft.glyph) {
      draft.glyph = draft.title ? draft.title.slice(0, 1).toUpperCase() : "?";
    }
  }

  function validate() {
    if (!draft.title) {
      return { message: "Введите название.", field: "title" };
    }

    for (let i = 0; i < draft.questions.length; i += 1) {
      const question = draft.questions[i];
      const number = i + 1;

      if (!question.text.trim()) {
        return {
          message: "Заполните текст вопроса " + number + ".",
          questionIndex: i,
          field: "text"
        };
      }
      if (question.type === "text") continue;

      if (question.options.length < MIN_OPTIONS) {
        return {
          message: "Добавьте хотя бы два варианта ответа в вопросе " + number + ".",
          questionIndex: i,
          field: "options"
        };
      }
      for (let j = 0; j < question.options.length; j += 1) {
        if (!question.options[j].trim()) {
          return {
            message: "Заполните все варианты ответа в вопросе " + number + ".",
            questionIndex: i,
            field: "options",
            optionIndex: j
          };
        }
      }
      if (!question.correct.length) {
        return {
          message: "Отметьте хотя бы один правильный ответ в вопросе " + number + ".",
          questionIndex: i,
          field: "correct"
        };
      }
    }
    return null;
  }

  // Разворачивает вопрос с ошибкой и ставит фокус в проблемное поле.
  function revealProblem(problem) {
    if (typeof problem.questionIndex !== "number") {
      if (problem.field === "title") {
        testTitleInput.scrollIntoView({ behavior: "smooth", block: "center" });
        testTitleInput.focus({ preventScroll: true });
      }
      return;
    }

    const question = draft.questions[problem.questionIndex];
    focusQuestion(question, false);

    const card = cardElements.get(question);
    if (!card) return;

    let target = null;
    if (problem.field === "text") {
      target = card.querySelector(".q-card__text");
    } else if (problem.field === "options") {
      const inputs = card.querySelectorAll(".q-card__option .field__input");
      target = inputs[problem.optionIndex] || inputs[0];
    } else if (problem.field === "correct") {
      target = card.querySelector(".q-card__correct");
    }
    if (target) target.focus({ preventScroll: true });
  }

  // publish = false — сохранить черновик без проверок;
  // publish = true  — проверить заполненность и опубликовать (или сохранить изменения).
  function persist({ publish }) {
    syncDraft();

    if (publish) {
      const problem = validate();
      if (problem) {
        showError(problem.message, problem.questionIndex);
        revealProblem(problem);
        return;
      }
    }

    const wasNew = !draft.id;
    const wasPublished = Boolean(draft.id) && draft.draft === false;

    if (!draft.id) draft.id = TestsStore.makeId();
    draft.draft = !publish;

    try {
      TestsStore.save(draft);
    } catch (err) {
      showError(err.message || "Не удалось сохранить изменения.");
      return;
    }

    // Показываем нормализованные значения ограничений.
    setTimeInputs(draft.timeLimit);
    testAttemptsInput.value = draft.attempts ? String(draft.attempts) : "";

    // Новый тест получает постоянный адрес с его id.
    if (wasNew) {
      try {
        history.replaceState(null, "", "create.html?id=" + encodeURIComponent(draft.id));
      } catch (error) {
        /* Смена адреса недоступна — тест всё равно сохранён. */
      }
    }

    updateChrome();
    hideError();
    updateNavStates();
    editorSaved.textContent = publish
      ? wasPublished
        ? "Сохранено ✓"
        : "Опубликовано ✓"
      : "Черновик сохранён ✓";
    editorSaved.hidden = false;
  }

  function remove() {
    if (!draft || !draft.id) return;
    const ok = window.confirm(
      "Удалить «" + (draft.title || "Без названия") + "» без возможности вернуть?"
    );
    if (!ok) return;

    TestsStore.remove(draft.id);
    goTo("index.html");
  }

  function updateChrome() {
    const exists = Boolean(draft.id);
    const isPublished = exists && draft.draft === false;
    const title = draft.title || "Без названия";

    deleteBtn.hidden = !exists;
    saveDraftBtn.hidden = isPublished;
    saveBtn.textContent = isPublished ? "Сохранить" : "Опубликовать";

    editorTitle.textContent = exists ? title : "Создание";
    document.title = (exists ? title : "Создание") + " — Miroz";
  }

  function showError(message, index) {
    errorIndex = typeof index === "number" ? index : -1;
    editorError.textContent = message;
    editorError.hidden = false;
    editorSaved.hidden = true;
    updateNavStates();
  }

  function hideError() {
    errorIndex = -1;
    editorError.hidden = true;
    editorError.textContent = "";
  }

  // --- Утилиты ---

  function goTo(url) {
    location.href = url;
  }

  // --- Инициализация ---

  function closeInfoDots() {
    document.querySelectorAll(".info-dot--open").forEach((dot) => {
      dot.classList.remove("info-dot--open");
      const button = dot.querySelector(".info-dot__btn");
      if (button) button.setAttribute("aria-expanded", "false");
    });
  }

  // Снимает фокус со значка «i», чтобы подсказка не осталась видимой из-за :focus-within.
  function blurActiveInfoDot() {
    const active = document.activeElement;
    if (active instanceof Element && active.closest(".info-dot")) active.blur();
  }

  // Сдвигает подсказку по горизонтали, чтобы она не выходила за край экрана
  // (особенно на узких экранах, когда значок «i» стоит ближе к правому краю).
  function positionInfoDot(dot) {
    if (!dot) return;
    const pop = dot.querySelector(".info-dot__pop");
    if (!pop || !dot.offsetParent) return;

    const margin = 12;
    const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
    let minLeft = margin;
    let maxRight = viewportWidth - margin;

    // Учитываем и видимую область прокручиваемой страницы (без её полосы прокрутки).
    const page = dot.closest(".page");
    if (page) {
      const pageRect = page.getBoundingClientRect();
      const pageLeft = pageRect.left + page.clientLeft;
      const pageRight = pageLeft + page.clientWidth;
      minLeft = Math.max(minLeft, pageLeft + margin);
      maxRight = Math.min(maxRight, pageRight - margin);
    }

    // Ширина не зависит от translate-сдвига, поэтому считаем по ней, а не по
    // текущему положению (иначе мешает плавная анимация transform).
    const width = pop.getBoundingClientRect().width;
    const dotRect = dot.getBoundingClientRect();
    const center = dotRect.left + dotRect.width / 2;
    const left = center - width / 2;
    const right = left + width;
    let shift = 0;

    if (left < minLeft) shift = minLeft - left;
    else if (right > maxRight) shift = maxRight - right;

    if (Math.abs(shift) > 0.05) {
      dot.style.setProperty("--tip-shift", shift.toFixed(2) + "px");
    } else {
      dot.style.removeProperty("--tip-shift");
    }
  }

  function initInfoDots() {
    const dotFromTarget = (target) =>
      target instanceof Element ? target.closest(".info-dot") : null;

    // Клик по «i» закрепляет подсказку (удобно на сенсорных экранах),
    // повторный клик или клик вне значка — закрывает.
    document.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const button = target ? target.closest(".info-dot__btn") : null;

      if (button) {
        const dot = button.closest(".info-dot");
        if (!dot) return;
        const wasOpen = dot.classList.contains("info-dot--open");
        closeInfoDots();
        if (!wasOpen) {
          positionInfoDot(dot);
          dot.classList.add("info-dot--open");
          button.setAttribute("aria-expanded", "true");
        } else {
          button.blur();
        }
        return;
      }

      if (!target || !target.closest(".info-dot")) {
        blurActiveInfoDot();
        closeInfoDots();
      }
    });

    document.addEventListener("pointerover", (event) => {
      const dot = dotFromTarget(event.target);
      if (dot) positionInfoDot(dot);
    });

    document.addEventListener("focusin", (event) => {
      const dot = dotFromTarget(event.target);
      if (dot) positionInfoDot(dot);
    });

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      blurActiveInfoDot();
      closeInfoDots();
    });

    window.addEventListener("resize", () => {
      blurActiveInfoDot();
      closeInfoDots();
      document.querySelectorAll(".info-dot").forEach(positionInfoDot);
    });
  }

  let editorWaitDone = false;

  // При открытии create.html?id=<id> тест может ещё не прийти из Firestore
  // (например, в новом браузере). Ждём первого обновления данных.
  function startEditorFromId(id) {
    if (TestsStore.get(id)) {
      editorWaitDone = true;
      openEditor(id);
      return;
    }

    editorTitle.textContent = "Загрузка…";
    let timerId = null;

    const onUpdate = (event) => {
      if (editorWaitDone) return;
      if (!event || !event.detail || !event.detail.tests) return;
      if (!TestsStore.get(id)) return;
      editorWaitDone = true;
      window.removeEventListener("miroz:data-updated", onUpdate);
      if (timerId !== null) window.clearTimeout(timerId);
      openEditor(id);
    };

    window.addEventListener("miroz:data-updated", onUpdate);
    timerId = window.setTimeout(() => {
      if (editorWaitDone) return;
      editorWaitDone = true;
      window.removeEventListener("miroz:data-updated", onUpdate);
      goTo("index.html");
    }, 4000);
  }

  function init() {
    initInfoDots();
    saveDraftBtn.addEventListener("click", () => persist({ publish: false }));
    saveBtn.addEventListener("click", () => persist({ publish: true }));
    deleteBtn.addEventListener("click", remove);
    addQuestionBtn.addEventListener("click", addQuestion);
    addTextQuestionBtn.addEventListener("click", addTextQuestion);

    testTitleInput.addEventListener("input", markDirty);
    testHoursInput.addEventListener("input", markDirty);
    testMinutesInput.addEventListener("input", markDirty);
    testHoursInput.addEventListener("blur", normalizeTimeInputs);
    testMinutesInput.addEventListener("blur", normalizeTimeInputs);
    testAttemptsInput.addEventListener("input", markDirty);
    bindTimeWheel(testHoursInput, TestsStore.MAX_TIME_HOURS);
    bindTimeWheel(testMinutesInput, TestsStore.MAX_TIME_MINUTES);

    editorForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const isPublished = Boolean(draft.id) && draft.draft === false;
      persist({ publish: isPublished });
    });

    if (requestedId && requestedId !== "new") startEditorFromId(requestedId);
    else openEditor(null);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
