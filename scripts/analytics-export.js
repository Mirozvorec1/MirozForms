// Экспорт аналитики MirozForms.
//
// Модуль не зависит от DOM приложения: на вход получает готовую модель отчёта
// (её собирает scripts/app.js), а на выходе даёт:
//   - настоящий файл Excel .xlsx (OOXML + ZIP без сжатия, без внешних библиотек);
//   - текст отчёта в TSV для вставки в Google Таблицы;
//   - скачивание файла и копирование в буфер обмена.
//
// PDF формируется средствами браузера: app.js открывает печать, а @media print
// в styles/main.css оставляет только отчёт (с диаграммами) без элементов
// управления. В диалоге печати пользователь выбирает «Сохранить как PDF».

(function () {
  "use strict";

  const XLSX_MIME =
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  const STYLE = {
    default: 0,
    header: 1,
    title: 2,
    bold: 3,
    text: 4,
    percent: 5,
    date: 6,
    label: 7,
    center: 8,
    percentStrong: 9,
    muted: 10,
    wrap: 11
  };

  const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

  // ---------- Общие утилиты ----------

  function utf8Bytes(text) {
    const value = String(text == null ? "" : text);
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(value);

    const encoded = unescape(encodeURIComponent(value));
    const bytes = new Uint8Array(encoded.length);
    for (let i = 0; i < encoded.length; i += 1) bytes[i] = encoded.charCodeAt(i);
    return bytes;
  }

  function concatBytes(parts) {
    let total = 0;
    parts.forEach((part) => {
      total += part.length;
    });
    const result = new Uint8Array(total);
    let offset = 0;
    parts.forEach((part) => {
      result.set(part, offset);
      offset += part.length;
    });
    return result;
  }

  function cleanXmlText(value) {
    return String(value == null ? "" : value).replace(
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,
      " "
    );
  }

  function escapeXml(value) {
    return cleanXmlText(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function formatNumber(value) {
    if (typeof value !== "number" || !Number.isFinite(value)) return "";
    const rounded = Math.round(value * 1e10) / 1e10;
    return String(rounded);
  }

  function columnName(index) {
    let value = index + 1;
    let name = "";
    while (value > 0) {
      const rest = (value - 1) % 26;
      name = String.fromCharCode(65 + rest) + name;
      value = Math.floor((value - 1) / 26);
    }
    return name;
  }

  // Дата в формате Excel: локальные дату и время кодируем как «UTC»,
  // чтобы в ячейке отображалось ровно то же время, что и в интерфейсе.
  function excelDate(ms) {
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) return null;
    const asUtc = Date.UTC(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      date.getHours(),
      date.getMinutes(),
      date.getSeconds()
    );
    return asUtc / 86400000 + 25569;
  }

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function formatReportDate(ms) {
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) return "—";
    try {
      return date.toLocaleString("ru-RU", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch (error) {
      return (
        pad2(date.getDate()) +
        "." +
        pad2(date.getMonth() + 1) +
        "." +
        date.getFullYear() +
        " " +
        pad2(date.getHours()) +
        ":" +
        pad2(date.getMinutes())
      );
    }
  }

  function isoLocal(ms) {
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) return "1970-01-01";
    return (
      date.getFullYear() +
      "-" +
      pad2(date.getMonth() + 1) +
      "-" +
      pad2(date.getDate())
    );
  }

  function isoUtc(ms) {
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) return "1970-01-01T00:00:00Z";
    return date.toISOString().replace(/\.\d{3}Z$/, "Z");
  }

  function sanitizeFileName(value) {
    return String(value == null ? "" : value)
      .replace(/[\\/:*?"<>|]+/g, " ")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^[-.]+|[-.]+$/g, "")
      .slice(0, 48);
  }

  function makeFileName(report, extension) {
    const title =
      sanitizeFileName(report && report.test && report.test.title) ||
      sanitizeFileName(report && report.test && report.test.id) ||
      "тест";
    const stamp = isoLocal(report && report.generatedAt ? report.generatedAt : Date.now());
    return "Miroz-аналитика-" + title + "-" + stamp + "." + extension;
  }

  // ---------- ZIP (хранимые записи, без сжатия) ----------

  const CRC_TABLE = (function () {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let value = n;
      for (let k = 0; k < 8; k += 1) {
        value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      }
      table[n] = value >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i += 1) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function writeU16(target, offset, value) {
    target[offset] = value & 0xff;
    target[offset + 1] = (value >>> 8) & 0xff;
  }

  function writeU32(target, offset, value) {
    target[offset] = value & 0xff;
    target[offset + 1] = (value >>> 8) & 0xff;
    target[offset + 2] = (value >>> 16) & 0xff;
    target[offset + 3] = (value >>> 24) & 0xff;
  }

  function createZip(files, date) {
    const stamp = date instanceof Date ? date : new Date();
    const year = Math.max(1980, stamp.getFullYear());
    const dosTime =
      (stamp.getHours() << 11) |
      (stamp.getMinutes() << 5) |
      Math.floor(stamp.getSeconds() / 2);
    const dosDate =
      ((year - 1980) << 9) | ((stamp.getMonth() + 1) << 5) | stamp.getDate();

    const entries = files.map((file) => {
      const nameBytes = utf8Bytes(file.name);
      const dataBytes =
        typeof file.data === "string" ? utf8Bytes(file.data) : file.data;
      return {
        nameBytes,
        dataBytes,
        crc: crc32(dataBytes),
        offset: 0
      };
    });

    const parts = [];
    let offset = 0;
    const flags = 0x0800; // имена файлов в UTF-8

    entries.forEach((entry) => {
      const header = new Uint8Array(30 + entry.nameBytes.length);
      writeU32(header, 0, 0x04034b50);
      writeU16(header, 4, 20);
      writeU16(header, 6, flags);
      writeU16(header, 8, 0);
      writeU16(header, 10, dosTime);
      writeU16(header, 12, dosDate);
      writeU32(header, 14, entry.crc);
      writeU32(header, 18, entry.dataBytes.length);
      writeU32(header, 22, entry.dataBytes.length);
      writeU16(header, 26, entry.nameBytes.length);
      writeU16(header, 28, 0);
      header.set(entry.nameBytes, 30);

      entry.offset = offset;
      parts.push(header, entry.dataBytes);
      offset += header.length + entry.dataBytes.length;
    });

    const centralOffset = offset;
    entries.forEach((entry) => {
      const record = new Uint8Array(46 + entry.nameBytes.length);
      writeU32(record, 0, 0x02014b50);
      writeU16(record, 4, 20);
      writeU16(record, 6, 20);
      writeU16(record, 8, flags);
      writeU16(record, 10, 0);
      writeU16(record, 12, dosTime);
      writeU16(record, 14, dosDate);
      writeU32(record, 16, entry.crc);
      writeU32(record, 20, entry.dataBytes.length);
      writeU32(record, 24, entry.dataBytes.length);
      writeU16(record, 28, entry.nameBytes.length);
      writeU16(record, 30, 0);
      writeU16(record, 32, 0);
      writeU16(record, 34, 0);
      writeU16(record, 36, 0);
      writeU32(record, 38, 0);
      writeU32(record, 42, entry.offset);
      record.set(entry.nameBytes, 46);
      parts.push(record);
      offset += record.length;
    });

    const centralSize = offset - centralOffset;
    const end = new Uint8Array(22);
    writeU32(end, 0, 0x06054b50);
    writeU16(end, 4, 0);
    writeU16(end, 6, 0);
    writeU16(end, 8, entries.length);
    writeU16(end, 10, entries.length);
    writeU32(end, 12, centralSize);
    writeU32(end, 16, centralOffset);
    writeU16(end, 20, 0);
    parts.push(end);

    return concatBytes(parts);
  }

  // ---------- OOXML: книга Excel ----------

  function buildStylesXml() {
    const fontOpen = '<font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/></font>';
    return (
      XML_HEADER +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="2">' +
      '<numFmt numFmtId="164" formatCode="0%"/>' +
      '<numFmt numFmtId="165" formatCode="dd.mm.yyyy hh:mm"/>' +
      "</numFmts>" +
      '<fonts count="5">' +
      fontOpen +
      '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>' +
      '<font><b/><sz val="16"/><color rgb="FF1A1A1A"/><name val="Calibri"/><family val="2"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FF1A1A1A"/><name val="Calibri"/><family val="2"/></font>' +
      '<font><sz val="10"/><color rgb="FF6B7280"/><name val="Calibri"/><family val="2"/></font>' +
      "</fonts>" +
      '<fills count="4">' +
      '<fill><patternFill patternType="none"/></fill>' +
      '<fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF4262FF"/><bgColor indexed="64"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFF3F5FA"/><bgColor indexed="64"/></patternFill></fill>' +
      "</fills>" +
      '<borders count="2">' +
      "<border><left/><right/><top/><bottom/><diagonal/></border>" +
      '<border><left style="thin"><color rgb="FFD9DEE8"/></left><right style="thin"><color rgb="FFD9DEE8"/></right><top style="thin"><color rgb="FFD9DEE8"/></top><bottom style="thin"><color rgb="FFD9DEE8"/></bottom><diagonal/></border>' +
      "</borders>" +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="12">' +
      // 0 — обычная ячейка
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      // 1 — шапка таблицы
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>' +
      // 2 — крупный заголовок
      '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
      // 3 — полужирный
      '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
      // 4 — текст с переносом в рамке
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
      // 5 — процент в рамке
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>' +
      // 6 — дата и время в рамке
      '<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top"/></xf>' +
      // 7 — подпись показателя
      '<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
      // 8 — число/текст по центру в рамке
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>' +
      // 9 — полужирный процент в рамке
      '<xf numFmtId="164" fontId="3" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>' +
      // 10 — приглушённый текст без рамки
      '<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
      // 11 — текст с переносом без рамки
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
      "</cellXfs>" +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '<dxfs count="0"/>' +
      '<tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/>' +
      "</styleSheet>"
    );
  }

  function cell(value, style) {
    return { value, style: style == null ? STYLE.default : style };
  }

  function row(cells, height) {
    return { cells: cells || [], height: height || null };
  }

  function buildSheetXml(sheet) {
    const rows = sheet.rows || [];
    const rowsXml = rows
      .map((item, rowIndex) => {
        const number = rowIndex + 1;
        const cellsXml = (item.cells || [])
          .map((entry, colIndex) => {
            if (entry === null || entry === undefined) return "";
            const isObject =
              typeof entry === "object" && entry !== null && !Array.isArray(entry);
            const value = isObject ? entry.value : entry;
            const style = isObject && entry.style ? entry.style : 0;

            if (value === null || value === undefined || value === "") return "";

            const ref = columnName(colIndex) + number;
            const styleAttr = style ? ' s="' + style + '"' : "";

            if (typeof value === "number" && Number.isFinite(value)) {
              return (
                '<c r="' + ref + '"' + styleAttr + "><v>" + formatNumber(value) + "</v></c>"
              );
            }

            return (
              '<c r="' + ref + '"' + styleAttr + ' t="inlineStr"><is><t xml:space="preserve">' +
              escapeXml(value) +
              "</t></is></c>"
            );
          })
          .join("");

        const heightAttr =
          item.height && Number.isFinite(item.height)
            ? ' ht="' + formatNumber(item.height) + '" customHeight="1"'
            : "";
        return (
          '<row r="' + number + '"' + heightAttr + ">" + cellsXml + "</row>"
        );
      })
      .join("");

    const maxCols = rows.reduce((max, item) => {
      return Math.max(max, item.cells ? item.cells.length : 0);
    }, 1);
    const dimension =
      "A1:" + columnName(Math.max(0, maxCols - 1)) + Math.max(1, rows.length);

    const freezeSplit = sheet.freeze ? 1 : 0;
    const sheetViews =
      "<sheetViews><sheetView workbookViewId=\"0\">" +
      (sheet.freeze
        ? '<pane ySplit="' +
          freezeSplit +
          '" topLeftCell="' +
          escapeXml(sheet.freeze) +
          '" activePane="bottomLeft" state="frozen"/>' +
          '<selection pane="bottomLeft" activeCell="' +
          escapeXml(sheet.freeze) +
          '" sqref="' +
          escapeXml(sheet.freeze) +
          '"/>'
        : "") +
      "</sheetView></sheetViews>";

    const colsXml = (sheet.cols || [])
      .map((col) => {
        return (
          '<col min="' +
          col.min +
          '" max="' +
          col.max +
          '" width="' +
          formatNumber(col.width) +
          '" customWidth="1"/>'
        );
      })
      .join("");
    const cols = colsXml ? "<cols>" + colsXml + "</cols>" : "";
    const filter = sheet.filter
      ? '<autoFilter ref="' + escapeXml(sheet.filter) + '"/>'
      : "";

    return (
      XML_HEADER +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      "<dimension ref=\"" + dimension + "\"/>" +
      sheetViews +
      '<sheetFormatPr defaultRowHeight="15"/>' +
      cols +
      "<sheetData>" + rowsXml + "</sheetData>" +
      filter +
      '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.25" footer="0.25"/>' +
      "</worksheet>"
    );
  }

  function buildSummarySheet(report) {
    const summary = report.summary || {};
    const test = report.test || {};
    const rows = [];

    rows.push(row([cell("Miroz · Отчёт по тесту", STYLE.title)], 24));
    rows.push(row([cell(test.title || "Без названия", STYLE.title)], 22));
    rows.push(
      row([
        cell(
          "Сформирован: " +
            formatReportDate(report.generatedAt || Date.now()) +
            " · Прохождений: " +
            (summary.attempts || 0),
          STYLE.muted
        )
      ])
    );
    rows.push(row([]));

    rows.push(row([cell("Основные показатели", STYLE.bold)], 20));
    rows.push(
      row([cell("Показатель", STYLE.header), cell("Значение", STYLE.header), cell("Комментарий", STYLE.header)], 20)
    );
    rows.push(
      row([
        cell("Прохождений", STYLE.label),
        cell(summary.attempts || 0, STYLE.center),
        cell("с оценкой: " + (summary.graded || 0), STYLE.text)
      ])
    );
    rows.push(
      row([
        cell("Студентов", STYLE.label),
        cell(summary.students || 0, STYLE.center),
        cell("с несколькими попытками: " + (summary.repeatStudents || 0), STYLE.text)
      ])
    );
    rows.push(
      row([
        cell("Средний балл", STYLE.label),
        summary.average === null || summary.average === undefined
          ? cell("—", STYLE.center)
          : cell(summary.average, STYLE.percentStrong),
        cell(summary.averageRaw || "нет оценённых прохождений", STYLE.text)
      ])
    );
    rows.push(
      row([
        cell("Лучший результат", STYLE.label),
        summary.best === null || summary.best === undefined
          ? cell("—", STYLE.center)
          : cell(summary.best, STYLE.percentStrong),
        cell(summary.bestSub || "нет оценённых прохождений", STYLE.text)
      ])
    );
    rows.push(row([]));

    rows.push(row([cell("Параметры теста", STYLE.bold)], 20));
    rows.push(
      row([cell("Показатель", STYLE.header), cell("Значение", STYLE.header), cell("Комментарий", STYLE.header)], 20)
    );
    rows.push(
      row([
        cell("Вопросов", STYLE.label),
        cell(test.questionCount || 0, STYLE.center),
        cell("", STYLE.text)
      ])
    );
    rows.push(
      row([
        cell("Баллы", STYLE.label),
        cell(test.pointsText || "", STYLE.text),
        cell(
          test.pointsEnabled
            ? "Максимум за тест: " + (test.maxPoints || 0)
            : "По правильным ответам",
          STYLE.text
        )
      ])
    );
    rows.push(
      row([
        cell("Время на выполнение", STYLE.label),
        cell(test.timeLimitText || "Без ограничения", STYLE.text),
        cell("", STYLE.text)
      ])
    );
    rows.push(
      row([
        cell("Попыток на студента", STYLE.label),
        cell(test.attemptsLimitText || "Без ограничения", STYLE.text),
        cell("", STYLE.text)
      ])
    );
    rows.push(row([]));

    rows.push(row([cell("Распределение результатов", STYLE.bold)], 20));
    rows.push(
      row(
        [
          cell("Уровень", STYLE.header),
          cell("Диапазон", STYLE.header),
          cell("Прохождений", STYLE.header),
          cell("Доля", STYLE.header)
        ],
        26
      )
    );

    const distribution = Array.isArray(report.distribution) ? report.distribution : [];
    distribution.forEach((band) => {
      rows.push(
        row([
          cell(band.label, STYLE.text),
          cell(band.range, STYLE.text),
          cell(band.count || 0, STYLE.center),
          band.percent === null || band.percent === undefined
            ? cell("—", STYLE.center)
            : cell(band.percent, STYLE.percent)
        ])
      );
    });
    rows.push(
      row([
        cell("Итого", STYLE.label),
        cell("", STYLE.label),
        cell(summary.graded || 0, STYLE.center),
        summary.graded ? cell(1, STYLE.percentStrong) : cell("—", STYLE.center)
      ])
    );

    return {
      name: "Сводка",
      rows,
      cols: [
        { min: 1, max: 1, width: 27 },
        { min: 2, max: 2, width: 23 },
        { min: 3, max: 3, width: 46 },
        { min: 4, max: 4, width: 14 }
      ],
      freeze: null,
      filter: null
    };
  }

  function buildStudentsSheet(report) {
    const header = [
      "Студент",
      "Попыток",
      "С оценкой",
      "Средний балл",
      "Лучший результат",
      "Последний результат",
      "Последний результат, %",
      "Последняя дата"
    ];
    const rows = [
      row(
        header.map((title) => cell(title, STYLE.header)),
        32
      )
    ];

    const students = Array.isArray(report.students) ? report.students : [];
    students.forEach((student) => {
      const average =
        student.average === null || student.average === undefined
          ? cell("—", STYLE.center)
          : cell(student.average, STYLE.percent);
      const best =
        student.best === null || student.best === undefined
          ? cell("—", STYLE.center)
          : cell(student.best, STYLE.percent);
      const lastRatio =
        student.lastRatio === null || student.lastRatio === undefined
          ? cell("—", STYLE.center)
          : cell(student.lastRatio, STYLE.percent);
      const lastDate =
        student.lastDate == null || excelDate(student.lastDate) === null
          ? cell("—", STYLE.center)
          : cell(excelDate(student.lastDate), STYLE.date);

      rows.push(
        row([
          cell(student.name, STYLE.text),
          cell(student.attempts || 0, STYLE.center),
          cell(student.graded || 0, STYLE.center),
          average,
          best,
          cell(student.lastText || "—", STYLE.text),
          lastRatio,
          lastDate
        ])
      );
    });

    return {
      name: "По студентам",
      rows,
      cols: [
        { min: 1, max: 1, width: 28 },
        { min: 2, max: 3, width: 11 },
        { min: 4, max: 5, width: 16 },
        { min: 6, max: 6, width: 24 },
        { min: 7, max: 7, width: 17 },
        { min: 8, max: 8, width: 20 }
      ],
      freeze: "A2",
      filter: "A1:H" + rows.length
    };
  }

  function buildAttemptsSheet(report) {
    const textQuestions = Array.isArray(report.textQuestions)
      ? report.textQuestions
      : [];
    const header = [
      "№",
      "Студент",
      "Результат",
      "Баллы",
      "Максимум",
      "Процент",
      "Уровень",
      "Дата"
    ].concat(textQuestions.map((question) => "Ответ: " + question.text));

    const rows = [
      row(
        header.map((title) => cell(title, STYLE.header)),
        textQuestions.length ? 34 : 24
      )
    ];

    const attempts = Array.isArray(report.attempts) ? report.attempts : [];
    attempts.forEach((attempt, index) => {
      const answers = Array.isArray(attempt.answers) ? attempt.answers : [];
      const answerCells = answers.map((answer) => cell(answer.answer || "—", STYLE.text));
      const longest = answers.reduce((max, answer) => {
        return Math.max(max, String(answer.answer || "—").length);
      }, 0);
      const expectedLines = Math.max(1, Math.ceil(longest / 55));
      const height = Math.min(96, Math.max(20, 15 * expectedLines + 5));

      const ratioCell =
        attempt.ratio === null || attempt.ratio === undefined
          ? cell("—", STYLE.center)
          : cell(attempt.ratio, STYLE.percent);
      const dateSerial = excelDate(attempt.date);
      const dateCell =
        dateSerial === null ? cell("—", STYLE.center) : cell(dateSerial, STYLE.date);

      rows.push(
        row(
          [
            cell(index + 1, STYLE.center),
            cell(attempt.name || "Без имени", STYLE.text),
            cell(attempt.scoreText || "—", STYLE.text),
            cell(Number.isFinite(attempt.score) ? attempt.score : 0, STYLE.center),
            cell(Number.isFinite(attempt.total) ? attempt.total : 0, STYLE.center),
            ratioCell,
            cell(attempt.level || "Без оценки", STYLE.text),
            dateCell
          ].concat(answerCells),
          height
        )
      );
    });

    const cols = [
      { min: 1, max: 1, width: 5 },
      { min: 2, max: 2, width: 26 },
      { min: 3, max: 3, width: 24 },
      { min: 4, max: 5, width: 10 },
      { min: 6, max: 6, width: 10 },
      { min: 7, max: 7, width: 21 },
      { min: 8, max: 8, width: 19 }
    ];
    textQuestions.forEach((question, index) => {
      cols.push({ min: 9 + index, max: 9 + index, width: 46 });
    });

    const lastCol = columnName(header.length - 1);
    return {
      name: "Все прохождения",
      rows,
      cols,
      freeze: "A2",
      filter: "A1:" + lastCol + rows.length
    };
  }

  function buildWorkbookXml(sheets) {
    return (
      XML_HEADER +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="12000"/></bookViews>' +
      "<sheets>" +
      sheets
        .map((sheet, index) => {
          return (
            '<sheet name="' +
            escapeXml(sheet.name) +
            '" sheetId="' +
            (index + 1) +
            '" r:id="rId' +
            (index + 1) +
            '"/>'
          );
        })
        .join("") +
      "</sheets>" +
      "</workbook>"
    );
  }

  function buildWorkbookRels(sheetCount) {
    let rels = "";
    for (let index = 0; index < sheetCount; index += 1) {
      rels +=
        '<Relationship Id="rId' +
        (index + 1) +
        '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' +
        (index + 1) +
        '.xml"/>';
    }
    rels +=
      '<Relationship Id="rId' +
      (sheetCount + 1) +
      '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>';
    return (
      XML_HEADER +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      rels +
      "</Relationships>"
    );
  }

  function buildContentTypes(sheetCount) {
    let overrides = "";
    for (let index = 0; index < sheetCount; index += 1) {
      overrides +=
        '<Override PartName="/xl/worksheets/sheet' +
        (index + 1) +
        '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
    }
    return (
      XML_HEADER +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      overrides +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
      "</Types>"
    );
  }

  function buildRootRels() {
    return (
      XML_HEADER +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
      "</Relationships>"
    );
  }

  function buildCoreXml(report) {
    const generatedAt = report.generatedAt || Date.now();
    const title = "Аналитика: " + ((report.test && report.test.title) || "Без названия");
    return (
      XML_HEADER +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
      'xmlns:dc="http://purl.org/dc/elements/1.1/" ' +
      'xmlns:dcterms="http://purl.org/dc/terms/" ' +
      'xmlns:dcmitype="http://purl.org/dc/dcmitype/" ' +
      'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      "<dc:title>" + escapeXml(title) + "</dc:title>" +
      "<dc:creator>Miroz</dc:creator>" +
      "<cp:lastModifiedBy>Miroz</cp:lastModifiedBy>" +
      '<dcterms:created xsi:type="dcterms:W3CDTF">' + isoUtc(generatedAt) + "</dcterms:created>" +
      '<dcterms:modified xsi:type="dcterms:W3CDTF">' + isoUtc(generatedAt) + "</dcterms:modified>" +
      "</cp:coreProperties>"
    );
  }

  function buildAppXml() {
    return (
      XML_HEADER +
      '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" ' +
      'xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">' +
      "<Application>Miroz</Application>" +
      "</Properties>"
    );
  }

  function buildXlsx(report) {
    const sheets = [
      buildSummarySheet(report),
      buildStudentsSheet(report),
      buildAttemptsSheet(report)
    ];
    const files = [
      { name: "[Content_Types].xml", data: buildContentTypes(sheets.length) },
      { name: "_rels/.rels", data: buildRootRels() },
      { name: "docProps/core.xml", data: buildCoreXml(report) },
      { name: "docProps/app.xml", data: buildAppXml() },
      { name: "xl/workbook.xml", data: buildWorkbookXml(sheets) },
      { name: "xl/_rels/workbook.xml.rels", data: buildWorkbookRels(sheets.length) },
      { name: "xl/styles.xml", data: buildStylesXml() }
    ];
    sheets.forEach((sheet, index) => {
      files.push({
        name: "xl/worksheets/sheet" + (index + 1) + ".xml",
        data: buildSheetXml(sheet)
      });
    });

    return createZip(files, new Date(report.generatedAt || Date.now()));
  }

  // ---------- TSV для Google Таблиц ----------

  function tsvCell(value) {
    return String(value == null ? "" : value)
      .replace(/\t/g, " ")
      .replace(/\r\n?|\n/g, " ")
      .trim();
  }

  function tsvRow(cells) {
    return cells.map(tsvCell).join("\t");
  }

  function buildTsv(report) {
    const lines = [];
    const summary = report.summary || {};
    const test = report.test || {};
    const textQuestions = Array.isArray(report.textQuestions)
      ? report.textQuestions
      : [];

    lines.push(tsvRow(["Miroz · Отчёт по тесту", test.title || "Без названия"]));
    lines.push(tsvRow(["Сформирован", formatReportDate(report.generatedAt || Date.now())]));
    lines.push("");
    lines.push(tsvRow(["Основные показатели"]));
    lines.push(tsvRow(["Показатель", "Значение", "Комментарий"]));
    lines.push(tsvRow(["Прохождений", summary.attempts || 0, "с оценкой: " + (summary.graded || 0)]));
    lines.push(
      tsvRow([
        "Студентов",
        summary.students || 0,
        "с несколькими попытками: " + (summary.repeatStudents || 0)
      ])
    );
    lines.push(
      tsvRow([
        "Средний балл",
        summary.average === null || summary.average === undefined ? "—" : summary.averageText || "—",
        summary.averageRaw || "нет оценённых прохождений"
      ])
    );
    lines.push(
      tsvRow([
        "Лучший результат",
        summary.best === null || summary.best === undefined ? "—" : summary.bestText || "—",
        summary.bestSub || "нет оценённых прохождений"
      ])
    );
    lines.push("");
    lines.push(tsvRow(["Параметры теста"]));
    lines.push(tsvRow(["Показатель", "Значение", "Комментарий"]));
    lines.push(tsvRow(["Вопросов", test.questionCount || 0, ""]));
    lines.push(
      tsvRow([
        "Баллы",
        test.pointsText || "",
        test.pointsEnabled ? "Максимум за тест: " + (test.maxPoints || 0) : "По правильным ответам"
      ])
    );
    lines.push(tsvRow(["Время на выполнение", test.timeLimitText || "Без ограничения", ""]));
    lines.push(tsvRow(["Попыток на студента", test.attemptsLimitText || "Без ограничения", ""]));
    lines.push("");
    lines.push(tsvRow(["Распределение результатов"]));
    lines.push(tsvRow(["Уровень", "Диапазон", "Прохождений", "Доля"]));
    (Array.isArray(report.distribution) ? report.distribution : []).forEach((band) => {
      lines.push(tsvRow([band.label, band.range, band.count || 0, band.percentText || "—"]));
    });
    lines.push(
      tsvRow([
        "Итого",
        "",
        summary.graded || 0,
        summary.graded ? "100%" : "—"
      ])
    );
    lines.push("");
    lines.push(tsvRow(["По студентам"]));
    lines.push(
      tsvRow([
        "Студент",
        "Попыток",
        "С оценкой",
        "Средний балл",
        "Лучший результат",
        "Последний результат",
        "Последняя дата"
      ])
    );
    (Array.isArray(report.students) ? report.students : []).forEach((student) => {
      lines.push(
        tsvRow([
          student.name,
          student.attempts || 0,
          student.graded || 0,
          student.average === null || student.average === undefined
            ? "—"
            : student.averageText || "—",
          student.best === null || student.best === undefined ? "—" : student.bestText || "—",
          student.lastText || "—",
          student.lastDateText || "—"
        ])
      );
    });
    lines.push("");
    lines.push(tsvRow(["Все прохождения"]));
    lines.push(
      tsvRow(
        [
          "№",
          "Студент",
          "Результат",
          "Баллы",
          "Максимум",
          "Процент",
          "Уровень",
          "Дата"
        ].concat(textQuestions.map((question) => "Ответ: " + question.text))
      )
    );
    (Array.isArray(report.attempts) ? report.attempts : []).forEach((attempt, index) => {
      const answers = Array.isArray(attempt.answers) ? attempt.answers : [];
      lines.push(
        tsvRow(
          [
            index + 1,
            attempt.name || "Без имени",
            attempt.scoreText || "—",
            Number.isFinite(attempt.score) ? attempt.score : 0,
            Number.isFinite(attempt.total) ? attempt.total : 0,
            attempt.ratio === null || attempt.ratio === undefined ? "—" : attempt.percentText || "—",
            attempt.level || "Без оценки",
            attempt.dateText || "—"
          ].concat(answers.map((answer) => answer.answer || "—"))
        )
      );
    });

    return lines.join("\n");
  }

  // ---------- Скачивание и буфер обмена ----------

  function triggerDownload(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.rel = "noopener";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 2000);
  }

  function downloadExcel(report) {
    const bytes = buildXlsx(report);
    const fileName = makeFileName(report, "xlsx");
    const blob = new Blob([bytes], { type: XLSX_MIME });
    triggerDownload(blob, fileName);
    return { fileName: fileName, size: bytes.length };
  }

  function copyTextFallback(text) {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.top = "-1000px";
      area.style.left = "-1000px";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.focus();
      area.select();
      area.setSelectionRange(0, area.value.length);
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch (error) {
      return false;
    }
  }

  function copyText(text) {
    let clipboardPromise;
    try {
      clipboardPromise =
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
          ? navigator.clipboard.writeText(text)
          : Promise.reject(new Error("Clipboard API недоступен"));
    } catch (error) {
      clipboardPromise = Promise.reject(error);
    }

    return clipboardPromise
      .then(function () {
        return true;
      })
      .catch(function () {
        return copyTextFallback(text);
      });
  }

  window.AnalyticsExport = {
    buildXlsx,
    buildTsv,
    downloadExcel,
    copyText,
    makeFileName,
    formatReportDate
  };
})();
