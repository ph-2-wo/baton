// typescript-eslint は TypeScript 7 の API に対応していない。
// なので package.json で、typescript を、npm のエイリアスで @typescript/typescript6 にしている。
// TypeScript 7 は、@typescript/native のエイリアスで入れている。
// npm run typecheck の tsc は TypeScript 7。
// typescript-eslint が TypeScript 7 に対応したら、エイリアスを戻す。
import js from "@eslint/js";
import comments from "@eslint-community/eslint-plugin-eslint-comments/configs";
import react from "@eslint-react/eslint-plugin";
import query from "@tanstack/eslint-plugin-query";
import vitest from "@vitest/eslint-plugin";
import { defineConfig } from "eslint/config";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import {
  createNodeResolver,
  flatConfigs as importX,
} from "eslint-plugin-import-x";
import i18next from "eslint-plugin-i18next";
import reactHooks from "eslint-plugin-react-hooks";
import regexp from "eslint-plugin-regexp";
import unicorn from "eslint-plugin-unicorn";
import tseslint from "typescript-eslint";
import commentSentences from "./eslint-rules/comment-sentences.mjs";

// tsProjects は、npm run typecheck が検査する tsconfig と同じ一覧にする。
const tsProjects = [
  "apps/api/tsconfig.json",
  "apps/ui/tsconfig.json",
  "apps/ui/client/tsconfig.json",
  "apps/upload/tsconfig.json",
  "local/tsconfig.json",
  "test/tsconfig.json",
  "test/browser/tsconfig.json",
];

const allCode = [
  "shared/**/*.{ts,tsx}",
  "apps/**/*.{ts,tsx}",
  "local/**/*.{ts,tsx}",
  "test/**/*.{ts,tsx}",
];
const bodyCode = [
  "shared/**/*.{ts,tsx}",
  "apps/**/*.{ts,tsx}",
  "local/**/*.{ts,tsx}",
];
const serverSide = [
  "shared/**/*.{ts,tsx}",
  "apps/api/**/*.{ts,tsx}",
  "apps/ui/src/**/*.{ts,tsx}",
  "apps/upload/**/*.{ts,tsx}",
];
const reactSide = [
  "apps/ui/client/**/*.{ts,tsx}",
  "test/browser/**/*.{ts,tsx}",
];
const testCode = ["test/**/*.{ts,tsx}"];

// disable-conflict-eslint-plugin-react-hooks は、react-hooks の refs・globals・immutability まで切るので使わない。
const reactOverlapOff = Object.fromEntries(
  [
    "error-boundaries",
    "exhaustive-deps",
    "purity",
    "rules-of-hooks",
    "set-state-in-effect",
    "set-state-in-render",
    "static-components",
    "unsupported-syntax",
    "use-memo",
  ].map((name) => [`@eslint-react/${name}`, "off"]),
);

