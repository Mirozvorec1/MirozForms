// Экспорт аналитики MirozForms.
//
// Модуль не зависит от DOM приложения: на вход получает готовую модель отчёта
// (её собирает scripts/app.js в buildAnalyticsReport), а на выходе даёт:
//   - настоящий файл Excel .xlsx (OOXML + ZIP без сжатия, без внешних библиотек):
//     лист «Сводка» с основными показателями, параметрами, распределением,
//     динамикой и нативными диаграммами; лист «По студентам» со сводной
//     таблицей и подробным отчётом по каждому пользователю; лист
//     «Все прохождения» с ответами на все вопросы;
//   - отчёт для Google Таблиц (TSV + HTML с оформлением и текстовыми
//     диаграммами), который копируется в буфер обмена и вставляется одним
//     нажатием Ctrl+V;
//   - скачивание файла и копирование в буфер обмена.
//
// PDF формируется средствами браузера: app.js открывает печать, а @media print
// в styles/main.css оставляет только отчёт (с диаграммами, параметрами,
// динамикой и подробными ответами студентов) без элементов управления.
// В диалоге печати пользователь выбирает «Сохранить как PDF».

(function () {
  "use strict";

  const XLSX_MIME =
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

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
    wrap: 11,
    section: 12,
    kicker: 13,
    correct: 14,
    wrong: 15,
    mutedCenter: 16,
    headerCenter: 17,
    blockHeading: 18,
    centerStrong: 19,
    studentMeta: 20,
    note: 21,
    barGreen: 22,
    barBlue: 23,
    barAmber: 24,
    barRed: 25,
    spark: 26
  };

  const BAND_COLORS = ["2F9E69", "4262FF", "E0A11B", "DC5D5D"];
  const BAND_BAR_STYLES = [
    STYLE.barGreen,
    STYLE.barBlue,
    STYLE.barAmber,
    STYLE.barRed
  ];
  const SPARK_BLOCKS = ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"];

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

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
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

  function formatCleanLine(value) {
    return String(value == null ? "" : value)
      .replace(/\s+/g, " ")
      .trim();
  }

  // Горизонтальная столбчатая диаграмма из символов Unicode: переносится
  // вместе с ячейкой в Google Таблицы и не зависит от локали формул.
  function unicodeBar(ratio, width) {
    if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "—";
    const size = width || 18;
    const fraction = Math.max(0, Math.min(1, ratio));
    const filled =
      fraction > 0 ? Math.max(1, Math.round(fraction * size)) : 0;
    return (
      "█".repeat(filled) +
      "░".repeat(Math.max(0, size - filled)) +
      " " +
      Math.round(fraction * 100) +
      "%"
    );
  }

  function sampleSeries(values, limit) {
    if (values.length <= limit) return values;
    const result = [];
    for (let index = 0; index < limit; index += 1) {
      const pos = Math.round((index * (values.length - 1)) / (limit - 1));
      result.push(values[pos]);
    }
    return result;
  }

  // Линейный «спарклайн» из восьми уровней высоты — переносится ячейкой.
  function sparklineText(values) {
    const list = (Array.isArray(values) ? values : []).filter(
      (value) => typeof value === "number" && Number.isFinite(value)
    );
    if (!list.length) return "—";
    return sampleSeries(list, 36)
      .map((value) => {
        const clamped = Math.max(0, Math.min(1, value));
        const index = Math.max(0, Math.min(7, Math.round(clamped * 7)));
        return SPARK_BLOCKS[index];
      })
      .join("");
  }

  function buildAnswerLines(answers) {
    return (Array.isArray(answers) ? answers : [])
      .map((answer) => {
        const number =
          answer && answer.number != null
            ? answer.number
            : (answer && answer.index != null ? answer.index + 1 : "");
        const question = formatCleanLine(answer && answer.question) || "Вопрос";
        const text = formatCleanLine(answer && answer.answer) || "—";
        const mark =
          answer && answer.correct === true
            ? " ✓"
            : answer && answer.correct === false
              ? " ✗"
              : "";
        return `${number}. ${question}: ${text}${mark}`;
      })
      .join("\n");
  }

  function estimateLines(text, charsPerLine) {
    const value = String(text == null ? "" : text);
    if (!value) return 1;
    return value
      .split("\n")
      .reduce((total, line) => {
        return total + Math.max(1, Math.ceil(line.length / charsPerLine));
      }, 0);
  }

  function estimateAnswersHeight(answers, charsPerLine) {
    const text = buildAnswerLines(answers);
    const lines = estimateLines(text, charsPerLine || 72);
    return Math.min(260, Math.max(20, lines * 14 + 6));
  }

  function formatAnswerCell(answer) {
    const item = answer || {};
    const text = formatCleanLine(item.answer);
    const hasRecorded = Boolean(text) || item.recorded;
    const mark =
      item.correct === true ? " ✓" : item.correct === false ? " ✗" : "";
    return {
      text: hasRecorded ? (text || "—") + mark : "—",
      tone:
        hasRecorded && item.correct === true
          ? "correct"
          : hasRecorded && item.correct === false
            ? "wrong"
            : hasRecorded
              ? "text"
              : "mutedCenter"
    };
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

  // ---------- OOXML: стили книги ----------

  function buildStylesXml() {
    const font = (body) =>
      "<font>" +
      body +
      '<name val="Calibri"/><family val="2"/></font>';

    const fonts = [
      '<font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/></font>',
      font('<b/><sz val="11"/><color rgb="FFFFFFFF"/>'),
      font('<b/><sz val="16"/><color rgb="FF1A1A1A"/>'),
      font('<b/><sz val="11"/><color rgb="FF1A1A1A"/>'),
      font('<sz val="10"/><color rgb="FF6B7280"/>'),
      font('<b/><sz val="11"/><color rgb="FF1F7A4D"/>'),
      font('<b/><sz val="11"/><color rgb="FFB42318"/>'),
      font('<b/><sz val="12"/><color rgb="FF1A1A1A"/>'),
      font('<b/><sz val="10"/><color rgb="FF4262FF"/>'),
      font('<sz val="11"/><color rgb="FF2F9E69"/>'),
      font('<sz val="11"/><color rgb="FF4262FF"/>'),
      font('<sz val="11"/><color rgb="FFE0A11B"/>'),
      font('<sz val="11"/><color rgb="FFDC5D5D"/>')
    ];

    const fills = [
      '<fill><patternFill patternType="none"/></fill>',
      '<fill><patternFill patternType="gray125"/></fill>',
      '<fill><patternFill patternType="solid"><fgColor rgb="FF4262FF"/><bgColor indexed="64"/></patternFill></fill>',
      '<fill><patternFill patternType="solid"><fgColor rgb="FFF3F5FA"/><bgColor indexed="64"/></patternFill></fill>',
      '<fill><patternFill patternType="solid"><fgColor rgb="FFE8F6EE"/><bgColor indexed="64"/></patternFill></fill>',
      '<fill><patternFill patternType="solid"><fgColor rgb="FFFDECEC"/><bgColor indexed="64"/></patternFill></fill>',
      '<fill><patternFill patternType="solid"><fgColor rgb="FFEEF2FF"/><bgColor indexed="64"/></patternFill></fill>'
    ];

    const borders = [
      "<border><left/><right/><top/><bottom/><diagonal/></border>",
      '<border><left style="thin"><color rgb="FFD9DEE8"/></left><right style="thin"><color rgb="FFD9DEE8"/></right><top style="thin"><color rgb="FFD9DEE8"/></top><bottom style="thin"><color rgb="FFD9DEE8"/></bottom><diagonal/></border>'
    ];

    const xf = (options) => {
      const opts = options || {};
      const attrs = [
        'numFmtId="' + (opts.numFmtId || 0) + '"',
        'fontId="' + (opts.fontId || 0) + '"',
        'fillId="' + (opts.fillId || 0) + '"',
        'borderId="' + (opts.borderId || 0) + '"',
        'xfId="0"'
      ];
      if (opts.numFmtId) attrs.push('applyNumberFormat="1"');
      if (opts.fontId) attrs.push('applyFont="1"');
      if (opts.fillId) attrs.push('applyFill="1"');
      if (opts.borderId) attrs.push('applyBorder="1"');
      const align = opts.align || {};
      const alignAttrs = [];
      if (align.horizontal) alignAttrs.push('horizontal="' + align.horizontal + '"');
      if (align.vertical) alignAttrs.push('vertical="' + align.vertical + '"');
      if (align.wrap) alignAttrs.push('wrapText="1"');
      if (alignAttrs.length) {
        attrs.push('applyAlignment="1"');
        return (
          "<xf " +
          attrs.join(" ") +
          "><alignment " +
          alignAttrs.join(" ") +
          "/></xf>"
        );
      }
      return "<xf " + attrs.join(" ") + "/>";
    };

    // Индексы xf должны совпадать с STYLE.
    const xfs = [
      xf({}),
      xf({
        fontId: 1,
        fillId: 2,
        borderId: 1,
        align: { horizontal: "left", vertical: "center", wrap: true }
      }),
      xf({ fontId: 2, align: { vertical: "center" } }),
      xf({ fontId: 3, align: { vertical: "center" } }),
      xf({ borderId: 1, align: { vertical: "top", wrap: true } }),
      xf({ numFmtId: 164, borderId: 1, align: { horizontal: "center", vertical: "top" } }),
      xf({ numFmtId: 165, borderId: 1, align: { horizontal: "left", vertical: "top" } }),
      xf({ fontId: 3, fillId: 3, borderId: 1, align: { vertical: "top", wrap: true } }),
      xf({ borderId: 1, align: { horizontal: "center", vertical: "top" } }),
      xf({
        numFmtId: 164,
        fontId: 3,
        borderId: 1,
        align: { horizontal: "center", vertical: "top" }
      }),
      xf({ fontId: 4, align: { vertical: "top", wrap: true } }),
      xf({ align: { vertical: "top", wrap: true } }),
      xf({ fontId: 7, fillId: 3, align: { horizontal: "left", vertical: "center", wrap: true } }),
      xf({ fontId: 8, align: { horizontal: "left", vertical: "center" } }),
      xf({
        fontId: 5,
        fillId: 4,
        borderId: 1,
        align: { vertical: "top", wrap: true }
      }),
      xf({
        fontId: 6,
        fillId: 5,
        borderId: 1,
        align: { vertical: "top", wrap: true }
      }),
      xf({
        fontId: 4,
        borderId: 1,
        align: { horizontal: "center", vertical: "top", wrap: true }
      }),
      xf({
        fontId: 1,
        fillId: 2,
        borderId: 1,
        align: { horizontal: "center", vertical: "center", wrap: true }
      }),
      xf({
        fontId: 7,
        fillId: 6,
        borderId: 1,
        align: { horizontal: "left", vertical: "center", wrap: true }
      }),
      xf({ fontId: 3, borderId: 1, align: { horizontal: "center", vertical: "top" } }),
      xf({ fontId: 4, fillId: 3, align: { horizontal: "left", vertical: "top", wrap: true } }),
      xf({ fontId: 4, align: { horizontal: "left", vertical: "top", wrap: true } }),
      xf({ fontId: 9, borderId: 1, align: { horizontal: "left", vertical: "center" } }),
      xf({ fontId: 10, borderId: 1, align: { horizontal: "left", vertical: "center", wrap: true } }),
      xf({ fontId: 11, borderId: 1, align: { horizontal: "left", vertical: "center" } }),
      xf({ fontId: 12, borderId: 1, align: { horizontal: "left", vertical: "center" } }),
      xf({ fontId: 10, borderId: 1, align: { horizontal: "left", vertical: "center" } })
    ];

    return (
      XML_HEADER +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="2">' +
      '<numFmt numFmtId="164" formatCode="0%"/>' +
      '<numFmt numFmtId="165" formatCode="dd.mm.yyyy hh:mm"/>' +
      "</numFmts>" +
      '<fonts count="' + fonts.length + '">' + fonts.join("") + "</fonts>" +
      '<fills count="' + fills.length + '">' + fills.join("") + "</fills>" +
      '<borders count="' + borders.length + '">' + borders.join("") + "</borders>" +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="' + xfs.length + '">' + xfs.join("") + "</cellXfs>" +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '<dxfs count="0"/>' +
      '<tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/>' +
      "</styleSheet>"
    );
  }

  // ---------- OOXML: ячейки и листы ----------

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
    const gridAttr = sheet.showGridLines === false ? ' showGridLines="0"' : "";
    const sheetViews =
      '<sheetViews><sheetView workbookViewId="0"' + gridAttr + ">" +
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
    const merges = (sheet.merges || []).filter(Boolean);
    const mergeXml = merges.length
      ? '<mergeCells count="' +
        merges.length +
        '">' +
        merges
          .map((ref) => '<mergeCell ref="' + escapeXml(ref) + '"/>')
          .join("") +
        "</mergeCells>"
      : "";
    const drawing = sheet.drawing ? '<drawing r:id="rId1"/>' : "";

    return (
      XML_HEADER +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<dimension ref="' + dimension + '"/>' +
      sheetViews +
      '<sheetFormatPr defaultRowHeight="15"/>' +
      cols +
      "<sheetData>" + rowsXml + "</sheetData>" +
      filter +
      mergeXml +
      '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.25" footer="0.25"/>' +
      drawing +
      "</worksheet>"
    );
  }

  // ---------- OOXML: нативные диаграммы ----------

  function quoteSheetName(name) {
    return "'" + String(name || "Сводка").replace(/'/g, "''") + "'";
  }

  function cellRange(sheetName, startCol, startRow, endCol, endRow) {
    return (
      quoteSheetName(sheetName) +
      "!$" +
      startCol +
      "$" +
      startRow +
      ":$" +
      endCol +
      "$" +
      endRow
    );
  }

  function cellRef(sheetName, col, rowNumber) {
    return quoteSheetName(sheetName) + "!$" + col + "$" + rowNumber;
  }

  function buildStrCache(values) {
    const list = Array.isArray(values) ? values : [];
    const points = list
      .map((value, index) => {
        return '<c:pt idx="' + index + '"><c:v>' + escapeXml(value) + "</c:v></c:pt>";
      })
      .join("");
    return (
      "<c:strCache><c:ptCount val=\"" +
      list.length +
      "\"/>" +
      points +
      "</c:strCache>"
    );
  }

  function buildNumCache(values, formatCode) {
    const list = Array.isArray(values) ? values : [];
    const points = list
      .map((value, index) => {
        return (
          '<c:pt idx="' +
          index +
          '"><c:v>' +
          formatNumber(typeof value === "number" ? value : 0) +
          "</c:v></c:pt>"
        );
      })
      .join("");
    return (
      "<c:numCache><c:formatCode>" +
      escapeXml(formatCode || "General") +
      '</c:formatCode><c:ptCount val="' +
      list.length +
      '"/>' +
      points +
      "</c:numCache>"
    );
  }

  function chartTitleXml(text) {
    return (
      "<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p>" +
      '<a:pPr><a:defRPr sz="1300" b="1"><a:solidFill><a:srgbClr val="1A1A1A"/></a:solidFill></a:defRPr></a:pPr>' +
      '<a:r><a:rPr lang="ru-RU" sz="1300" b="1"><a:solidFill><a:srgbClr val="1A1A1A"/></a:solidFill></a:rPr><a:t>' +
      escapeXml(text) +
      "</a:t></a:r></a:p></c:rich></c:tx>" +
      '<c:overlay val="0"/></c:title>'
    );
  }

  function chartSpaceOpen() {
    return (
      XML_HEADER +
      '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" ' +
      'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<c:date1904 val="0"/>' +
      '<c:lang val="ru-RU"/>' +
      '<c:roundedCorners val="0"/>' +
      '<c:style val="10"/>'
    );
  }

  function chartSpaceClose() {
    return (
      "<c:spPr>" +
      '<a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>' +
      '<a:ln w="9525"><a:solidFill><a:srgbClr val="D9DEE8"/></a:solidFill></a:ln>' +
      "</c:spPr>" +
      "<c:txPr><a:bodyPr/><a:lstStyle/><a:p>" +
      '<a:pPr><a:defRPr sz="1000"><a:solidFill><a:srgbClr val="1A1A1A"/></a:solidFill></a:defRPr></a:pPr>' +
      '<a:endParaRPr lang="ru-RU"/></a:p></c:txPr>' +
      "</c:chartSpace>"
    );
  }

  function buildDoughnutChartXml(info) {
    const labels = Array.isArray(info.labels) ? info.labels : [];
    const values = Array.isArray(info.values) ? info.values : [];
    const colors = Array.isArray(info.colors) ? info.colors : [];

    const points = values
      .map((_, index) => {
        const color =
          colors[index] || BAND_COLORS[index % BAND_COLORS.length];
        return (
          '<c:dPt><c:idx val="' + index + '"/>' +
          '<c:spPr><a:solidFill><a:srgbClr val="' +
          escapeXml(color) +
          '"/></a:solidFill>' +
          '<a:ln w="19050"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln>' +
          "</c:spPr></c:dPt>"
        );
      })
      .join("");

    return (
      chartSpaceOpen() +
      "<c:chart>" +
      chartTitleXml(info.title || "Распределение результатов") +
      '<c:autoTitleDeleted val="0"/>' +
      "<c:plotArea><c:layout/>" +
      "<c:doughnutChart>" +
      '<c:varyColors val="1"/>' +
      "<c:ser>" +
      '<c:idx val="0"/><c:order val="0"/>' +
      "<c:tx><c:strRef><c:f>" +
      escapeXml(info.nameRef || "") +
      "</c:f>" +
      buildStrCache([info.name || "Прохождений"]) +
      "</c:strRef></c:tx>" +
      points +
      "<c:cat><c:strRef><c:f>" +
      escapeXml(info.labelsRef || "") +
      "</c:f>" +
      buildStrCache(labels) +
      "</c:strRef></c:cat>" +
      "<c:val><c:numRef><c:f>" +
      escapeXml(info.valuesRef || "") +
      "</c:f>" +
      buildNumCache(values, "General") +
      "</c:numRef></c:val>" +
      "</c:ser>" +
      "<c:dLbls>" +
      '<c:numFmt formatCode="0%" sourceLinked="0"/>' +
      "<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>" +
      '<c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/>' +
      '<c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/>' +
      '<c:showLeaderLines val="1"/>' +
      "</c:dLbls>" +
      '<c:holeSize val="58"/>' +
      "</c:doughnutChart>" +
      "<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>" +
      "</c:plotArea>" +
      '<c:legend><c:legendPos val="r"/><c:overlay val="0"/></c:legend>' +
      '<c:plotVisOnly val="1"/>' +
      '<c:dispBlanksAs val="gap"/>' +
      '<c:showDLblsOverMax val="0"/>' +
      "</c:chart>" +
      chartSpaceClose()
    );
  }

  function buildLineChartXml(info) {
    const categories = Array.isArray(info.categories) ? info.categories : [];
    const values = Array.isArray(info.values) ? info.values : [];
    const showLabels = values.length <= 12;

    const dataLabels = showLabels
      ? "<c:dLbls>" +
        '<c:numFmt formatCode="0%" sourceLinked="0"/>' +
        "<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>" +
        "<c:txPr><a:bodyPr/><a:lstStyle/><a:p>" +
        '<a:pPr><a:defRPr sz="900" b="1"><a:solidFill><a:srgbClr val="4262FF"/></a:solidFill></a:defRPr></a:pPr>' +
        '<a:endParaRPr lang="ru-RU"/></a:p></c:txPr>' +
        '<c:dLblPos val="t"/>' +
        '<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/>' +
        '<c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>' +
        "</c:dLbls>"
      : "";

    const catAxId = "111111111";
    const valAxId = "222222222";

    return (
      chartSpaceOpen() +
      "<c:chart>" +
      chartTitleXml(info.title || "Динамика результатов") +
      '<c:autoTitleDeleted val="0"/>' +
      "<c:plotArea><c:layout/>" +
      "<c:lineChart>" +
      '<c:grouping val="standard"/>' +
      '<c:varyColors val="0"/>' +
      "<c:ser>" +
      '<c:idx val="0"/><c:order val="0"/>' +
      "<c:tx><c:strRef><c:f>" +
      escapeXml(info.nameRef || "") +
      "</c:f>" +
      buildStrCache([info.name || "Результат, %"]) +
      "</c:strRef></c:tx>" +
      '<c:spPr><a:ln w="28575" cap="rnd"><a:solidFill><a:srgbClr val="4262FF"/></a:solidFill><a:round/></a:ln></c:spPr>' +
      "<c:marker>" +
      '<c:symbol val="circle"/><c:size val="6"/>' +
      "<c:spPr>" +
      '<a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>' +
      '<a:ln w="19050"><a:solidFill><a:srgbClr val="4262FF"/></a:solidFill></a:ln>' +
      "</c:spPr></c:marker>" +
      dataLabels +
      "<c:cat><c:strRef><c:f>" +
      escapeXml(info.categoriesRef || "") +
      "</c:f>" +
      buildStrCache(categories) +
      "</c:strRef></c:cat>" +
      "<c:val><c:numRef><c:f>" +
      escapeXml(info.valuesRef || "") +
      "</c:f>" +
      buildNumCache(values, "0%") +
      "</c:numRef></c:val>" +
      '<c:smooth val="0"/>' +
      "</c:ser>" +
      '<c:marker val="1"/>' +
      "<c:axId val=\"" + catAxId + "\"/>" +
      "<c:axId val=\"" + valAxId + "\"/>" +
      "</c:lineChart>" +
      "<c:catAx>" +
      '<c:axId val="' + catAxId + '"/>' +
      '<c:scaling><c:orientation val="minMax"/></c:scaling>' +
      '<c:delete val="0"/>' +
      '<c:axPos val="b"/>' +
      '<c:numFmt formatCode="General" sourceLinked="0"/>' +
      '<c:majorTickMark val="out"/><c:minorTickMark val="none"/>' +
      '<c:tickLblPos val="nextTo"/>' +
      '<c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="D9DEE8"/></a:solidFill></a:ln></c:spPr>' +
      "<c:txPr><a:bodyPr/><a:lstStyle/><a:p>" +
      '<a:pPr><a:defRPr sz="900"><a:solidFill><a:srgbClr val="6B7280"/></a:solidFill></a:defRPr></a:pPr>' +
      '<a:endParaRPr lang="ru-RU"/></a:p></c:txPr>' +
      '<c:crossAx val="' + valAxId + '"/>' +
      '<c:crosses val="autoZero"/>' +
      '<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/>' +
      '<c:noMultiLvlLbl val="0"/>' +
      "</c:catAx>" +
      "<c:valAx>" +
      '<c:axId val="' + valAxId + '"/>' +
      '<c:scaling><c:orientation val="minMax"/><c:max val="1"/><c:min val="0"/></c:scaling>' +
      '<c:delete val="0"/>' +
      '<c:axPos val="l"/>' +
      "<c:majorGridlines><c:spPr>" +
      '<a:ln w="9525"><a:solidFill><a:srgbClr val="EEF0F4"/></a:solidFill></a:ln>' +
      "</c:spPr></c:majorGridlines>" +
      '<c:numFmt formatCode="0%" sourceLinked="0"/>' +
      '<c:majorTickMark val="out"/><c:minorTickMark val="none"/>' +
      '<c:tickLblPos val="nextTo"/>' +
      '<c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="D9DEE8"/></a:solidFill></a:ln></c:spPr>' +
      "<c:txPr><a:bodyPr/><a:lstStyle/><a:p>" +
      '<a:pPr><a:defRPr sz="900"><a:solidFill><a:srgbClr val="6B7280"/></a:solidFill></a:defRPr></a:pPr>' +
      '<a:endParaRPr lang="ru-RU"/></a:p></c:txPr>' +
      '<c:crossAx val="' + catAxId + '"/>' +
      '<c:crosses val="autoZero"/>' +
      '<c:crossBetween val="between"/>' +
      '<c:majorUnit val="0.25"/>' +
      "</c:valAx>" +
      "<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>" +
      "</c:plotArea>" +
      '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>' +
      '<c:plotVisOnly val="1"/>' +
      '<c:dispBlanksAs val="gap"/>' +
      "</c:chart>" +
      chartSpaceClose()
    );
  }

  function buildDrawingAnchor(config) {
    return (
      "<xdr:oneCellAnchor>" +
      "<xdr:from>" +
      "<xdr:col>" + config.col + "</xdr:col><xdr:colOff>0</xdr:colOff>" +
      "<xdr:row>" + config.row + "</xdr:row><xdr:rowOff>0</xdr:rowOff>" +
      "</xdr:from>" +
      '<xdr:ext cx="' + config.cx + '" cy="' + config.cy + '"/>' +
      '<xdr:graphicFrame macro="">' +
      "<xdr:nvGraphicFramePr>" +
      '<xdr:cNvPr id="' + config.id + '" name="' + escapeXml(config.name) + '"/>' +
      "<xdr:cNvGraphicFramePr/>" +
      "</xdr:nvGraphicFramePr>" +
      '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>' +
      "<a:graphic>" +
      '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">' +
      '<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
      'r:id="' + config.relId + '"/>' +
      "</a:graphicData>" +
      "</a:graphic>" +
      "</xdr:graphicFrame>" +
      "<xdr:clientData/>" +
      "</xdr:oneCellAnchor>"
    );
  }

  function buildDrawingXml() {
    return (
      XML_HEADER +
      '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" ' +
      'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
      buildDrawingAnchor({
        id: 2,
        name: "Диаграмма распределения",
        relId: "rId1",
        col: 7,
        row: 2,
        cx: 4860000,
        cy: 3420000
      }) +
      buildDrawingAnchor({
        id: 3,
        name: "График динамики",
        relId: "rId2",
        col: 7,
        row: 23,
        cx: 6300000,
        cy: 3780000
      }) +
      "</xdr:wsDr>"
    );
  }

  function buildDrawingRelsXml() {
    return (
      XML_HEADER +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart2.xml"/>' +
      "</Relationships>"
    );
  }

  function buildSheetRelsXml() {
    return (
      XML_HEADER +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>' +
      "</Relationships>"
    );
  }


  // ---------- OOXML: листы отчёта ----------

  function normalizeChartColor(value, index) {
    const cleaned = String(value == null ? "" : value)
      .replace(/^#/, "")
      .replace(/[^0-9a-fA-F]/g, "")
      .toUpperCase();
    if (cleaned.length === 6) return cleaned;
    return BAND_COLORS[index % BAND_COLORS.length];
  }

  function buildSummarySheet(report) {
    const summary = report.summary || {};
    const test = report.test || {};
    const distribution = Array.isArray(report.distribution) ? report.distribution : [];
    const trend = Array.isArray(report.trend) ? report.trend : [];
    const rows = [];
    const merges = [];

    const addRow = (cells, height) => {
      rows.push(row(cells, height));
      return rows.length;
    };
    const merge = (ref) => {
      if (ref) merges.push(ref);
    };
    const addSection = (title) => addRow([cell(title, STYLE.section)], 22);
    const gradedValue = summary.graded || 0;

    addRow([cell("Miroz · Отчёт по тесту", STYLE.kicker)], 20);
    addRow([cell(test.title || "Без названия", STYLE.title)], 24);
    addRow(
      [
        cell(
          "Сформирован: " +
            formatReportDate(report.generatedAt || Date.now()) +
            " · Прохождений: " +
            (summary.attempts || 0) +
            " · Студентов: " +
            (summary.students || 0),
          STYLE.muted
        )
      ]
    );
    addRow([]);

    // Основные показатели.
    addSection("Основные показатели");
    addRow(
      [
        cell("Показатель", STYLE.header),
        cell("Значение", STYLE.headerCenter),
        cell("Комментарий", STYLE.header)
      ],
      22
    );
    merge("C" + rows.length + ":F" + rows.length);
    const metricRows = [
      [
        "Прохождений",
        cell(summary.attempts || 0, STYLE.center),
        "с оценкой: " + gradedValue
      ],
      [
        "Студентов",
        cell(summary.students || 0, STYLE.center),
        "с несколькими попытками: " + (summary.repeatStudents || 0)
      ],
      [
        "Средний балл",
        summary.average === null || summary.average === undefined
          ? cell("—", STYLE.center)
          : cell(summary.average, STYLE.percentStrong),
        summary.averageRaw || "нет оценённых прохождений"
      ],
      [
        "Лучший результат",
        summary.best === null || summary.best === undefined
          ? cell("—", STYLE.center)
          : cell(summary.best, STYLE.percentStrong),
        summary.bestSub || "нет оценённых прохождений"
      ]
    ];
    metricRows.forEach((item) => {
      addRow([cell(item[0], STYLE.label), item[1], cell(item[2], STYLE.text)], 20);
      merge("C" + rows.length + ":F" + rows.length);
    });
    addRow([]);

    // Параметры теста.
    addSection("Параметры теста");
    addRow(
      [
        cell("Показатель", STYLE.header),
        cell("Значение", STYLE.header),
        cell("Комментарий", STYLE.header)
      ],
      22
    );
    merge("C" + rows.length + ":F" + rows.length);
    const paramRows = [
      ["Вопросов", cell(test.questionCount || 0, STYLE.center), cell("", STYLE.text)],
      [
        "Баллы",
        cell(test.pointsText || "По правильным ответам", STYLE.text),
        cell(test.pointsNote || "", STYLE.text)
      ],
      [
        "Время на выполнение",
        cell(test.timeLimitText || "Без ограничения", STYLE.text),
        cell("", STYLE.text)
      ],
      [
        "Попыток на студента",
        cell(test.attemptsLimitText || "Без ограничения", STYLE.text),
        cell("", STYLE.text)
      ]
    ];
    paramRows.forEach((item) => {
      addRow([cell(item[0], STYLE.label)].concat(item.slice(1)), 20);
      merge("C" + rows.length + ":F" + rows.length);
    });
    addRow([]);

    // Распределение результатов.
    addSection("Распределение результатов");
    const distributionHeaderRow = addRow(
      [
        cell("Уровень", STYLE.header),
        cell("Диапазон", STYLE.header),
        cell("Прохождений", STYLE.headerCenter),
        cell("Доля", STYLE.headerCenter),
        cell("Диаграмма", STYLE.header)
      ],
      24
    );
    const distributionStartRow = distributionHeaderRow + 1;
    distribution.forEach((band, index) => {
      const percent = band.percent;
      const hasPercent = typeof percent === "number" && Number.isFinite(percent);
      addRow(
        [
          cell(band.label || "—", STYLE.text),
          cell(band.range || "—", STYLE.text),
          cell(band.count || 0, STYLE.center),
          hasPercent ? cell(percent, STYLE.percent) : cell("—", STYLE.center),
          hasPercent
            ? cell(unicodeBar(percent, 14), BAND_BAR_STYLES[index] || STYLE.barBlue)
            : cell("—", STYLE.mutedCenter)
        ],
        20
      );
    });
    const distributionEndRow = rows.length;
    addRow(
      [
        cell("Итого", STYLE.label),
        cell(" ", STYLE.label),
        cell(gradedValue, STYLE.center),
        gradedValue ? cell(1, STYLE.percentStrong) : cell("—", STYLE.center),
        gradedValue
          ? cell(unicodeBar(1, 14), STYLE.barBlue)
          : cell("—", STYLE.mutedCenter)
      ],
      20
    );
    addRow([]);

    // Динамика результатов — данные для линейного графика.
    addSection("Динамика результатов");
    const trendHeaderRow = addRow(
      [
        cell("Дата", STYLE.header),
        cell("Студент", STYLE.header),
        cell("Баллы", STYLE.headerCenter),
        cell("Результат, %", STYLE.headerCenter),
        cell("Уровень", STYLE.header),
        cell("График", STYLE.header)
      ],
      24
    );
    const trendStartRow = trendHeaderRow + 1;
    const cumulative = [];
    trend.forEach((point) => {
      if (typeof point.ratio === "number" && Number.isFinite(point.ratio)) {
        cumulative.push(point.ratio);
      }
      const ratioCell =
        typeof point.ratio === "number" && Number.isFinite(point.ratio)
          ? cell(point.ratio, STYLE.percent)
          : cell("—", STYLE.mutedCenter);
      addRow(
        [
          cell(point.dateText || formatReportDate(point.date), STYLE.text),
          cell(point.name || "Без имени", STYLE.text),
          cell(point.scoreText || "—", STYLE.text),
          ratioCell,
          cell(point.level || "Без оценки", STYLE.text),
          cell(sparklineText(cumulative), STYLE.spark)
        ],
        17
      );
    });
    const trendEndRow = rows.length;

    if (!trend.length) {
      addRow(
        [
          cell(
            "Нет оценённых прохождений — график появится после первых оценённых результатов.",
            STYLE.note
          )
        ],
        20
      );
      merge("A" + rows.length + ":F" + rows.length);
    }

    let chartData = null;
    if (trend.length > 0 && cumulative.length > 0) {
      chartData = {
        sheetName: "Сводка",
        distribution: {
          title: "Распределение результатов",
          name: "Прохождений",
          nameRef: cellRef("Сводка", "C", distributionHeaderRow),
          labelsRef: cellRange(
            "Сводка",
            "A",
            distributionStartRow,
            "A",
            Math.max(distributionStartRow, distributionEndRow)
          ),
          valuesRef: cellRange(
            "Сводка",
            "C",
            distributionStartRow,
            "C",
            Math.max(distributionStartRow, distributionEndRow)
          ),
          labels: distribution.map((band) => band.label || "—"),
          values: distribution.map((band) => Number(band.count) || 0),
          colors: distribution.map((band, index) =>
            normalizeChartColor(band.color, index)
          )
        },
        trend: {
          title: "Динамика результатов",
          name: "Результат, %",
          nameRef: cellRef("Сводка", "D", trendHeaderRow),
          categoriesRef: cellRange("Сводка", "A", trendStartRow, "A", trendEndRow),
          valuesRef: cellRange("Сводка", "D", trendStartRow, "D", trendEndRow),
          categories: trend.map(
            (point) => point.dateText || formatReportDate(point.date)
          ),
          values: trend.map((point) =>
            typeof point.ratio === "number" && Number.isFinite(point.ratio)
              ? point.ratio
              : 0
          )
        }
      };
    }

    return {
      name: "Сводка",
      rows,
      cols: [
        { min: 1, max: 1, width: 26 },
        { min: 2, max: 2, width: 22 },
        { min: 3, max: 3, width: 16 },
        { min: 4, max: 4, width: 16 },
        { min: 5, max: 5, width: 24 },
        { min: 6, max: 6, width: 34 },
        { min: 7, max: 7, width: 3 }
      ],
      freeze: null,
      filter: null,
      merges,
      drawing: Boolean(chartData),
      showGridLines: false,
      chartData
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
        [
          cell(header[0], STYLE.header),
          cell(header[1], STYLE.headerCenter),
          cell(header[2], STYLE.headerCenter),
          cell(header[3], STYLE.headerCenter),
          cell(header[4], STYLE.headerCenter),
          cell(header[5], STYLE.header),
          cell(header[6], STYLE.headerCenter),
          cell(header[7], STYLE.header)
        ],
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
          cell(student.name || "Без имени", STYLE.text),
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

    const summaryLastRow = rows.length;
    const merges = [];
    const answerCols = 6; // H:M — широкая ячейка с ответами

    students.forEach((student) => {
      const details = Array.isArray(student.details) ? student.details : [];
      rows.push(row([]));

      rows.push(
        row(
          [cell("Студент: " + (student.name || "Без имени"), STYLE.blockHeading)],
          24
        )
      );
      const headingRow = rows.length;
      merges.push("A" + headingRow + ":H" + headingRow);

      const lastResult = student.lastText || "—";
      const lastPercent =
        student.lastRatio !== null && student.lastRatio !== undefined
          ? " (" + (student.lastPercentText || "") + ")"
          : "";
      const metaText =
        "Попыток: " +
        (student.attempts || 0) +
        " · С оценкой: " +
        (student.graded || 0) +
        " · Средний балл: " +
        (student.averageText || "—") +
        " · Лучший результат: " +
        (student.bestText || "—") +
        " · Последний результат: " +
        lastResult +
        lastPercent +
        " · Последняя дата: " +
        (student.lastDateText || "—");
      rows.push(row([cell(metaText, STYLE.studentMeta)], 22));
      const metaRow = rows.length;
      merges.push("A" + metaRow + ":H" + metaRow);

      rows.push(
        row(
          [
            cell("Попытка", STYLE.header),
            cell("Дата", STYLE.header),
            cell("Результат", STYLE.header),
            cell("Баллы", STYLE.headerCenter),
            cell("Максимум", STYLE.headerCenter),
            cell("Процент", STYLE.headerCenter),
            cell("Уровень", STYLE.header),
            cell("Ответы", STYLE.header)
          ],
          26
        )
      );

      if (!details.length) {
        rows.push(row([cell("Нет подробных данных о попытках.", STYLE.note)], 20));
        const emptyRow = rows.length;
        merges.push("A" + emptyRow + ":H" + emptyRow);
        return;
      }

      details.forEach((detail) => {
        const answersText = buildAnswerLines(detail.answers);
        const height = estimateAnswersHeight(detail.answers, 72);
        const rowNumber = rows.length + 1;
        rows.push(
          row(
            [
              cell("Попытка " + detail.number, STYLE.text),
              cell(detail.dateText || "—", STYLE.text),
              cell(detail.scoreText || "—", STYLE.text),
              cell(Number.isFinite(detail.score) ? detail.score : 0, STYLE.center),
              cell(Number.isFinite(detail.total) ? detail.total : 0, STYLE.center),
              detail.ratio === null || detail.ratio === undefined
                ? cell("—", STYLE.mutedCenter)
                : cell(detail.ratio, STYLE.percent),
              cell(detail.level || "Без оценки", STYLE.text),
              cell(answersText, STYLE.text)
            ],
            height
          )
        );
        merges.push(
          "H" + rowNumber + ":" + columnName(7 + answerCols - 1) + rowNumber
        );
      });
    });

    return {
      name: "По студентам",
      rows,
      cols: [
        { min: 1, max: 1, width: 28 },
        { min: 2, max: 2, width: 18 },
        { min: 3, max: 3, width: 16 },
        { min: 4, max: 4, width: 14 },
        { min: 5, max: 5, width: 16 },
        { min: 6, max: 6, width: 22 },
        { min: 7, max: 7, width: 17 },
        { min: 8, max: 8, width: 20 },
        { min: 9, max: 13, width: 12 }
      ],
      freeze: "A2",
      filter: "A1:H" + summaryLastRow,
      merges
    };
  }

  function buildAttemptsSheet(report) {
    const questions = Array.isArray(report.questions) ? report.questions : [];
    const baseHeader = [
      cell("№", STYLE.headerCenter),
      cell("Студент", STYLE.header),
      cell("Результат", STYLE.header),
      cell("Баллы", STYLE.headerCenter),
      cell("Максимум", STYLE.headerCenter),
      cell("Процент", STYLE.headerCenter),
      cell("Уровень", STYLE.header),
      cell("Дата", STYLE.header)
    ];
    const questionHeaders = questions.map((question) => {
      const number = question.number != null ? question.number : question.index + 1;
      return cell(
        "Вопрос " + number + ". " + (question.text || ""),
        STYLE.header
      );
    });
    const headerCells = baseHeader.concat(questionHeaders);
    const rows = [row(headerCells, questions.length ? 46 : 26)];

    const attempts = Array.isArray(report.attempts) ? report.attempts : [];
    attempts.forEach((attempt, index) => {
      const answers = Array.isArray(attempt.answers) ? attempt.answers : [];
      const formatted = answers.map((answer) => formatAnswerCell(answer));
      const answerCells = formatted.map((item) => {
        return cell(item.text, STYLE[item.tone] || STYLE.text);
      });

      let maxLines = 1;
      formatted.forEach((item) => {
        maxLines = Math.max(maxLines, estimateLines(item.text, 34));
      });
      const height = Math.min(150, Math.max(20, maxLines * 14 + 6));
      const ratioCell =
        attempt.ratio === null || attempt.ratio === undefined
          ? cell("—", STYLE.mutedCenter)
          : cell(attempt.ratio, STYLE.percent);
      const dateSerial = excelDate(attempt.date);
      const dateCell =
        dateSerial === null ? cell("—", STYLE.mutedCenter) : cell(dateSerial, STYLE.date);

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
      { min: 3, max: 3, width: 22 },
      { min: 4, max: 5, width: 10 },
      { min: 6, max: 6, width: 10 },
      { min: 7, max: 7, width: 21 },
      { min: 8, max: 8, width: 19 }
    ];
    questions.forEach((_, index) => {
      cols.push({ min: 9 + index, max: 9 + index, width: 38 });
    });

    const lastCol = columnName(headerCells.length - 1);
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

  function buildContentTypes(sheetCount, hasCharts) {
    let overrides = "";
    for (let index = 0; index < sheetCount; index += 1) {
      overrides +=
        '<Override PartName="/xl/worksheets/sheet' +
        (index + 1) +
        '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
    }
    if (hasCharts) {
      overrides +=
        '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' +
        '<Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>' +
        '<Override PartName="/xl/charts/chart2.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>';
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
    const summary = buildSummarySheet(report);
    const sheets = [summary, buildStudentsSheet(report), buildAttemptsSheet(report)];
    const hasCharts = Boolean(summary.chartData);
    const files = [
      { name: "[Content_Types].xml", data: buildContentTypes(sheets.length, hasCharts) },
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

    if (hasCharts) {
      files.push({
        name: "xl/worksheets/_rels/sheet1.xml.rels",
        data: buildSheetRelsXml()
      });
      files.push({ name: "xl/drawings/drawing1.xml", data: buildDrawingXml() });
      files.push({
        name: "xl/drawings/_rels/drawing1.xml.rels",
        data: buildDrawingRelsXml()
      });
      files.push({
        name: "xl/charts/chart1.xml",
        data: buildDoughnutChartXml(summary.chartData.distribution)
      });
      files.push({
        name: "xl/charts/chart2.xml",
        data: buildLineChartXml(summary.chartData.trend)
      });
    }

    return createZip(files, new Date(report.generatedAt || Date.now()));
  }


  // ---------- Google Таблицы: общая модель строк, TSV и HTML ----------
  //
  // Оба формата (text/plain и text/html) собираются из одной модели, поэтому
  // содержание отчёта в Google Таблицах совпадает с Excel и PDF. HTML несёт
  // оформление (цвета, рамки, ✓/✗) и текстовые диаграммы, которые переносятся
  // в ячейки вместе с данными.

  const SHEETS_BASE =
    "border:1px solid #d9dee8;padding:4px 6px;vertical-align:top;" +
    "font-family:Calibri,Arial,sans-serif;font-size:11px;color:#1a1a1a;";

  const SHEETS_CSS = {
    kicker:
      "padding:2px 4px;color:#4262ff;font-size:10px;font-weight:bold;letter-spacing:0.04em;font-family:Calibri,Arial,sans-serif;",
    title:
      "padding:2px 4px;color:#1a1a1a;font-size:16px;font-weight:bold;font-family:Calibri,Arial,sans-serif;",
    muted:
      "padding:2px 4px;color:#6b7280;font-size:10px;font-family:Calibri,Arial,sans-serif;",
    section:
      "border:1px solid #d9dee8;background-color:#f3f5fa;padding:6px 8px;color:#1a1a1a;font-size:12px;font-weight:bold;font-family:Calibri,Arial,sans-serif;",
    header:
      SHEETS_BASE +
      "background-color:#4262ff;color:#ffffff;font-weight:bold;vertical-align:middle;",
    headerCenter:
      SHEETS_BASE +
      "background-color:#4262ff;color:#ffffff;font-weight:bold;text-align:center;vertical-align:middle;",
    text: SHEETS_BASE,
    center: SHEETS_BASE + "text-align:center;",
    centerBold: SHEETS_BASE + "text-align:center;font-weight:bold;",
    percent: SHEETS_BASE + "text-align:center;",
    label: SHEETS_BASE + "background-color:#f3f5fa;font-weight:bold;",
    boldCell: SHEETS_BASE + "font-weight:bold;",
    correct:
      SHEETS_BASE +
      "background-color:#e8f6ee;color:#1f7a4d;font-weight:bold;",
    wrong:
      SHEETS_BASE +
      "background-color:#fdecec;color:#b42318;font-weight:bold;",
    mutedCenter: SHEETS_BASE + "color:#6b7280;text-align:center;",
    blockHeading:
      "border:1px solid #d9dee8;background-color:#eef2ff;padding:6px 8px;color:#1a1a1a;font-size:12px;font-weight:bold;font-family:Calibri,Arial,sans-serif;",
    studentMeta:
      "border:1px solid #d9dee8;background-color:#f3f5fa;padding:4px 6px;color:#6b7280;font-size:10px;font-family:Calibri,Arial,sans-serif;",
    note: SHEETS_BASE + "color:#6b7280;",
    barGreen: SHEETS_BASE + "color:#2f9e69;font-weight:bold;",
    barBlue: SHEETS_BASE + "color:#4262ff;font-weight:bold;",
    barAmber: SHEETS_BASE + "color:#e0a11b;font-weight:bold;",
    barRed: SHEETS_BASE + "color:#dc5d5d;font-weight:bold;",
    spark:
      SHEETS_BASE +
      "color:#4262ff;letter-spacing:1px;white-space:nowrap;"
  };

  const BAND_SHEET_STYLES = ["barGreen", "barBlue", "barAmber", "barRed"];

  function scell(text, style, colspan) {
    return {
      text: text == null ? "" : String(text),
      style: style || "text",
      colspan: Math.max(1, colspan || 1)
    };
  }

  function buildSheetsLayout(report) {
    const summary = report.summary || {};
    const test = report.test || {};
    const distribution = Array.isArray(report.distribution) ? report.distribution : [];
    const trend = Array.isArray(report.trend) ? report.trend : [];
    const students = Array.isArray(report.students) ? report.students : [];
    const attempts = Array.isArray(report.attempts) ? report.attempts : [];
    const questions = Array.isArray(report.questions) ? report.questions : [];
    const colCount = Math.max(8, 8 + questions.length);
    const rows = [];

    const add = (cells) => rows.push({ cells });
    const blank = () => rows.push({ blank: true });
    const span = (text, style, count) => scell(text, style, count || colCount);
    const section = (title) => add([span(title, "section")]);

    // Шапка отчёта.
    add([span("Miroz · Отчёт по тесту", "kicker")]);
    add([span(test.title || "Без названия", "title")]);
    add([
      span(
        "Сформирован: " +
          formatReportDate(report.generatedAt || Date.now()) +
          " · Прохождений: " +
          (summary.attempts || 0) +
          " · Студентов: " +
          (summary.students || 0),
        "muted"
      )
    ]);
    blank();

    // Основные показатели.
    section("Основные показатели");
    add([
      scell("Показатель", "header", 2),
      scell("Значение", "headerCenter", 2),
      scell("Комментарий", "header", colCount - 4)
    ]);
    [
      [
        "Прохождений",
        summary.attempts || 0,
        "с оценкой: " + (summary.graded || 0)
      ],
      [
        "Студентов",
        summary.students || 0,
        "с несколькими попытками: " + (summary.repeatStudents || 0)
      ],
      [
        "Средний балл",
        summary.average === null || summary.average === undefined
          ? "—"
          : summary.averageText || "—",
        summary.averageRaw || "нет оценённых прохождений"
      ],
      [
        "Лучший результат",
        summary.best === null || summary.best === undefined
          ? "—"
          : summary.bestText || "—",
        summary.bestSub || "нет оценённых прохождений"
      ]
    ].forEach((item) => {
      add([
        scell(item[0], "label", 2),
        scell(item[1], "centerBold", 2),
        scell(item[2], "text", colCount - 4)
      ]);
    });
    blank();

    // Параметры теста.
    section("Параметры теста");
    add([
      scell("Показатель", "header", 2),
      scell("Значение", "header", 2),
      scell("Комментарий", "header", colCount - 4)
    ]);
    [
      ["Вопросов", String(test.questionCount || 0), ""],
      [
        "Баллы",
        test.pointsText || "По правильным ответам",
        test.pointsNote || ""
      ],
      [
        "Время на выполнение",
        test.timeLimitText || "Без ограничения",
        ""
      ],
      [
        "Попыток на студента",
        test.attemptsLimitText || "Без ограничения",
        ""
      ]
    ].forEach((item) => {
      add([
        scell(item[0], "label", 2),
        scell(item[1], "text", 2),
        scell(item[2], "text", colCount - 4)
      ]);
    });
    blank();

    // Распределение результатов с текстовой диаграммой.
    section("Распределение результатов");
    const diagramSpan = colCount - 6;
    add([
      scell("Уровень", "header", 2),
      scell("Диапазон", "header", 2),
      scell("Прохождений", "headerCenter", 1),
      scell("Доля", "headerCenter", 1),
      scell("Диаграмма", "header", diagramSpan)
    ]);
    distribution.forEach((band, index) => {
      const percent = band.percent;
      const hasPercent = typeof percent === "number" && Number.isFinite(percent);
      add([
        scell(band.label || "—", "text", 2),
        scell(band.range || "—", "text", 2),
        scell(band.count || 0, "center", 1),
        scell(hasPercent ? band.percentText || "—" : "—", "center", 1),
        scell(
          hasPercent ? unicodeBar(percent, 14) : "—",
          hasPercent ? BAND_SHEET_STYLES[index] || "barBlue" : "mutedCenter",
          diagramSpan
        )
      ]);
    });
    const gradedCount = summary.graded || 0;
    add([
      scell("Итого", "label", 2),
      scell(" ", "label", 2),
      scell(gradedCount, "center", 1),
      scell(gradedCount ? "100%" : "—", "centerBold", 1),
      scell(
        gradedCount ? unicodeBar(1, 14) : "—",
        gradedCount ? "barBlue" : "mutedCenter",
        diagramSpan
      )
    ]);
    blank();

    // Динамика результатов со спарклайном.
    section("Динамика результатов");
    const sparkSpan = colCount - 7;
    add([
      scell("Дата", "header", 2),
      scell("Студент", "header", 2),
      scell("Баллы", "headerCenter", 1),
      scell("Результат, %", "headerCenter", 1),
      scell("Уровень", "header", 1),
      scell("График", "header", sparkSpan)
    ]);
    const cumulative = [];
    trend.forEach((point) => {
      if (typeof point.ratio === "number" && Number.isFinite(point.ratio)) {
        cumulative.push(point.ratio);
      }
      add([
        scell(point.dateText || formatReportDate(point.date), "text", 2),
        scell(point.name || "Без имени", "text", 2),
        scell(point.scoreText || "—", "center", 1),
        scell(point.percentText || "—", "center", 1),
        scell(point.level || "Без оценки", "text", 1),
        scell(sparklineText(cumulative), "spark", sparkSpan)
      ]);
    });
    if (!trend.length) {
      add([
        span(
          "Нет оценённых прохождений — график появится после первых оценённых результатов.",
          "note"
        )
      ]);
    }
    blank();

    // Сводка по студентам.
    section("По студентам");
    const dateSummarySpan = Math.max(1, colCount - 7);
    add([
      scell("Студент", "header", 2),
      scell("Попыток", "headerCenter", 1),
      scell("С оценкой", "headerCenter", 1),
      scell("Средний балл", "headerCenter", 1),
      scell("Лучший результат", "headerCenter", 1),
      scell("Последний результат", "header", 1),
      scell("Последняя дата", "header", dateSummarySpan)
    ]);
    students.forEach((student) => {
      const lastPercent =
        student.lastRatio !== null && student.lastRatio !== undefined
          ? " · " + (student.lastPercentText || "")
          : "";
      add([
        scell(student.name || "Без имени", "boldCell", 2),
        scell(student.attempts || 0, "center", 1),
        scell(student.graded || 0, "center", 1),
        scell(student.averageText || "—", "centerBold", 1),
        scell(student.bestText || "—", "centerBold", 1),
        scell((student.lastText || "—") + lastPercent, "text", 1),
        scell(student.lastDateText || "—", "text", dateSummarySpan)
      ]);
    });
    blank();

    // Подробный отчёт по каждому студенту.
    const answerSpan = Math.max(1, colCount - 7);
    students.forEach((student) => {
      const details = Array.isArray(student.details) ? student.details : [];

      add([span("Студент: " + (student.name || "Без имени"), "blockHeading")]);
      const lastResult = student.lastText || "—";
      const lastPercent =
        student.lastRatio !== null && student.lastRatio !== undefined
          ? " (" + (student.lastPercentText || "") + ")"
          : "";
      add([
        span(
          "Попыток: " +
            (student.attempts || 0) +
            " · С оценкой: " +
            (student.graded || 0) +
            " · Средний балл: " +
            (student.averageText || "—") +
            " · Лучший результат: " +
            (student.bestText || "—") +
            " · Последний результат: " +
            lastResult +
            lastPercent +
            " · Последняя дата: " +
            (student.lastDateText || "—"),
          "studentMeta"
        )
      ]);

      add([
        scell("Попытка", "header", 1),
        scell("Дата", "header", 1),
        scell("Результат", "header", 1),
        scell("Баллы", "headerCenter", 1),
        scell("Максимум", "headerCenter", 1),
        scell("Процент", "headerCenter", 1),
        scell("Уровень", "header", 1),
        scell("Ответы", "header", answerSpan)
      ]);

      if (!details.length) {
        add([span("Нет подробных данных о попытках.", "note")]);
      } else {
        details.forEach((detail) => {
          add([
            scell("Попытка " + detail.number, "text", 1),
            scell(detail.dateText || "—", "text", 1),
            scell(detail.scoreText || "—", "text", 1),
            scell(Number.isFinite(detail.score) ? detail.score : 0, "center", 1),
            scell(Number.isFinite(detail.total) ? detail.total : 0, "center", 1),
            scell(detail.percentText || "—", "center", 1),
            scell(detail.level || "Без оценки", "text", 1),
            scell(buildAnswerLines(detail.answers), "text", answerSpan)
          ]);
        });
      }
      blank();
    });

    // Все прохождения с ответами на все вопросы.
    section("Все прохождения");
    add(
      [
        scell("№", "headerCenter", 1),
        scell("Студент", "header", 1),
        scell("Результат", "header", 1),
        scell("Баллы", "headerCenter", 1),
        scell("Максимум", "headerCenter", 1),
        scell("Процент", "headerCenter", 1),
        scell("Уровень", "header", 1),
        scell("Дата", "header", 1)
      ].concat(
        questions.map((question) => {
          const number =
            question.number != null ? question.number : question.index + 1;
          return scell("Вопрос " + number + ". " + (question.text || ""), "header", 1);
        })
      )
    );
    attempts.forEach((attempt, index) => {
      const answers = Array.isArray(attempt.answers) ? attempt.answers : [];
      add(
        [
          scell(index + 1, "center", 1),
          scell(attempt.name || "Без имени", "text", 1),
          scell(attempt.scoreText || "—", "text", 1),
          scell(Number.isFinite(attempt.score) ? attempt.score : 0, "center", 1),
          scell(Number.isFinite(attempt.total) ? attempt.total : 0, "center", 1),
          scell(attempt.percentText || "—", "center", 1),
          scell(attempt.level || "Без оценки", "text", 1),
          scell(attempt.dateText || "—", "text", 1)
        ].concat(
          answers.map((answer) => {
            const formatted = formatAnswerCell(answer);
            return scell(formatted.text, formatted.tone, 1);
          })
        )
      );
    });

    return { rows, colCount };
  }

  function tsvCell(value) {
    return String(value == null ? "" : value)
      .replace(/\r\n?/g, "\n")
      .replace(/\t/g, " ")
      .replace(/\n/g, " | ")
      .trim();
  }

  function buildTsv(report) {
    const layout = buildSheetsLayout(report);
    return layout.rows
      .map((item) => {
        if (item.blank) return "";
        const cells = [];
        (item.cells || []).forEach((entry) => {
          const count = Math.max(1, entry.colspan || 1);
          cells.push(tsvCell(entry.text));
          for (let index = 1; index < count; index += 1) cells.push("");
        });
        while (cells.length && cells[cells.length - 1] === "") cells.pop();
        return cells.join("\t");
      })
      .join("\n");
  }

  function buildGoogleHtml(report) {
    const layout = buildSheetsLayout(report);
    const tableStyle =
      "border-collapse:collapse;font-family:Calibri,Arial,sans-serif;" +
      "font-size:11px;color:#1a1a1a;";

    const rowsHtml = layout.rows
      .map((item) => {
        if (item.blank) {
          return (
            '<tr><td style="border:none;padding:2px;font-size:4px;' +
            'font-family:Calibri,Arial,sans-serif;">&nbsp;</td></tr>'
          );
        }
        const cells = (item.cells || [])
          .map((entry) => {
            const css = SHEETS_CSS[entry.style] || SHEETS_CSS.text;
            const colspan =
              entry.colspan && entry.colspan > 1
                ? ' colspan="' + entry.colspan + '"'
                : "";
            const content =
              entry.text === ""
                ? "&nbsp;"
                : escapeHtml(entry.text).replace(/\r\n?|\n/g, "<br>");
            return '<td' + colspan + ' style="' + css + '">' + content + "</td>";
          })
          .join("");
        return "<tr>" + cells + "</tr>";
      })
      .join("");

    return (
      '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>' +
      '<table cellspacing="0" cellpadding="0" style="' +
      tableStyle +
      '">' +
      rowsHtml +
      "</table></body></html>"
    );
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

    return Promise.resolve(clipboardPromise)
      .then(function () {
        return true;
      })
      .catch(function () {
        return copyTextFallback(text);
      });
  }

  // Копирование сразу в двух форматах: text/html (оформление и диаграммы)
  // и text/plain (TSV на случай, если HTML не поддерживается).
  function copyRich(html, text) {
    // 1. Синхронный путь через событие copy: работает внутри жеста
    // пользователя до перехода по ссылке и не зависит от разрешений.
    // Временное выделение нужно, чтобы execCommand("copy") сработал
    // одинаково во всех браузерах; данные всё равно подменяет обработчик.
    let handled = false;
    const onCopy = function (event) {
      if (!event.clipboardData) return;
      try {
        event.clipboardData.setData("text/html", html);
        event.clipboardData.setData("text/plain", text);
        event.preventDefault();
        handled = true;
      } catch (error) {
        handled = false;
      }
    };

    let execResult = false;
    let area = null;
    const active = document.activeElement;
    try {
      area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.setAttribute("aria-hidden", "true");
      area.tabIndex = -1;
      area.style.position = "fixed";
      area.style.top = "-1000px";
      area.style.left = "-1000px";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.focus({ preventScroll: true });
      area.select();
      area.setSelectionRange(0, area.value.length);
      document.addEventListener("copy", onCopy, true);
      execResult = document.execCommand("copy");
    } catch (error) {
      execResult = false;
    } finally {
      document.removeEventListener("copy", onCopy, true);
      if (area && area.parentNode) area.parentNode.removeChild(area);
      if (active && typeof active.focus === "function") {
        try {
          active.focus({ preventScroll: true });
        } catch (error) {
          /* фокус вернём по возможности */
        }
      }
    }
    if (execResult && handled) return Promise.resolve(true);

    // 2. Асинхронный Clipboard API с ClipboardItem.
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === "function" &&
        typeof Blob !== "undefined" &&
        typeof ClipboardItem !== "undefined"
      ) {
        const item = new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([text], { type: "text/plain" })
        });
        return navigator.clipboard
          .write([item])
          .then(function () {
            return true;
          })
          .catch(function () {
            return copyText(text);
          });
      }
    } catch (error) {
      /* переходим к текстовому копированию */
    }

    return copyText(text);
  }

  function copyReport(report) {
    const html = buildGoogleHtml(report);
    const text = buildTsv(report);
    return copyRich(html, text);
  }

  window.AnalyticsExport = {
    buildXlsx,
    buildTsv,
    buildGoogleHtml,
    downloadExcel,
    copyReport,
    copyText,
    makeFileName,
    formatReportDate
  };
})();
