/**
 * The OFFLINE grader shipped inside exported player.html. Vanilla JS, no
 * dependencies, evaluated in the learner's browser (or in Vitest for the
 * parity suite). It MUST stay semantically identical to
 * `src/modules/runtime/grading.ts` — tests/unit/export-grader.test.ts runs
 * the same cases through both and fails on any divergence.
 *
 * Exposes a `QFGrader` global: { grade(content, answer, points), normalizeText }.
 */
export const OFFLINE_GRADER_JS = String.raw`
var QFGrader = (function () {
  "use strict";

  function normalizeText(input, caseSensitive) {
    var collapsed = input.normalize("NFKC").trim().replace(/\s+/g, " ");
    return caseSensitive ? collapsed : collapsed.toLowerCase();
  }

  function revealFor(content) {
    switch (content.kind) {
      case "MCQ_SINGLE":
        return { kind: "MCQ_SINGLE", correctOptionId: content.correctOptionId };
      case "MCQ_MULTI":
        return { kind: "MCQ_MULTI", correctOptionIds: content.correctOptionIds };
      case "TRUE_FALSE":
        return { kind: "TRUE_FALSE", correctValue: content.correctValue };
      case "NUMERIC":
        return {
          kind: "NUMERIC",
          correctValue: content.correctValue,
          tolerance: content.tolerance,
          toleranceType: content.toleranceType,
          unitLabel: content.unitLabel,
        };
      case "SHORT_TEXT":
        return { kind: "SHORT_TEXT", acceptedAnswers: content.acceptedAnswers };
      case "ORDERING":
        return { kind: "ORDERING", correctOrder: content.items };
      case "MATCHING":
        return {
          kind: "MATCHING",
          correctMatches: content.pairs.map(function (pair) {
            return { leftId: pair.leftId, rightId: pair.rightId };
          }),
        };
    }
    throw new Error("Unknown question kind: " + content.kind);
  }

  function outcome(correctness, points, reveal) {
    var clamped = Math.min(1, Math.max(0, correctness));
    return {
      valid: true,
      isCorrect: clamped === 1,
      correctness: clamped,
      pointsAwarded: Math.round(points * clamped),
      reveal: reveal,
    };
  }

  function invalid(reason) {
    return { valid: false, reason: reason };
  }

  function gradeMcqSingle(content, answer, points) {
    var known = content.options.some(function (o) {
      return o.id === answer.selectedOptionId;
    });
    if (!known) {
      return invalid("Unknown option");
    }
    return outcome(
      answer.selectedOptionId === content.correctOptionId ? 1 : 0,
      points,
      revealFor(content),
    );
  }

  function gradeMcqMulti(content, answer, points) {
    // The live answer schema requires at least one selection.
    if (answer.selectedOptionIds.length === 0) {
      return invalid("Malformed answer for this question type");
    }
    var optionIds = {};
    content.options.forEach(function (o) {
      optionIds[o.id] = true;
    });
    var seen = {};
    for (var i = 0; i < answer.selectedOptionIds.length; i += 1) {
      var id = answer.selectedOptionIds[i];
      if (seen[id]) {
        return invalid("Duplicate selections");
      }
      seen[id] = true;
      if (!optionIds[id]) {
        return invalid("Unknown option");
      }
    }
    var correct = {};
    content.correctOptionIds.forEach(function (id) {
      correct[id] = true;
    });
    var hits = answer.selectedOptionIds.filter(function (id) {
      return correct[id];
    }).length;
    var misses = answer.selectedOptionIds.length - hits;

    var reveal = revealFor(content);
    if (!content.partialCredit) {
      var exact = hits === content.correctOptionIds.length && misses === 0;
      return outcome(exact ? 1 : 0, points, reveal);
    }
    return outcome((hits - misses) / content.correctOptionIds.length, points, reveal);
  }

  function gradeTrueFalse(content, answer, points) {
    return outcome(
      answer.value === content.correctValue ? 1 : 0,
      points,
      revealFor(content),
    );
  }

  function gradeNumeric(content, answer, points) {
    var allowed =
      content.toleranceType === "percent"
        ? Math.abs(content.correctValue) * (content.tolerance / 100)
        : content.tolerance;
    var within = Math.abs(answer.value - content.correctValue) <= allowed;
    return outcome(within ? 1 : 0, points, revealFor(content));
  }

  function gradeShortText(content, answer, points) {
    var normalizedInput = normalizeText(answer.text, content.caseSensitive);
    var accepted = content.acceptedAnswers.some(function (candidate) {
      return normalizeText(candidate, content.caseSensitive) === normalizedInput;
    });
    return outcome(accepted ? 1 : 0, points, revealFor(content));
  }

  function gradeOrdering(content, answer, points) {
    var itemIds = content.items.map(function (item) {
      return item.id;
    });
    var unique = {};
    answer.orderedIds.forEach(function (id) {
      unique[id] = true;
    });
    var allKnown = answer.orderedIds.every(function (id) {
      return itemIds.indexOf(id) !== -1;
    });
    if (
      answer.orderedIds.length !== itemIds.length ||
      Object.keys(unique).length !== answer.orderedIds.length ||
      !allKnown
    ) {
      return invalid("Answer must order every item exactly once");
    }
    var exact = answer.orderedIds.every(function (id, index) {
      return id === itemIds[index];
    });
    return outcome(exact ? 1 : 0, points, revealFor(content));
  }

  function gradeMatching(content, answer, points) {
    var leftIds = content.pairs.map(function (pair) {
      return pair.leftId;
    });
    var rightIds = {};
    content.pairs.forEach(function (pair) {
      rightIds[pair.rightId] = true;
    });
    var entries = Object.keys(answer.matches).map(function (key) {
      return [key, answer.matches[key]];
    });

    if (entries.length !== leftIds.length) {
      return invalid("Every item must be matched");
    }
    var usedRights = {};
    for (var i = 0; i < entries.length; i += 1) {
      var leftId = entries[i][0];
      var rightId = entries[i][1];
      if (leftIds.indexOf(leftId) === -1 || !rightIds[rightId]) {
        return invalid("Unknown item in matches");
      }
      if (usedRights[rightId]) {
        return invalid("Each match target can be used only once");
      }
      usedRights[rightId] = true;
    }

    var correctCount = content.pairs.filter(function (pair) {
      return answer.matches[pair.leftId] === pair.rightId;
    }).length;

    var reveal = revealFor(content);
    if (!content.partialCredit) {
      return outcome(correctCount === content.pairs.length ? 1 : 0, points, reveal);
    }
    return outcome(correctCount / content.pairs.length, points, reveal);
  }

  function grade(content, answer, points) {
    switch (content.kind) {
      case "MCQ_SINGLE":
        return gradeMcqSingle(content, answer, points);
      case "MCQ_MULTI":
        return gradeMcqMulti(content, answer, points);
      case "TRUE_FALSE":
        return gradeTrueFalse(content, answer, points);
      case "NUMERIC":
        return gradeNumeric(content, answer, points);
      case "SHORT_TEXT":
        return gradeShortText(content, answer, points);
      case "ORDERING":
        return gradeOrdering(content, answer, points);
      case "MATCHING":
        return gradeMatching(content, answer, points);
      default:
        return invalid("Unknown question type");
    }
  }

  return { grade: grade, normalizeText: normalizeText };
})();
`;
