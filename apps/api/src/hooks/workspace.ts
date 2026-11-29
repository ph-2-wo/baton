const UNKNOWN_WORKSPACE = "unknown";

// `${cwd}` の置換が効かずにその文字のまま届いた値を、NAME で外す。
const NAME = /^[\w.-]+$/u;

const lastSegment = (path: string) =>
  path.split(/[/\\]/u).findLast((s) => s !== "");

// 投げると userPromptSubmit が startTurn を呼べず、turnContext もエージェントに届かないので、workspaceOf は投げない。
export function workspaceOf(cwd = ""): string {
  const name = lastSegment(cwd.trim());
  return name !== undefined && NAME.test(name) ? name : UNKNOWN_WORKSPACE;
}
