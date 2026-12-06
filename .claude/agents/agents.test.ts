import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const READ_ONLY_TOOLS = ["Read", "Grep", "Glob"];

function loadAgent(name: string) {
  const path = fileURLToPath(new URL(`./${name}.md`, import.meta.url));
  const text = readFileSync(path, "utf8").replace(/\r\n/g, "\n");
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  if (!match) throw new Error(`${name}.md has no frontmatter`);
  const [, frontmatter, body] = match;
  const toolsLine = /^tools:\s*(.+)$/m.exec(frontmatter);
  const tools = toolsLine ? toolsLine[1].split(",").map((tool) => tool.trim()) : [];
  return { frontmatter, body, tools };
}

describe("docs/claude-workflow.md", () => {
  it("says when to use each sub-agent", () => {
    const path = fileURLToPath(new URL("../../docs/claude-workflow.md", import.meta.url));
    const text = readFileSync(path, "utf8");
    const section = /^## Sub-agents\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(
      text.replace(/\r\n/g, "\n"),
    )?.[1];
    expect(section).toBeDefined();
    for (const agent of ["security-reviewer", "test-writer"]) {
      expect(section).toMatch(new RegExp(`### \`?${agent}\`?\\n[\\s\\S]*?\\*\\*When:\\*\\*`));
    }
  });
});

describe("security-reviewer sub-agent", () => {
  it("has only read-only tools", () => {
    const { frontmatter, tools } = loadAgent("security-reviewer");
    expect(frontmatter).toMatch(/^name: security-reviewer$/m);
    // Without a tools line a sub-agent inherits every tool, including Write and Bash.
    expect(tools.length).toBeGreaterThan(0);
    for (const tool of tools) expect(READ_ONLY_TOOLS).toContain(tool);
  });

  it("reviews against docs/security.md and the Definition of Done security list", () => {
    const { body } = loadAgent("security-reviewer");
    expect(body).toContain("docs/security.md");
    expect(body).toContain("docs/process/sprint-2.md");
    expect(body).toMatch(/Definition of Done/);
  });

  it("reports file, line, severity and a suggested fix for each finding", () => {
    const { body } = loadAgent("security-reviewer");
    for (const field of ["File", "Line", "Severity", "Suggested fix"]) {
      expect(body).toContain(field);
    }
  });
});

describe("test-writer sub-agent", () => {
  it("has only read tools and Write/Edit, and no Bash", () => {
    const { frontmatter, tools } = loadAgent("test-writer");
    expect(frontmatter).toMatch(/^name: test-writer$/m);
    expect(tools.length).toBeGreaterThan(0);
    expect(tools).not.toContain("Bash");
    for (const tool of tools) {
      expect([...READ_ONLY_TOOLS, "Write", "Edit"]).toContain(tool);
    }
  });

  it("leaves running the tests to the main session", () => {
    const { frontmatter, body } = loadAgent("test-writer");
    expect(body).toMatch(/main session runs/i);
    expect(body).not.toMatch(/In Bash you may run/);
    expect(frontmatter).not.toMatch(/run tests/);
  });

  it("wires the guard as PreToolUse hooks for Write, Edit and Bash", () => {
    const { frontmatter } = loadAgent("test-writer");
    const hooks = /^hooks:\n([\s\S]*)$/m.exec(frontmatter)?.[1] ?? "";
    expect(hooks).toMatch(/^\s+PreToolUse:$/m);
    const matcher = /matcher:\s*"([^"]+)"/.exec(hooks)?.[1] ?? "";
    expect(matcher.split("|")).toEqual(
      expect.arrayContaining(["Write", "Edit", "NotebookEdit", "Bash"]),
    );
    expect(hooks).toMatch(/command:.*\.claude\/hooks\/test-writer-guard\.mjs/);
  });

  it("follows docs/testing.md and leaves the commit to the caller", () => {
    const { body } = loadAgent("test-writer");
    expect(body).toContain("docs/testing.md");
    expect(body).toMatch(/fail/);
    expect(body).toMatch(/never commit/i);
  });

  it("says the guard is not a sandbox and the caller must review every touched file", () => {
    const { body } = loadAgent("test-writer");
    expect(body).toMatch(/not a sandbox/i);
    expect(body).not.toMatch(/enforces these/);
    expect(body).toContain("git status");
    expect(body).toMatch(/child_process/);
  });
});
