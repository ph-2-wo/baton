export const MAX_SENTENCE_LENGTH = 90;

const CLOSERS = "」』）)】〕";
const OPENERS = "「『（(【〔";

// DIRECTIVE は語の境界まで合わせ、「eslint の設定は…」のような散文のコードコメントに当たらないようにする。
const DIRECTIVE =
  /^(eslint-(disable|enable|env)(-next-line|-line)?(?=\s|$)|eslint\s+[@\w/.-]+\s*:|globals?\s+[A-Za-z_$][\w$]*\s*(:|,|$)|exported\s+[A-Za-z_$][\w$]*(\s*,\s*[A-Za-z_$][\w$]*)*\s*(--|$)|@ts-(ignore|expect-error|nocheck|check)(?=\s|$)|prettier-ignore(?=\s|$)|(istanbul|v8|c8)\s+ignore(?=\s|$)|#(end)?region(?=\s|$))/u;
const DIRECTIVE_DESCRIPTION = /^(\S+)(.*?)(\s+--\s+)(.*)$/su;

const STARTER =
  /^(-{2,}|={2,}|─{2,}|-\s|[*+]\s|・|\d+[.)]\s|\(\d+\)|[①-⑩]|@[A-Za-z]|#{1,6}\s)/u;
const HEADING = /^(-{2,}|={2,}|─{2,})/u;
// URL_PATTERN を ASCII に限るのは、URL の直後の日本語を URL に入れずに数えるため。
const URL_PATTERN = /https?:\/\/[\x21-\x7e]+/gu;
const URL_ONLY = /^https?:\/\/[\x21-\x7e]+$/u;
const URL_TAIL = /[.,;:!?)\]}>'"`]+$/u;
const SEPARATOR = /^[-=─━*#~_\s]{3,}$/u;
const FENCE = /^```/u;

function sentenceLength(text) {
  const withoutUrl = text.replace(
    URL_PATTERN,
    (url) => URL_TAIL.exec(url)?.[0] ?? "",
  );
  const body = withoutUrl.replace(/。([」』）)】〕]*)$/u, "$1");
  return [...body].length;
}

const isAsciiWord = (char) => /[A-Za-z0-9]/u.test(char);

const joinText = (left, right) =>
  left !== "" && isAsciiWord(left.at(-1)) && isAsciiWord(right[0])
    ? `${left} ${right}`
    : left + right;

// 閉じないまま行が終わる「・（・バッククォートは、その行では対にならなかったものとして、全部の「。」で切る。
function sentenceEnds(body, tracking = true) {
  const ends = [];
  let depth = 0;
  let ticks = 0;
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    if (tracking && char === "`") {
      ticks += 1;
    } else if (tracking && OPENERS.includes(char)) {
      depth += 1;
    } else if (tracking && CLOSERS.includes(char)) {
      depth = Math.max(0, depth - 1);
    } else if (char === "。" && depth === 0 && ticks % 2 === 0) {
      let end = index + 1;
      while (end < body.length && CLOSERS.includes(body[end])) {
        end += 1;
      }
      ends.push(end);
      index = end - 1;
    }
  }
  return tracking && (depth > 0 || ticks % 2 === 1)
    ? sentenceEnds(body, false)
    : ends;
}

// 返す行の `start` は、本文の始まりのソース上の位置。
function bodyLines(comment, sourceText) {
  const raw = sourceText.slice(comment.range[0], comment.range[1]);
  const rows = raw.split("\n");
  const result = [];
  let offset = comment.range[0];
  for (const [rowIndex, row] of rows.entries()) {
    const isFirst = rowIndex === 0;
    const isLast = rowIndex === rows.length - 1;
    let prefix;
    let suffix = "";
    let text = row;
    if (comment.type === "Line") {
      prefix = /^\/\/\/?[ \t]?/u.exec(text)[0];
    } else if (isFirst) {
      prefix = /^\/\*\*?[ \t]?/u.exec(text)[0];
    } else {
      prefix =
        /^[ \t]*\*(?!\/)[ \t]?/u.exec(text)?.[0] ?? /^[ \t]*/u.exec(text)[0];
    }
    text = text.slice(prefix.length);
    if (comment.type === "Block" && isLast) {
      const tail = /\s*\*\/$/u.exec(text);
      if (tail) {
        suffix = tail[0];
        text = text.slice(0, tail.index);
      }
    }
    result.push({
      prefix,
      suffix,
      body: text.trimEnd(),
      start: offset + prefix.length,
      isFirst,
    });
    offset += row.length + 1;
  }
  return result;
}

function groupComments(comments, sourceCode) {
  const groups = [];
  let previous = null;
  const standalones = new Map();
  for (const comment of comments) {
    const line = sourceCode.lines[comment.loc.start.line - 1];
    const standalone = line.slice(0, comment.loc.start.column).trim() === "";
    const continues =
      comment.type === "Line" &&
      standalone &&
      previous?.type === "Line" &&
      previous.standalone &&
      previous.loc.end.line + 1 === comment.loc.start.line;
    if (continues) {
      groups.at(-1).push(comment);
    } else {
      groups.push([comment]);
    }
    previous = { type: comment.type, standalone, loc: comment.loc };
    standalones.set(comment, standalone);
  }
  return { groups, standalones };
}

