import { RuleTester } from "eslint";
import { describe, it } from "vitest";
import commentSentences, {
  MAX_SENTENCE_LENGTH,
} from "../eslint-rules/comment-sentences.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

const chars = (n: number, char = "あ") => char.repeat(n);
const atLimit = `${chars(MAX_SENTENCE_LENGTH)}。`;
const overLimit = `${chars(MAX_SENTENCE_LENGTH + 1)}。`;
const firstHalf = Math.floor(MAX_SENTENCE_LENGTH / 2);
const multipleSentences = [{ messageId: "multipleSentences" as const }];
const inDescription = [
  { messageId: "multipleSentencesInDescription" as const },
];
const tooLongError = [{ messageId: "tooLong" as const }];
const url = `https://example.com/${chars(30, "a")}`;

new RuleTester({
  languageOptions: {
    ecmaVersion: "latest",
    sourceType: "module",
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
}).run("comment-sentences", commentSentences, {
  valid: [
    "// 1文だけの注釈。\nconst a = 1;",
    `// ${atLimit}\nconst a = 1;`,
    `// ${chars(firstHalf)}\n// ${chars(MAX_SENTENCE_LENGTH - firstHalf)}。\nconst a = 1;`,
    `/* ${atLimit} */\nconst a = 1;`,
    "// 行をまたぐ\n// 1つの文。\nconst a = 1;",
    "// 引用の中の「A。B」は切らない。\nconst a = 1;",
    "// 括弧の中の（A。B）も切らない。\nconst a = 1;",
    "// コードの中の `A。B` も切らない。\nconst a = 1;",
    "/**\n * 1行に1文。\n * 次の行に次の文。\n */\nconst a = 1;",
    "/** 1文だけ。 */\nconst a = 1;",
    "// - 箇条書きの1項目。\n// - 次の項目。\nconst a = 1;",
    "// ---- 見出し ----\n// 本文。\nconst a = 1;",
    `// ---- ${chars(MAX_SENTENCE_LENGTH - 10)} ----\n// 本文。\nconst a = 1;`,
    "// 「。」で終わらない見出し\nconst a = 1;",
    `// 出典は次の URL。\n// ${url}${chars(30, "a")}\n// 続きの文。\nconst a = 1;`,
    `// ${chars(MAX_SENTENCE_LENGTH - 10)}（${url}）。\nconst a = 1;`,
    "/**\n * 例。\n * ```\n * A。B。\n * ```\n */\nconst a = 1;",
    "// eslint-disable-next-line no-undef -- 1文の理由。\nconst a = b;",
    "// eslint-disable-next-line no-undef -- 理由に句点を付けない\nconst a = b;",
    "/* eslint-disable no-undef -- 1文の理由。 */\nconst a = b;",
    "/* eslint-disable */\nconst a = b;",
    "/* global foo */\nconst a = 1;",
    "// eslint の設定は1文だけ。\nconst a = 1;",
  ],
  invalid: [
    {
      code: "// 1文目。2文目。\nconst a = 1;",
      output: "// 1文目。\n// 2文目。\nconst a = 1;",
      errors: multipleSentences,
    },
    {
      code: "  // 1文目。 2文目。3文目。\n  const a = 1;",
      output: "  // 1文目。\n  // 2文目。\n  // 3文目。\n  const a = 1;",
      errors: multipleSentences,
    },
    {
      code: "/**\n * 1文目。2文目。\n */\nconst a = 1;",
      output: "/**\n * 1文目。\n * 2文目。\n */\nconst a = 1;",
      errors: multipleSentences,
    },
    {
      code: "/** 1文目。2文目。 */\nconst a = 1;",
      output: "/** 1文目。\n * 2文目。 */\nconst a = 1;",
      errors: multipleSentences,
    },
    {
      code: "/* 1文目。2文目。 */\nconst a = 1;",
      output: "/* 1文目。\n * 2文目。 */\nconst a = 1;",
      errors: multipleSentences,
    },
    {
      code: "const a = <div>{/* 1文目。2文目。 */}</div>;",
      output: null,
      errors: multipleSentences,
    },
    {
      code: "const a = 1; // 1文目。2文目。\n",
      output: null,
      errors: multipleSentences,
    },
    {
      code: "// 1文目。2文目。\n// eslint-disable-next-line no-undef -- 理由。\nconst a = b;",
      output:
        "// 1文目。\n// 2文目。\n// eslint-disable-next-line no-undef -- 理由。\nconst a = b;",
      errors: multipleSentences,
    },
    {
      code: "// eslint の設定は、1文目。2文目。\nconst a = 1;",
      output: "// eslint の設定は、1文目。\n// 2文目。\nconst a = 1;",
      errors: multipleSentences,
    },
    {
      code: "// exported な値は、1文目。2文目。\nconst a = 1;",
      output: "// exported な値は、1文目。\n// 2文目。\nconst a = 1;",
      errors: multipleSentences,
    },
    {
      code: "// knip が見る。2文目。\nconst a = 1;",
      output: "// knip が見る。\n// 2文目。\nconst a = 1;",
      errors: multipleSentences,
    },
    {
      code: "// 開いて閉じない「引用。2文目。\nconst a = 1;",
      output: "// 開いて閉じない「引用。\n// 2文目。\nconst a = 1;",
      errors: multipleSentences,
    },
    {
      code: "// `閉じない コード。2文目。\n// 次の行`\nconst a = 1;",
      output: "// `閉じない コード。\n// 2文目。\n// 次の行`\nconst a = 1;",
      errors: multipleSentences,
    },
    {
      code: "/**\n * 例。\n * ```\n * 1。\n * ```\n * 2文目。3文目。\n */\nconst a = 1;",
      output:
        "/**\n * 例。\n * ```\n * 1。\n * ```\n * 2文目。\n * 3文目。\n */\nconst a = 1;",
      errors: multipleSentences,
    },
    {
      code: "// eslint-disable-next-line no-undef -- 理由1。理由2。\nconst a = b;",
      output: null,
      errors: inDescription,
    },
    {
      code: "// 前の文。\n// eslint-disable-next-line no-undef -- 理由1。理由2。\nconst a = b;",
      output: null,
      errors: inDescription,
    },
    {
      code: "/* eslint-disable no-undef -- 理由1。理由2。 */\nconst a = b;",
      output: null,
      errors: inDescription,
    },
    {
      code: "const a = b; // eslint-disable-line no-undef -- 理由1。理由2。\n",
      output: null,
      errors: inDescription,
    },
    {
      code: "/* eslint-enable no-undef -- 理由1。理由2。 */\nconst a = b;",
      output: null,
      errors: inDescription,
    },
    {
      code: `// ${overLimit}\nconst a = 1;`,
      errors: tooLongError,
    },
    {
      code: `/* ${overLimit} */\nconst a = 1;`,
      errors: tooLongError,
    },
    {
      code: `// ${chars(firstHalf)}\n// ${chars(MAX_SENTENCE_LENGTH + 1 - firstHalf)}。\nconst a = 1;`,
      errors: tooLongError,
    },
    {
      code: `/**\n * ${chars(firstHalf)}\n * ${chars(MAX_SENTENCE_LENGTH + 1 - firstHalf)}。\n */\nconst a = 1;`,
      errors: tooLongError,
    },
    {
      code: `// eslint-disable-next-line no-undef -- ${overLimit}\nconst a = b;`,
      errors: tooLongError,
    },
    {
      code: `// - ${chars(MAX_SENTENCE_LENGTH - 1)}\nconst a = 1;`,
      errors: tooLongError,
    },
    {
      code: `// ${url}${chars(MAX_SENTENCE_LENGTH + 1)}。\nconst a = 1;`,
      errors: tooLongError,
    },
  ],
});