export default defineConfig(
  { ignores: ["**/dist/**"] },
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  {
    files: allCode,
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
      reactHooks.configs.flat["recommended-latest"],
      importX.recommended,
      importX.typescript,
      regexp.configs["flat/recommended"],
      unicorn.configs.unopinionated,
      comments.recommended,
    ],
    languageOptions: {
      parserOptions: {
        // shared/ は tsconfig を持たず、tsProjects に並べた tsconfig が import を辿って読む。
        project: tsProjects,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    settings: {
      "import-x/resolver-next": [
        createTypeScriptImportResolver({ project: tsProjects }),
        createNodeResolver(),
      ],
    },
    rules: {
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        { allowNumber: true },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { ignoreRestSiblings: true },
      ],
      // no-misused-promises と同じ所を二重に指すので、void の戻り値の検査は strict-void-return に任せる。
      "@typescript-eslint/no-misused-promises": [
        "error",
        { checksVoidReturn: false },
      ],
      // 勧める直しが `!` で、no-non-null-assertion が禁じる形になるので切る。
      "@typescript-eslint/non-nullable-type-assertion-style": "off",

      "@typescript-eslint/switch-exhaustiveness-check": "error",
      // verbatimModuleSyntax が true なので、`import { type X }` が side-effect import として出力に残るのを止める。
      "@typescript-eslint/no-import-type-side-effects": "error",
      "@typescript-eslint/default-param-last": "error",
      "@typescript-eslint/strict-void-return": "error",
      "@typescript-eslint/require-array-sort-compare": "error",
      "@typescript-eslint/no-shadow": [
        "error",
        { ignoreOnInitialization: true, allow: ["_"] },
      ],
      "@typescript-eslint/parameter-properties": "error",
      "@typescript-eslint/naming-convention": [
        "error",
        // 以下の4つは、naming-convention の既定のオプションを書き写したもの。
        // オプションを渡すと既定が置き換わるので、書き写す。
        {
          selector: "default",
          format: ["camelCase"],
          leadingUnderscore: "allow",
          trailingUnderscore: "allow",
        },
        { selector: "import", format: ["camelCase", "PascalCase"] },
        {
          selector: "variable",
          format: ["camelCase", "UPPER_CASE"],
          leadingUnderscore: "allow",
          trailingUnderscore: "allow",
        },
        { selector: "typeLike", format: ["PascalCase"] },
        // React の関数コンポーネントは名前を PascalCase で書くので、naming-convention の文書の勧めに従う。
        { selector: "function", format: ["camelCase", "PascalCase"] },
        // objectLiteralProperty と typeProperty には、HTTP のヘッダーなど、このリポジトリの外で名前が決まるものがあるので、format を問わない。
        { selector: ["objectLiteralProperty", "typeProperty"], format: null },
        {
          selector: ["variable", "parameter"],
          modifiers: ["destructured"],
          format: null,
        },
        {
          selector: "variable",
          modifiers: ["const"],
          types: ["function"],
          format: ["camelCase", "PascalCase"],
        },
      ],

      // ---- ESLint 本体から足すルール ----
      "array-callback-return": "error",
      "no-self-compare": "error",
      "no-template-curly-in-string": "error",
      "no-unmodified-loop-condition": "error",
      "no-unreachable-loop": "error",
      "require-atomic-updates": "error",
      "no-loop-func": "error",
      "no-return-assign": "error",
      "no-sequences": "error",
      "no-eval": "error",
      "no-else-return": "error",
      "no-lonely-if": "error",
      "no-useless-return": "error",
      "no-unneeded-ternary": "error",
      "no-useless-computed-key": "error",
      "no-useless-rename": "error",
      "object-shorthand": "error",
      "operator-assignment": "error",
      "logical-assignment-operators": "error",
      "prefer-object-spread": "error",
      "prefer-object-has-own": "error",
      "no-lone-blocks": "error",
      "no-param-reassign": "error",
      "default-case-last": "error",
      "no-nested-ternary": "error",
      // no-floating-promises の文書が、no-void と合わせるときの設定に allowAsStatement を書いているので、それに合わせる。
      "no-void": ["error", { allowAsStatement: true }],
      "no-promise-executor-return": "error",
      // オプショナルチェーンの結果を `== null` で undefined と null の両方と比べる形を通すために、null だけ == を許す。
      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-console": ["error", { allow: ["warn", "error"] }],
      "prefer-template": "error",
      "no-implicit-coercion": "error",
      "no-multi-assign": "error",
      "no-inline-comments": "error",
      curly: ["error", "all"],

      // ---- eslint-comments の recommended に足すルール ----
      "@eslint-community/eslint-comments/require-description": "error",
      // 止められるのは、理由を書いた次の1行だけ。
      "@eslint-community/eslint-comments/no-use": [
        "error",
        { allow: ["eslint-disable-next-line"] },
      ],
      // eslint-comments の no-unlimited-disable と二重に出るので切る。
      "unicorn/no-abusive-eslint-disable": "off",

      "import-x/no-cycle": ["error", { ignoreExternal: true }],

      // ---- 正規表現 ----
      // 範囲の端にひらがな・カタカナ・漢字を使ってよいのは、shared/diff.ts の RUN が、文字の種類ごとに語を分けるのに要るため。
      // ひらがなの始端は、見える文字の「ぁ」（U+3041）。未割り当ての U+3040 から始まる範囲は、通さない。
      "regexp/no-obscure-range": [
        "error",
        { allowed: ["alphanumeric", "ぁ-ゟ", "゠-ヿ", "㐀-䶿", "一-鿿"] },
      ],
      "regexp/no-super-linear-move": "error",
      "regexp/require-unicode-regexp": "error",

      // ---- unicorn の unopinionated から切るもの・オプションを足すもの ----
      // prefer-ternary は、ガード節の後の return を三項演算子に直させ、ガード節を if と三項演算子に割る。
      "unicorn/prefer-ternary": "off",
      // prefer-global-this が求める portability は、ブラウザだけで動く apps/ui/client には要らない。
      "unicorn/prefer-global-this": "off",
      // 型のある @typescript-eslint/require-array-sort-compare を使う。
      "unicorn/require-array-sort-compare": "off",
      // Vite の既定の対象に無い API を勧める（違反 0 件）。
      "unicorn/prefer-promise-with-resolvers": "off",
      "unicorn/prefer-url-can-parse": "off",
      "unicorn/prefer-iterator-helpers": "off",
      "unicorn/prefer-iterator-to-array-at-end": "off",
      // parseInt(v, 10) を Math.trunc(Number(v)) にさせ、動きが変わる。
      "unicorn/prefer-number-coercion": "off",
      "unicorn/import-style": ["error", { styles: { path: { named: true } } }],
      "unicorn/no-unreadable-array-destructuring": [
        "error",
        { maximumIgnoredElements: 2 },
      ],
    },
  },

  {
    files: serverSide,
    rules: {
      // レスポンスを返した後に残る処理は、JavaScript のランタイムによっては打ち切られうるので、Promise は await か return にし、void 演算子で無視しない。
      "@typescript-eslint/no-floating-promises": [
        "error",
        { ignoreVoid: false },
      ],
    },
  },
  {
    // test/ は、型アサーションで組み立てるテストのデータが多いので適用しない。
    files: bodyCode,
    rules: { "@typescript-eslint/no-unsafe-type-assertion": "error" },
  },

  // ---- 画面（React）と、それを描くテスト ----
  {
    files: reactSide,
    extends: [
      react.configs["strict-type-checked"],
      query.configs["flat/recommended-strict"],
    ],
    rules: {
      ...reactOverlapOff,
      // 公式の推奨ではない（ルールの文書自身が書く）ので切る。
      "@eslint-react/no-use-context": "off",
    },
  },

  // ---- 画面に見える文字列は、shared/screen-text に置く ----
  {
    files: ["apps/ui/client/src/**/*.tsx"],
    plugins: { i18next },
    rules: {
      "i18next/no-literal-string": [
        "error",
        {
          mode: "jsx-only",
          "jsx-attributes": {
            exclude: [
              "className",
              "id",
              "key",
              "type",
              "role",
              "tag",
              "href",
              "src",
              "rel",
              "target",
              "loading",
              "referrerPolicy",
              "data-.*",
              "aria-(?!label$).*",
            ],
          },
        },
      ],
    },
  },
  {
    files: bodyCode,
    ignores: ["shared/screen-text/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "Literal[value=/[\\u3000-\\u30ff\\u3400-\\u9fff\\uff00-\\uffef]/u]",
          message:
            "画面に見える文字・読み上げの名前は、辞書（shared/screen-text/ja.ts）に置いて引く。",
        },
        {
          selector:
            "TemplateElement[value.cooked=/[\\u3000-\\u30ff\\u3400-\\u9fff\\uff00-\\uffef]/u]",
          message:
            "画面に見える文字・読み上げの名前は、辞書（shared/screen-text/ja.ts）に置いて引く。",
        },
      ],
    },
  },

  {
    files: ["apps/ui/client/**/*.{ts,tsx}"],
    rules: {
      // Response.json() は Firefox 115・Safari 17 から。Vite の既定の対象（firefox 114・safari 16.4）より新しいので、画面には勧めない。
      "unicorn/prefer-response-static-json": "off",
      // 同じ理由で、Firefox 115 からの toSorted・toReversed も勧めない。
      "unicorn/no-array-sort": "off",
      "unicorn/no-array-reverse": "off",
    },
  },

  {
    files: testCode,
    extends: [vitest.configs.recommended],
    rules: {
      // Vitest の非対称マッチャーの型が any を返すので、使うたびに unknown で受ける形を強いられる。
      "@typescript-eslint/no-unsafe-assignment": "off",
      // Vitest は、第2引数のメッセージを公式に認めている。
      "vitest/valid-expect": ["error", { maxArgs: 2 }],
      "vitest/expect-expect": [
        "error",
        { assertFunctionNames: ["expect", "assert", "expect*"] },
      ],
      "vitest/hoisted-apis-on-top": "error",
      "vitest/prefer-import-in-mock": "error",
      "vitest/require-awaited-expect-poll": "error",
      "vitest/no-conditional-in-test": "error",
      "vitest/no-alias-methods": "error",
      "vitest/no-test-prefixes": "error",
      "vitest/no-test-return-statement": "error",
      "vitest/prefer-spy-on": "error",
      "vitest/prefer-to-contain": "error",
      "vitest/prefer-each": "error",
      "vitest/no-duplicate-hooks": "error",
      "vitest/prefer-hooks-on-top": "error",
      "vitest/prefer-to-be": "error",
      "vitest/prefer-to-have-length": "error",
    },
  },

  {
    files: allCode,
    plugins: { local: { rules: { "comment-sentences": commentSentences } } },
    rules: { "local/comment-sentences": "error" },
  },

  {
    files: allCode,
    rules: {
      complexity: ["error", 12],
      "max-depth": ["error", 3],
    },
  },
  {
    files: bodyCode,
    rules: {
      "max-lines-per-function": ["error", 40],
      "max-lines": ["error", 300],
    },
  },
  {
    // React の component は JSX を含むので、max-lines-per-function の上限を広げる。
    files: ["shared/**/*.tsx", "apps/**/*.tsx"],
    rules: { "max-lines-per-function": ["error", 80] },
  },
  {
    files: testCode,
    rules: { "max-lines": ["error", 500] },
  },
);
