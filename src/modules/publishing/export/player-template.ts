import type { QuestionContent } from "@/modules/questions/content-schemas";
import { OFFLINE_GRADER_JS } from "@/modules/publishing/export/grader-js";

/**
 * Self-contained offline player. One HTML file, zero network requests:
 * styles inline, images as data URIs, grading via the embedded QFGrader
 * (parity-tested against the live server grader). Progress persists in
 * localStorage. Rendering is DOM-built with textContent — no innerHTML for
 * content strings.
 *
 * NOTE: the answer key ships inside this file — that is inherent to offline
 * grading and called out in the package README.
 */

export interface ExportQuestion {
  nodeId: string;
  type: string;
  stem: string;
  explanation: string;
  hint: string;
  points: number;
  imageDataUri: string | null;
  imageAlt: string;
  content: QuestionContent;
}

export interface ExportQuest {
  title: string;
  description: string;
  questions: ExportQuestion[];
}

export interface ExportChapter {
  title: string;
  quests: ExportQuest[];
}

export interface ExportPlayerInput {
  slug: string;
  versionNumber: number;
  title: string;
  description: string;
  subject: string;
  audience: string;
  xpLabel: string;
  completionMessage: string;
  accentColor: string;
  accentText: string;
  showPoints: boolean;
  chapters: ExportChapter[];
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Embed JSON inside a <script> without </script> breakout. */
function embedJson(value: unknown): string {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

export function buildPlayerHtml(input: ExportPlayerInput): string {
  const totalQuestions = input.chapters
    .flatMap((c) => c.quests)
    .reduce((sum, quest) => sum + quest.questions.length, 0);
  const maxPoints = input.chapters
    .flatMap((c) => c.quests)
    .flatMap((q) => q.questions)
    .reduce((sum, question) => sum + question.points, 0);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(input.title)}</title>
<style>
  :root { --accent: ${input.accentColor}; --accent-text: ${input.accentText}; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background: #f6f7f9; color: #16181d; line-height: 1.5; }
  header.top { position: sticky; top: 0; z-index: 5; background: #fff; border-bottom: 1px solid #e4e6eb; padding: 0.6rem 1rem; display: flex; flex-wrap: wrap; gap: 0.5rem 1rem; align-items: center; }
  header.top h1 { font-size: 1rem; margin: 0; flex: 1 1 auto; min-width: 10rem; }
  .score { font-variant-numeric: tabular-nums; font-weight: 600; }
  main { max-width: 46rem; margin: 0 auto; padding: 1.5rem 1rem 4rem; }
  .intro { background: #fff; border: 1px solid #e4e6eb; border-radius: 12px; padding: 1.25rem; margin-bottom: 1.5rem; }
  .intro p { margin: 0.4rem 0 0; }
  .meta { color: #5c6270; font-size: 0.9rem; }
  h2.chapter { font-size: 1.25rem; margin: 2rem 0 0.25rem; }
  h3.quest { font-size: 1.05rem; margin: 1.25rem 0 0.25rem; }
  .quest-desc { margin: 0 0 0.75rem; color: #5c6270; font-size: 0.92rem; }
  article.q { background: #fff; border: 1px solid #e4e6eb; border-radius: 12px; padding: 1rem 1.1rem; margin: 0.9rem 0; }
  .q-head { display: flex; justify-content: space-between; gap: 0.75rem; align-items: baseline; }
  .q-head .pts { color: #5c6270; font-size: 0.85rem; white-space: nowrap; }
  .stem { font-weight: 600; margin: 0 0 0.6rem; }
  .q img.q-image { max-width: 100%; height: auto; border-radius: 8px; margin: 0.25rem 0 0.75rem; }
  .opts { display: grid; gap: 0.4rem; margin: 0.5rem 0; }
  .opt { display: flex; gap: 0.5rem; align-items: flex-start; padding: 0.5rem 0.6rem; border: 1px solid #dcdfe5; border-radius: 8px; cursor: pointer; }
  .opt:focus-within { outline: 2px solid var(--accent); outline-offset: 1px; }
  .opt input { margin-top: 0.2rem; }
  input[type="text"], input[type="number"], select { font: inherit; padding: 0.45rem 0.6rem; border: 1px solid #c9cdd6; border-radius: 8px; max-width: 100%; }
  input:focus-visible, select:focus-visible, button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .order-list { list-style: none; margin: 0.5rem 0; padding: 0; display: grid; gap: 0.4rem; }
  .order-list li { display: flex; align-items: center; gap: 0.5rem; border: 1px solid #dcdfe5; border-radius: 8px; padding: 0.4rem 0.6rem; background: #fafbfc; }
  .order-list .txt { flex: 1; }
  .mini { font: inherit; border: 1px solid #c9cdd6; background: #fff; border-radius: 6px; padding: 0.1rem 0.5rem; cursor: pointer; }
  .mini:disabled { opacity: 0.35; cursor: default; }
  .match-row { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; align-items: center; margin: 0.35rem 0; }
  .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.75rem; align-items: center; }
  button.check { font: inherit; font-weight: 600; border: 0; border-radius: 8px; padding: 0.5rem 1rem; background: var(--accent); color: var(--accent-text); cursor: pointer; }
  button.ghost { font: inherit; border: 1px solid #c9cdd6; background: #fff; border-radius: 8px; padding: 0.45rem 0.9rem; cursor: pointer; }
  .feedback { margin-top: 0.75rem; border-radius: 8px; padding: 0.6rem 0.8rem; font-size: 0.95rem; }
  .feedback.ok { background: #e8f7ee; border: 1px solid #b5e3c6; }
  .feedback.partial { background: #fdf6e3; border: 1px solid #ecd9a0; }
  .feedback.no { background: #fdeeee; border: 1px solid #f2c6c6; }
  .feedback .expl { margin-top: 0.4rem; color: #3c4250; }
  .reveal { margin-top: 0.4rem; font-size: 0.9rem; color: #3c4250; }
  .hint { margin-top: 0.5rem; font-size: 0.9rem; color: #5c6270; }
  .done-banner { display: none; background: var(--accent); color: var(--accent-text); border-radius: 12px; padding: 1rem 1.25rem; font-weight: 700; text-align: center; margin: 1.5rem 0; }
  .done-banner.show { display: block; }
  footer { color: #8a8f9c; font-size: 0.8rem; text-align: center; padding: 2rem 1rem; }
  @media (prefers-reduced-motion: no-preference) { html { scroll-behavior: smooth; } }
</style>
</head>
<body>
<header class="top">
  <h1>${escapeHtml(input.title)}</h1>
  <span class="score" id="score" aria-live="polite"></span>
  <button type="button" class="ghost" id="reset">Start over</button>
</header>
<main>
  <section class="intro">
    <strong>${escapeHtml(input.title)}</strong>
    <p class="meta">${escapeHtml(input.subject)} · ${escapeHtml(input.audience)} · ${totalQuestions} questions${input.showPoints ? ` · ${maxPoints} ${escapeHtml(input.xpLabel)}` : ""}</p>
    ${input.description ? `<p>${escapeHtml(input.description)}</p>` : ""}
    <p class="meta">Offline practice copy — answers are checked on this device and progress is saved in this browser only.</p>
  </section>
  <div id="game"></div>
  <div class="done-banner" id="done" role="status">${escapeHtml(input.completionMessage)}</div>
</main>
<footer>Exported from QuestForge · version ${input.versionNumber}</footer>
<script>
${OFFLINE_GRADER_JS}
</script>
<script>
(function () {
  "use strict";
  var GAME = ${embedJson({
    slug: input.slug,
    versionNumber: input.versionNumber,
    xpLabel: input.xpLabel,
    showPoints: input.showPoints,
    chapters: input.chapters,
  })};

  var STORAGE_KEY = "qf-export:" + GAME.slug + ":v" + GAME.versionNumber;
  var state = load();
  var allQuestions = [];
  GAME.chapters.forEach(function (chapter) {
    chapter.quests.forEach(function (quest) {
      quest.questions.forEach(function (question) {
        allQuestions.push(question);
      });
    });
  });
  var maxPoints = allQuestions.reduce(function (sum, q) { return sum + q.points; }, 0);

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === "object") { return parsed; }
    } catch (e) { /* private mode etc. */ }
    return { results: {}, layouts: {}, revealed: {} };
  }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  function shuffled(ids) {
    var arr = ids.slice();
    for (var i = arr.length - 1; i > 0; i -= 1) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    // Avoid presenting the identity order when it would leak the answer.
    if (arr.length > 1 && arr.every(function (id, index) { return id === ids[index]; })) {
      var last = arr[arr.length - 1];
      arr[arr.length - 1] = arr[0];
      arr[0] = last;
    }
    return arr;
  }
  function layoutFor(nodeId, kind, ids, avoidIdentity) {
    var key = nodeId + ":" + kind;
    var saved = state.layouts[key];
    if (saved && saved.length === ids.length) { return saved; }
    var order = avoidIdentity ? shuffled(ids) : ids.slice();
    state.layouts[key] = order;
    save();
    return order;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) { node.className = className; }
    if (text !== undefined) { node.textContent = text; }
    return node;
  }
  function multiline(target, text) {
    var lines = String(text).split("\\n");
    lines.forEach(function (line, index) {
      if (index > 0) { target.appendChild(document.createElement("br")); }
      target.appendChild(document.createTextNode(line));
    });
  }

  // ----- per-type input builders: return { root, read() } -----

  function buildMcqSingle(question, layout) {
    var root = el("div", "opts");
    var picked = null;
    layout.forEach(function (optionId) {
      var option = question.content.options.find(function (o) { return o.id === optionId; });
      var label = el("label", "opt");
      var radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "q-" + question.nodeId;
      radio.addEventListener("change", function () { picked = option.id; });
      var span = el("span");
      multiline(span, option.text);
      label.appendChild(radio);
      label.appendChild(span);
      root.appendChild(label);
    });
    return { root: root, read: function () { return picked === null ? null : { selectedOptionId: picked }; } };
  }

  function buildMcqMulti(question, layout) {
    var root = el("div", "opts");
    var picked = {};
    layout.forEach(function (optionId) {
      var option = question.content.options.find(function (o) { return o.id === optionId; });
      var label = el("label", "opt");
      var box = document.createElement("input");
      box.type = "checkbox";
      box.addEventListener("change", function () { picked[option.id] = box.checked; });
      var span = el("span");
      multiline(span, option.text);
      label.appendChild(box);
      label.appendChild(span);
      root.appendChild(label);
    });
    return {
      root: root,
      read: function () {
        var ids = Object.keys(picked).filter(function (id) { return picked[id]; });
        return ids.length === 0 ? null : { selectedOptionIds: ids };
      },
    };
  }

  function buildTrueFalse(question) {
    var root = el("div", "opts");
    var picked = null;
    [
      { value: true, label: question.content.trueLabel || "True" },
      { value: false, label: question.content.falseLabel || "False" },
    ].forEach(function (choice) {
      var label = el("label", "opt");
      var radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "q-" + question.nodeId;
      radio.addEventListener("change", function () { picked = choice.value; });
      label.appendChild(radio);
      label.appendChild(el("span", "", choice.label));
      root.appendChild(label);
    });
    return { root: root, read: function () { return picked === null ? null : { value: picked }; } };
  }

  function buildNumeric(question) {
    var root = el("div");
    var inputEl = document.createElement("input");
    inputEl.type = "number";
    inputEl.step = "any";
    inputEl.setAttribute("aria-label", "Your answer");
    root.appendChild(inputEl);
    if (question.content.unitLabel) {
      root.appendChild(el("span", "meta", " " + question.content.unitLabel));
    }
    return {
      root: root,
      read: function () {
        if (inputEl.value.trim() === "") { return null; }
        var value = Number(inputEl.value);
        return Number.isFinite(value) ? { value: value } : null;
      },
    };
  }

  function buildShortText(question) {
    var root = el("div");
    var inputEl = document.createElement("input");
    inputEl.type = "text";
    inputEl.size = 30;
    inputEl.setAttribute("aria-label", "Your answer");
    root.appendChild(inputEl);
    return {
      root: root,
      read: function () {
        return inputEl.value.trim() === "" ? null : { text: inputEl.value };
      },
    };
  }

  function buildOrdering(question, layout) {
    var order = layout.slice();
    var root = document.createElement("ol");
    root.className = "order-list";
    function render() {
      root.textContent = "";
      order.forEach(function (itemId, index) {
        var item = question.content.items.find(function (candidate) { return candidate.id === itemId; });
        var li = document.createElement("li");
        var txt = el("span", "txt");
        multiline(txt, item.text);
        var up = el("button", "mini", "▲");
        up.type = "button";
        up.disabled = index === 0;
        up.setAttribute("aria-label", "Move \\"" + item.text + "\\" up");
        up.addEventListener("click", function () {
          order[index] = order[index - 1]; order[index - 1] = itemId; render();
        });
        var down = el("button", "mini", "▼");
        down.type = "button";
        down.disabled = index === order.length - 1;
        down.setAttribute("aria-label", "Move \\"" + item.text + "\\" down");
        down.addEventListener("click", function () {
          order[index] = order[index + 1]; order[index + 1] = itemId; render();
        });
        li.appendChild(txt);
        li.appendChild(up);
        li.appendChild(down);
        root.appendChild(li);
      });
    }
    render();
    return { root: root, read: function () { return { orderedIds: order.slice() }; } };
  }

  function buildMatching(question, rightLayout) {
    var root = el("div");
    var selects = {};
    question.content.pairs.forEach(function (pair) {
      var row = el("div", "match-row");
      var left = el("span");
      multiline(left, pair.left);
      var select = document.createElement("select");
      select.setAttribute("aria-label", "Match for " + pair.left);
      select.appendChild(new Option("Choose…", ""));
      rightLayout.forEach(function (rightId) {
        var target = question.content.pairs.find(function (candidate) { return candidate.rightId === rightId; });
        select.appendChild(new Option(target.right, target.rightId));
      });
      selects[pair.leftId] = select;
      row.appendChild(left);
      row.appendChild(select);
      root.appendChild(row);
    });
    return {
      root: root,
      read: function () {
        var matches = {};
        var complete = true;
        Object.keys(selects).forEach(function (leftId) {
          var value = selects[leftId].value;
          if (!value) { complete = false; } else { matches[leftId] = value; }
        });
        return complete ? { matches: matches } : null;
      },
    };
  }

  function buildInput(question) {
    var content = question.content;
    switch (content.kind) {
      case "MCQ_SINGLE": {
        var ids = content.options.map(function (o) { return o.id; });
        return buildMcqSingle(question, layoutFor(question.nodeId, "opts", ids, content.shuffleOptions));
      }
      case "MCQ_MULTI": {
        var multiIds = content.options.map(function (o) { return o.id; });
        return buildMcqMulti(question, layoutFor(question.nodeId, "opts", multiIds, content.shuffleOptions));
      }
      case "TRUE_FALSE": return buildTrueFalse(question);
      case "NUMERIC": return buildNumeric(question);
      case "SHORT_TEXT": return buildShortText(question);
      case "ORDERING": {
        var itemIds = content.items.map(function (item) { return item.id; });
        return buildOrdering(question, layoutFor(question.nodeId, "order", itemIds, true));
      }
      case "MATCHING": {
        var rightIds = content.pairs.map(function (pair) { return pair.rightId; });
        return buildMatching(question, layoutFor(question.nodeId, "right", rightIds, true));
      }
      default: return { root: el("p", "meta", "Unsupported question type"), read: function () { return null; } };
    }
  }

  function revealText(question) {
    var content = question.content;
    switch (content.kind) {
      case "MCQ_SINGLE": {
        var correct = content.options.find(function (o) { return o.id === content.correctOptionId; });
        return "Correct answer: " + correct.text;
      }
      case "MCQ_MULTI": {
        var texts = content.options
          .filter(function (o) { return content.correctOptionIds.indexOf(o.id) !== -1; })
          .map(function (o) { return o.text; });
        return "Correct answers: " + texts.join(" · ");
      }
      case "TRUE_FALSE":
        return "Correct answer: " + (content.correctValue ? (content.trueLabel || "True") : (content.falseLabel || "False"));
      case "NUMERIC": {
        var tolerance = content.tolerance
          ? " (±" + content.tolerance + (content.toleranceType === "percent" ? "%" : "") + ")"
          : "";
        return "Correct answer: " + content.correctValue + (content.unitLabel ? " " + content.unitLabel : "") + tolerance;
      }
      case "SHORT_TEXT":
        return "Accepted answers: " + content.acceptedAnswers.join(" · ");
      case "ORDERING":
        return "Correct order: " + content.items.map(function (item) { return item.text; }).join(" → ");
      case "MATCHING":
        return "Correct matches: " + content.pairs.map(function (pair) { return pair.left + " → " + pair.right; }).join(" · ");
      default:
        return "";
    }
  }

  function updateScore() {
    var points = 0;
    var correct = 0;
    allQuestions.forEach(function (question) {
      var result = state.results[question.nodeId];
      if (result) {
        points += result.pointsAwarded;
        if (result.isCorrect) { correct += 1; }
      }
    });
    var scoreEl = document.getElementById("score");
    scoreEl.textContent = GAME.showPoints
      ? correct + "/" + allQuestions.length + " correct · " + points + "/" + maxPoints + " " + GAME.xpLabel
      : correct + "/" + allQuestions.length + " correct";
    var done = allQuestions.every(function (question) {
      var result = state.results[question.nodeId];
      return result && (result.isCorrect || state.revealed[question.nodeId]);
    });
    document.getElementById("done").className = done ? "done-banner show" : "done-banner";
  }

  function renderQuestion(question, number) {
    var article = el("article", "q");
    var head = el("div", "q-head");
    var stem = el("p", "stem");
    stem.appendChild(document.createTextNode(number + ". "));
    multiline(stem, question.stem);
    head.appendChild(stem);
    if (GAME.showPoints) {
      head.appendChild(el("span", "pts", question.points + " " + GAME.xpLabel));
    }
    article.appendChild(head);

    if (question.imageDataUri) {
      var img = document.createElement("img");
      img.src = question.imageDataUri;
      img.alt = question.imageAlt;
      img.className = "q-image";
      article.appendChild(img);
    }

    var input = buildInput(question);
    article.appendChild(input.root);

    var actions = el("div", "actions");
    var check = el("button", "check", "Check answer");
    check.type = "button";
    actions.appendChild(check);

    if (question.hint) {
      var hintBtn = el("button", "ghost", "Show hint");
      hintBtn.type = "button";
      var hint = el("p", "hint");
      hint.hidden = true;
      multiline(hint, question.hint);
      hintBtn.addEventListener("click", function () {
        hint.hidden = false;
        hintBtn.remove();
      });
      actions.appendChild(hintBtn);
      article.appendChild(hint);
    }

    var revealBtn = el("button", "ghost", "Show answer");
    revealBtn.type = "button";
    revealBtn.hidden = true;
    actions.appendChild(revealBtn);
    article.appendChild(actions);

    var feedback = el("div", "feedback");
    feedback.hidden = true;
    feedback.setAttribute("role", "status");
    article.appendChild(feedback);

    function showFeedback(result, revealed) {
      feedback.hidden = false;
      feedback.textContent = "";
      var cls = result.isCorrect ? "ok" : result.correctness > 0 ? "partial" : "no";
      feedback.className = "feedback " + cls;
      var headline = result.isCorrect
        ? "Correct!" + (GAME.showPoints ? " +" + result.pointsAwarded + " " + GAME.xpLabel : "")
        : result.correctness > 0
          ? "Partly right — " + Math.round(result.correctness * 100) + "%" + (GAME.showPoints ? " (+" + result.pointsAwarded + " " + GAME.xpLabel + ")" : "") + ". Try again for full credit."
          : "Not quite — try again.";
      feedback.appendChild(el("strong", "", headline));
      if ((result.isCorrect || revealed) && question.explanation) {
        var expl = el("p", "expl");
        multiline(expl, question.explanation);
        feedback.appendChild(expl);
      }
      if (revealed && !result.isCorrect) {
        feedback.appendChild(el("p", "reveal", revealText(question)));
      }
      revealBtn.hidden = result.isCorrect || revealed;
    }

    check.addEventListener("click", function () {
      var answer = input.read();
      if (answer === null) {
        feedback.hidden = false;
        feedback.className = "feedback no";
        feedback.textContent = "Answer the question first.";
        return;
      }
      var result = QFGrader.grade(question.content, answer, question.points);
      if (!result.valid) {
        feedback.hidden = false;
        feedback.className = "feedback no";
        feedback.textContent = result.reason;
        return;
      }
      state.results[question.nodeId] = {
        isCorrect: result.isCorrect,
        correctness: result.correctness,
        pointsAwarded: result.pointsAwarded,
      };
      save();
      showFeedback(result, !!state.revealed[question.nodeId]);
      updateScore();
    });

    revealBtn.addEventListener("click", function () {
      state.revealed[question.nodeId] = true;
      save();
      var result = state.results[question.nodeId] || { isCorrect: false, correctness: 0, pointsAwarded: 0 };
      showFeedback(result, true);
      updateScore();
    });

    var saved = state.results[question.nodeId];
    if (saved) {
      showFeedback(saved, !!state.revealed[question.nodeId]);
    }
    return article;
  }

  function render() {
    var container = document.getElementById("game");
    container.textContent = "";
    var number = 0;
    GAME.chapters.forEach(function (chapter) {
      container.appendChild(el("h2", "chapter", chapter.title));
      chapter.quests.forEach(function (quest) {
        container.appendChild(el("h3", "quest", quest.title));
        if (quest.description) {
          var desc = el("p", "quest-desc");
          multiline(desc, quest.description);
          container.appendChild(desc);
        }
        quest.questions.forEach(function (question) {
          number += 1;
          container.appendChild(renderQuestion(question, number));
        });
      });
    });
    updateScore();
  }

  document.getElementById("reset").addEventListener("click", function () {
    if (!window.confirm("Clear your progress and start over?")) { return; }
    state = { results: {}, layouts: {}, revealed: {} };
    save();
    render();
  });

  render();
})();
</script>
</body>
</html>
`;
}
