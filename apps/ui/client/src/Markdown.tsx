// 本文はエージェントが書くので、生の HTML を通さない。
// react-markdown は、rehype-raw を足さない限り HTML を文字として出す。
// react-markdown の既定の urlTransform は、javascript: などの URL を消す。
import {
  useContext,
  useMemo,
  useRef,
  type ComponentProps,
  type ReactNode,
} from "react";
import ReactMarkdown, {
  defaultUrlTransform,
  type Components,
  type Options,
} from "react-markdown";
import remarkBreaks from "remark-breaks";
import { parseFileHref } from "../../../../shared/file-path";
import { remarkSyntax } from "../../../../shared/markdown";
import { isIconName, isTone } from "../../../../shared/notation";
import { Block } from "./Changed";
import { remarkChanges } from "./changes";
import { COPY_LABEL, CopyIcon, useCopy } from "./Copy";
import { FileLink, FileLinksContext } from "./FileLink";
import { TermMark } from "./Glossary";
import { remarkGlossary } from "./termPlan";
import { IconMark } from "./IconMark";
import { Mermaid } from "./Mermaid";
import { remarkNotation } from "./notation";
import { ToneMark } from "./Quantity";
import { LANG, useText } from "./text";

interface HastNode {
  type: string;
  value?: string;
  tagName?: string;
  properties?: { className?: unknown };
  children?: HastNode[];
}

const textOf = (n: HastNode): string =>
  n.type === "text" ? (n.value ?? "") : (n.children ?? []).map(textOf).join("");

function CodeBlock({ children }: { children: ReactNode }) {
  const t = useText();
  const preRef = useRef<HTMLPreElement>(null);
  const { state, run } = useCopy();
  return (
    <div className="code">
      <button
        type="button"
        className="copy"
        lang={LANG}
        aria-label={t(COPY_LABEL[state])}
        onClick={() => {
          void run((preRef.current?.textContent ?? "").replace(/\n$/u, ""));
        }}
      >
        <CopyIcon state={state} />
      </button>
      <span className="sr" role="status" lang={LANG}>
        {state === "idle" ? "" : t(COPY_LABEL[state])}
      </span>
      <pre ref={preRef}>{children}</pre>
    </div>
  );
}

type BlockProps = {
  node?: { properties?: Record<string, unknown> };
  children?: ReactNode;
} & Record<string, unknown>;
// react-markdown の Components は、HTML 要素の名前ごとに props の型が違う。
// block(tag, inside) が返す関数は、どの HTML 要素の props も BlockProps として Block に渡すので、as never で型だけ合わせる。
const block = (tag: string, inside: boolean) =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- 上の理由で、型だけを合わせる。
  (({ node, children, ...props }: BlockProps) => (
    <Block tag={tag} node={node} inside={inside} props={props}>
      {children}
    </Block>
  )) as never;

function Link({ href, children, ...props }: ComponentProps<"a">) {
  const { onUserComputer } = useContext(FileLinksContext);
  const file =
    onUserComputer && href !== undefined ? parseFileHref(href) : undefined;
  if (file !== undefined) {
    return <FileLink file={file}>{children}</FileLink>;
  }
  // noopener は開いた先から window.opener で画面を書き換えさせないため、noreferrer は Referer を渡さないため。
  return (
    <a {...props} href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

// defaultUrlTransform は file: の URL と C:\ で始まるパスを消すので、FileLink にするパスだけを先に通す。
const keepFilePaths = (url: string) =>
  parseFileHref(url) === undefined ? defaultUrlTransform(url) : url;

const components: Components = {
  p: block("p", false),
  h1: block("h1", false),
  h2: block("h2", false),
  h3: block("h3", false),
  h4: block("h4", false),
  h5: block("h5", false),
  h6: block("h6", false),
  ul: block("ul", false),
  ol: block("ol", false),
  td: block("td", true),
  th: block("th", true),
  // img を render しないのは、CSP の img-src が同じ origin と data: だけを許し、外部の画像を読めないため。
  img: () => null,
  a: ({ node: _node, ...props }) => <Link {...props} />,
  table: ({ node: _node, ...props }) => (
    <div className="tbl">
      <table {...props} />
    </div>
  ),
  pre: ({ node, children }) => {
    const code = (node?.children[0] ?? null) as HastNode | null;
    const cls =
      code?.type === "element" && code.tagName === "code"
        ? code.properties?.className
        : undefined;
    if (Array.isArray(cls) && cls.includes("language-mermaid") && code) {
      return <Mermaid code={textOf(code).replace(/\n$/u, "")} />;
    }
    return <CodeBlock>{children}</CodeBlock>;
  },
  span: ({ node, children, ...props }) => {
    const tone = node?.properties.dataTone;
    if (isTone(tone)) {
      return (
        <span {...props}>
          <ToneMark tone={tone} />
          {children}
        </span>
      );
    }
    const icon = node?.properties.dataIcon;
    if (isIconName(icon)) {
      return <IconMark name={icon} />;
    }
    const term = node?.properties.dataTerm;
    if (typeof term === "string") {
      return <TermMark term={term}>{children}</TermMark>;
    }
    return <span {...props}>{children}</span>;
  },
};

type Plugins = NonNullable<Options["remarkPlugins"]>;

export const remarkPlugins: Plugins = [
  remarkSyntax,
  remarkNotation,
  remarkBreaks,
];

const pluginsWith = (
  terms: readonly string[],
  before: string | undefined,
): Plugins => {
  const changes: Plugins =
    before === undefined ? [] : [[remarkChanges, { before }]];
  return [
    remarkSyntax,
    remarkNotation,
    [remarkGlossary, { terms }],
    ...changes,
    remarkBreaks,
  ];
};

export function Markdown({
  source,
  marks,
  before,
}: {
  source: string;
  marks?: readonly string[] | undefined;
  before?: string | undefined;
}) {
  const plugins = useMemo(
    () =>
      before !== undefined || (marks && marks.length > 0)
        ? pluginsWith(marks ?? [], before)
        : remarkPlugins,
    [marks, before],
  );
  const { onUserComputer } = useContext(FileLinksContext);
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={plugins}
        components={components}
        urlTransform={onUserComputer ? keepFilePaths : defaultUrlTransform}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}