const rule = {
  meta: {
    type: "suggestion",
    fixable: "code",
    schema: [],
    messages: {
      multipleSentences: "注釈は1行に1文だけを書く。",
      multipleSentencesInDescription: "止める注釈の理由は、1文だけを書く。",
      tooLong: "注釈の1文は{{max}}字までにする。今は{{length}}字。",
    },
  },
  create(context) {
    const { sourceCode } = context;
    const locAt = (index) => sourceCode.getLocFromIndex(index);

    function checkLines(lines, fixable, messageId) {
      let inFence = false;
      for (const line of lines) {
        if (FENCE.test(line.body.trim())) {
          inFence = !inFence;
          continue;
        }
        if (inFence) {
          continue;
        }
        const ends = sentenceEnds(line.body);
        const splits = ends.filter((end) => line.body.slice(end).trim() !== "");
        if (splits.length === 0) {
          continue;
        }
        const pieces = [];
        let from = 0;
        for (const end of [...splits, line.body.length]) {
          pieces.push(line.body.slice(from, end).trim());
          from = end;
        }
        context.report({
          loc: {
            start: locAt(line.start),
            end: locAt(line.start + line.body.length),
          },
          messageId,
          fix: fixable
            ? (fixer) => {
                const indent = /^[ \t]*/u.exec(
                  sourceCode.lines[locAt(line.start).line - 1],
                )[0];
                const next =
                  line.isFirst && line.prefix.startsWith("/*")
                    ? `${indent} * `
                    : line.prefix.trim().startsWith("//")
                      ? indent + line.prefix
                      : line.prefix;
                const text = pieces
                  .map((piece, i) => (i === 0 ? piece : next + piece))
                  .join("\n");
                return fixer.replaceTextRange(
                  [line.start, line.start + line.body.length],
                  text,
                );
              }
            : null,
        });
      }
    }

    function checkLength(lines) {
      let unit = null;
      const flush = () => {
        if (unit === null) {
          return;
        }
        const length = sentenceLength(unit.text);
        if (length > MAX_SENTENCE_LENGTH) {
          context.report({
            loc: { start: locAt(unit.start), end: locAt(unit.end) },
            messageId: "tooLong",
            data: { max: String(MAX_SENTENCE_LENGTH), length: String(length) },
          });
        }
        unit = null;
      };
      let inFence = false;
      for (const line of lines) {
        const text = line.body.trim();
        if (FENCE.test(text)) {
          flush();
          inFence = !inFence;
          continue;
        }
        if (
          inFence ||
          text === "" ||
          SEPARATOR.test(text) ||
          URL_ONLY.test(text)
        ) {
          flush();
          continue;
        }
        if (STARTER.test(text)) {
          flush();
        }
        const ends = sentenceEnds(line.body);
        const cuts = [
          ...ends.filter((end) => line.body.slice(end).trim() !== ""),
          line.body.length,
        ];
        let from = 0;
        for (const cut of cuts) {
          const piece = line.body.slice(from, cut).trim();
          const pieceStart = line.start + line.body.indexOf(piece, from);
          if (piece !== "") {
            unit =
              unit === null
                ? {
                    text: piece,
                    start: pieceStart,
                    end: pieceStart + piece.length,
                  }
                : {
                    ...unit,
                    text: joinText(unit.text, piece),
                    end: pieceStart + piece.length,
                  };
            const closed = ends.includes(cut);
            if (closed) {
              flush();
            }
          }
          from = cut;
        }
        if (HEADING.test(text)) {
          flush();
        }
      }
      flush();
    }

    return {
      Program() {
        const comments = sourceCode.getAllComments();
        const { groups, standalones } = groupComments(comments, sourceCode);
        for (const group of groups) {
          const fixable = group.every((comment) => standalones.get(comment));
          // DIRECTIVE に当たる行を segment に入れないのは、--fix がその行を分けると、eslint-disable-next-line の対象の行がずれるため。
          let segment = [];
          const flushSegment = () => {
            checkLines(segment, fixable, "multipleSentences");
            checkLength(segment);
            segment = [];
          };
          for (const line of group.flatMap((comment) =>
            bodyLines(comment, sourceCode.text),
          )) {
            const text = line.body.trim();
            if (!DIRECTIVE.test(text)) {
              segment.push(line);
              continue;
            }
            flushSegment();
            const match = DIRECTIVE_DESCRIPTION.exec(text);
            if (match === null) {
              continue;
            }
            const offset = line.body.indexOf(match[4]);
            const description = {
              ...line,
              body: line.body.slice(offset),
              start: line.start + offset,
            };
            checkLines([description], false, "multipleSentencesInDescription");
            checkLength([description]);
          }
          flushSegment();
        }
      },
    };
  },
};

export default rule;
